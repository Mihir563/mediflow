import React, { useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  TextInput, Alert, ActivityIndicator, KeyboardAvoidingView, Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { X } from 'lucide-react-native';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/AuthContext';

export default function NewPartyScreen() {
  const router = useRouter();
  const { activeStore } = useAuth();
  
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    name: '',
    phone: '',
    gstin: '',
    address: '',
    type: 'customer' as 'customer' | 'vendor',
    opening_balance: '0',
  });

  const handleSave = async () => {
    if (!activeStore?.id) return;
    if (!form.name.trim()) {
      Alert.alert('Error', 'Party name is required.');
      return;
    }
    
    setSaving(true);
    try {
      const { error } = await supabase
        .from('parties')
        .insert({
          store_id: activeStore.id,
          name: form.name.trim(),
          phone: form.phone.trim() || null,
          gstin: form.gstin.trim() || null,
          address: form.address.trim() || null,
          type: form.type,
          opening_balance: Number(form.opening_balance) || 0,
        });

      if (error) throw error;
      
      Alert.alert('✅ Success', 'Party created successfully', [
        { text: 'OK', onPress: () => router.back() }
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
        <Text style={styles.headerTitle}>New Party</Text>
        <TouchableOpacity style={[styles.saveBtn, saving && styles.saveBtnDisabled]} onPress={handleSave} disabled={saving}>
          {saving ? <ActivityIndicator size="small" color="#fff" /> : <Text style={styles.saveBtnText}>Save</Text>}
        </TouchableOpacity>
      </View>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View style={styles.typeRow}>
            {(['customer', 'vendor'] as const).map(t => (
              <TouchableOpacity
                key={t}
                style={[styles.typeBtn, form.type === t && styles.typeBtnActive]}
                onPress={() => setForm({ ...form, type: t })}
              >
                <Text style={[styles.typeBtnText, form.type === t && styles.typeBtnTextActive]}>
                  {t.toUpperCase()}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          <Text style={styles.label}>Party Name *</Text>
          <TextInput
            style={styles.input}
            placeholder="e.g. Rahul Sharma"
            value={form.name}
            onChangeText={v => setForm({ ...form, name: v })}
          />

          <Text style={styles.label}>Phone Number</Text>
          <TextInput
            style={styles.input}
            placeholder="e.g. 9876543210"
            keyboardType="phone-pad"
            value={form.phone}
            onChangeText={v => setForm({ ...form, phone: v })}
          />

          <Text style={styles.label}>GSTIN</Text>
          <TextInput
            style={styles.input}
            placeholder="e.g. 27ABCDE1234F1Z5"
            autoCapitalize="characters"
            value={form.gstin}
            onChangeText={v => setForm({ ...form, gstin: v })}
          />

          <Text style={styles.label}>Address</Text>
          <TextInput
            style={[styles.input, styles.textArea]}
            placeholder="Full address..."
            multiline
            numberOfLines={3}
            value={form.address}
            onChangeText={v => setForm({ ...form, address: v })}
          />

          <Text style={styles.label}>Opening Balance</Text>
          <TextInput
            style={styles.input}
            placeholder="0"
            keyboardType="numeric"
            value={form.opening_balance}
            onChangeText={v => setForm({ ...form, opening_balance: v })}
          />
        </ScrollView>
      </KeyboardAvoidingView>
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
  content: { padding: 20 },
  typeRow: { flexDirection: 'row', gap: 12, marginBottom: 24 },
  typeBtn: {
    flex: 1, height: 44, borderRadius: 12, borderWidth: 1.5, borderColor: '#e2e8f0',
    justifyContent: 'center', alignItems: 'center', backgroundColor: '#fff',
  },
  typeBtnActive: { backgroundColor: '#1a7fe8', borderColor: '#1a7fe8' },
  typeBtnText: { fontSize: 13, fontWeight: '700', color: '#64748b' },
  typeBtnTextActive: { color: '#fff' },
  label: { fontSize: 12, fontWeight: '700', color: '#64748b', marginBottom: 8, textTransform: 'uppercase', letterSpacing: 0.5 },
  input: {
    backgroundColor: '#fff', borderRadius: 12, borderWidth: 1.5, borderColor: '#e2e8f0',
    paddingHorizontal: 16, height: 48, fontSize: 15, color: '#0f172a', marginBottom: 20,
  },
  textArea: { height: 100, textAlignVertical: 'top', paddingVertical: 12 },
});
