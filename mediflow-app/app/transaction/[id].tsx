import React, { useState, useEffect, useCallback } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  ActivityIndicator, Alert, Linking,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { ArrowLeft, Share2, Settings2, MoreVertical, CheckSquare, Square } from 'lucide-react-native';
import { supabase, Transaction, TransactionItem } from '@/lib/supabase';

function formatCurrency(n: number) {
  return `₹ ${Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`;
}
function formatDate(d: string) {
  const dt = new Date(d);
  return `${String(dt.getDate()).padStart(2, '0')}/${String(dt.getMonth() + 1).padStart(2, '0')}/${dt.getFullYear()}`;
}

export default function TransactionDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();

  const [txn, setTxn] = useState<Transaction | null>(null);
  const [items, setItems] = useState<TransactionItem[]>([]);
  const [partyBalance, setPartyBalance] = useState(0);
  const [loading, setLoading] = useState(true);
  const [roundOff, setRoundOff] = useState(true);

  const fetchData = useCallback(async () => {
    if (!id) return;
    try {
      // Fetch transaction
      const { data: txnData } = await supabase
        .from('transactions')
        .select('*, parties(name, opening_balance)')
        .eq('id', id)
        .single();

      if (txnData) {
        setTxn({
          ...txnData,
          party_name: txnData.parties?.name ?? 'Unknown',
        } as Transaction);

        // Get party balance (total unpaid across all transactions)
        if (txnData.party_id) {
          const { data: partyTxns } = await supabase
            .from('transactions')
            .select('balance_due')
            .eq('party_id', txnData.party_id)
            .neq('status', 'paid');

          const totalBalance = (partyTxns ?? []).reduce((sum: number, t: any) => sum + Number(t.balance_due), 0);
          setPartyBalance(totalBalance + Number(txnData.parties?.opening_balance ?? 0));
        }
      }

      // Fetch line items
      const { data: lineItems } = await supabase
        .from('transaction_items')
        .select('*')
        .eq('txn_id', id)
        .order('id');

      if (lineItems) setItems(lineItems as TransactionItem[]);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => { fetchData(); }, [fetchData]);

  if (loading) {
    return (
      <SafeAreaView style={styles.root} edges={['top']}>
        <View style={styles.headerBar}>
          <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
            <ArrowLeft size={22} color="#334155" />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>{txn?.type === 'purchase' ? 'Purchase' : 'Sale'}</Text>
        </View>
        <ActivityIndicator style={{ marginTop: 60 }} size="large" color="#1a7fe8" />
      </SafeAreaView>
    );
  }

  if (!txn) {
    return (
      <SafeAreaView style={styles.root} edges={['top']}>
        <View style={styles.headerBar}>
          <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
            <ArrowLeft size={22} color="#334155" />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Transaction</Text>
        </View>
        <Text style={styles.errorText}>Transaction not found.</Text>
      </SafeAreaView>
    );
  }

  // Calc totals from line items
  const totalQty = items.reduce((s, i) => s + Number(i.quantity), 0);
  const totalDisc = items.reduce((s, i) => s + (Number(i.price) * Number(i.quantity) * Number(i.discount_pct) / 100), 0);
  const totalTax = items.reduce((s, i) => {
    const sub = Number(i.price) * Number(i.quantity) * (1 - Number(i.discount_pct) / 100);
    return s + sub * Number(i.tax_pct) / 100;
  }, 0);
  const subtotal = items.reduce((s, i) => s + Number(i.amount), 0);
  const roundOffAmt = roundOff ? Math.round(subtotal) - subtotal : 0;
  const grandTotal = subtotal + roundOffAmt;

  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      {/* Header */}
      <View style={styles.headerBar}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <ArrowLeft size={22} color="#334155" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>
          {txn.type === 'purchase' ? 'Purchase' : 'Sale'}
        </Text>
        <View style={styles.headerRight}>
          <TouchableOpacity style={styles.headerBtn}><Share2 size={18} color="#334155" /></TouchableOpacity>
          <TouchableOpacity style={styles.headerBtn}><Settings2 size={18} color="#334155" /></TouchableOpacity>
          <TouchableOpacity style={styles.headerBtn}><MoreVertical size={18} color="#334155" /></TouchableOpacity>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {/* Bill No + Date */}
        <View style={styles.metaRow}>
          <View style={styles.metaItem}>
            <Text style={styles.metaLabel}>Bill No.</Text>
            <Text style={styles.metaVal}>{txn.invoice_no} <Text style={styles.chevron}>›</Text></Text>
          </View>
          <View style={styles.metaItem}>
            <Text style={styles.metaLabel}>Date</Text>
            <Text style={styles.metaVal}>{formatDate(txn.date)} <Text style={styles.chevron}>›</Text></Text>
          </View>
        </View>

        {/* Party Name */}
        <View style={styles.partyRow}>
          <Text style={styles.partyBalance}>
            Party Balance: <Text style={{ color: '#dc2626' }}>{formatCurrency(partyBalance)}</Text>
          </Text>
        </View>
        <View style={styles.partyBox}>
          <Text style={styles.partyLabel}>Party Name*</Text>
          <Text style={styles.partyName}>{txn.party_name ?? 'Unknown'}</Text>
        </View>

        {/* Billed Items section */}
        <View style={styles.billedHeader}>
          <View style={styles.billedCheck}>
            <CheckSquare size={16} color="#1a7fe8" />
            <Text style={styles.billedHeaderText}>Billed Items</Text>
          </View>
          <Text style={styles.rateLabel}>Rate excl. tax ›</Text>
        </View>

        {/* Line Items */}
        {items.map((item, idx) => {
          const subtotalItem = Number(item.price) * Number(item.quantity);
          const discAmt = subtotalItem * Number(item.discount_pct) / 100;
          const afterDisc = subtotalItem - discAmt;
          const taxAmt = afterDisc * Number(item.tax_pct) / 100;

          return (
            <View key={item.id} style={styles.lineItem}>
              <View style={styles.lineItemHeader}>
                <Text style={styles.lineItemNum}>#{idx + 1}</Text>
                <Text style={styles.lineItemName}>{item.item_name}</Text>
                <Text style={styles.lineItemTotal}>{formatCurrency(item.amount)}</Text>
              </View>
              <Text style={styles.lineItemSub}>
                Item Subtotal    {item.quantity} x {item.price} = ₹ {subtotalItem.toFixed(2)}
              </Text>
              <View style={styles.lineItemRow}>
                <Text style={styles.lineItemDisc}>Discount (%): {item.discount_pct}</Text>
                <Text style={[styles.lineItemDiscAmt, { color: '#d97706' }]}>- ₹ {discAmt.toFixed(2)}</Text>
              </View>
              <Text style={styles.lineItemTax}>
                Tax GST@{item.tax_pct}%: {item.tax_pct}%    ₹ {taxAmt.toFixed(2)}
              </Text>
            </View>
          );
        })}

        {/* Totals summary */}
        <View style={styles.totalsSummary}>
          <View style={styles.totalsRow}>
            <Text style={styles.totalsLabel}>Total Disc: {totalDisc.toFixed(2)}</Text>
            <Text style={styles.totalsLabel}>Total Tax Amt: {totalTax.toFixed(2)}</Text>
          </View>
          <View style={styles.totalsRow}>
            <Text style={styles.totalsLabel}>Total Qty: {totalQty.toFixed(1)}</Text>
            <Text style={styles.totalsLabel}>Subtotal: {subtotal.toFixed(2)}</Text>
          </View>
        </View>

        {/* Charges */}
        <Text style={styles.sectionTitle}>Charges</Text>
        <View style={styles.chargeRow}>
          <TouchableOpacity onPress={() => setRoundOff(v => !v)}>
            {roundOff ? <CheckSquare size={18} color="#1a7fe8" /> : <Square size={18} color="#94a3b8" />}
          </TouchableOpacity>
          <Text style={styles.chargeLabel}>Round Off</Text>
          <Text style={styles.chargeAmt}>₹   {roundOffAmt.toFixed(2)}</Text>
        </View>

        {/* Grand Total */}
        <View style={styles.grandTotalRow}>
          <Text style={styles.grandTotalLabel}>Grand Total</Text>
          <Text style={styles.grandTotalAmt}>{formatCurrency(grandTotal)}</Text>
        </View>

        <View style={{ height: 80 }} />
      </ScrollView>

      {/* Bottom Buttons */}
      <View style={styles.bottomBar}>
        <TouchableOpacity style={styles.deleteBtn} onPress={() => Alert.alert('Delete', 'Delete this transaction?')}>
          <Text style={styles.deleteBtnText}>Delete</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.editBtn}>
          <Text style={styles.editBtnText}>Edit</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#f8fafc' },
  headerBar: {
    flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16,
    paddingTop: 12, paddingBottom: 12, backgroundColor: '#fff',
    borderBottomWidth: 1, borderBottomColor: '#e2e8f0',
  },
  backBtn: { padding: 4, marginRight: 4 },
  headerTitle: { flex: 1, fontSize: 18, fontWeight: '700', color: '#0f172a' },
  headerRight: { flexDirection: 'row', gap: 8 },
  headerBtn: { padding: 4 },
  content: { padding: 16 },
  metaRow: { flexDirection: 'row', gap: 16, marginBottom: 4 },
  metaItem: { flex: 1 },
  metaLabel: { fontSize: 11, color: '#94a3b8', marginBottom: 2, textTransform: 'uppercase' },
  metaVal: { fontSize: 14, fontWeight: '700', color: '#0f172a' },
  chevron: { color: '#94a3b8' },
  partyRow: { alignItems: 'flex-end', marginBottom: 6 },
  partyBalance: { fontSize: 12, color: '#64748b' },
  partyBox: {
    borderWidth: 1.5, borderColor: '#e2e8f0', borderRadius: 10, padding: 12,
    marginBottom: 12, backgroundColor: '#fff',
  },
  partyLabel: { fontSize: 11, color: '#94a3b8', marginBottom: 4 },
  partyName: { fontSize: 14, fontWeight: '700', color: '#0f172a' },
  billedHeader: {
    backgroundColor: '#dbeafe', borderRadius: 8, padding: 10, flexDirection: 'row',
    justifyContent: 'space-between', alignItems: 'center', marginBottom: 8,
  },
  billedCheck: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  billedHeaderText: { fontSize: 13, fontWeight: '700', color: '#1a7fe8' },
  rateLabel: { fontSize: 12, color: '#1a7fe8', fontWeight: '600' },
  lineItem: {
    backgroundColor: '#fff', borderRadius: 12, padding: 12, marginBottom: 8,
    shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.04, shadowRadius: 4, elevation: 2,
  },
  lineItemHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 6 },
  lineItemNum: { fontSize: 12, fontWeight: '700', color: '#94a3b8', marginRight: 6 },
  lineItemName: { flex: 1, fontSize: 14, fontWeight: '700', color: '#0f172a' },
  lineItemTotal: { fontSize: 14, fontWeight: '800', color: '#0f172a' },
  lineItemSub: { fontSize: 12, color: '#64748b', marginBottom: 4 },
  lineItemRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 },
  lineItemDisc: { fontSize: 12, color: '#d97706' },
  lineItemDiscAmt: { fontSize: 12, fontWeight: '700' },
  lineItemTax: { fontSize: 12, color: '#64748b' },
  totalsSummary: {
    backgroundColor: '#fff', borderRadius: 12, padding: 12, marginBottom: 12,
    shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.04, shadowRadius: 4, elevation: 2,
  },
  totalsRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 },
  totalsLabel: { fontSize: 12, color: '#64748b' },
  sectionTitle: { fontSize: 14, fontWeight: '700', color: '#0f172a', marginBottom: 10 },
  chargeRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 },
  chargeLabel: { flex: 1, fontSize: 14, color: '#334155' },
  chargeAmt: { fontSize: 14, fontWeight: '600', color: '#0f172a' },
  grandTotalRow: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    backgroundColor: '#eef3fb', borderRadius: 12, padding: 14, marginBottom: 8,
  },
  grandTotalLabel: { fontSize: 15, fontWeight: '700', color: '#0f172a' },
  grandTotalAmt: { fontSize: 18, fontWeight: '800', color: '#1a7fe8' },
  errorText: { textAlign: 'center', color: '#dc2626', marginTop: 60, fontSize: 15 },
  bottomBar: {
    flexDirection: 'row', gap: 0, borderTopWidth: 1, borderTopColor: '#e2e8f0',
    backgroundColor: '#fff',
  },
  deleteBtn: { flex: 1, paddingVertical: 16, alignItems: 'center', backgroundColor: '#fff' },
  deleteBtnText: { fontSize: 15, fontWeight: '700', color: '#dc2626' },
  editBtn: { flex: 1, paddingVertical: 16, alignItems: 'center', backgroundColor: '#1a7fe8' },
  editBtnText: { fontSize: 15, fontWeight: '700', color: '#fff' },
});
