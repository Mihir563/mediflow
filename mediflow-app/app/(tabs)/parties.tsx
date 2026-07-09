import React, { useState, useEffect, useCallback } from 'react';
import {
  View, Text, StyleSheet, FlatList, TouchableOpacity,
  TextInput, ActivityIndicator, RefreshControl,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Search, Plus, MapPin, Phone, User, Users } from 'lucide-react-native';
import { supabase, Party } from '@/lib/supabase';
import { useAuth } from '@/lib/AuthContext';

type FilterType = 'all' | 'customer' | 'vendor';

function formatCurrency(n: number) {
  return `₹ ${Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`;
}

export default function PartiesScreen() {
  const router = useRouter();
  const { activeStore } = useAuth();

  const [parties, setParties] = useState<any[]>([]);
  const [filtered, setFiltered] = useState<any[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [filter, setFilter] = useState<FilterType>('all');

  const fetchParties = useCallback(async () => {
    if (!activeStore?.id) return;
    try {
      const { data, error } = await supabase
        .from('parties')
        .select(`
          *,
          transactions (
            id,
            type,
            total_amount
          )
        `)
        .eq('store_id', activeStore.id)
        .order('name');
      
      if (!error && data) {
        // Compute basic stats client side for now (txn count)
        const mapped = data.map((p: any) => ({
          ...p,
          txn_count: p.transactions?.length || 0,
        }));
        setParties(mapped);
        setFiltered(mapped);
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [activeStore?.id]);

  useEffect(() => { fetchParties(); }, [fetchParties]);

  useEffect(() => {
    let list = parties;
    if (filter !== 'all') {
      list = list.filter(p => p.type === filter);
    }
    if (search.trim()) {
      const q = search.toLowerCase();
      list = list.filter(p => 
        p.name?.toLowerCase().includes(q) || 
        p.phone?.includes(q) ||
        p.gstin?.toLowerCase().includes(q)
      );
    }
    setFiltered(list);
  }, [search, filter, parties]);

  const onRefresh = () => { setRefreshing(true); fetchParties(); };

  const renderParty = ({ item }: { item: any }) => (
    <TouchableOpacity
      style={styles.card}
      onPress={() => router.push(`/party/${item.id}` as any)}
      activeOpacity={0.8}
    >
      <View style={styles.cardTop}>
        <View style={styles.cardHeader}>
          <Text style={styles.name} numberOfLines={1}>{item.name}</Text>
          <View style={[styles.badge, { backgroundColor: item.type === 'customer' ? '#eef3fb' : '#fef2f2' }]}>
            <Text style={[styles.badgeText, { color: item.type === 'customer' ? '#1a7fe8' : '#ef4444' }]}>
              {item.type.toUpperCase()}
            </Text>
          </View>
        </View>
        <Text style={styles.openingBal}>Opening: {formatCurrency(item.opening_balance || 0)}</Text>
      </View>
      
      <View style={styles.cardBottom}>
        <View style={styles.contactRow}>
          {item.phone ? (
            <View style={styles.contactItem}>
              <Phone size={14} color="#64748b" />
              <Text style={styles.contactText}>{item.phone}</Text>
            </View>
          ) : null}
          {item.address ? (
            <View style={styles.contactItem}>
              <MapPin size={14} color="#64748b" />
              <Text style={styles.contactText} numberOfLines={1}>{item.address}</Text>
            </View>
          ) : null}
        </View>
        <Text style={styles.txnText}>{item.txn_count} transactions</Text>
      </View>
    </TouchableOpacity>
  );

  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Parties</Text>
      </View>

      <FlatList
        data={filtered}
        keyExtractor={item => item.id.toString()}
        renderItem={renderParty}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#1a7fe8" />}
        contentContainerStyle={styles.list}
        ListHeaderComponent={
          <View style={styles.topSection}>
            <View style={styles.searchBox}>
              <Search size={16} color="#94a3b8" />
              <TextInput
                style={styles.searchInput}
                placeholder="Search by name, phone or GSTIN..."
                placeholderTextColor="#94a3b8"
                value={search}
                onChangeText={setSearch}
              />
            </View>
            <View style={styles.filterRow}>
              {(['all', 'customer', 'vendor'] as FilterType[]).map(f => (
                <TouchableOpacity
                  key={f}
                  style={[styles.filterBtn, filter === f && styles.filterBtnActive]}
                  onPress={() => setFilter(f)}
                >
                  <Text style={[styles.filterBtnText, filter === f && styles.filterBtnTextActive]}>
                    {f.charAt(0).toUpperCase() + f.slice(1)}s
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
        }
        ListEmptyComponent={
          loading ? (
            <ActivityIndicator style={{ marginTop: 40 }} size="large" color="#1a7fe8" />
          ) : (
            <Text style={styles.emptyText}>No parties found.</Text>
          )
        }
      />

      <TouchableOpacity style={styles.fab} onPress={() => router.push('/new-party')} activeOpacity={0.85}>
        <View style={styles.fabInner}>
          <User size={18} color="#fff" />
          <Text style={styles.fabText}>Add Party</Text>
        </View>
      </TouchableOpacity>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#f0f4f8' },
  header: {
    paddingHorizontal: 16, paddingVertical: 12, backgroundColor: '#fff',
    borderBottomWidth: 1, borderBottomColor: '#e2e8f0',
  },
  headerTitle: { fontSize: 20, fontWeight: '800', color: '#0f172a' },
  list: { paddingBottom: 100 },
  topSection: { padding: 12 },
  searchBox: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff',
    borderRadius: 12, paddingHorizontal: 12, height: 44, gap: 8,
    shadowColor: '#000', shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05, shadowRadius: 4, elevation: 2,
    marginBottom: 10,
  },
  searchInput: { flex: 1, fontSize: 14, color: '#0f172a' },
  filterRow: { flexDirection: 'row', gap: 8 },
  filterBtn: {
    flex: 1, height: 36, borderRadius: 18, backgroundColor: '#fff',
    justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderColor: '#e2e8f0',
  },
  filterBtnActive: { backgroundColor: '#1a7fe8', borderColor: '#1a7fe8' },
  filterBtnText: { fontSize: 13, fontWeight: '600', color: '#64748b' },
  filterBtnTextActive: { color: '#fff' },
  card: {
    backgroundColor: '#fff', marginHorizontal: 12, marginBottom: 10,
    borderRadius: 14, padding: 16,
    shadowColor: '#000', shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05, shadowRadius: 5, elevation: 2,
  },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 12 },
  cardHeader: { flex: 1, marginRight: 12 },
  name: { fontSize: 16, fontWeight: '700', color: '#0f172a', marginBottom: 6 },
  badge: { alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  badgeText: { fontSize: 10, fontWeight: '800', letterSpacing: 0.5 },
  openingBal: { fontSize: 13, fontWeight: '600', color: '#475569' },
  cardBottom: { borderTopWidth: 1, borderTopColor: '#f1f5f9', paddingTop: 12 },
  contactRow: { flexDirection: 'row', gap: 16, marginBottom: 8 },
  contactItem: { flexDirection: 'row', alignItems: 'center', gap: 4, flex: 1 },
  contactText: { fontSize: 12, color: '#64748b', flex: 1 },
  txnText: { fontSize: 12, fontWeight: '600', color: '#1a7fe8' },
  emptyText: { textAlign: 'center', color: '#94a3b8', marginTop: 60, fontSize: 15 },
  fab: {
    position: 'absolute', bottom: 76, right: 24,
    backgroundColor: '#1a7fe8', borderRadius: 30, paddingHorizontal: 20, paddingVertical: 14,
    shadowColor: '#1a7fe8', shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.35, shadowRadius: 12, elevation: 10,
  },
  fabInner: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  fabText: { color: '#fff', fontWeight: '700', fontSize: 15 },
});
