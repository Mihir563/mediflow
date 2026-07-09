import React, { useState, useEffect, useCallback } from 'react';
import {
  View, Text, StyleSheet, ScrollView,
  TouchableOpacity, ActivityIndicator, RefreshControl,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BarChart2, TrendingUp, TrendingDown, Package, AlertTriangle, Users } from 'lucide-react-native';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/AuthContext';

function formatCurrency(n: number) {
  return `₹ ${Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`;
}

interface DashStats {
  todaySales: number;
  todayPurchases: number;
  totalItems: number;
  lowStockItems: number;
  totalParties: number;
  unpaidBalance: number;
}

export default function DashboardScreen() {
  const { activeStore } = useAuth();
  const [stats, setStats] = useState<DashStats>({
    todaySales: 0, todayPurchases: 0, totalItems: 0,
    lowStockItems: 0, totalParties: 0, unpaidBalance: 0,
  });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [recentTxns, setRecentTxns] = useState<any[]>([]);

  const fetchStats = useCallback(async () => {
    if (!activeStore?.id) return;
    const today = new Date().toISOString().slice(0, 10);
    const storeId = activeStore.id;

    const [salesRes, purchRes, itemsRes, partiesRes, unpaidRes] = await Promise.all([
      supabase.from('transactions').select('total_amount').eq('store_id', storeId).eq('type', 'sale').eq('date', today),
      supabase.from('transactions').select('total_amount').eq('store_id', storeId).eq('type', 'purchase').eq('date', today),
      supabase.from('items').select('id, current_stock, min_stock').eq('store_id', storeId),
      supabase.from('parties').select('id', { count: 'exact', head: true }).eq('store_id', storeId),
      supabase.from('transactions').select('balance_due').eq('store_id', storeId).neq('status', 'paid'),
    ]);

    const todaySales = (salesRes.data ?? []).reduce((s: number, t: any) => s + Number(t.total_amount), 0);
    const todayPurchases = (purchRes.data ?? []).reduce((s: number, t: any) => s + Number(t.total_amount), 0);
    const items = (itemsRes.data ?? []) as any[];
    const lowStockItems = items.filter(i => Number(i.current_stock) <= Number(i.min_stock || 0)).length;
    const unpaidBalance = (unpaidRes.data ?? []).reduce((s: number, t: any) => s + Number(t.balance_due), 0);

    setStats({
      todaySales, todayPurchases,
      totalItems: items.length,
      lowStockItems,
      totalParties: partiesRes.count ?? 0,
      unpaidBalance,
    });

    // Recent 5 transactions
    const { data: recent } = await supabase
      .from('transactions')
      .select('*, parties(name)')
      .eq('store_id', storeId)
      .order('date', { ascending: false })
      .limit(5);
    setRecentTxns((recent ?? []).map((t: any) => ({ ...t, party_name: t.parties?.name ?? 'Unknown' })));

    setLoading(false);
    setRefreshing(false);
  }, [activeStore?.id]);

  useEffect(() => { fetchStats(); }, [fetchStats]);
  const onRefresh = () => { setRefreshing(true); fetchStats(); };

  if (loading) {
    return (
      <SafeAreaView style={styles.root} edges={['top']}>
        <View style={styles.header}><Text style={styles.headerTitle}>Dashboard</Text></View>
        <ActivityIndicator style={{ marginTop: 60 }} size="large" color="#1a7fe8" />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      <View style={styles.header}><Text style={styles.headerTitle}>Dashboard</Text></View>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#1a7fe8" />}
      >
        {/* Today's stats */}
        <Text style={styles.sectionLabel}>Today's Activity</Text>
        <View style={styles.statsGrid}>
          <View style={[styles.statCard, { backgroundColor: '#dcfce7' }]}>
            <TrendingUp size={24} color="#16a34a" />
            <Text style={styles.statVal}>{formatCurrency(stats.todaySales)}</Text>
            <Text style={styles.statLabel}>Sales</Text>
          </View>
          <View style={[styles.statCard, { backgroundColor: '#fef3c7' }]}>
            <TrendingDown size={24} color="#d97706" />
            <Text style={styles.statVal}>{formatCurrency(stats.todayPurchases)}</Text>
            <Text style={styles.statLabel}>Purchases</Text>
          </View>
        </View>

        {/* Summary stats */}
        <Text style={styles.sectionLabel}>Overview</Text>
        <View style={styles.statsGrid}>
          <View style={[styles.statCard, { backgroundColor: '#eef3fb' }]}>
            <Package size={24} color="#1a7fe8" />
            <Text style={styles.statVal}>{stats.totalItems}</Text>
            <Text style={styles.statLabel}>Total Items</Text>
          </View>
          <View style={[styles.statCard, { backgroundColor: stats.lowStockItems > 0 ? '#fef2f2' : '#f0f4f8' }]}>
            <AlertTriangle size={24} color={stats.lowStockItems > 0 ? '#dc2626' : '#94a3b8'} />
            <Text style={[styles.statVal, { color: stats.lowStockItems > 0 ? '#dc2626' : '#0f172a' }]}>
              {stats.lowStockItems}
            </Text>
            <Text style={styles.statLabel}>Low Stock</Text>
          </View>
          <View style={[styles.statCard, { backgroundColor: '#eef3fb' }]}>
            <Users size={24} color="#1a7fe8" />
            <Text style={styles.statVal}>{stats.totalParties}</Text>
            <Text style={styles.statLabel}>Parties</Text>
          </View>
          <View style={[styles.statCard, { backgroundColor: '#fef2f2' }]}>
            <BarChart2 size={24} color="#dc2626" />
            <Text style={[styles.statVal, { color: '#dc2626' }]}>{formatCurrency(stats.unpaidBalance)}</Text>
            <Text style={styles.statLabel}>Unpaid Balance</Text>
          </View>
        </View>

        {/* Recent Transactions */}
        <Text style={styles.sectionLabel}>Recent Transactions</Text>
        {recentTxns.map(t => (
          <View key={t.id} style={styles.txnCard}>
            <View style={styles.txnLeft}>
              <Text style={styles.txnParty} numberOfLines={1}>{(t.party_name ?? 'Unknown').toUpperCase()}</Text>
              <Text style={styles.txnMeta}>{t.type.toUpperCase()} · #{t.invoice_no}</Text>
            </View>
            <View style={styles.txnRight}>
              <Text style={[styles.txnAmt, { color: t.type === 'sale' ? '#16a34a' : '#dc2626' }]}>
                {formatCurrency(t.total_amount)}
              </Text>
              <Text style={styles.txnDate}>{new Date(t.date).toLocaleDateString('en-IN')}</Text>
            </View>
          </View>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#f0f4f8' },
  header: {
    backgroundColor: '#fff', paddingHorizontal: 16, paddingVertical: 14,
    borderBottomWidth: 1, borderBottomColor: '#e2e8f0',
  },
  headerTitle: { fontSize: 20, fontWeight: '800', color: '#0f172a' },
  content: { padding: 16, gap: 0, paddingBottom: 40 },
  sectionLabel: { fontSize: 13, fontWeight: '700', color: '#64748b', textTransform: 'uppercase', letterSpacing: 0.5, marginTop: 16, marginBottom: 10 },
  statsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginBottom: 4 },
  statCard: {
    flex: 1, minWidth: '40%', borderRadius: 16, padding: 16, alignItems: 'flex-start', gap: 8,
    shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.05, shadowRadius: 4, elevation: 2,
  },
  statVal: { fontSize: 18, fontWeight: '800', color: '#0f172a' },
  statLabel: { fontSize: 12, color: '#64748b', fontWeight: '500' },
  txnCard: {
    backgroundColor: '#fff', borderRadius: 12, padding: 14, marginBottom: 8,
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.04, shadowRadius: 4, elevation: 2,
  },
  txnLeft: { flex: 1, marginRight: 8 },
  txnParty: { fontSize: 13, fontWeight: '700', color: '#0f172a', marginBottom: 3 },
  txnMeta: { fontSize: 11, color: '#94a3b8' },
  txnRight: { alignItems: 'flex-end' },
  txnAmt: { fontSize: 14, fontWeight: '800' },
  txnDate: { fontSize: 11, color: '#94a3b8', marginTop: 2 },
});
