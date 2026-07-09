// Entry point: redirect to login or main tabs based on auth state
import { useEffect } from 'react';
import { useRouter } from 'expo-router';
import { View, ActivityIndicator, StyleSheet } from 'react-native';
import { useAuth } from '@/lib/AuthContext';

export default function Index() {
  const router = useRouter();
  const { session, loading, profile, activeStore } = useAuth();

  useEffect(() => {
    if (loading) return;

    if (!session) {
      router.replace('/(auth)/login');
      return;
    }

    if (profile?.is_super_admin && !activeStore) {
      router.replace('/(auth)/select-store');
      return;
    }

    if (!activeStore && (profile?.stores?.length ?? 0) > 1) {
      router.replace('/(auth)/select-store');
      return;
    }

    router.replace('/(tabs)/home');
  }, [loading, session, profile, activeStore]);

  return (
    <View style={styles.container}>
      <ActivityIndicator size="large" color="#1a7fe8" />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#f0f4f8' },
});
