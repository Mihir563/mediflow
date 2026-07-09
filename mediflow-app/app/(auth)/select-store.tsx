import React, { useEffect, useState } from 'react';
import {
  View, Text, TouchableOpacity, StyleSheet,
  ActivityIndicator, FlatList,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useAuth } from '@/lib/AuthContext';
import { supabase, Store } from '@/lib/supabase';

export default function SelectStoreScreen() {
  const router = useRouter();
  const { profile, setActiveStore, isSuperAdmin, loadAllStores, allStores } = useAuth();
  const [loading, setLoading] = useState(true);
  const [stores, setStores] = useState<Store[]>([]);

  useEffect(() => {
    loadStores();
  }, []);

  const loadStores = async () => {
    setLoading(true);
    try {
      if (isSuperAdmin) {
        await loadAllStores();
        const { data } = await supabase.from('stores').select('*').eq('is_active', true).order('name');
        setStores((data as Store[]) ?? []);
      } else {
        // Regular user: show their assigned stores
        const storeIds = profile?.stores.map(s => s.store_id) ?? [];
        if (storeIds.length > 0) {
          const { data } = await supabase.from('stores').select('*').in('id', storeIds).order('name');
          setStores((data as Store[]) ?? []);
        }
      }
    } finally {
      setLoading(false);
    }
  };

  const handleSelectStore = (store: Store) => {
    const roleEntry = profile?.stores.find(s => s.store_id === store.id);
    const role = roleEntry?.role ?? 'viewer';
    setActiveStore(store, isSuperAdmin ? 'owner' : role);
    router.replace('/(tabs)/home');
  };

  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      <View style={styles.header}>
        <Text style={styles.title}>Select Store</Text>
        <Text style={styles.sub}>
          {isSuperAdmin ? 'Super Admin — Choose any store to manage' : 'Choose your workspace'}
        </Text>
      </View>

      {loading ? (
        <ActivityIndicator style={{ marginTop: 60 }} size="large" color="#1a7fe8" />
      ) : (
        <FlatList
          data={stores}
          keyExtractor={item => item.id}
          contentContainerStyle={styles.list}
          renderItem={({ item }) => (
            <TouchableOpacity style={styles.storeCard} onPress={() => handleSelectStore(item)} activeOpacity={0.8}>
              <View style={styles.storeIcon}>
                <Text style={styles.storeIconText}>{item.name.charAt(0).toUpperCase()}</Text>
              </View>
              <View style={styles.storeInfo}>
                <Text style={styles.storeName}>{item.name}</Text>
                {item.gstin ? <Text style={styles.storeSub}>GSTIN: {item.gstin}</Text> : null}
                <Text style={styles.storeSub}>{item.phone ?? ''}</Text>
              </View>
              <View style={styles.chevron}>
                <Text style={styles.chevronText}>›</Text>
              </View>
            </TouchableOpacity>
          )}
          ListEmptyComponent={
            <Text style={styles.empty}>No stores found for your account.</Text>
          }
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#f0f4f8' },
  header: { backgroundColor: '#1a7fe8', padding: 32, paddingTop: 60, paddingBottom: 28 },
  title: { fontSize: 26, fontWeight: '800', color: '#fff' },
  sub: { fontSize: 13, color: 'rgba(255,255,255,0.8)', marginTop: 4 },
  list: { padding: 16, gap: 12 },
  storeCard: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff',
    borderRadius: 16, padding: 16, gap: 14,
    shadowColor: '#000', shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06, shadowRadius: 8, elevation: 3,
  },
  storeIcon: {
    width: 48, height: 48, borderRadius: 14, backgroundColor: '#eef3fb',
    justifyContent: 'center', alignItems: 'center',
  },
  storeIconText: { fontSize: 22, fontWeight: '800', color: '#1a7fe8' },
  storeInfo: { flex: 1 },
  storeName: { fontSize: 15, fontWeight: '700', color: '#0f172a' },
  storeSub: { fontSize: 12, color: '#64748b', marginTop: 2 },
  chevron: { padding: 4 },
  chevronText: { fontSize: 24, color: '#94a3b8' },
  empty: { textAlign: 'center', color: '#94a3b8', marginTop: 60, fontSize: 15 },
});
