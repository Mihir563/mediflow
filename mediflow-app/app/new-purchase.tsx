import React, { useState, useEffect, useCallback } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  TextInput, Alert, ActivityIndicator, FlatList, Modal,
  KeyboardAvoidingView, Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { X, Search, Plus, Trash2, ChevronDown } from 'lucide-react-native';
import { supabase, Item, Party } from '@/lib/supabase';
import { useAuth } from '@/lib/AuthContext';

interface CartItem {
  item: Item;
  quantity: number;
  price: number;
  discount_pct: number;
  tax_pct: number;
  batch_no: string;
  expiry_date: string;
}

function formatCurrency(n: number) {
  return `₹ ${Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`;
}

export default function NewPurchaseScreen() {
  const router = useRouter();
  const { activeStore } = useAuth();

  const [partySearch, setPartySearch] = useState('');
  const [parties, setParties] = useState<Party[]>([]);
  const [selectedParty, setSelectedParty] = useState<Party | null>(null);
  const [showPartyPicker, setShowPartyPicker] = useState(false);

  const [itemSearch, setItemSearch] = useState('');
  const [items, setItems] = useState<Item[]>([]);
  const [showItemPicker, setShowItemPicker] = useState(false);
  const [cart, setCart] = useState<CartItem[]>([]);

  const [paymentType, setPaymentType] = useState<'cash' | 'credit' | 'upi'>('cash');
  const [saving, setSaving] = useState(false);
  const [invoiceNo, setInvoiceNo] = useState('');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));

  useEffect(() => {
    // Generate the bill number from the highest existing number (not the row
    // count — count collides after any delete and across devices, creating
    // duplicate bill numbers).
    const gen = async () => {
      if (!activeStore?.id) return;
      const { data: last } = await supabase
        .from('transactions')
        .select('invoice_no')
        .eq('store_id', activeStore.id)
        .eq('type', 'purchase')
        .order('invoice_no', { ascending: false })
        .limit(1)
        .maybeSingle();
      const lastNum = last?.invoice_no ? parseInt(String(last.invoice_no).replace(/\D/g, ''), 10) : 0;
      setInvoiceNo(String((Number.isFinite(lastNum) ? lastNum : 0) + 1).padStart(6, '0'));
    };
    gen();
  }, [activeStore?.id]);

  const searchParties = useCallback(async (q: string) => {
    if (!activeStore?.id || !q.trim()) { setParties([]); return; }
    const { data } = await supabase
      .from('parties')
      .select('*')
      .eq('store_id', activeStore.id)
      .eq('type', 'vendor')
      .ilike('name', `%${q}%`)
      .limit(15);
    setParties((data as Party[]) ?? []);
  }, [activeStore?.id]);

  const searchItems = useCallback(async (q: string) => {
    if (!activeStore?.id) return;
    const query = supabase.from('items').select('*').eq('store_id', activeStore.id).limit(30);
    if (q.trim()) query.ilike('name', `%${q}%`);
    const { data } = await query.order('name');
    setItems((data as Item[]) ?? []);
  }, [activeStore?.id]);

  useEffect(() => { searchParties(partySearch); }, [partySearch, searchParties]);
  useEffect(() => { searchItems(itemSearch); }, [itemSearch, searchItems]);

  const addToCart = (item: Item) => {
    const exists = cart.find(c => c.item.id === item.id);
    if (exists) {
      setCart(prev => prev.map(c => c.item.id === item.id ? { ...c, quantity: c.quantity + 1 } : c));
    } else {
      setCart(prev => [...prev, {
        item, quantity: 1, price: item.purchase_price, discount_pct: 0,
        tax_pct: Number(item.tax_rate ?? 0), batch_no: '', expiry_date: '',
      }]);
    }
    setShowItemPicker(false);
    setItemSearch('');
  };

  const updateCart = (idx: number, field: keyof CartItem, value: any) => {
    setCart(prev => prev.map((c, i) => i === idx ? { ...c, [field]: value } : c));
  };
  const removeFromCart = (idx: number) => setCart(prev => prev.filter((_, i) => i !== idx));

  const calcItemAmount = (c: CartItem) => {
    const sub = c.price * c.quantity;
    const afterDisc = sub * (1 - c.discount_pct / 100);
    return afterDisc * (1 + c.tax_pct / 100);
  };

  const totalAmount = cart.reduce((s, c) => s + calcItemAmount(c), 0);
  const roundOff = Math.round(totalAmount) - totalAmount;
  const grandTotal = totalAmount + roundOff;

  const handleSave = async () => {
    if (!activeStore?.id) return;
    if (cart.length === 0) { Alert.alert('Error', 'Add at least one item.'); return; }
    setSaving(true);
    try {
      const paidAmount = paymentType === 'credit' ? 0 : grandTotal;
      const status = paymentType === 'credit' ? 'unpaid' : 'paid';

      // Insert the transaction, retrying with a bumped bill number if the
      // unique (store_id, invoice_no, type) constraint rejects a collision
      // (e.g. another device just used the same number).
      let attemptNo = invoiceNo;
      let txn: { id: string } | null = null;
      for (let tries = 0; tries < 5; tries++) {
        const { data, error } = await supabase
          .from('transactions')
          .insert({
            store_id: activeStore.id,
            invoice_no: attemptNo,
            date,
            party_id: selectedParty?.id ?? null,
            total_amount: grandTotal,
            paid_amount: paidAmount,
            balance_due: grandTotal - paidAmount,
            type: 'purchase',
            payment_type: paymentType,
            status,
          })
          .select('id')
          .single();
        if (!error) { txn = data; break; }
        if (error.code === '23505') {
          const n = parseInt(attemptNo.replace(/\D/g, ''), 10) || 0;
          attemptNo = String(n + 1).padStart(6, '0');
          continue;
        }
        throw error;
      }
      if (!txn) throw new Error('Could not assign a unique bill number. Please try again.');
      if (attemptNo !== invoiceNo) setInvoiceNo(attemptNo);

      const lineItems = cart.map(c => ({
        txn_id: txn!.id,
        item_id: c.item.id,
        item_name: c.item.name,
        quantity: c.quantity,
        unit: c.item.unit ?? 'TAB',
        price: c.price,
        discount_pct: c.discount_pct,
        tax_pct: c.tax_pct,
        amount: calcItemAmount(c),
        batch_no: c.batch_no || null,
        expiry_date: c.expiry_date || null,
      }));

      const { error: liErr } = await supabase.from('transaction_items').insert(lineItems);
      if (liErr) throw liErr;

      // Update stock (increase for purchase)
      for (const c of cart) {
        await supabase
          .from('items')
          .update({ current_stock: Number(c.item.current_stock) + c.quantity, purchase_price: c.price })
          .eq('id', c.item.id);
      }

      Alert.alert('✅ Purchase Saved', `Bill #${attemptNo} saved successfully!`, [
        { text: 'OK', onPress: () => router.back() },
      ]);
    } catch (e: any) {
      Alert.alert('Error', e.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.closeBtn}>
          <X size={22} color="#334155" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>New Purchase Bill</Text>
        <TouchableOpacity style={[styles.saveBtn, saving && styles.saveBtnDisabled]} onPress={handleSave} disabled={saving}>
          {saving ? <ActivityIndicator size="small" color="#fff" /> : <Text style={styles.saveBtnText}>Save</Text>}
        </TouchableOpacity>
      </View>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View style={styles.metaRow}>
            <View style={styles.metaField}>
              <Text style={styles.fieldLabel}>Bill No.</Text>
              <TextInput style={styles.input} value={invoiceNo} onChangeText={setInvoiceNo} />
            </View>
            <View style={styles.metaField}>
              <Text style={styles.fieldLabel}>Date</Text>
              <TextInput style={styles.input} value={date} onChangeText={setDate} placeholder="YYYY-MM-DD" />
            </View>
          </View>

          <Text style={styles.fieldLabel}>Vendor (Party)</Text>
          <TouchableOpacity style={styles.partySelector} onPress={() => setShowPartyPicker(true)}>
            <Text style={selectedParty ? styles.partySelectorText : styles.partySelectorPlaceholder}>
              {selectedParty?.name ?? 'Select Vendor...'}
            </Text>
            <ChevronDown size={18} color="#94a3b8" />
          </TouchableOpacity>

          <Text style={[styles.fieldLabel, { marginTop: 14 }]}>Payment Type</Text>
          <View style={styles.paymentRow}>
            {(['cash', 'credit', 'upi'] as const).map(p => (
              <TouchableOpacity
                key={p}
                style={[styles.paymentBtn, paymentType === p && styles.paymentBtnActive]}
                onPress={() => setPaymentType(p)}
              >
                <Text style={[styles.paymentBtnText, paymentType === p && styles.paymentBtnTextActive]}>
                  {p.toUpperCase()}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          <View style={styles.cartHeader}>
            <Text style={styles.cartTitle}>Items ({cart.length})</Text>
            <TouchableOpacity style={styles.addItemBtn} onPress={() => { searchItems(''); setShowItemPicker(true); }}>
              <Plus size={14} color="#1a7fe8" />
              <Text style={styles.addItemBtnText}>Add Item</Text>
            </TouchableOpacity>
          </View>

          {cart.map((c, idx) => {
            const amount = calcItemAmount(c);
            return (
              <View key={c.item.id} style={styles.cartItem}>
                <View style={styles.cartItemHeader}>
                  <Text style={styles.cartItemName}>{c.item.name}</Text>
                  <Text style={styles.cartItemAmount}>{formatCurrency(amount)}</Text>
                  <TouchableOpacity onPress={() => removeFromCart(idx)}>
                    <Trash2 size={16} color="#dc2626" />
                  </TouchableOpacity>
                </View>
                <View style={styles.cartItemRow}>
                  {['Qty', 'Price', 'Disc%', 'Tax%'].map((label, fi) => {
                    const fields: (keyof CartItem)[] = ['quantity', 'price', 'discount_pct', 'tax_pct'];
                    const vals = [c.quantity, c.price, c.discount_pct, c.tax_pct];
                    return (
                      <View key={label} style={styles.cartFieldSmall}>
                        <Text style={styles.cartFieldLabel}>{label}</Text>
                        <TextInput
                          style={styles.cartInput}
                          keyboardType="numeric"
                          value={String(vals[fi])}
                          onChangeText={v => updateCart(idx, fields[fi], Number(v) || 0)}
                        />
                      </View>
                    );
                  })}
                </View>
                <View style={styles.batchRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.cartFieldLabel}>Batch No</Text>
                    <TextInput
                      style={styles.cartInput}
                      value={c.batch_no}
                      onChangeText={v => updateCart(idx, 'batch_no', v)}
                      placeholder="Optional"
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.cartFieldLabel}>Expiry (YYYY-MM)</Text>
                    <TextInput
                      style={styles.cartInput}
                      value={c.expiry_date}
                      onChangeText={v => updateCart(idx, 'expiry_date', v)}
                      placeholder="2027-06"
                    />
                  </View>
                </View>
              </View>
            );
          })}

          {cart.length === 0 && (
            <TouchableOpacity style={styles.emptyCart} onPress={() => { searchItems(''); setShowItemPicker(true); }}>
              <Plus size={24} color="#94a3b8" />
              <Text style={styles.emptyCartText}>Tap to add items</Text>
            </TouchableOpacity>
          )}

          {cart.length > 0 && (
            <View style={styles.totals}>
              <View style={styles.totalsRow}>
                <Text style={styles.totalsLabel}>Subtotal</Text>
                <Text style={styles.totalsVal}>{formatCurrency(totalAmount)}</Text>
              </View>
              <View style={styles.totalsRow}>
                <Text style={styles.totalsLabel}>Round Off</Text>
                <Text style={styles.totalsVal}>{roundOff.toFixed(2)}</Text>
              </View>
              <View style={[styles.totalsRow, styles.grandTotalRow]}>
                <Text style={styles.grandTotalLabel}>Grand Total</Text>
                <Text style={styles.grandTotalVal}>{formatCurrency(grandTotal)}</Text>
              </View>
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>

      {/* Party Picker Modal */}
      <Modal visible={showPartyPicker} animationType="slide" transparent onRequestClose={() => setShowPartyPicker(false)}>
        <TouchableOpacity style={styles.modalBackdrop} onPress={() => setShowPartyPicker(false)} />
        <View style={styles.pickerSheet}>
          <Text style={styles.pickerTitle}>Select Vendor</Text>
          <View style={styles.pickerSearch}>
            <Search size={16} color="#94a3b8" />
            <TextInput
              style={styles.pickerSearchInput} placeholder="Search vendor..."
              value={partySearch} onChangeText={setPartySearch} autoFocus
            />
          </View>
          <FlatList
            data={parties} keyExtractor={p => p.id} style={{ maxHeight: 300 }}
            renderItem={({ item: p }) => (
              <TouchableOpacity style={styles.pickerItem} onPress={() => { setSelectedParty(p); setShowPartyPicker(false); }}>
                <Text style={styles.pickerItemText}>{p.name}</Text>
                {p.phone && <Text style={styles.pickerItemSub}>{p.phone}</Text>}
              </TouchableOpacity>
            )}
            ListEmptyComponent={<Text style={styles.pickerEmpty}>Type to search vendors...</Text>}
          />
        </View>
      </Modal>

      {/* Item Picker Modal */}
      <Modal visible={showItemPicker} animationType="slide" transparent onRequestClose={() => setShowItemPicker(false)}>
        <TouchableOpacity style={styles.modalBackdrop} onPress={() => setShowItemPicker(false)} />
        <View style={styles.pickerSheet}>
          <Text style={styles.pickerTitle}>Add Item</Text>
          <View style={styles.pickerSearch}>
            <Search size={16} color="#94a3b8" />
            <TextInput
              style={styles.pickerSearchInput} placeholder="Search items..."
              value={itemSearch} onChangeText={setItemSearch} autoFocus
            />
          </View>
          <FlatList
            data={items} keyExtractor={i => i.id} style={{ maxHeight: 350 }}
            renderItem={({ item }) => (
              <TouchableOpacity style={styles.pickerItem} onPress={() => addToCart(item)}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.pickerItemText}>{item.name}</Text>
                  <Text style={styles.pickerItemSub}>Stock: {item.current_stock} · Purchase: ₹{item.purchase_price}</Text>
                </View>
                <Plus size={18} color="#1a7fe8" />
              </TouchableOpacity>
            )}
          />
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#f0f4f8' },
  header: {
    flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16,
    paddingVertical: 12, backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: '#e2e8f0', gap: 10,
  },
  closeBtn: { padding: 4 },
  headerTitle: { flex: 1, fontSize: 17, fontWeight: '700', color: '#0f172a' },
  saveBtn: { backgroundColor: '#1a7fe8', borderRadius: 10, paddingHorizontal: 18, paddingVertical: 8 },
  saveBtnDisabled: { opacity: 0.6 },
  saveBtnText: { color: '#fff', fontSize: 14, fontWeight: '700' },
  content: { padding: 16, paddingBottom: 40 },
  metaRow: { flexDirection: 'row', gap: 12, marginBottom: 14 },
  metaField: { flex: 1 },
  fieldLabel: { fontSize: 11, fontWeight: '700', color: '#64748b', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 6 },
  input: {
    backgroundColor: '#fff', borderRadius: 10, borderWidth: 1.5, borderColor: '#e2e8f0',
    paddingHorizontal: 12, height: 44, fontSize: 14, color: '#0f172a',
  },
  partySelector: {
    backgroundColor: '#fff', borderRadius: 10, borderWidth: 1.5, borderColor: '#e2e8f0',
    paddingHorizontal: 12, height: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
  },
  partySelectorText: { fontSize: 14, color: '#0f172a', fontWeight: '600' },
  partySelectorPlaceholder: { fontSize: 14, color: '#94a3b8' },
  paymentRow: { flexDirection: 'row', gap: 8, marginBottom: 14 },
  paymentBtn: {
    flex: 1, height: 40, borderRadius: 10, borderWidth: 1.5, borderColor: '#e2e8f0',
    justifyContent: 'center', alignItems: 'center', backgroundColor: '#fff',
  },
  paymentBtnActive: { backgroundColor: '#1a7fe8', borderColor: '#1a7fe8' },
  paymentBtnText: { fontSize: 12, fontWeight: '700', color: '#64748b' },
  paymentBtnTextActive: { color: '#fff' },
  cartHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
  cartTitle: { fontSize: 14, fontWeight: '700', color: '#0f172a' },
  addItemBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#eef3fb',
    borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6,
  },
  addItemBtnText: { fontSize: 13, fontWeight: '700', color: '#1a7fe8' },
  cartItem: {
    backgroundColor: '#fff', borderRadius: 12, padding: 12, marginBottom: 8,
    shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.04, shadowRadius: 4, elevation: 2,
  },
  cartItemHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 },
  cartItemName: { flex: 1, fontSize: 13, fontWeight: '700', color: '#0f172a' },
  cartItemAmount: { fontSize: 14, fontWeight: '800', color: '#0f172a' },
  cartItemRow: { flexDirection: 'row', gap: 8, marginBottom: 8 },
  batchRow: { flexDirection: 'row', gap: 8 },
  cartFieldSmall: { flex: 1 },
  cartFieldLabel: { fontSize: 10, color: '#94a3b8', fontWeight: '600', marginBottom: 4 },
  cartInput: {
    height: 36, borderWidth: 1, borderColor: '#e2e8f0', borderRadius: 8,
    paddingHorizontal: 8, fontSize: 13, color: '#0f172a', backgroundColor: '#f8fafc',
  },
  emptyCart: {
    backgroundColor: '#fff', borderRadius: 14, padding: 32, alignItems: 'center', gap: 8,
    borderWidth: 2, borderColor: '#e2e8f0', borderStyle: 'dashed',
  },
  emptyCartText: { fontSize: 14, color: '#94a3b8' },
  totals: { backgroundColor: '#fff', borderRadius: 14, padding: 14, marginTop: 8 },
  totalsRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6 },
  totalsLabel: { fontSize: 13, color: '#64748b' },
  totalsVal: { fontSize: 13, fontWeight: '600', color: '#0f172a' },
  grandTotalRow: { borderTopWidth: 1, borderTopColor: '#e2e8f0', marginTop: 4 },
  grandTotalLabel: { fontSize: 15, fontWeight: '800', color: '#0f172a' },
  grandTotalVal: { fontSize: 18, fontWeight: '800', color: '#1a7fe8' },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'flex-end' },
  pickerSheet: { backgroundColor: '#fff', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, paddingBottom: 36 },
  pickerTitle: { fontSize: 17, fontWeight: '800', color: '#0f172a', marginBottom: 12 },
  pickerSearch: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: '#f0f4f8',
    borderRadius: 12, paddingHorizontal: 12, height: 44, gap: 8, marginBottom: 8,
  },
  pickerSearchInput: { flex: 1, fontSize: 14, color: '#0f172a' },
  pickerItem: {
    flexDirection: 'row', alignItems: 'center', paddingVertical: 12,
    borderBottomWidth: 1, borderBottomColor: '#f1f5f9', gap: 8,
  },
  pickerItemText: { fontSize: 14, fontWeight: '600', color: '#0f172a' },
  pickerItemSub: { fontSize: 11, color: '#94a3b8', marginTop: 2 },
  pickerEmpty: { textAlign: 'center', color: '#94a3b8', marginTop: 20, fontSize: 14 },
});
