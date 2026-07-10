import React, { useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView,
  TouchableOpacity, Alert, Modal, ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import {
  LogOut, ChevronRight, Users, Package, FileText,
  BarChart2, Settings, ShieldCheck, Building2, Download, Upload,
} from 'lucide-react-native';
import * as Sharing from 'expo-sharing';
import * as DocumentPicker from 'expo-document-picker';
import * as XLSX from 'xlsx';
import { supabase } from '@/lib/supabase';
import * as FileSystem from 'expo-file-system/legacy';
import { useAuth } from '@/lib/AuthContext';

interface MenuItemProps {
  icon: any;
  label: string;
  onPress: () => void;
  danger?: boolean;
  badge?: string;
}
function MenuItem({ icon: Icon, label, onPress, danger, badge }: MenuItemProps) {
  return (
    <TouchableOpacity style={styles.menuItem} onPress={onPress} activeOpacity={0.7}>
      <View style={[styles.menuIcon, { backgroundColor: danger ? '#fef2f2' : '#eef3fb' }]}>
        <Icon size={20} color={danger ? '#dc2626' : '#1a7fe8'} />
      </View>
      <Text style={[styles.menuLabel, danger && { color: '#dc2626' }]}>{label}</Text>
      {badge && <View style={styles.badge}><Text style={styles.badgeText}>{badge}</Text></View>}
      <ChevronRight size={16} color="#94a3b8" />
    </TouchableOpacity>
  );
}

export default function MenuScreen() {
  const router = useRouter();
  const { profile, activeStore, activeRole, isSuperAdmin, signOut } = useAuth();

  // Import progress state
  const [importProgress, setImportProgress] = useState<{
    visible: boolean;
    step: string;
    current: number;
    total: number;
    details: string;
  }>({ visible: false, step: '', current: 0, total: 0, details: '' });

  const handleSignOut = () => {
    Alert.alert('Sign Out', 'Are you sure you want to sign out?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign Out', style: 'destructive', onPress: async () => { await signOut(); router.replace('/(auth)/login'); } },
    ]);
  };

  const handleExport = async () => {
    if (!activeStore) return;
    try {
      Alert.alert('Exporting', 'Preparing your data...');

      const [{ data: items }, { data: parties }, { data: txns }] = await Promise.all([
        supabase.from('items').select('*').eq('store_id', activeStore.id).order('name'),
        supabase.from('parties').select('*').eq('store_id', activeStore.id).order('name'),
        supabase.from('transactions').select('*').eq('store_id', activeStore.id).order('date'),
      ]);

      // Resolve party names so the Transactions sheet carries a readable name
      // (a raw row only has party_id) — without this, re-import loses the party
      // link and re-exports it blank.
      const partyNameById = new Map<string, string>((parties ?? []).map((p: any) => [p.id, p.name]));
      const txnRows = (txns ?? []).map((t: any) => ({
        ...t,
        party_name: t.party_id ? (partyNameById.get(t.party_id) ?? '') : '',
      }));

      // Line items, tagged with invoice_no + type so the importer can match them
      // back to their transaction. Fetched in chunks to stay under URL limits.
      const txnMetaById = new Map<string, { invoice_no: string; type: string }>(
        (txns ?? []).map((t: any) => [t.id, { invoice_no: t.invoice_no, type: t.type }])
      );
      const txnIds = (txns ?? []).map((t: any) => t.id);
      const txnItemRows: any[] = [];
      for (let i = 0; i < txnIds.length; i += 200) {
        const chunk = txnIds.slice(i, i + 200);
        const { data: lineItems } = await supabase
          .from('transaction_items').select('*').in('txn_id', chunk);
        for (const li of lineItems ?? []) {
          const meta = txnMetaById.get(li.txn_id) ?? { invoice_no: '', type: '' };
          txnItemRows.push({ invoice_no: meta.invoice_no, type: meta.type, ...li });
        }
      }

      const wb = XLSX.utils.book_new();
      if (items && items.length > 0) XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(items), 'Items');
      if (parties && parties.length > 0) XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(parties), 'Parties');
      if (txnRows.length > 0) XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(txnRows), 'Transactions');
      if (txnItemRows.length > 0) XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(txnItemRows), 'Transaction Items');

      const b64 = XLSX.write(wb, { type: 'base64', bookType: 'xlsx' });
      const uri = FileSystem.documentDirectory + `${activeStore.name}_Backup.xlsx`;

      await FileSystem.writeAsStringAsync(uri, b64, { encoding: FileSystem.EncodingType.Base64 });
      await Sharing.shareAsync(uri);
    } catch (e: any) {
      Alert.alert('Export Failed', e.message);
    }
  };

  const handleImport = async () => {
    if (!activeStore) return;
    try {
      const res = await DocumentPicker.getDocumentAsync({ type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      if (res.canceled || !res.assets || res.assets.length === 0) return;
      
      setImportProgress({ visible: true, step: 'Reading Excel file...', current: 0, total: 1, details: '' });
      
      const b64 = await FileSystem.readAsStringAsync(res.assets[0].uri, { encoding: FileSystem.EncodingType.Base64 });
      const wb = XLSX.read(b64, { type: 'base64' });
      
      let importedItems = 0, importedParties = 0, importedTxns = 0, importedTxnItems = 0;

      // ── Sheet 1: Items ────────────────────────────────────────────
      const itemSheet = wb.Sheets['Items (Inventory)'] || wb.Sheets['Items'];
      if (itemSheet) {
        const rows = XLSX.utils.sheet_to_json<any>(itemSheet);
        const total = rows.length;
        for (let i = 0; i < rows.length; i++) {
          const r = rows[i];
          setImportProgress({ visible: true, step: 'Importing Items...', current: i + 1, total, details: r['Item Name'] || r['name'] || '' });
          
          // Support both desktop export format (human-readable columns) and raw cloud format
          const name = (r['Item Name'] || r['name'] || '').toString().trim();
          if (!name) continue;
          
          const itemData: any = {
            store_id: activeStore.id,
            name,
            hsn: r['HSN Code'] || r['hsn'] || null,
            category: r['Category'] || r['category'] || null,
            unit: r['Unit'] || r['unit'] || 'TAB',
            sale_price: Number(r['Sale Price (₹)'] ?? r['sale_price']) || 0,
            purchase_price: Number(r['Purchase Price (₹)'] ?? r['purchase_price']) || 0,
            current_stock: Number(r['Current Stock'] ?? r['current_stock']) || 0,
            min_stock: Number(r['Min Stock'] ?? r['min_stock']) || 0,
            opening_stock: Number(r['Opening Stock'] ?? r['opening_stock']) || 0,
            tax_rate: Number(r['Tax Rate (%)'] ?? r['tax_rate']) || 0,
            discount: Number(r['Discount (%)'] ?? r['discount']) || 0,
            inclusive_tax: (r['Inclusive Tax'] || '').toLowerCase() === 'yes' ? true : (r['inclusive_tax'] ?? false),
          };
          
          // Case-insensitive find-or-update so we never create a duplicate item,
          // even if the DB lacks a unique (store_id, name) constraint or the name
          // differs only by case/whitespace from an existing row.
          const { data: existingItem } = await supabase.from('items')
            .select('id').eq('store_id', activeStore.id).ilike('name', name).limit(1).maybeSingle();
          const { error } = existingItem
            ? await supabase.from('items').update(itemData).eq('id', existingItem.id)
            : await supabase.from('items').insert(itemData);
          if (!error) importedItems++;
        }
      }

      // ── Sheet 2: Parties ──────────────────────────────────────────
      const partySheet = wb.Sheets['Parties'];
      if (partySheet) {
        const rows = XLSX.utils.sheet_to_json<any>(partySheet);
        const total = rows.length;
        for (let i = 0; i < rows.length; i++) {
          const r = rows[i];
          const name = (r['Name'] || r['name'] || '').toString().trim();
          if (!name) continue;
          setImportProgress({ visible: true, step: 'Importing Parties...', current: i + 1, total, details: name });
          
          const type = ['customer', 'vendor'].includes((r['Type'] || r['type'] || '').toLowerCase())
            ? (r['Type'] || r['type'] || '').toLowerCase() : 'customer';
          
          const partyData: any = {
            store_id: activeStore.id,
            name,
            type,
            phone: r['Phone'] || r['phone'] || null,
            gstin: r['GSTIN'] || r['gstin'] || null,
            address: r['Address'] || r['address'] || null,
            opening_balance: Number(r['Opening Balance (₹)'] ?? r['opening_balance']) || 0,
          };
          
          // Case-insensitive find-or-update so re-importing never duplicates a party.
          const { data: existingParty } = await supabase.from('parties')
            .select('id').eq('store_id', activeStore.id).ilike('name', name).limit(1).maybeSingle();
          const { error } = existingParty
            ? await supabase.from('parties').update(partyData).eq('id', existingParty.id)
            : await supabase.from('parties').insert(partyData);
          if (!error) importedParties++;
        }
      }

      // ── Sheet 3: Transactions ─────────────────────────────────────
      const txnSheet = wb.Sheets['Transactions'];
      if (txnSheet) {
        const rows = XLSX.utils.sheet_to_json<any>(txnSheet);
        const total = rows.length;
        for (let i = 0; i < rows.length; i++) {
          try {
            const r = rows[i];
            const invoiceNo = (r['Invoice No'] || r['invoice_no'] || '').toString().trim();
            const type = (r['Type'] || r['type'] || '').toLowerCase();
            if (!invoiceNo || !['sale', 'purchase'].includes(type)) continue;
            setImportProgress({ visible: true, step: 'Importing Transactions...', current: i + 1, total, details: `#${invoiceNo}` });

            // Resolve party
            let partyId: string | null = null;
            const partyName = (r['Party Name'] || r['party_name'] || '').toString().trim();
            if (partyName) {
              const { data: pRes } = await supabase.from('parties')
                .select('id').eq('store_id', activeStore.id).ilike('name', partyName).limit(1).maybeSingle();
              if (pRes) partyId = pRes.id;
            }

            const paymentType = ['cash', 'credit', 'upi', 'cheque', 'bank'].includes((r['Payment Type'] || r['payment_type'] || '').toLowerCase())
              ? (r['Payment Type'] || r['payment_type']).toLowerCase() : 'cash';
            const status = ['paid', 'partial', 'unpaid'].includes((r['Status'] || r['status'] || '').toLowerCase())
              ? (r['Status'] || r['status']).toLowerCase() : 'paid';

            // Check if transaction already exists
            const { data: existing } = await supabase.from('transactions')
              .select('id').eq('store_id', activeStore.id).eq('invoice_no', invoiceNo).eq('type', type).limit(1).maybeSingle();

            if (existing) {
              // UPDATE
              await supabase.from('transactions').update({
                date: r['Date'] || r['date'] || new Date().toISOString().slice(0, 10),
                party_id: partyId,
                total_amount: Number(r['Total Amount (₹)'] ?? r['total_amount']) || 0,
                paid_amount: Number(r['Paid Amount (₹)'] ?? r['paid_amount']) || 0,
                balance_due: Number(r['Balance Due (₹)'] ?? r['balance_due']) || 0,
                payment_type: paymentType,
                status: status,
                challan_no: r['Challan No'] || r['challan_no'] || null,
                description: r['Description'] || r['description'] || null,
              }).eq('id', existing.id);
            } else {
              // INSERT
              await supabase.from('transactions').insert({
                store_id: activeStore.id,
                invoice_no: invoiceNo,
                date: r['Date'] || r['date'] || new Date().toISOString().slice(0, 10),
                party_id: partyId,
                total_amount: Number(r['Total Amount (₹)'] ?? r['total_amount']) || 0,
                paid_amount: Number(r['Paid Amount (₹)'] ?? r['paid_amount']) || 0,
                balance_due: Number(r['Balance Due (₹)'] ?? r['balance_due']) || 0,
                type: type,
                payment_type: paymentType,
                status: status,
                challan_no: r['Challan No'] || r['challan_no'] || null,
                description: r['Description'] || r['description'] || null,
              });
            }
            importedTxns++;
          } catch (rowErr: any) {
            console.warn('[Import] Skipped transaction:', rowErr.message);
          }
        }
      }

      // ── Sheet 4: Transaction Items ────────────────────────────────
      const txnItemSheet = wb.Sheets['Transaction Items'];
      if (txnItemSheet) {
        const rows = XLSX.utils.sheet_to_json<any>(txnItemSheet);
        const total = rows.length;
        const clearedTxns = new Set<string>();
        const importedRows = new Set<string>(); // To deduplicate Excel rows
        for (let i = 0; i < rows.length; i++) {
          const r = rows[i];
          try {
            const invoiceNo = (r['Invoice No'] || r['invoice_no'] || '').toString().trim();
            const type = (r['Type'] || r['type'] || '').toLowerCase();
            if (!invoiceNo) continue;
            setImportProgress({ visible: true, step: 'Importing Line Items...', current: i + 1, total, details: `#${invoiceNo}` });

            // Resolve transaction
            const { data: txnRes } = await supabase.from('transactions')
              .select('id').eq('store_id', activeStore.id).eq('invoice_no', invoiceNo).eq('type', type).limit(1).maybeSingle();
            if (!txnRes) continue;

            // Clear existing items for this transaction before inserting new ones
            if (!clearedTxns.has(txnRes.id)) {
              await supabase.from('transaction_items').delete().eq('txn_id', txnRes.id);
              clearedTxns.add(txnRes.id);
            }

            // Resolve item
            let itemId: string | null = null;
            const itemName = (r['Item Name'] || r['item_name'] || '').toString().trim();
            if (itemName) {
              const { data: iRes } = await supabase.from('items')
                .select('id').eq('store_id', activeStore.id).ilike('name', itemName).limit(1).maybeSingle();
              if (iRes) itemId = iRes.id;
            }

            const qty = Number(r['Quantity'] ?? r['quantity']) || 0;
            const price = Number(r['Price (₹)'] ?? r['price']) || 0;

            // Skip exact duplicates in the Excel file itself
            const rowKey = `${txnRes.id}-${itemName}-${qty}-${price}`;
            if (importedRows.has(rowKey)) {
              continue;
            }
            importedRows.add(rowKey);

            await supabase.from('transaction_items').insert({
              txn_id: txnRes.id,
              item_id: itemId,
              item_name: itemName,
              quantity: qty,
              unit: r['Unit'] || r['unit'] || null,
              price: price,
              discount_pct: Number(r['Discount (%)'] ?? r['discount_pct']) || 0,
              tax_pct: Number(r['Tax (%)'] ?? r['tax_pct']) || 0,
              amount: Number(r['Amount (₹)'] ?? r['amount']) || 0,
              batch_no: r['Batch No'] || r['batch_no'] || null,
              expiry_date: r['Expiry Date'] || r['expiry_date'] || null,
            });
            importedTxnItems++;
          } catch (rowErr: any) {
            console.warn('[Import] Skipped txn item:', rowErr.message);
          }
        }
      }

      setImportProgress({ visible: false, step: '', current: 0, total: 0, details: '' });
      Alert.alert(
        '✅ Import Complete',
        `Successfully imported to cloud:\n• ${importedItems} Items\n• ${importedParties} Parties\n• ${importedTxns} Transactions\n• ${importedTxnItems} Line Items`
      );
    } catch (e: any) {
      setImportProgress({ visible: false, step: '', current: 0, total: 0, details: '' });
      Alert.alert('Import Failed', e.message);
    }
  };


  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      <View style={styles.header}><Text style={styles.headerTitle}>Menu</Text></View>

      <ScrollView contentContainerStyle={styles.content}>
        {/* Profile Card */}
        <View style={styles.profileCard}>
          <View style={styles.profileAvatar}>
            <Text style={styles.profileAvatarText}>
              {(profile?.display_name ?? 'U').charAt(0).toUpperCase()}
            </Text>
          </View>
          <View>
            <Text style={styles.profileName}>{profile?.display_name ?? 'User'}</Text>
            <Text style={styles.profileEmail}>{profile?.email}</Text>
            <View style={styles.rolePill}>
              <Text style={styles.rolePillText}>
                {isSuperAdmin ? 'Super Admin' : (activeRole ?? 'Viewer')}
              </Text>
            </View>
          </View>
        </View>

        {/* Active Store */}
        {activeStore && (
          <View style={styles.storeCard}>
            <Building2 size={18} color="#1a7fe8" />
            <View style={{ flex: 1 }}>
              <Text style={styles.storeCardName}>{activeStore.name}</Text>
              {activeStore.gstin && <Text style={styles.storeCardSub}>GSTIN: {activeStore.gstin}</Text>}
            </View>
            {isSuperAdmin && (
              <TouchableOpacity onPress={() => router.replace('/(auth)/select-store')}>
                <Text style={styles.switchStore}>Switch</Text>
              </TouchableOpacity>
            )}
          </View>
        )}

        {/* Super Admin section */}
        {isSuperAdmin && (
          <>
            <Text style={styles.sectionLabel}>Super Admin</Text>
            <View style={styles.section}>
              <MenuItem
                icon={ShieldCheck}
                label="Admin Dashboard"
                onPress={() => router.push('/admin' as any)}
                badge="ADMIN"
              />
              <MenuItem
                icon={Building2}
                label="Manage Stores"
                onPress={() => router.replace('/(auth)/select-store')}
              />
            </View>
          </>
        )}

        <Text style={styles.sectionLabel}>Business</Text>
        <View style={styles.section}>
          <MenuItem icon={FileText} label="Sale Invoice" onPress={() => router.push('/new-sale' as any)} />
          <MenuItem icon={FileText} label="Purchase Bill" onPress={() => router.push('/new-purchase' as any)} />
          <MenuItem icon={Users} label="Parties" onPress={() => router.push('/(tabs)/parties')} />
          <MenuItem icon={Package} label="Items / Inventory" onPress={() => router.push('/(tabs)/items')} />
          <MenuItem icon={BarChart2} label="Reports & Analytics" onPress={() => router.push('/(tabs)/dashboard')} />
        </View>

        <Text style={styles.sectionLabel}>Data Sync</Text>
        <View style={styles.section}>
          <MenuItem icon={Upload} label="Export to Excel" onPress={handleExport} />
          <MenuItem icon={Download} label="Import from Excel" onPress={handleImport} />
        </View>


        <Text style={styles.sectionLabel}>App</Text>
        <View style={styles.section}>
          <MenuItem icon={Settings} label="Settings" onPress={() => {}} />
          <MenuItem icon={LogOut} label="Sign Out" onPress={handleSignOut} danger />
        </View>

        <Text style={styles.version}>MediFlow v1.0.0 · Cloud Edition</Text>
      </ScrollView>

      {/* Import Progress Modal */}
      <Modal visible={importProgress.visible} transparent animationType="fade">
        <View style={styles.progressBackdrop}>
          <View style={styles.progressCard}>
            <ActivityIndicator size="large" color="#1a7fe8" style={{ marginBottom: 16 }} />
            <Text style={styles.progressStep}>{importProgress.step}</Text>
            {importProgress.total > 0 && (
              <>
                <View style={styles.progressBarBg}>
                  <View style={[styles.progressBarFill, { width: `${Math.round((importProgress.current / importProgress.total) * 100)}%` }]} />
                </View>
                <Text style={styles.progressPct}>
                  {importProgress.current} / {importProgress.total}  ({Math.round((importProgress.current / importProgress.total) * 100)}%)
                </Text>
              </>
            )}
            {importProgress.details ? (
              <Text style={styles.progressDetails} numberOfLines={1}>{importProgress.details}</Text>
            ) : null}
          </View>
        </View>
      </Modal>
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
  profileCard: {
    backgroundColor: '#1a7fe8', borderRadius: 18, padding: 18,
    flexDirection: 'row', alignItems: 'center', gap: 14, marginBottom: 14,
  },
  profileAvatar: {
    width: 54, height: 54, borderRadius: 27, backgroundColor: 'rgba(255,255,255,0.25)',
    justifyContent: 'center', alignItems: 'center',
  },
  profileAvatarText: { fontSize: 24, fontWeight: '900', color: '#fff' },
  profileName: { fontSize: 16, fontWeight: '800', color: '#fff' },
  profileEmail: { fontSize: 12, color: 'rgba(255,255,255,0.75)', marginTop: 2 },
  rolePill: {
    marginTop: 6, backgroundColor: 'rgba(255,255,255,0.2)', borderRadius: 8,
    paddingHorizontal: 8, paddingVertical: 2, alignSelf: 'flex-start',
  },
  rolePillText: { fontSize: 10, fontWeight: '700', color: '#fff', textTransform: 'uppercase', letterSpacing: 0.5 },
  storeCard: {
    backgroundColor: '#fff', borderRadius: 14, padding: 14, flexDirection: 'row',
    alignItems: 'center', gap: 10, marginBottom: 18,
    shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.05, shadowRadius: 4, elevation: 2,
  },
  storeCardName: { fontSize: 13, fontWeight: '700', color: '#0f172a' },
  storeCardSub: { fontSize: 11, color: '#64748b', marginTop: 2 },
  switchStore: { fontSize: 13, fontWeight: '700', color: '#1a7fe8' },
  sectionLabel: {
    fontSize: 11, fontWeight: '700', color: '#94a3b8', textTransform: 'uppercase',
    letterSpacing: 0.8, marginBottom: 8, marginTop: 16,
  },
  section: {
    backgroundColor: '#fff', borderRadius: 14, overflow: 'hidden',
    shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.04, shadowRadius: 4, elevation: 2,
  },
  menuItem: {
    flexDirection: 'row', alignItems: 'center', padding: 14, gap: 12,
    borderBottomWidth: 1, borderBottomColor: '#f1f5f9',
  },
  menuIcon: { width: 36, height: 36, borderRadius: 10, justifyContent: 'center', alignItems: 'center' },
  menuLabel: { flex: 1, fontSize: 14, fontWeight: '600', color: '#0f172a' },
  badge: { backgroundColor: '#1a7fe8', borderRadius: 6, paddingHorizontal: 8, paddingVertical: 2 },
  badgeText: { fontSize: 10, fontWeight: '800', color: '#fff' },
  version: { textAlign: 'center', color: '#94a3b8', fontSize: 12, marginTop: 30 },
  // Progress Modal
  progressBackdrop: {
    flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', alignItems: 'center',
  },
  progressCard: {
    backgroundColor: '#fff', borderRadius: 20, padding: 28, width: '85%', alignItems: 'center',
    shadowColor: '#000', shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.15, shadowRadius: 24, elevation: 10,
  },
  progressStep: { fontSize: 16, fontWeight: '700', color: '#0f172a', marginBottom: 16, textAlign: 'center' },
  progressBarBg: {
    width: '100%', height: 8, borderRadius: 4, backgroundColor: '#e2e8f0', overflow: 'hidden', marginBottom: 8,
  },
  progressBarFill: {
    height: '100%', borderRadius: 4, backgroundColor: '#1a7fe8',
  },
  progressPct: { fontSize: 13, fontWeight: '600', color: '#64748b', marginBottom: 4 },
  progressDetails: { fontSize: 12, color: '#94a3b8', marginTop: 4 },
});

