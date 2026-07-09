import 'react-native-url-polyfill/auto';
import { createClient } from '@supabase/supabase-js';
import * as SecureStore from 'expo-secure-store';

const supabaseUrl = 'https://qfxnpnhntjupqmrfztdg.supabase.co';
const supabaseAnonKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InFmeG5wbmhudGp1cHFtcmZ6dGRnIiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzk5NzUzNDMsImV4cCI6MjA5NTU1MTM0M30.zFoIqHmbxHZnOFsafhOvN4aeCebTOqGEqUnsrEZYhEA';

// SecureStore adapter for session persistence on mobile
const ExpoSecureStoreAdapter = {
  getItem: (key: string) => SecureStore.getItemAsync(key),
  setItem: (key: string, value: string) => SecureStore.setItemAsync(key, value),
  removeItem: (key: string) => SecureStore.deleteItemAsync(key),
};

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    storage: ExpoSecureStoreAdapter,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});

// ─── Types ────────────────────────────────────────────────────────────────────
export type UserRole = 'owner' | 'cashier' | 'viewer';

export interface Store {
  id: string;
  name: string;
  gstin: string | null;
  address: string | null;
  phone: string | null;
  plan: string;
  is_active: boolean;
  created_at: string;
}

export interface UserProfile {
  id: string;
  email: string;
  display_name: string;
  is_super_admin: boolean;
  stores: Array<{ store_id: string; store_name: string; role: UserRole }>;
}

export interface Item {
  id: string;
  store_id: string;
  name: string;
  hsn: string | null;
  category: string | null;
  unit: string | null;
  sale_price: number;
  purchase_price: number;
  current_stock: number;
  min_stock: number;
  tax_rate: number;
  created_at: string;
}

export interface Party {
  id: string;
  store_id: string;
  name: string;
  type: 'customer' | 'vendor';
  phone: string | null;
  gstin: string | null;
  address: string | null;
  opening_balance: number;
}

export interface Transaction {
  id: string;
  store_id: string;
  invoice_no: string;
  date: string;
  party_id: string | null;
  party_name?: string;
  total_amount: number;
  paid_amount: number;
  balance_due: number;
  type: 'sale' | 'purchase';
  payment_type: string;
  status: 'paid' | 'partial' | 'unpaid';
  description: string | null;
}

export interface TransactionItem {
  id: string;
  txn_id: string;
  item_id: string | null;
  item_name: string;
  quantity: number;
  unit: string | null;
  price: number;
  discount_pct: number;
  tax_pct: number;
  amount: number;
  batch_no: string | null;
  expiry_date: string | null;
}
