import React, { useState, useEffect, useCallback } from 'react';
import {
  View, Text, StyleSheet, FlatList, TouchableOpacity,
  TextInput, ActivityIndicator, RefreshControl, Modal,
  ScrollView, Platform, StatusBar,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useRouter } from 'expo-router';
import {
  Plus, FileText, BarChart2, Settings, ChevronRight,
  Search, SlidersHorizontal, Printer, Share2, MoreVertical, Bell,
} from 'lucide-react-native';
import { supabase, Transaction } from '@/lib/supabase';
import { useAuth } from '@/lib/AuthContext';

const QUICK_LINKS = [
  { id: 'add', icon: Plus, label: 'Add Txn', color: '#ef4444', bg: '#fef2f2' },
  { id: 'report', icon: BarChart2, label: 'Sale Report', color: '#1a7fe8', bg: '#eef3fb' },
  { id: 'settings', icon: Settings, label: 'Txn Settings', color: '#1a7fe8', bg: '#eef3fb' },
  { id: 'all', icon: ChevronRight, label: 'Show All', color: '#1a7fe8', bg: '#eef3fb' },
];

function statusColor(status: string) {
  if (status === 'paid') return '#16a34a';
  if (status === 'partial') return '#d97706';
  return '#dc2626';
}

function statusBg(status: string) {
  if (status === 'paid') return '#dcfce7';
  if (status === 'partial') return '#fef3c7';
  return '#fef9c3';
}

function typeLabel(type: string, status: string) {
  return `${type.toUpperCase()} : ${status.toUpperCase()}`;
}

function formatCurrency(n: number) {
  return `₹ ${Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`;
}

function formatDate(d: string) {
  const dt = new Date(d);
  return `${dt.getDate()} ${dt.toLocaleString('en', { month: 'short' })}, ${String(dt.getFullYear()).slice(2)}`;
}

