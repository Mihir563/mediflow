# Desktop Software — Duplicate & Blank-Party Fixes (TODO)

> Status: **NOT DONE.** The desktop software's Excel import/export and cloud-upload
> code is **not present in this repo** — only `src/pages/PurchaseBill.tsx` is here,
> and it contains no import/export/upload logic. When the desktop source is
> available, apply the fixes below. They mirror what was already done for the
> **mobile app** (`mediflow-app/`, see the "Reference" section) and reuse the same
> cloud SQL script.

---

## The reported bugs (desktop)

1. **Excel import creates duplicates** — importing the same sheet twice (or a sheet
   that overlaps existing data) inserts new rows instead of updating existing ones.
2. **Cloud upload creates duplicates** — pushing local data to Supabase re-inserts
   rows that already exist in the cloud.
3. **Export creates duplicates** — the exported file contains duplicated rows
   (a symptom of 1 & 2: duplicated source data exports duplicated).
4. **Party names blank in some cases** — exported transactions show an empty party
   name.

---

## Root cause

The cloud database has **no unique constraints**, so nothing stops duplicate
`items` / `parties` / `transactions` from being inserted — by any code path. Every
symptom above traces back to this plus import/upload code that inserts instead of
"find-or-update".

---

## Fix 1 — Run the shared cloud SQL (fixes 1, 2, 3 at the source, for BOTH apps)

Run [`mediflow-app/supabase/dedupe_and_constraints.sql`](mediflow-app/supabase/dedupe_and_constraints.sql)
once in the Supabase SQL editor. It de-duplicates existing rows and adds:

- `unique (store_id, lower(name))` on **items**
- `unique (store_id, lower(name))` on **parties**
- `unique (store_id, invoice_no, type)` on **transactions**

After this, the cloud itself rejects duplicates. **This is the single most
important step** and it covers the desktop even before the code below is touched.

## Fix 2 — Make the desktop Excel import "find-or-update" (not insert)

In the desktop's import routine, for every **item** and **party** row:

- Normalise the name: `name.trim()` and match **case-insensitively**.
- Look up an existing row by `(store_id, lower(name))`.
  - Found → `UPDATE` that row.
  - Not found → `INSERT`.
- De-duplicate rows **within the Excel file** too (don't insert the same name twice
  in one import — the find-or-update pattern handles this automatically once the
  first insert lands).

For **transactions**: look up by `(store_id, invoice_no, type)` → update if found,
insert if not. For **transaction line items**: delete the existing items for that
transaction, then re-insert (so a re-import replaces rather than appends).

> This is exactly what mobile's `handleImport` now does — copy that logic.

## Fix 3 — Make the cloud upload idempotent (not blind insert)

The desktop → Supabase upload must **upsert** on the same keys, not `INSERT`:

- items → `upsert(..., { onConflict: 'store_id,name' })` *(works once Fix 1 adds
  the constraint)*, or explicit find-or-update as in Fix 2.
- parties → same.
- transactions → upsert on `(store_id, invoice_no, type)`.

With Fix 1's constraints in place, even a blind re-upload can't create duplicates —
the DB rejects them — but the upload code should still upsert so it doesn't error.

## Fix 4 — Fill in party names on export (fixes 4, blank party names)

The blank-party-name bug happens when the export writes the transaction's
`party_id` but not a readable **Party Name** column (or writes it from an
unresolved/`NULL` `party_id`). In the desktop export:

- Build a `party_id → name` map from the parties table.
- Add a **`Party Name`** column to the Transactions sheet, resolved from that map.
- Leave it blank **only** for genuine no-party rows (e.g. cash walk-in) — that's
  correct, not a bug.
- Also export a **Transaction Items** sheet tagged with `invoice_no` + `type` so a
  re-import can match line items back to their transaction (round-trip safety).

> Mobile's `handleExport` now does all of this — mirror it.

## Fix 5 — Bill/invoice number generation (prevents new duplicate transactions)

`src/pages/PurchaseBill.tsx` currently generates
`billNo = PUR-<last 6 digits of Date.now()>`, which can collide. If the desktop
elsewhere uses a `count + 1` scheme, that collides after any delete and across
devices. Generate from the **max existing number + 1** for that `(store_id, type)`,
and retry with a bumped number if the unique constraint (Fix 1) rejects a collision
(`Postgres error code 23505`).

---

## Reference — what was already done on the mobile app

All in `mediflow-app/` (mobile is fully fixed and typechecks clean):

| File | Change |
|------|--------|
| `mediflow-app/app/(tabs)/menu.tsx` `handleExport` | Resolves party names into a `Party Name` column; now also exports a `Transaction Items` sheet (chunked) so import round-trips. |
| `mediflow-app/app/(tabs)/menu.tsx` `handleImport` | Items & parties now case-insensitive **find-or-update** instead of `upsert(onConflict)` (dedupes even without a DB constraint); existence lookups use `.maybeSingle()`. |
| `mediflow-app/app/new-sale.tsx`, `mediflow-app/app/new-purchase.tsx` | Invoice/bill number generated from **max + 1** (not row count); save **retries on unique-violation (23505)**, bumping the number. |
| `mediflow-app/supabase/dedupe_and_constraints.sql` | De-dupes existing cloud rows and adds the unique constraints (shared by both apps). |

Apply the same patterns to the desktop once its source is available.
