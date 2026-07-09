
# MediFlow React Native Mobile App — Implementation Plan

Build a production-ready React Native mobile app that connects to the **same Supabase backend** as the existing Tauri desktop app. The mobile app is a cloud-first companion — no local SQLite on phone, all data reads/writes go through Supabase in real-time.

## User Review Required

> [!IMPORTANT]
> **Cloud-Only Architecture:** The mobile app will be **cloud-only** (no offline SQLite on phone). All data is read/written directly to Supabase. This means the app requires an internet connection to function. This is intentional — the desktop Tauri app is the offline-first "daily driver" at the pharmacy counter, while the mobile app is for owners to check stats, browse history, and manage inventory on-the-go.

> [!WARNING]
> **No Billing on Mobile:** The full billing flow (Sale Invoice, Purchase Bill, Fast Billing POS) will NOT be included in the mobile app. These are keyboard-intensive, multi-field forms with barcode scanning and thermal printing that don't translate well to mobile. The mobile app focuses on **viewing, searching, and managing** data.

> [!IMPORTANT]
> **Monorepo Structure:** The React Native app will be created as a new folder `mediflow-mobile/` inside `d:\Billing Software\`. It will be a standalone Expo project that shares the Supabase URL/key via its own `.env` file. No code sharing with the Tauri app — the desktop app's React/Next.js components are tightly coupled to Tauri APIs and won't work in React Native.

## Open Questions

> [!IMPORTANT]
>
> 1. **Target Platforms:** Should we build for both Android + iOS, or Android-only first?
> 2. **Auth Flow:** Should the mobile app use the same email+password login as desktop, or also support biometric (fingerprint/face) unlock after initial login?
> 3. **Push Notifications:** Do you want push notifications for low stock alerts, new bills created by cashiers, etc.? (Can be added later)
> 4. **App Name & Branding:** Should the mobile app be called "MediFlow" same as desktop, or something like "MediFlow Mobile"?

---

## Architecture Overview

```mermaid
graph TB
    subgraph Mobile["📱 React Native App (Expo)"]
        UI["Screens & Components"]
        Auth["Auth Context"]
        API["Supabase Client"]
        RT["Realtime Subscriptions"]
    end

    subgraph Cloud["☁️ Supabase (Shared Backend)"]
        DB["PostgreSQL Database"]
        RLS["Row Level Security"]
        Realtime["Realtime Engine"]
        AuthSvc["Auth Service"]
    end

    subgraph Desktop["🖥️ Tauri Desktop App (Existing)"]
        SQLite["Local SQLite"]
        Backup["Backup/Restore"]
    end

    UI --> Auth
    Auth --> API
    API --> DB
    RT --> Realtime
    Realtime --> DB
    API --> AuthSvc
    Backup -->|"Sync"| DB
    SQLite -.->|"Backup"| Backup
