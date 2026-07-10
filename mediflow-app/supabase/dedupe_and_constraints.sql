-- ============================================================================
--  MediFlow — de-duplicate existing data + add unique constraints
-- ============================================================================
--  WHY: The apps could create duplicate items / parties / transactions because
--  the cloud database has no unique constraints. This script (1) merges the
--  duplicates that already exist, then (2) adds the constraints so duplicates
--  can never be inserted again — by the mobile app, the desktop software, an
--  Excel re-import, or a racy invoice number.
--
--  ⚠️  READ BEFORE RUNNING
--    • This EDITS and DELETES rows. Take a backup first
--      (Supabase Dashboard → Database → Backups, or `pg_dump`).
--    • Run it in the Supabase SQL Editor. It runs inside one transaction:
--      if anything looks wrong, change the final COMMIT to ROLLBACK.
--    • Uniqueness for names is CASE-INSENSITIVE ( lower(name) ), matching how
--      the app searches. "Paracetamol" and "paracetamol" are treated as one.
--    • ASSUMED SCHEMA (adjust if your columns differ):
--        items(id, store_id, name, ...)
--        parties(id, store_id, name, ...)
--        transactions(id, store_id, invoice_no, type, party_id, ...)
--        transaction_items(id, txn_id, item_id, item_name, quantity, price,
--                          unit, discount_pct, tax_pct, amount, batch_no,
--                          expiry_date)
--      Survivor row when merging = the one with the smallest id (deterministic).
--      If you have OTHER tables that reference parties(id) or items(id), add the
--      same "repoint to keep_id" step for them before the DELETEs below.
-- ============================================================================

BEGIN;

-- ── 1. PARTIES ──────────────────────────────────────────────────────────────
-- Merge duplicate parties (same store + same name, case-insensitive).
WITH ranked AS (
  SELECT id,
         first_value(id) OVER (
           PARTITION BY store_id, lower(trim(name)) ORDER BY id
         ) AS keep_id,
         row_number() OVER (
           PARTITION BY store_id, lower(trim(name)) ORDER BY id
         ) AS rn
  FROM parties
)
UPDATE transactions t
SET party_id = r.keep_id
FROM ranked r
WHERE t.party_id = r.id AND r.rn > 1;

WITH ranked AS (
  SELECT id,
         row_number() OVER (
           PARTITION BY store_id, lower(trim(name)) ORDER BY id
         ) AS rn
  FROM parties
)
DELETE FROM parties p USING ranked r WHERE p.id = r.id AND r.rn > 1;

-- ── 2. ITEMS ────────────────────────────────────────────────────────────────
-- Merge duplicate items (same store + same name, case-insensitive).
WITH ranked AS (
  SELECT id,
         first_value(id) OVER (
           PARTITION BY store_id, lower(trim(name)) ORDER BY id
         ) AS keep_id,
         row_number() OVER (
           PARTITION BY store_id, lower(trim(name)) ORDER BY id
         ) AS rn
  FROM items
)
UPDATE transaction_items ti
SET item_id = r.keep_id
FROM ranked r
WHERE ti.item_id = r.id AND r.rn > 1;

WITH ranked AS (
  SELECT id,
         row_number() OVER (
           PARTITION BY store_id, lower(trim(name)) ORDER BY id
         ) AS rn
  FROM items
)
DELETE FROM items i USING ranked r WHERE i.id = r.id AND r.rn > 1;

-- ── 3. TRANSACTIONS ─────────────────────────────────────────────────────────
-- Merge duplicate transactions (same store + invoice_no + type). Move their
-- line items onto the survivor first, then delete the duplicate headers.
WITH ranked AS (
  SELECT id,
         first_value(id) OVER (
           PARTITION BY store_id, invoice_no, type ORDER BY id
         ) AS keep_id,
         row_number() OVER (
           PARTITION BY store_id, invoice_no, type ORDER BY id
         ) AS rn
  FROM transactions
)
UPDATE transaction_items ti
SET txn_id = r.keep_id
FROM ranked r
WHERE ti.txn_id = r.id AND r.rn > 1;

WITH ranked AS (
  SELECT id,
         row_number() OVER (
           PARTITION BY store_id, invoice_no, type ORDER BY id
         ) AS rn
  FROM transactions
)
DELETE FROM transactions t USING ranked r WHERE t.id = r.id AND r.rn > 1;

-- ── 4. TRANSACTION LINE ITEMS ───────────────────────────────────────────────
-- Remove exact-duplicate line items produced by buggy imports (every meaningful
-- column identical). Legitimate repeats of the same item on one bill are kept
-- only if they truly differ; if yours never repeat an item, this is a safe
-- clean-up. No unique constraint is added here — a bill can list an item twice.
WITH ranked AS (
  SELECT id,
         row_number() OVER (
           PARTITION BY txn_id, coalesce(item_id::text,''), coalesce(item_name,''),
                        quantity, price, coalesce(batch_no,''), coalesce(expiry_date::text,'')
           ORDER BY id
         ) AS rn
  FROM transaction_items
)
DELETE FROM transaction_items ti USING ranked r WHERE ti.id = r.id AND r.rn > 1;

-- ── 5. ADD THE CONSTRAINTS (prevents future duplicates) ─────────────────────
CREATE UNIQUE INDEX IF NOT EXISTS parties_store_name_uniq
  ON parties (store_id, lower(name));

CREATE UNIQUE INDEX IF NOT EXISTS items_store_name_uniq
  ON items (store_id, lower(name));

CREATE UNIQUE INDEX IF NOT EXISTS transactions_store_invoice_type_uniq
  ON transactions (store_id, invoice_no, type);

-- Review the results, then keep COMMIT. To undo everything, replace with ROLLBACK.
COMMIT;
