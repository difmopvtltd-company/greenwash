-- ============================================================
-- EMERGENCY ONLY. Undoes 20261223_lock_down_database.sql.
-- This makes customers, orders and staff accounts PUBLIC again.
-- Fix the problem and re-run the lock down as soon as you can.
-- ============================================================
BEGIN;
DROP TRIGGER IF EXISTS gw_guard_customer_money ON public.customers;
DO $$
DECLARE
  t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'user_profiles', 'admins', 'vendors', 'vendor_payments', 'branches', 'customers', 'orders',
    'order_items', 'categories', 'cloth_types', 'offers', 'pricing', 'site_settings',
    'audit_logs', 'activity_logs'
  ] LOOP
    EXECUTE format('DROP POLICY IF EXISTS "Public Read/Write Access" ON public.%I', t);
    EXECUTE format('CREATE POLICY "Public Read/Write Access" ON public.%I FOR ALL USING (true) WITH CHECK (true)', t);
  END LOOP;
END $$;
COMMIT;
