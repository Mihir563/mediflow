import React, { useState, useEffect, useCallback } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { ArrowLeft, FileSpreadsheet, Pencil, TrendingUp, TrendingDown } from 'lucide-react-native';
import { supabase, Item, TransactionItem } from '@/lib/supabase';
import { useAuth } from '@/lib/AuthContext';

function formatCurrency(n: number) {
  return `₹ ${Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`;
}
function formatDate(d: string) {
  const dt = new Date(d);
  return `${String(dt.getDate()).padStart(2, '0')}/${String(dt.getMonth() + 1).padStart(2, '0')}/${dt.getFullYear()}`;
}

interface StockEntry {
  type: string;
  date: string;
  quantity: number;
  total_amount: number;
  invoice_no: string;
  txn_id: string;
  party_name: string;
}

export default function ItemDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { activeStore } = useAuth();

  const [item, setItem] = useState<Item | null>(null);
  const [history, setHistory] = useState<StockEntry[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchData = useCallback(async () => {
    if (!id) return;
    try {
      // Fetch item
      const { data: itemData } = await supabase
        .from('items')
        .select('*')
        .eq('id', id)
        .single();

      if (itemData) setItem(itemData as Item);

      // Fetch transaction history for this item
      const { data: txnItems } = await supabase
        .from('transaction_items')
        .select(`
          quantity, amount,
          transactions!inner(id, type, date, invoice_no, store_id, total_amount, parties(name))
        `)
        .eq('item_id', id)
        .order('transactions(date)', { ascending: false })
        .limit(50);

      if (txnItems) {
        const entries = txnItems.map((ti: any) => ({
          type: ti.transactions?.type ?? 'purchase',
          date: ti.transactions?.date ?? '',
          quantity: Number(ti.quantity),
          total_amount: Number(ti.amount),
          invoice_no: ti.transactions?.invoice_no ?? '',
          txn_id: ti.transactions?.id ?? '',
          party_name: ti.transactions?.parties?.name ?? 'Cash/Walk-in',
        }));
        setHistory(entries);
      }
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => { fetchData(); }, [fetchData]);

  const stockValue = item ? item.purchase_price * item.current_stock : 0;

  if (loading) {
    return (
      <SafeAreaView style={styles.root} edges={['top']}>
        <View style={styles.headerBar}>
          <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
            <ArrowLeft size={22} color="#334155" />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Item Details</Text>
        </View>
        <ActivityIndicator style={{ marginTop: 60 }} size="large" color="#1a7fe8" />
      </SafeAreaView>
    );
  }

  if (!item) {
    return (
      <SafeAreaView style={styles.root} edges={['top']}>
        <View style={styles.headerBar}>
          <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
            <ArrowLeft size={22} color="#334155" />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Item Details</Text>
        </View>
        <Text style={styles.errorText}>Item not found.</Text>
      </SafeAreaView>
    );
  }

  const stockColor = item.current_stock <= 0 ? '#dc2626' : item.current_stock <= item.min_stock ? '#d97706' : '#16a34a';

  console.log("is it sale or purchase", history.map((entry, idx) => ( entry)))
  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      {/* Header */}
      <View style={styles.headerBar}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <ArrowLeft size={22} color="#334155" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Item Details</Text>
        <View style={styles.headerRight}>
          <TouchableOpacity style={styles.xlsBtn}>
            <Text style={styles.xlsBtnText}>xls</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.editBtn}>
            <Pencil size={18} color="#1a7fe8" />
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {/* Item Name */}
        <Text style={styles.itemName}>{item.name}</Text>

        {/* Price + Stock Row */}
        <View style={styles.statsRow}>
          <View style={styles.stat}>
            <Text style={styles.statLabel}>Sale Price</Text>
            <Text style={styles.statVal}>{formatCurrency(item.sale_price)}</Text>
          </View>
          <View style={styles.stat}>
            <Text style={styles.statLabel}>Purchase Price</Text>
            <Text style={styles.statVal}>{formatCurrency(item.purchase_price)}</Text>
          </View>
          <View style={styles.stat}>
            <Text style={styles.statLabel}>In Stock</Text>
            <Text style={[styles.statVal, { color: stockColor }]}>{Number(item.current_stock).toFixed(1)}</Text>
          </View>
        </View>

        {/* Stock Value */}
        <View style={styles.stockValueCard}>
          <Text style={styles.stockValueLabel}>Stock Value</Text>
          <Text style={styles.stockValue}>{formatCurrency(stockValue)}</Text>
        </View>

        {/* Stock Transactions Header */}
        <View style={styles.historyHeader}>
          <Text style={styles.historyTitle}>Stock Transactions</Text>
        </View>
        <View style={styles.historyTableHeader}>
          <Text style={[styles.historyCol, { flex: 2 }]}>Transactions</Text>
          <Text style={[styles.historyCol, { flex: 1, textAlign: 'center' }]}>Quantity</Text>
          <Text style={[styles.historyCol, { flex: 1.5, textAlign: 'right' }]}>Total Amount</Text>
        </View>

        {history.length === 0 ? (
          <Text style={styles.emptyText}>No stock transactions found.</Text>
        ) : (
          history.map((entry, idx) => (
            <TouchableOpacity 
              key={idx} 
              style={[styles.historyRow, idx % 2 === 0 && styles.historyRowAlt]}
              onPress={() => {
                if (entry.txn_id) {
                  router.push(`/transaction/${entry.txn_id}`);
                }
              }}
              activeOpacity={0.7}
            >
              <View style={{ flex: 2 }}>
                <Text style={styles.historyType}>
                  {entry.type.charAt(0).toUpperCase() + entry.type.slice(1)}
                  {entry.invoice_no ? ` (#${entry.invoice_no})` : ''}
                </Text>
                <Text style={styles.historyDate}>{formatDate(entry.date)}</Text>
                <Text style={styles.historyParty} numberOfLines={1}>{entry.party_name}</Text>
              </View>
              <Text style={[styles.historyQty, { flex: 1, textAlign: 'center' }]}>
                {entry.quantity.toFixed(1)}
              </Text>
              <Text style={[styles.historyAmt, { flex: 1.5, textAlign: 'right' }]}>
                {formatCurrency(entry.total_amount)}
              </Text>
            </TouchableOpacity>
          ))
        )}
      </ScrollView>

      {/* Adjust Stock FAB */}
      <TouchableOpacity style={styles.fab} activeOpacity={0.85}>
        <Text style={styles.fabText}>Adjust Stock</Text>
      </TouchableOpacity>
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
  backBtn: { padding: 4, marginRight: 8 },
  headerTitle: { flex: 1, fontSize: 18, fontWeight: '700', color: '#0f172a' },
  headerRight: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  xlsBtn: {
    backgroundColor: '#16a34a', borderRadius: 6, paddingHorizontal: 10, paddingVertical: 4,
  },
  xlsBtnText: { color: '#fff', fontSize: 12, fontWeight: '800' },
  editBtn: { padding: 4 },
  content: { padding: 16, paddingBottom: 100 },
  itemName: { fontSize: 18, fontWeight: '800', color: '#0f172a', marginBottom: 16 },
  statsRow: { flexDirection: 'row', marginBottom: 0 },
  stat: { flex: 1 },
  statLabel: { fontSize: 12, color: '#94a3b8', marginBottom: 4 },
  statVal: { fontSize: 15, fontWeight: '700', color: '#0f172a' },
  stockValueCard: {
    backgroundColor: '#fff', borderRadius: 12, padding: 14,
    marginVertical: 14, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.05, shadowRadius: 4, elevation: 2,
  },
  stockValueLabel: { fontSize: 13, color: '#64748b', fontWeight: '600' },
  stockValue: { fontSize: 17, fontWeight: '800', color: '#0f172a' },
  historyHeader: {
    backgroundColor: '#f0f4f8', padding: 12, marginHorizontal: -16, paddingHorizontal: 16, marginBottom: 0,
  },
  historyTitle: { fontSize: 15, fontWeight: '700', color: '#0f172a' },
  historyTableHeader: {
    flexDirection: 'row', paddingHorizontal: 0, paddingVertical: 10,
    borderBottomWidth: 1, borderBottomColor: '#e2e8f0', marginBottom: 4,
  },
  historyCol: { fontSize: 12, fontWeight: '600', color: '#94a3b8', textTransform: 'uppercase' },
  historyRow: {
    flexDirection: 'row', alignItems: 'center', paddingVertical: 12,
    borderBottomWidth: 1, borderBottomColor: '#f1f5f9',
  },
  historyRowAlt: { backgroundColor: '#fafafa' },
  historyType: { fontSize: 13, fontWeight: '700', color: '#0f172a' },
  historyParty: { fontSize: 12, color: '#64748b', marginTop: 2 },
  historyDate: { fontSize: 11, color: '#94a3b8', marginTop: 2 },
  historyQty: { fontSize: 13, fontWeight: '700', color: '#0f172a' },
  historyAmt: { fontSize: 13, fontWeight: '700', color: '#0f172a' },
  emptyText: { textAlign: 'center', color: '#94a3b8', marginTop: 32, fontSize: 14 },
  errorText: { textAlign: 'center', color: '#dc2626', marginTop: 60, fontSize: 15 },
  fab: {
    position: 'absolute', bottom: 30, alignSelf: 'center',
    backgroundColor: '#1a7fe8', borderRadius: 30, paddingHorizontal: 36, paddingVertical: 14,
    shadowColor: '#1a7fe8', shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.35, shadowRadius: 12, elevation: 10,
  },
  fabText: { color: '#fff', fontWeight: '700', fontSize: 15 },
});
