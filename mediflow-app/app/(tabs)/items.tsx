import React, { useState, useEffect, useCallback } from 'react';
import {
  View, Text, StyleSheet, FlatList, TouchableOpacity,
  TextInput, ActivityIndicator, RefreshControl, Modal,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import {
  Search, SlidersHorizontal, Share2, Package,
  MoreVertical, Plus, Settings, Bell,
} from 'lucide-react-native';
import { supabase, Item } from '@/lib/supabase';
import { useAuth } from '@/lib/AuthContext';

const QUICK_LINKS = [
  { id: 'store', icon: Package, label: 'Online Store', color: '#1a7fe8', bg: '#eef3fb' },
  { id: 'summary', icon: Package, label: 'Stock Summary', color: '#1a7fe8', bg: '#eef3fb' },
  { id: 'settings', icon: Settings, label: 'Item Settings', color: '#1a7fe8', bg: '#eef3fb' },
  { id: 'all', icon: MoreVertical, label: 'Show All', color: '#1a7fe8', bg: '#eef3fb' },
];

function formatCurrency(n: number) {
  return `₹ ${Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`;
}

export default function ItemsScreen() {
  const router = useRouter();
  const { activeStore } = useAuth();

  const [items, setItems] = useState<Item[]>([]);
  const [filtered, setFiltered] = useState<Item[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [filterCategory, setFilterCategory] = useState('all');
  const [showFilter, setShowFilter] = useState(false);
  const [categories, setCategories] = useState<string[]>([]);

  const fetchItems = useCallback(async () => {
    if (!activeStore?.id) return;
    try {
      const { data, error } = await supabase
        .from('items')
        .select('*')
        .eq('store_id', activeStore.id)
        .order('name');

      if (!error && data) {
        setItems(data as Item[]);
        setFiltered(data as Item[]);
        const cats = Array.from(new Set((data as Item[]).map(i => i.category).filter(Boolean))) as string[];
        setCategories(cats);
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [activeStore?.id]);

  useEffect(() => { fetchItems(); }, [fetchItems]);

  useEffect(() => {
    let list = items;
    if (filterCategory !== 'all') list = list.filter(i => i.category === filterCategory);
    if (search.trim()) {
      const q = search.toLowerCase();
      list = list.filter(i => i.name.toLowerCase().includes(q) || (i.hsn ?? '').toLowerCase().includes(q));
    }
    setFiltered(list);
  }, [search, items, filterCategory]);

  const onRefresh = () => { setRefreshing(true); fetchItems(); };

  const stockColor = (item: Item) => {
    if (item.current_stock <= 0) return '#dc2626';
    if (item.current_stock <= item.min_stock) return '#d97706';
    return '#16a34a';
  };

  const renderItem = ({ item }: { item: Item }) => (
    <TouchableOpacity
      style={styles.itemCard}
      onPress={() => router.push(`/item/${item.id}`)}
      activeOpacity={0.85}
    >
      <View style={styles.itemTop}>
        <Text style={styles.itemName}>{item.name}</Text>
        <TouchableOpacity style={styles.shareBtn}>
          <Share2 size={16} color="#94a3b8" />
        </TouchableOpacity>
      </View>
      <View style={styles.itemRow}>
        <View style={styles.itemStat}>
          <Text style={styles.itemStatLabel}>Sale Price</Text>
          <Text style={styles.itemStatVal}>{formatCurrency(item.sale_price)}</Text>
        </View>
        <View style={styles.itemStat}>
          <Text style={styles.itemStatLabel}>Purchase Price</Text>
          <Text style={styles.itemStatVal}>{formatCurrency(item.purchase_price)}</Text>
        </View>
        <View style={styles.itemStat}>
          <Text style={styles.itemStatLabel}>In Stock</Text>
          <Text style={[styles.itemStatVal, { color: stockColor(item) }]}>
            {Number(item.current_stock).toFixed(1)}
          </Text>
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
        <Text style={styles.storeName} numberOfLines={1}>{activeStore?.name ?? 'MediFlow'}</Text>
        <TouchableOpacity style={styles.headerIcon}><Bell size={22} color="#334155" /></TouchableOpacity>
        <TouchableOpacity style={styles.headerIcon}><Settings size={22} color="#334155" /></TouchableOpacity>
      </View>

      <FlatList
        data={filtered}
        keyExtractor={item => item.id}
        renderItem={renderItem}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#1a7fe8" />}
        contentContainerStyle={styles.list}
        ListHeaderComponent={
          <>
            {/* Quick Links */}
            <View style={styles.quickCard}>
              <Text style={styles.quickTitle}>Quick Links</Text>
              <View style={styles.quickLinks}>
                {QUICK_LINKS.map(q => (
                  <TouchableOpacity key={q.id} style={styles.quickItem}>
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
                  placeholder="Search for an item or code"
                  placeholderTextColor="#94a3b8"
                  value={search}
                  onChangeText={setSearch}
                />
              </View>
              <TouchableOpacity style={styles.filterBtn} onPress={() => setShowFilter(true)}>
                <SlidersHorizontal size={18} color="#1a7fe8" />
              </TouchableOpacity>
              <TouchableOpacity style={styles.filterBtn}>
                <MoreVertical size={18} color="#334155" />
              </TouchableOpacity>
            </View>
          </>
        }
        ListEmptyComponent={
          loading ? (
            <ActivityIndicator style={{ marginTop: 40 }} size="large" color="#1a7fe8" />
          ) : (
            <Text style={styles.emptyText}>No items found.</Text>
          )
        }
      />

      {/* Floating Add Item button */}
      <TouchableOpacity
        style={styles.fab}
        onPress={() => router.push('/new-item' as any)}
        activeOpacity={0.85}
      >
        <View style={styles.fabInner}>
          <Package size={18} color="#fff" />
          <Text style={styles.fabText}>Add New Item</Text>
        </View>
      </TouchableOpacity>

      {/* Filter Modal */}
      <Modal visible={showFilter} transparent animationType="slide" onRequestClose={() => setShowFilter(false)}>
        <TouchableOpacity style={styles.modalBackdrop} onPress={() => setShowFilter(false)} />
        <View style={styles.filterSheet}>
          <Text style={styles.filterTitle}>Filter by Category</Text>
          {['all', ...categories].map(cat => (
            <TouchableOpacity
              key={cat}
              style={[styles.filterOption, filterCategory === cat && styles.filterOptionActive]}
              onPress={() => { setFilterCategory(cat); setShowFilter(false); }}
            >
              <Text style={[styles.filterOptionText, filterCategory === cat && styles.filterOptionTextActive]}>
                {cat === 'all' ? 'All Categories' : cat}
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
    borderBottomWidth: 1, borderBottomColor: '#e2e8f0', gap: 8,
  },
  avatarBtn: {},
  avatar: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#eef3fb', justifyContent: 'center', alignItems: 'center' },
  avatarText: { fontSize: 16, fontWeight: '800', color: '#1a7fe8' },
  storeName: { flex: 1, fontSize: 16, fontWeight: '700', color: '#0f172a' },
  headerIcon: { padding: 4 },
  list: { paddingBottom: 100, gap: 0 },
  quickCard: {
    margin: 12, backgroundColor: '#fff', borderRadius: 16, padding: 14,
    shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.05, shadowRadius: 6, elevation: 2,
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
    shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.05, shadowRadius: 4, elevation: 2,
  },
  searchInput: { flex: 1, fontSize: 14, color: '#0f172a' },
  filterBtn: {
    width: 44, height: 44, backgroundColor: '#fff', borderRadius: 12, justifyContent: 'center', alignItems: 'center',
    shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.05, shadowRadius: 4, elevation: 2,
  },
  itemCard: {
    backgroundColor: '#fff', marginHorizontal: 12, marginBottom: 8, borderRadius: 14, padding: 14,
    shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.05, shadowRadius: 5, elevation: 2,
  },
  itemTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
  itemName: { flex: 1, fontSize: 14, fontWeight: '700', color: '#0f172a', marginRight: 8 },
  shareBtn: { padding: 4 },
  itemRow: { flexDirection: 'row', gap: 0 },
  itemStat: { flex: 1 },
  itemStatLabel: { fontSize: 11, color: '#94a3b8', marginBottom: 2 },
  itemStatVal: { fontSize: 14, fontWeight: '700', color: '#0f172a' },
  emptyText: { textAlign: 'center', color: '#94a3b8', marginTop: 60, fontSize: 15 },
  fab: {
    position: 'absolute', bottom: 76, alignSelf: 'center',
    backgroundColor: '#ef4444', borderRadius: 30, paddingHorizontal: 24, paddingVertical: 14,
    shadowColor: '#ef4444', shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.35, shadowRadius: 12, elevation: 10,
  },
  fabInner: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  fabText: { color: '#fff', fontWeight: '700', fontSize: 15 },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.3)' },
  filterSheet: { backgroundColor: '#fff', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 24, gap: 10 },
  filterTitle: { fontSize: 17, fontWeight: '800', color: '#0f172a', marginBottom: 8 },
  filterOption: { paddingVertical: 14, paddingHorizontal: 16, borderRadius: 12, backgroundColor: '#f8fafc', borderWidth: 1.5, borderColor: '#e2e8f0' },
  filterOptionActive: { backgroundColor: '#eef3fb', borderColor: '#1a7fe8' },
  filterOptionText: { fontSize: 14, fontWeight: '600', color: '#475569' },
  filterOptionTextActive: { color: '#1a7fe8' },
});