```

---

## Proposed Changes

### Phase 1: Project Setup & Core Infrastructure

#### [NEW] `d:\Billing Software\mediflow-mobile/` — Expo React Native project

Initialize with Expo (managed workflow) for fastest dev cycle and easy OTA updates:

```
mediflow-mobile/
├── app/                    # Expo Router (file-based routing)
│   ├── (auth)/            # Auth screens (login, store-select)
│   │   ├── login.tsx
│   │   └── store-select.tsx
│   ├── (tabs)/            # Main tab navigator
│   │   ├── _layout.tsx    # Tab bar layout
│   │   ├── dashboard.tsx  # Home / Dashboard
│   │   ├── items.tsx      # Inventory browser
│   │   ├── parties.tsx    # Customer/Vendor list
│   │   ├── history.tsx    # Transaction history
│   │   └── settings.tsx   # App settings
│   ├── _layout.tsx        # Root layout (AuthProvider wrapper)
│   └── +not-found.tsx
├── components/            # Reusable UI components
│   ├── ui/               # Design system primitives
│   ├── BillDetailSheet.tsx
│   ├── ItemCard.tsx
│   ├── PartyCard.tsx
│   ├── SearchBar.tsx
│   └── StatsCard.tsx
├── lib/                   # Core logic
│   ├── supabase.ts       # Supabase client (shared config)
│   ├── AuthContext.tsx    # Auth state management
│   ├── useStoreData.ts   # Data hooks (cloud-only)
│   └── types.ts          # TypeScript types
├── constants/            # Colors, tokens, config
├── assets/               # App icons, splash, fonts
├── app.json              # Expo config
├── .env                  # EXPO_PUBLIC_SUPABASE_URL, EXPO_PUBLIC_SUPABASE_ANON_KEY
└── package.json
```

**Key Dependencies:**

- `expo` + `expo-router` (navigation)
- `@supabase/supabase-js` (same version as desktop)
- `@react-native-async-storage/async-storage` (session persistence)
- `expo-secure-store` (secure token storage)
- `expo-linear-gradient` (premium UI gradients)
- `react-native-reanimated` (smooth animations)
- `lucide-react-native` (same icon set as desktop for visual consistency)
- `expo-haptics` (tactile feedback)

---

### Phase 2: Authentication & Store Selection

#### [NEW] `lib/supabase.ts` — Mobile Supabase client

Same Supabase project as desktop but configured for React Native:

- Uses `AsyncStorage` for session persistence (instead of `localStorage`)
- Uses `SecureStore` for auth tokens
- Auto-refreshes tokens
- Same RLS policies apply — no backend changes needed

#### [NEW] `lib/AuthContext.tsx` — Mobile auth provider

Port of the desktop AuthContext with mobile adaptations:

- Same `signIn(email, password)` flow
- Same `loadProfile()` → fetch `store_users` → resolve stores
- Same `activeStore` / `activeRole` state
- Store selection persisted to `AsyncStorage`
- Online detection via `NetInfo` instead of `navigator.onLine`

#### [NEW] `app/(auth)/login.tsx` — Login screen

Premium login screen matching the desktop's glassmorphism design:

- MediFlow logo + branding
- Email + password fields with validation
- Animated gradient background
- Loading states with haptic feedback
- Error display with shake animation

#### [NEW] `app/(auth)/store-select.tsx` — Store picker

For users with multiple store memberships:

- List of stores with role badges (Owner/Cashier)
- Tap to select → navigate to main app
- Store logo/avatar with first letter fallback

---

### Phase 3: Main Tab Screens

#### [NEW] `app/(tabs)/dashboard.tsx` — Dashboard (Home)

The landing screen showing key metrics at a glance:

| Metric              | Source Query                                          |
| ------------------- | ----------------------------------------------------- |
| Today's Sales       | `transactions WHERE type='sale' AND date=today`     |
| Today's Purchases   | `transactions WHERE type='purchase' AND date=today` |
| Total Outstanding   | `SUM(balance_due) WHERE status != 'paid'`           |
| Low Stock Items     | `items WHERE current_stock <= min_stock`            |
| Recent Transactions | `transactions ORDER BY date DESC LIMIT 20`          |

- Pull-to-refresh
- Animated stat cards with count-up numbers
- Quick action buttons (View Items, View Parties, View History)
- Real-time updates via Supabase Realtime subscriptions

#### [NEW] `app/(tabs)/items.tsx` — Inventory Browser

Searchable, filterable item catalog:

- Search bar with live filtering (name, HSN, category)
- List view with item name, stock level, sale price
- Color-coded stock badges (green = OK, yellow = low, red = out)
- Tap item → detail bottom sheet showing full info
- Filter chips: All, Low Stock, Out of Stock, By Category
- Pull-to-refresh from cloud

#### [NEW] `app/(tabs)/parties.tsx` — Customer & Vendor Directory

- Segmented control: Customers | Vendors | All
- Search by name/phone
- Party card: name, phone, balance, type badge
- Tap → detail sheet with transaction history for that party
- Call button (opens phone dialer)
- Outstanding balance highlighted in red

#### [NEW] `app/(tabs)/history.tsx` — Transaction History

Full transaction browser:

- Segmented control: Sales | Purchases | All
- Date range picker (Today, This Week, This Month, Custom)
- Each row: invoice#, party name, amount, status badge, date
- Tap → full bill detail bottom sheet with line items
- Search by invoice number or party name
- Status filters: Paid, Partial, Unpaid

#### [NEW] `app/(tabs)/settings.tsx` — Settings

- Store info (name, GSTIN, address) — read-only on mobile
- Account info (email, role)
- Sign out button
- App version
- Cloud connection status indicator

---

### Phase 4: Shared Components

#### [NEW] `components/BillDetailSheet.tsx`

Bottom sheet showing full bill details when a transaction is tapped:

- Invoice header (number, date, party, status)
- Line items table (item name, qty, price, amount)
- Totals section (subtotal, tax, discount, grand total)
- Payment info (paid, balance due)

#### [NEW] `components/StatsCard.tsx`

Reusable animated metric card:

- Icon + label + large number
- Count-up animation on mount
- Gradient background variants
- Tap handler for drill-down

#### [NEW] `components/SearchBar.tsx`

Consistent search bar across all list screens:

- Animated expand/collapse
- Clear button
- Debounced search (300ms)
- Loading indicator during cloud search

---

### Phase 5: Design System & Polish

#### Design Tokens (matching desktop)

| Token              | Value       | Usage              |
| ------------------ | ----------- | ------------------ |
| `brand`          | `#2563eb` | Primary blue       |
| `brand-hover`    | `#1d4ed8` | Press states       |
| `success`        | `#16a34a` | Positive amounts   |
| `danger`         | `#dc2626` | Outstanding dues   |
| `surface`        | `#f8fafc` | Screen backgrounds |
| `card`           | `#ffffff` | Card backgrounds   |
| `text-primary`   | `#0f172a` | Main text          |
| `text-secondary` | `#64748b` | Muted text         |