export default function HomeScreen() {
  const router = useRouter();
  const { activeStore, profile, isSuperAdmin, signOut } = useAuth();

  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [filtered, setFiltered] = useState<Transaction[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [filterType, setFilterType] = useState<'all' | 'sale' | 'purchase'>('all');
  const [showFilter, setShowFilter] = useState(false);

  const fetchTransactions = useCallback(async () => {
    if (!activeStore?.id) return;
    try {
      const { data, error } = await supabase
        .from('transactions')
        .select(`*, parties(name)`)
        .eq('store_id', activeStore.id)
        .order('date', { ascending: false })
        .limit(100);

      if (!error && data) {
        const mapped = data.map((t: any) => ({
          ...t,
          party_name: t.parties?.name ?? t.party_name ?? 'Unknown',
        }));
        setTransactions(mapped);
        setFiltered(mapped);
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [activeStore?.id]);

  useEffect(() => { fetchTransactions(); }, [fetchTransactions]);

  useEffect(() => {
    let list = transactions;
    if (filterType !== 'all') list = list.filter(t => t.type === filterType);
    if (search.trim()) {
      const q = search.toLowerCase();
      list = list.filter(t =>
        t.party_name?.toLowerCase().includes(q) ||
        t.invoice_no?.toLowerCase().includes(q)
      );
    }
    setFiltered(list);
  }, [search, transactions, filterType]);

  const onRefresh = () => { setRefreshing(true); fetchTransactions(); };

  const renderTransaction = ({ item }: { item: Transaction }) => (
    <TouchableOpacity
      style={styles.txnCard}
      onPress={() => router.push(`/transaction/${item.id}`)}
      activeOpacity={0.85}
    >
      <View style={styles.txnTop}>
        <Text style={styles.txnParty} numberOfLines={1}>{(item.party_name ?? 'Unknown').toUpperCase()}</Text>
        <View style={styles.txnRight}>
          <Text style={styles.txnInvoice}>#{item.invoice_no}</Text>
          <Text style={styles.txnDate}>{formatDate(item.date)}</Text>
        </View>
      </View>

      <View style={[styles.statusBadge, { backgroundColor: statusBg(item.status) }]}>
        <Text style={[styles.statusText, { color: statusColor(item.status) }]}>
          {typeLabel(item.type, item.status)}
        </Text>
      </View>

      <View style={styles.txnBottom}>
        <View>
          <Text style={styles.txnAmtLabel}>Total</Text>
          <Text style={styles.txnAmt}>{formatCurrency(item.total_amount)}</Text>
        </View>
        {item.balance_due > 0 && (
          <View>
            <Text style={styles.txnAmtLabel}>Balance</Text>
            <Text style={[styles.txnAmt, { color: '#dc2626' }]}>{formatCurrency(item.balance_due)}</Text>
          </View>
        )}
        <View style={styles.txnActions}>
          <TouchableOpacity style={styles.actionBtn}><Printer size={16} color="#94a3b8" /></TouchableOpacity>
          <TouchableOpacity style={styles.actionBtn}><Share2 size={16} color="#94a3b8" /></TouchableOpacity>
          <TouchableOpacity style={styles.actionBtn}><MoreVertical size={16} color="#94a3b8" /></TouchableOpacity>
        </View>
      </View>
    </TouchableOpacity>
  );

  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity style={styles.avatarBtn}>
          <View style={styles.avatar}><Text style={styles.avatarText}>R</Text></View>
        </TouchableOpacity>
        <Text style={styles.storeName} numberOfLines={1}>
          {activeStore?.name ?? 'MediFlow'}
        </Text>
        <View style={styles.headerRight}>
          <TouchableOpacity style={styles.headerIcon}><Bell size={22} color="#334155" /></TouchableOpacity>
          <TouchableOpacity style={styles.headerIcon} onPress={() => router.push('/(tabs)/menu')}>
            <Settings size={22} color="#334155" />
          </TouchableOpacity>
        </View>
      </View>

      {/* Role Badge */}
      <View style={styles.roleBadge}>
        <Text style={styles.roleBadgeText}>
          You're now logged in as {isSuperAdmin ? 'Super Admin' : (profile?.display_name ?? 'User')}
        </Text>
      </View>

      <FlatList
        data={filtered}
        keyExtractor={item => item.id}
        renderItem={renderTransaction}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#1a7fe8" />}
        contentContainerStyle={styles.list}
        ListHeaderComponent={
          <>
            {/* Quick Links */}
            <View style={styles.quickCard}>
              <Text style={styles.quickTitle}>Quick Links</Text>
              <View style={styles.quickLinks}>
                {QUICK_LINKS.map(q => (
                  <TouchableOpacity
                    key={q.id}
                    style={styles.quickItem}
                    onPress={() => {
                      if (q.id === 'add') router.push('/new-sale');
                      if (q.id === 'report') router.push('/(tabs)/dashboard');
                    }}
                  >
                    <View style={[styles.quickIcon, { backgroundColor: q.bg }]}>
                      <q.icon size={24} color={q.color} />
                    </View>
                    <Text style={styles.quickLabel}>{q.label}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>

            {/* Search + Filter */}
            <View style={styles.searchRow}>
              <View style={styles.searchBox}>
                <Search size={16} color="#94a3b8" />
                <TextInput
                  style={styles.searchInput}
                  placeholder="Search for a transaction"
                  placeholderTextColor="#94a3b8"
                  value={search}
                  onChangeText={setSearch}
                />
              </View>
              <TouchableOpacity style={styles.filterBtn} onPress={() => setShowFilter(true)}>
                <SlidersHorizontal size={18} color="#1a7fe8" />
              </TouchableOpacity>
            </View>
          </>
        }
        ListEmptyComponent={
          loading ? (
            <ActivityIndicator style={{ marginTop: 40 }} size="large" color="#1a7fe8" />
          ) : (
            <Text style={styles.emptyText}>No transactions found.</Text>
          )
        }
      />

      {/* Floating Add Buttons */}
      <View style={styles.fabContainer}>
        <TouchableOpacity style={[styles.fab, { backgroundColor: '#16a34a' }]} onPress={() => router.push('/new-purchase')} activeOpacity={0.85}>
          <View style={styles.fabInner}>
            <FileText size={16} color="#fff" />
            <Text style={styles.fabText}>Add Purchase</Text>
          </View>
        </TouchableOpacity>
        <TouchableOpacity style={styles.fab} onPress={() => router.push('/new-sale')} activeOpacity={0.85}>
          <View style={styles.fabInner}>
            <FileText size={16} color="#fff" />
            <Text style={styles.fabText}>Add Sale</Text>
          </View>
        </TouchableOpacity>
      </View>

      {/* Filter Modal */}
      <Modal visible={showFilter} transparent animationType="slide" onRequestClose={() => setShowFilter(false)}>
        <TouchableOpacity style={styles.modalBackdrop} onPress={() => setShowFilter(false)} />
        <View style={styles.filterSheet}>
          <Text style={styles.filterTitle}>Filter Transactions</Text>
          {(['all', 'sale', 'purchase'] as const).map(f => (
            <TouchableOpacity
              key={f}
              style={[styles.filterOption, filterType === f && styles.filterOptionActive]}
              onPress={() => { setFilterType(f); setShowFilter(false); }}
            >
              <Text style={[styles.filterOptionText, filterType === f && styles.filterOptionTextActive]}>
                {f === 'all' ? 'All Transactions' : f === 'sale' ? 'Sales Only' : 'Purchases Only'}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#f0f4f8' },
  header: {
    flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16,
    paddingTop: 12, paddingBottom: 8, backgroundColor: '#fff',
    borderBottomWidth: 1, borderBottomColor: '#e2e8f0',
  },
  avatarBtn: { marginRight: 10 },
  avatar: {
    width: 36, height: 36, borderRadius: 18, backgroundColor: '#eef3fb',
    justifyContent: 'center', alignItems: 'center',
  },
  avatarText: { fontSize: 16, fontWeight: '800', color: '#1a7fe8' },
  storeName: { flex: 1, fontSize: 16, fontWeight: '700', color: '#0f172a' },
  headerRight: { flexDirection: 'row', gap: 8 },
  headerIcon: { padding: 4 },
  roleBadge: {
    backgroundColor: '#eef3fb', paddingVertical: 6, paddingHorizontal: 16,
    flexDirection: 'row', alignItems: 'center', gap: 6,
  },
  roleBadgeText: { color: '#0f172a', fontSize: 12, fontWeight: '600' },
  list: { paddingBottom: 100, gap: 0 },
  quickCard: {
    margin: 12, backgroundColor: '#fff', borderRadius: 16, padding: 14,
    shadowColor: '#000', shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05, shadowRadius: 6, elevation: 2,
  },
  quickTitle: { fontSize: 13, fontWeight: '700', color: '#0f172a', marginBottom: 12 },
  quickLinks: { flexDirection: 'row', justifyContent: 'space-between' },
  quickItem: { alignItems: 'center', gap: 6, flex: 1 },
  quickIcon: { width: 52, height: 52, borderRadius: 14, justifyContent: 'center', alignItems: 'center' },
  quickLabel: { fontSize: 11, color: '#334155', fontWeight: '600', textAlign: 'center' },
  searchRow: { flexDirection: 'row', paddingHorizontal: 12, marginBottom: 10, gap: 8, alignItems: 'center' },
  searchBox: {
    flex: 1, flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff',
    borderRadius: 12, paddingHorizontal: 12, height: 44, gap: 8,
    shadowColor: '#000', shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05, shadowRadius: 4, elevation: 2,
  },
  searchInput: { flex: 1, fontSize: 14, color: '#0f172a' },
  filterBtn: {
    width: 44, height: 44, backgroundColor: '#fff', borderRadius: 12,
    justifyContent: 'center', alignItems: 'center',
    shadowColor: '#000', shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05, shadowRadius: 4, elevation: 2,
  },
  txnCard: {
    backgroundColor: '#fff', marginHorizontal: 12, marginBottom: 10,
    borderRadius: 14, padding: 14,
    shadowColor: '#000', shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05, shadowRadius: 5, elevation: 2,
  },
  txnTop: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 },
  txnParty: { flex: 1, fontSize: 14, fontWeight: '700', color: '#0f172a', marginRight: 8 },
  txnRight: { alignItems: 'flex-end' },
  txnInvoice: { fontSize: 12, color: '#64748b', fontWeight: '600' },
  txnDate: { fontSize: 11, color: '#94a3b8', marginTop: 2 },
  statusBadge: { alignSelf: 'flex-start', borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3, marginBottom: 10 },
  statusText: { fontSize: 11, fontWeight: '700' },
  txnBottom: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  txnAmtLabel: { fontSize: 11, color: '#94a3b8', marginBottom: 2 },
  txnAmt: { fontSize: 15, fontWeight: '700', color: '#0f172a' },
  txnActions: { flexDirection: 'row', gap: 4 },
  actionBtn: { width: 32, height: 32, justifyContent: 'center', alignItems: 'center' },
  emptyText: { textAlign: 'center', color: '#94a3b8', marginTop: 60, fontSize: 15 },
  fabContainer: {
    position: 'absolute', bottom: 76, alignSelf: 'center',
    flexDirection: 'row', gap: 12,
  },
  fab: {
    backgroundColor: '#1a7fe8', borderRadius: 30, paddingHorizontal: 20, paddingVertical: 12,
    shadowColor: '#000', shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.25, shadowRadius: 10, elevation: 8,
  },
  fabInner: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  fabText: { color: '#fff', fontWeight: '700', fontSize: 13 },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.3)' },
  filterSheet: {
    backgroundColor: '#fff', borderTopLeftRadius: 24, borderTopRightRadius: 24,
    padding: 24, gap: 10,
  },
  filterTitle: { fontSize: 17, fontWeight: '800', color: '#0f172a', marginBottom: 8 },
  filterOption: {
    paddingVertical: 14, paddingHorizontal: 16, borderRadius: 12,
    backgroundColor: '#f8fafc', borderWidth: 1.5, borderColor: '#e2e8f0',
  },
  filterOptionActive: { backgroundColor: '#eef3fb', borderColor: '#1a7fe8' },
  filterOptionText: { fontSize: 14, fontWeight: '600', color: '#475569' },
  filterOptionTextActive: { color: '#1a7fe8' },
});
