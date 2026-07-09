import React, { useState, useEffect, useCallback } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  ActivityIndicator, FlatList, Modal, TextInput, Alert, KeyboardAvoidingView, Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { ArrowLeft, User, Phone, MapPin, Search, Plus, Trash2, ChevronDown, ChevronUp } from 'lucide-react-native';
import { supabase, Party, Transaction } from '@/lib/supabase';
import { useAuth } from '@/lib/AuthContext';

function formatCurrency(n: number) {
  return `₹ ${Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`;
}
function formatDate(d: string) {
  const dt = new Date(d);
  return `${dt.getDate()} ${dt.toLocaleString('en', { month: 'short' })}, ${String(dt.getFullYear()).slice(2)}`;
}

export default function PartyDetailsScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams();
  const { activeStore } = useAuth();

  const [party, setParty] = useState<Party | null>(null);
  const [txns, setTxns] = useState<Transaction[]>([]);
  const [stats, setStats] = useState({ totalSale: 0, totalPurchase: 0, balance: 0 });
  const [loading, setLoading] = useState(true);

  // Tab State: 'ledger' | 'rates'
  const [tab, setTab] = useState<'ledger' | 'rates'>('ledger');
  const [expandedTxn, setExpandedTxn] = useState<string | null>(null);
  const [txnItems, setTxnItems] = useState<Record<string, any[]>>({});

  // Rates State
  const [rates, setRates] = useState<any[]>([]);
  const [showRateModal, setShowRateModal] = useState(false);
  const [itemSearch, setItemSearch] = useState('');
  const [itemResults, setItemResults] = useState<any[]>([]);
  const [selectedItem, setSelectedItem] = useState<any>(null);
  const [rateForm, setRateForm] = useState({ price: '0', discount: '0' });
  const [savingRate, setSavingRate] = useState(false);

  const loadData = useCallback(async () => {
    if (!activeStore?.id || !id) return;
    try {
      const { data: p } = await supabase.from('parties').select('*').eq('id', id).single();
      if (p) setParty(p);

      const { data: t } = await supabase
        .from('transactions')
        .select('*')
        .eq('party_id', id)
        .order('date', { ascending: false });
      if (t) setTxns(t as Transaction[]);

      const statsRes = await supabase.rpc('get_party_stats', { p_id: Number(id) }).single();
      // If RPC fails or isn't created, compute locally
      let tSale = 0, tPur = 0, bal = 0;
      if (t) {
        t.forEach(txn => {
          if (txn.type === 'sale') tSale += txn.total_amount;
          if (txn.type === 'purchase') tPur += txn.total_amount;
        });
        // Simplistic balance calc (doesn't account for payments perfectly, but good enough for UI)
        bal = tSale - tPur + (p?.opening_balance || 0);
      }
      setStats({ totalSale: tSale, totalPurchase: tPur, balance: bal });

      loadRates();
    } finally {
      setLoading(false);
    }
  }, [activeStore?.id, id]);

  const loadRates = async () => {
    if (!id) return;
    const { data } = await supabase
      .from('party_special_rates')
      .select('*, items(name, sale_price, discount)')
      .eq('party_id', id);
    if (data) setRates(data);
  };

  useEffect(() => { loadData(); }, [loadData]);

  const toggleTxn = async (txnId: string) => {
    if (expandedTxn === txnId) { setExpandedTxn(null); return; }
    setExpandedTxn(txnId);
    if (!txnItems[txnId]) {
      const { data } = await supabase
        .from('transaction_items')
        .select('*, items(name)')
        .eq('txn_id', txnId);
      if (data) setTxnItems(prev => ({ ...prev, [txnId]: data }));
    }
  };

  const searchItems = async (q: string) => {
    setItemSearch(q);
    if (!q.trim() || !activeStore?.id) { setItemResults([]); return; }
    const { data } = await supabase
      .from('items')
      .select('id, name, sale_price, discount')
      .eq('store_id', activeStore.id)
      .ilike('name', `%${q}%`)
      .limit(10);
    if (data) setItemResults(data);
  };

  const handleSaveRate = async () => {
    if (!selectedItem || !id) return;
    setSavingRate(true);
    try {
      const { error } = await supabase
        .from('party_special_rates')
        .upsert({
          party_id: Number(id),
          item_id: selectedItem.id,
          price: Number(rateForm.price),
          discount: Number(rateForm.discount),
        }, { onConflict: 'party_id,item_id' });
      
      if (error) throw error;
      setShowRateModal(false);
      setSelectedItem(null);
      setItemSearch('');
      loadRates();
    } catch (e: any) {
      Alert.alert('Error', e.message);
    } finally {
      setSavingRate(false);
    }
  };

  const deleteRate = async (rateId: string) => {
    await supabase.from('party_special_rates').delete().eq('id', rateId);
    loadRates();
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.root} edges={['top']}>
        <View style={styles.headerBar}>
          <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
            <ArrowLeft size={22} color="#334155" />
          </TouchableOpacity>
        </View>
        <ActivityIndicator style={{ marginTop: 60 }} size="large" color="#1a7fe8" />
      </SafeAreaView>
    );
  }

  if (!party) {
    return (
      <SafeAreaView style={styles.root} edges={['top']}>
        <View style={styles.headerBar}>
          <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
            <ArrowLeft size={22} color="#334155" />
          </TouchableOpacity>
        </View>
        <Text style={styles.errorText}>Party not found</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      {/* Header */}
      <View style={styles.headerBar}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <ArrowLeft size={22} color="#334155" />
        </TouchableOpacity>
        <Text style={styles.headerTitle} numberOfLines={1}>{party.name}</Text>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        {/* Info Card */}
        <View style={styles.infoCard}>
          <View style={styles.infoTop}>
            <View style={styles.avatar}><User size={24} color="#1a7fe8" /></View>
            <View style={{ flex: 1 }}>
              <Text style={styles.infoName}>{party.name}</Text>
              <View style={[styles.badge, { backgroundColor: party.type === 'customer' ? '#eef3fb' : '#fef2f2' }]}>
                <Text style={[styles.badgeText, { color: party.type === 'customer' ? '#1a7fe8' : '#ef4444' }]}>
                  {party.type.toUpperCase()}
                </Text>
              </View>
            </View>
          </View>
          <View style={styles.contactRow}>
            <Phone size={16} color="#64748b" />
            <Text style={styles.contactText}>{party.phone || 'No phone'}</Text>
          </View>
          <View style={styles.contactRow}>
            <MapPin size={16} color="#64748b" />
            <Text style={styles.contactText}>{party.address || 'No address'}</Text>
          </View>
          {party.gstin && <Text style={styles.gstText}>GST: {party.gstin}</Text>}
        </View>

        {/* Stats */}
        <View style={styles.statsRow}>
          <View style={styles.statCard}>
            <Text style={styles.statLabel}>Total Sales</Text>
            <Text style={[styles.statVal, { color: '#16a34a' }]}>{formatCurrency(stats.totalSale)}</Text>
          </View>
          <View style={styles.statCard}>
            <Text style={styles.statLabel}>Total Purchases</Text>
            <Text style={[styles.statVal, { color: '#dc2626' }]}>{formatCurrency(stats.totalPurchase)}</Text>
          </View>
        </View>

        {/* Tabs */}
        <View style={styles.tabs}>
          <TouchableOpacity style={[styles.tabBtn, tab === 'ledger' && styles.tabBtnActive]} onPress={() => setTab('ledger')}>
            <Text style={[styles.tabBtnText, tab === 'ledger' && styles.tabBtnTextActive]}>Ledger</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.tabBtn, tab === 'rates' && styles.tabBtnActive]} onPress={() => setTab('rates')}>
            <Text style={[styles.tabBtnText, tab === 'rates' && styles.tabBtnTextActive]}>Special Rates</Text>
          </TouchableOpacity>
        </View>

        {/* Ledger Tab */}
        {tab === 'ledger' && (
          <View style={styles.tabContent}>
            {txns.length === 0 ? (
              <Text style={styles.emptyText}>No transactions found.</Text>
            ) : (
              txns.map(t => {
                const isExpanded = expandedTxn === t.id;
                const items = txnItems[t.id] || [];
                return (
                  <View key={t.id} style={styles.txnCard}>
                    <TouchableOpacity style={styles.txnHeader} onPress={() => toggleTxn(t.id)} activeOpacity={0.7}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.txnType}>
                          {t.type.toUpperCase()} • #{t.invoice_no}
                        </Text>
                        <Text style={styles.txnDate}>{formatDate(t.date)}</Text>
                      </View>
                      <View style={{ alignItems: 'flex-end', marginRight: 12 }}>
                        <Text style={[styles.txnAmt, { color: t.type === 'sale' ? '#16a34a' : '#dc2626' }]}>
                          {t.type === 'sale' ? '+' : '-'}{formatCurrency(t.total_amount)}
                        </Text>
                        <Text style={styles.txnStatus}>{t.status.toUpperCase()}</Text>
                      </View>
                      {isExpanded ? <ChevronUp size={20} color="#94a3b8" /> : <ChevronDown size={20} color="#94a3b8" />}
                    </TouchableOpacity>
                    
                    {isExpanded && (
                      <View style={styles.txnItems}>
                        {items.length === 0 ? <ActivityIndicator size="small" color="#1a7fe8" /> : (
                          items.map((i: any) => (
                            <View key={i.id} style={styles.itemRow}>
                              <Text style={styles.itemName} numberOfLines={1}>
                                {i.quantity}x {i.items?.name ?? i.item_name}
                              </Text>
                              <Text style={styles.itemAmt}>{formatCurrency(i.amount)}</Text>
                            </View>
                          ))
                        )}
                        <TouchableOpacity style={styles.viewFullBtn} onPress={() => router.push(`/transaction/${t.id}`)}>
                          <Text style={styles.viewFullText}>View Full Bill</Text>
                        </TouchableOpacity>
                      </View>
                    )}
                  </View>
                );
              })
            )}
          </View>
        )}

        {/* Rates Tab */}
        {tab === 'rates' && (
          <View style={styles.tabContent}>
            <TouchableOpacity style={styles.addRateBtn} onPress={() => setShowRateModal(true)}>
              <Plus size={16} color="#1a7fe8" />
              <Text style={styles.addRateText}>Add Custom Rate</Text>
            </TouchableOpacity>

            {rates.length === 0 ? (
              <Text style={styles.emptyText}>No special rates configured.</Text>
            ) : (
              rates.map(r => (
                <View key={r.id} style={styles.rateCard}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.rateItemName}>{r.items?.name}</Text>
                    <Text style={styles.rateDetails}>
                      Price: {formatCurrency(r.price)} | Discount: {r.discount}%
                    </Text>
                    <Text style={styles.rateDefault}>
                      Default: {formatCurrency(r.items?.sale_price)} ({r.items?.discount}%)
                    </Text>
                  </View>
                  <TouchableOpacity onPress={() => deleteRate(r.id)} style={{ padding: 8 }}>
                    <Trash2 size={20} color="#dc2626" />
                  </TouchableOpacity>
                </View>
              ))
            )}
          </View>
        )}
      </ScrollView>

      {/* Add Rate Modal */}
      <Modal visible={showRateModal} transparent animationType="slide">
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
          <View style={styles.modalBackdrop}>
            <View style={styles.rateSheet}>
              <Text style={styles.modalTitle}>Set Custom Rate</Text>
              
              {!selectedItem ? (
                <>
                  <View style={styles.searchBox}>
                    <Search size={16} color="#94a3b8" />
                    <TextInput
                      style={styles.searchInput}
                      placeholder="Search items..."
                      value={itemSearch}
                      onChangeText={searchItems}
                      autoFocus
                    />
                  </View>
                  <FlatList
                    data={itemResults}
                    keyExtractor={i => i.id}
                    style={{ maxHeight: 200, marginBottom: 16 }}
                    renderItem={({ item: i }) => (
                      <TouchableOpacity
                        style={styles.rateItemRes}
                        onPress={() => {
                          setSelectedItem(i);
                          setRateForm({ price: String(i.sale_price), discount: String(i.discount) });
                        }}
                      >
                        <Text style={styles.rateItemResName}>{i.name}</Text>
                        <Text style={styles.rateItemResPrice}>{formatCurrency(i.sale_price)}</Text>
                      </TouchableOpacity>
                    )}
                  />
                  <TouchableOpacity style={styles.cancelBtn} onPress={() => { setShowRateModal(false); setItemSearch(''); }}>
                    <Text style={styles.cancelBtnText}>Cancel</Text>
                  </TouchableOpacity>
                </>
              ) : (
                <>
                  <View style={styles.selectedRateItemBox}>
                    <Text style={styles.selectedRateItemName}>{selectedItem.name}</Text>
                    <TouchableOpacity onPress={() => setSelectedItem(null)}>
                      <Text style={{ color: '#1a7fe8', fontSize: 13, fontWeight: '600' }}>Change</Text>
                    </TouchableOpacity>
                  </View>

                  <View style={styles.rateFormRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.modalLabel}>Custom Price</Text>
                      <TextInput
                        style={styles.modalInput}
                        keyboardType="numeric"
                        value={rateForm.price}
                        onChangeText={v => setRateForm({ ...rateForm, price: v })}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.modalLabel}>Custom Discount %</Text>
                      <TextInput
                        style={styles.modalInput}
                        keyboardType="numeric"
                        value={rateForm.discount}
                        onChangeText={v => setRateForm({ ...rateForm, discount: v })}
                      />
                    </View>
                  </View>

                  <View style={styles.modalActions}>
                    <TouchableOpacity style={styles.cancelBtn} onPress={() => { setShowRateModal(false); setSelectedItem(null); }}>
                      <Text style={styles.cancelBtnText}>Cancel</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={styles.saveRateBtn} onPress={handleSaveRate} disabled={savingRate}>
                      {savingRate ? <ActivityIndicator size="small" color="#fff" /> : <Text style={styles.saveRateText}>Save Rate</Text>}
                    </TouchableOpacity>
                  </View>
                </>
              )}
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#f0f4f8' },
  headerBar: {
    flexDirection: 'row', alignItems: 'center', height: 56, backgroundColor: '#fff',
    borderBottomWidth: 1, borderBottomColor: '#e2e8f0', paddingHorizontal: 4,
  },
  backBtn: { padding: 12 },
  headerTitle: { fontSize: 17, fontWeight: '700', color: '#0f172a', marginLeft: 4, flex: 1 },
  errorText: { textAlign: 'center', marginTop: 40, color: '#dc2626', fontSize: 16 },
  content: { padding: 16, paddingBottom: 40 },
  infoCard: {
    backgroundColor: '#fff', borderRadius: 16, padding: 16, marginBottom: 16,
    shadowColor: '#000', shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05, shadowRadius: 5, elevation: 2,
  },
  infoTop: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 16 },
  avatar: { width: 48, height: 48, borderRadius: 14, backgroundColor: '#eef3fb', justifyContent: 'center', alignItems: 'center' },
  infoName: { fontSize: 18, fontWeight: '800', color: '#0f172a', marginBottom: 4 },
  badge: { alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  badgeText: { fontSize: 10, fontWeight: '800', letterSpacing: 0.5 },
  contactRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  contactText: { fontSize: 14, color: '#475569' },
  gstText: { fontSize: 13, color: '#64748b', fontWeight: '600', marginTop: 4 },
  statsRow: { flexDirection: 'row', gap: 12, marginBottom: 16 },
  statCard: {
    flex: 1, backgroundColor: '#fff', borderRadius: 16, padding: 16,
    shadowColor: '#000', shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05, shadowRadius: 5, elevation: 2,
  },
  statLabel: { fontSize: 12, color: '#64748b', fontWeight: '600', marginBottom: 6 },
  statVal: { fontSize: 18, fontWeight: '800' },
  tabs: {
    flexDirection: 'row', backgroundColor: '#fff', borderRadius: 24, padding: 4,
    marginBottom: 16, borderWidth: 1, borderColor: '#e2e8f0', gap: 4,
  },
  tabBtn: {
    flex: 1, height: 40, borderRadius: 20, justifyContent: 'center', alignItems: 'center',
  },
  tabBtnActive: { backgroundColor: '#1a7fe8' },
  tabBtnText: { fontSize: 13, fontWeight: '700', color: '#64748b' },
  tabBtnTextActive: { color: '#fff' },
  tabContent: { gap: 12 },
  emptyText: { textAlign: 'center', color: '#94a3b8', marginTop: 30, fontSize: 14 },
  txnCard: {
    backgroundColor: '#fff', borderRadius: 14, borderWidth: 1, borderColor: '#e2e8f0', overflow: 'hidden',
  },
  txnHeader: {
    flexDirection: 'row', alignItems: 'center', padding: 14, backgroundColor: '#fff',
  },
  txnType: { fontSize: 14, fontWeight: '700', color: '#0f172a', marginBottom: 2 },
  txnDate: { fontSize: 12, color: '#94a3b8' },
  txnAmt: { fontSize: 15, fontWeight: '800', marginBottom: 2 },
  txnStatus: { fontSize: 10, fontWeight: '700', color: '#64748b' },
  txnItems: { backgroundColor: '#f8fafc', padding: 14, borderTopWidth: 1, borderTopColor: '#e2e8f0' },
  itemRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 },
  itemName: { fontSize: 13, color: '#475569', flex: 1, marginRight: 12 },
  itemAmt: { fontSize: 13, fontWeight: '600', color: '#0f172a' },
  viewFullBtn: { marginTop: 12, alignSelf: 'flex-end' },
  viewFullText: { fontSize: 12, fontWeight: '700', color: '#1a7fe8' },
  addRateBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    backgroundColor: '#eef3fb', borderRadius: 12, height: 44, marginBottom: 12,
  },
  addRateText: { fontSize: 14, fontWeight: '700', color: '#1a7fe8' },
  rateCard: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', borderRadius: 14,
    padding: 16, borderWidth: 1, borderColor: '#e2e8f0', marginBottom: 10,
  },
  rateItemName: { fontSize: 15, fontWeight: '700', color: '#0f172a', marginBottom: 6 },
  rateDetails: { fontSize: 13, color: '#16a34a', fontWeight: '600', marginBottom: 2 },
  rateDefault: { fontSize: 12, color: '#94a3b8' },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'flex-end' },
  rateSheet: { backgroundColor: '#fff', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 24 },
  modalTitle: { fontSize: 18, fontWeight: '800', color: '#0f172a', marginBottom: 16 },
  searchBox: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: '#f0f4f8',
    borderRadius: 12, paddingHorizontal: 12, height: 44, gap: 8, marginBottom: 12,
  },
  searchInput: { flex: 1, fontSize: 14, color: '#0f172a' },
  rateItemRes: { paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#f1f5f9', flexDirection: 'row', justifyContent: 'space-between' },
  rateItemResName: { fontSize: 14, color: '#0f172a', fontWeight: '600' },
  rateItemResPrice: { fontSize: 14, color: '#64748b' },
  selectedRateItemBox: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    backgroundColor: '#eef3fb', padding: 12, borderRadius: 10, marginBottom: 16,
  },
  selectedRateItemName: { fontSize: 14, fontWeight: '700', color: '#1a7fe8' },
  rateFormRow: { flexDirection: 'row', gap: 12, marginBottom: 24 },
  modalLabel: { fontSize: 12, fontWeight: '600', color: '#64748b', marginBottom: 6 },
  modalInput: { backgroundColor: '#f8fafc', borderRadius: 10, borderWidth: 1, borderColor: '#e2e8f0', paddingHorizontal: 12, height: 44, fontSize: 14 },
  modalActions: { flexDirection: 'row', gap: 12 },
  cancelBtn: { flex: 1, height: 44, borderRadius: 12, backgroundColor: '#f1f5f9', justifyContent: 'center', alignItems: 'center' },
  cancelBtnText: { fontSize: 14, fontWeight: '600', color: '#475569' },
  saveRateBtn: { flex: 1, height: 44, borderRadius: 12, backgroundColor: '#1a7fe8', justifyContent: 'center', alignItems: 'center' },
  saveRateText: { fontSize: 14, fontWeight: '700', color: '#fff' },
});