#### Typography

- Headings: Inter (or system font with similar weight mapping)
- Body: System default
- Monospace: For amounts and invoice numbers

#### Animations

- Screen transitions: shared element transitions
- List items: staggered fade-in on load
- Stats: count-up number animation
- Pull-to-refresh: custom branded animation
- Tab bar: animated indicator dot

---

### Phase 6: Real-time Subscriptions

Subscribe to Supabase Realtime for live updates:

```typescript
// Subscribe to transaction changes for the active store
supabase
  .channel('store-transactions')
  .on('postgres_changes', {
    event: '*',
    schema: 'public',
    table: 'transactions',
    filter: `store_id=eq.${storeId}`
  }, (payload) => {
    // Refresh dashboard stats or transaction list
  })
  .subscribe();
```

Tables to watch:

- `transactions` — new bills appear in real-time
- `items` — stock changes reflect immediately
- `parties` — new customer/vendor additions

---

## Implementation Order

| Step | Task                                           | Est. Time |
| ---- | ---------------------------------------------- | --------- |
| 1    | Expo project init + Supabase client setup      | 30 min    |
| 2    | Auth flow (login + store select + context)     | 2 hours   |
| 3    | Tab navigator + Dashboard screen               | 2 hours   |
| 4    | Items screen + search + detail sheet           | 2 hours   |
| 5    | Parties screen + search + call action          | 1.5 hours |
| 6    | Transaction History + bill detail sheet        | 2 hours   |
| 7    | Settings screen                                | 30 min    |
| 8    | Design polish (animations, gradients, haptics) | 2 hours   |
| 9    | Realtime subscriptions                         | 1 hour    |
| 10   | Testing + bug fixes                            | 2 hours   |

**Total estimated: ~15-16 hours**

---

## Verification Plan

### Automated Tests

- Run `npx expo start` and verify all screens render on Android emulator
- Verify Supabase auth flow (login → store select → dashboard)
- Verify data loads correctly on all list screens
- Test search filtering on Items, Parties, and History screens
- Test pull-to-refresh on all screens

### Manual Verification

- Sign in with existing store credentials from desktop
- Verify dashboard numbers match desktop dashboard
- Create a bill on desktop → verify it appears in mobile history in real-time
- Test on physical Android device via Expo Go
- Verify the app works on both Android and iOS simulators
