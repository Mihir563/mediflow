import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { Session, User } from '@supabase/supabase-js';
import { supabase, UserProfile, Store, UserRole } from '@/lib/supabase';

interface AuthContextValue {
  session: Session | null;
  user: User | null;
  profile: UserProfile | null;
  loading: boolean;
  activeStore: Store | null;
  activeRole: UserRole | null;
  isSuperAdmin: boolean;
  isOwner: boolean;
  signIn: (email: string, password: string) => Promise<{ error: string | null }>;
  signOut: () => Promise<void>;
  setActiveStore: (store: Store, role: UserRole) => void;
  allStores: Store[]; // for super admin store list
  loadAllStores: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeStore, setActiveStoreState] = useState<Store | null>(null);
  const [activeRole, setActiveRole] = useState<UserRole | null>(null);
  const [allStores, setAllStores] = useState<Store[]>([]);

  const loadProfile = useCallback(async (u: User) => {
    const meta = u.user_metadata ?? {};
    const appMeta = u.app_metadata ?? {};
    const isSuperAdmin =
      meta.role === 'super_admin' ||
      appMeta.role === 'super_admin' ||
      u.email === 'winmihir@gmail.com';

    if (isSuperAdmin) {
      setProfile({
        id: u.id,
        email: u.email ?? '',
        display_name: meta.display_name ?? 'Super Admin',
        is_super_admin: true,
        stores: [],
      });
      return;
    }

    const { data, error } = await supabase
      .from('store_users')
      .select(`store_id, role, display_name, stores (id, name, gstin, address, phone, plan, is_active, created_at)`)
      .eq('user_id', u.id)
      .eq('is_active', true);

    if (error || !data?.length) {
      setProfile({ id: u.id, email: u.email ?? '', display_name: u.email ?? '', is_super_admin: false, stores: [] });
      return;
    }

    const storeList = data.map((row: any) => ({
      store_id: row.store_id,
      store_name: row.stores?.name ?? 'Unknown',
      role: row.role,
    }));

    setProfile({
      id: u.id,
      email: u.email ?? '',
      display_name: data[0]?.display_name ?? u.email ?? '',
      is_super_admin: false,
      stores: storeList,
    });

    // Auto-select single store
    if (storeList.length === 1 && data[0]?.stores) {
      const storeData = data[0].stores as unknown as Store;
      setActiveStoreState(storeData);
      setActiveRole(storeList[0].role);
    }
  }, []);

  const loadAllStores = useCallback(async () => {
    const { data, error } = await supabase
      .from('stores')
      .select('*')
      .eq('is_active', true)
      .order('name');
    if (!error && data) setAllStores(data as Store[]);
  }, []);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      setUser(session?.user ?? null);
      if (session?.user) {
        loadProfile(session.user).finally(() => setLoading(false));
      } else {
        setLoading(false);
      }
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session);
      setUser(session?.user ?? null);
      if (session?.user) {
        loadProfile(session.user);
      } else {
        setProfile(null);
        setActiveStoreState(null);
        setActiveRole(null);
      }
    });
    return () => listener.subscription.unsubscribe();
  }, [loadProfile]);

  const signIn = useCallback(async (email: string, password: string) => {
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) return { error: error.message };
    return { error: null };
  }, []);

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
    setProfile(null);
    setActiveStoreState(null);
    setActiveRole(null);
  }, []);

  const setActiveStore = useCallback((store: Store, role: UserRole) => {
    setActiveStoreState(store);
    setActiveRole(role);
  }, []);

  const isSuperAdmin = profile?.is_super_admin ?? false;
  const isOwner = activeRole === 'owner';

  return (
    <AuthContext.Provider value={{
      session, user, profile, loading,
      activeStore, activeRole, isSuperAdmin, isOwner,
      signIn, signOut, setActiveStore,
      allStores, loadAllStores,
    }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be inside AuthProvider');
  return ctx;
}
