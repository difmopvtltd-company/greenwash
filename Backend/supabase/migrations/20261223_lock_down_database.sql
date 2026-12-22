-- ============================================================
-- GreenWashCo — Close public access to the database
--
-- BEFORE RUNNING
--   1. Run 20261222_missing_customer_tables.sql.
--   2. Deploy the website code that ships with this file. The older site
--      breaks once this runs (receipts, signup, creating vendor logins).
-- If something goes wrong: rollback/20261223_undo_lock_down.sql
--
-- Everything runs in one transaction: it fully applies or changes nothing.
-- ============================================================

BEGIN;

-- ------------------------------------------------------------
-- 0. Safety checks
-- ------------------------------------------------------------
DO $$
DECLARE n INT;
BEGIN
  IF to_regclass('public.scheduled_orders') IS NULL
     OR to_regclass('public.account_deletion_requests') IS NULL THEN
    RAISE EXCEPTION 'Run 20261222_missing_customer_tables.sql first.';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.user_profiles WHERE role = 'super_admin' AND is_active) THEN
    RAISE EXCEPTION 'No active super admin in user_profiles: you would lock yourself out.';
  END IF;

  SELECT count(*) INTO n FROM auth.users
  WHERE raw_user_meta_data ->> 'role' = 'customer'
    AND email !~ '^[0-9]{10,}@customer\.greenwashco\.com$';
  IF n > 0 THEN
    RAISE WARNING '% customer login(s) use a real email instead of a mobile number. They must sign up again with their mobile.', n;
  END IF;
END $$;

-- ------------------------------------------------------------
-- 1. Who is asking?
-- ------------------------------------------------------------

-- Role of the logged-in staff member. NULL if deactivated, or a vendor login with no vendor.
CREATE OR REPLACE FUNCTION public.gw_staff_role()
RETURNS TEXT
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT p.role
  FROM public.user_profiles p
  LEFT JOIN public.vendors v ON v.id = p.vendor_id
  LEFT JOIN public.admins  a ON a.id = p.admin_id
  WHERE p.id = auth.uid()
    AND p.is_active
    AND CASE p.role
          WHEN 'super_admin' THEN true
          WHEN 'admin'       THEN coalesce(a.is_active, true)
          WHEN 'vendor'      THEN coalesce(v.is_active, false)
          ELSE false
        END;
$$;

CREATE OR REPLACE FUNCTION public.gw_staff_vendor_id()
RETURNS UUID
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT vendor_id FROM public.user_profiles
  WHERE id = auth.uid() AND public.gw_staff_role() = 'vendor';
$$;

CREATE OR REPLACE FUNCTION public.gw_is_staff() RETURNS BOOLEAN
LANGUAGE sql STABLE SET search_path = ''
AS $$ SELECT public.gw_staff_role() IS NOT NULL; $$;

CREATE OR REPLACE FUNCTION public.gw_is_admin() RETURNS BOOLEAN
LANGUAGE sql STABLE SET search_path = ''
AS $$ SELECT coalesce(public.gw_staff_role() IN ('admin', 'super_admin'), false); $$;

CREATE OR REPLACE FUNCTION public.gw_is_super_admin() RETURNS BOOLEAN
LANGUAGE sql STABLE SET search_path = ''
AS $$ SELECT coalesce(public.gw_staff_role() = 'super_admin', false); $$;

-- 10-digit mobile of the logged-in customer, taken from their login email
CREATE OR REPLACE FUNCTION public.gw_own_mobile() RETURNS TEXT
LANGUAGE sql STABLE SET search_path = ''
AS $$
  SELECT CASE WHEN (auth.jwt() ->> 'email') ~ '^[0-9]{10,}@customer\.greenwashco\.com$'
    THEN right(split_part(auth.jwt() ->> 'email', '@', 1), 10) END;
$$;

-- ------------------------------------------------------------
-- 2. Remove every existing policy on these tables, whatever its name.
-- One forgotten open policy would leave the table open.
-- ------------------------------------------------------------
DO $$
DECLARE
  t TEXT;
  p RECORD;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'user_profiles', 'admins', 'vendors', 'vendor_payments', 'branches', 'customers', 'orders',
    'order_items', 'categories', 'cloth_types', 'offers', 'pricing', 'site_settings',
    'audit_logs', 'activity_logs'
  ] LOOP
    FOR p IN SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = t LOOP
      EXECUTE format('DROP POLICY %I ON public.%I', p.policyname, t);
    END LOOP;
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
  END LOOP;
END $$;

-- ------------------------------------------------------------
-- 3. Staff accounts and logs
-- ------------------------------------------------------------
CREATE POLICY "Read own profile" ON public.user_profiles
  FOR SELECT TO authenticated USING (id = auth.uid() OR (SELECT public.gw_is_admin()));
CREATE POLICY "Super admin creates staff" ON public.user_profiles
  FOR INSERT TO authenticated WITH CHECK ((SELECT public.gw_is_super_admin()));
CREATE POLICY "Admin creates vendor logins" ON public.user_profiles
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.gw_is_admin()) AND role = 'vendor' AND vendor_id IS NOT NULL);
CREATE POLICY "Super admin edits staff" ON public.user_profiles
  FOR UPDATE TO authenticated
  USING ((SELECT public.gw_is_super_admin())) WITH CHECK ((SELECT public.gw_is_super_admin()));
CREATE POLICY "Super admin removes staff" ON public.user_profiles
  FOR DELETE TO authenticated USING ((SELECT public.gw_is_super_admin()));

CREATE POLICY "Admins read admins" ON public.admins
  FOR SELECT TO authenticated USING ((SELECT public.gw_is_admin()));
CREATE POLICY "Super admin manages admins" ON public.admins
  FOR ALL TO authenticated
  USING ((SELECT public.gw_is_super_admin())) WITH CHECK ((SELECT public.gw_is_super_admin()));

CREATE POLICY "Super admin reads audit logs" ON public.audit_logs
  FOR SELECT TO authenticated USING ((SELECT public.gw_is_super_admin()));
CREATE POLICY "Admins write audit logs" ON public.audit_logs
  FOR INSERT TO authenticated WITH CHECK ((SELECT public.gw_is_admin()));

CREATE POLICY "Super admin reads activity logs" ON public.activity_logs
  FOR SELECT TO authenticated USING ((SELECT public.gw_is_super_admin()));
CREATE POLICY "Staff write activity logs" ON public.activity_logs
  FOR INSERT TO authenticated WITH CHECK ((SELECT public.gw_is_staff()));

-- ------------------------------------------------------------
-- 4. Shops: public to read (home page), admins manage
-- ------------------------------------------------------------
CREATE POLICY "Public read" ON public.vendors FOR SELECT USING (true);
CREATE POLICY "Admins manage" ON public.vendors
  FOR ALL TO authenticated
  USING ((SELECT public.gw_is_admin())) WITH CHECK ((SELECT public.gw_is_admin()));

CREATE POLICY "Public read" ON public.branches FOR SELECT USING (true);
CREATE POLICY "Admins manage" ON public.branches
  FOR ALL TO authenticated
  USING ((SELECT public.gw_is_admin())) WITH CHECK ((SELECT public.gw_is_admin()));

-- Bank and UPI details: receipts get only the UPI part, through gw_public_receipt()
CREATE POLICY "Vendor reads own payment details" ON public.vendor_payments
  FOR SELECT TO authenticated USING (vendor_id = (SELECT public.gw_staff_vendor_id()));
CREATE POLICY "Admins manage" ON public.vendor_payments
  FOR ALL TO authenticated
  USING ((SELECT public.gw_is_admin())) WITH CHECK ((SELECT public.gw_is_admin()));

-- ------------------------------------------------------------
-- 5. Catalogue: public to read. Vendors edit their own and shared (no vendor) rows.
-- ------------------------------------------------------------
DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['categories', 'cloth_types', 'offers', 'pricing'] LOOP
    EXECUTE format('CREATE POLICY "Public read" ON public.%I FOR SELECT USING (true)', t);
    EXECUTE format($p$
      CREATE POLICY "Staff manage" ON public.%I FOR ALL TO authenticated
      USING ((SELECT public.gw_is_admin())
             OR ((SELECT public.gw_is_staff())
                 AND (vendor_id IS NULL OR vendor_id = (SELECT public.gw_staff_vendor_id()))))
      WITH CHECK ((SELECT public.gw_is_admin())
             OR ((SELECT public.gw_is_staff())
                 AND (vendor_id IS NULL OR vendor_id = (SELECT public.gw_staff_vendor_id()))))
    $p$, t);
  END LOOP;
END $$;

CREATE POLICY "Public read" ON public.site_settings FOR SELECT USING (true);
CREATE POLICY "Admins manage" ON public.site_settings
  FOR ALL TO authenticated
  USING ((SELECT public.gw_is_admin())) WITH CHECK ((SELECT public.gw_is_admin()));

-- ------------------------------------------------------------
-- 6. Customers: staff see all (the billing screen searches all customers),
--    customers see only themselves
-- ------------------------------------------------------------
CREATE POLICY "Staff manage customers" ON public.customers
  FOR ALL TO authenticated
  USING ((SELECT public.gw_is_staff())) WITH CHECK ((SELECT public.gw_is_staff()));
CREATE POLICY "Customer reads self" ON public.customers
  FOR SELECT TO authenticated
  USING (right(regexp_replace(mobile, '\D', '', 'g'), 10) = (SELECT public.gw_own_mobile()));
CREATE POLICY "Customer creates self" ON public.customers
  FOR INSERT TO authenticated WITH CHECK (mobile = (SELECT public.gw_own_mobile()));
CREATE POLICY "Customer updates self" ON public.customers
  FOR UPDATE TO authenticated
  USING (right(regexp_replace(mobile, '\D', '', 'g'), 10) = (SELECT public.gw_own_mobile()))
  WITH CHECK (right(regexp_replace(mobile, '\D', '', 'g'), 10) = (SELECT public.gw_own_mobile()));

-- Customers must not be able to top up their own wallet or coins
CREATE OR REPLACE FUNCTION public.gw_guard_customer_money()
RETURNS TRIGGER
LANGUAGE plpgsql SET search_path = ''
AS $$
BEGIN
  -- The SQL editor and server keys are not limited, only website users
  IF current_user NOT IN ('anon', 'authenticated') OR public.gw_is_staff() THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF coalesce(NEW.wallet_balance, 0) <> 0 OR coalesce(NEW.coins, 0) <> 0 THEN
      RAISE EXCEPTION 'Only staff can set wallet or coins' USING ERRCODE = '42501';
    END IF;
  ELSIF NEW.wallet_balance IS DISTINCT FROM OLD.wallet_balance
     OR NEW.coins IS DISTINCT FROM OLD.coins
     OR NEW.mobile IS DISTINCT FROM OLD.mobile THEN
    RAISE EXCEPTION 'Only staff can change wallet, coins or mobile number' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS gw_guard_customer_money ON public.customers;
CREATE TRIGGER gw_guard_customer_money BEFORE INSERT OR UPDATE ON public.customers
  FOR EACH ROW EXECUTE FUNCTION public.gw_guard_customer_money();

-- ------------------------------------------------------------
-- 7. Orders: admins all, vendors their own, customers their own (read, and place new ones)
-- ------------------------------------------------------------
CREATE POLICY "Admins manage orders" ON public.orders
  FOR ALL TO authenticated
  USING ((SELECT public.gw_is_admin())) WITH CHECK ((SELECT public.gw_is_admin()));
CREATE POLICY "Vendors manage own orders" ON public.orders
  FOR ALL TO authenticated
  USING (vendor_id = (SELECT public.gw_staff_vendor_id()))
  WITH CHECK (vendor_id = (SELECT public.gw_staff_vendor_id()));
CREATE POLICY "Customers read own orders" ON public.orders
  FOR SELECT TO authenticated USING (public.gw_is_own_customer(customer_id));
CREATE POLICY "Customers place orders" ON public.orders
  FOR INSERT TO authenticated
  WITH CHECK (
    public.gw_is_own_customer(customer_id)
    AND vendor_id IS NOT NULL
    AND order_status = 'Pending'
    AND payment_status = 'pending'
    AND advance_amount = 0
    AND discount_amount = 0
    AND balance_amount = total_amount
  );

-- The inner SELECT follows the orders rules above, so items are visible exactly when their order is
CREATE POLICY "Read items of visible orders" ON public.order_items
  FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.orders o WHERE o.id = order_id));
CREATE POLICY "Staff manage items of visible orders" ON public.order_items
  FOR ALL TO authenticated
  USING ((SELECT public.gw_is_staff()) AND EXISTS (SELECT 1 FROM public.orders o WHERE o.id = order_id))
  WITH CHECK ((SELECT public.gw_is_staff()) AND EXISTS (SELECT 1 FROM public.orders o WHERE o.id = order_id));
CREATE POLICY "Customers add items to a new order" ON public.order_items
  FOR INSERT TO authenticated
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.orders o
    WHERE o.id = order_id AND o.order_status = 'Pending' AND public.gw_is_own_customer(o.customer_id)
  ));

-- ------------------------------------------------------------
-- 8. The two things that must see past these rules
-- ------------------------------------------------------------

-- Next bill number. A customer can't see other people's orders, so can't work it out alone.
CREATE OR REPLACE FUNCTION public.gw_next_order_number(p_vendor_id UUID)
RETURNS BIGINT
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT coalesce(max(order_number), 0) + 1 FROM public.orders
  WHERE p_vendor_id IS NULL OR vendor_id = p_vendor_id;
$$;
REVOKE ALL ON FUNCTION public.gw_next_order_number(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.gw_next_order_number(UUID) TO authenticated;

-- One receipt, for anyone holding its link (the id can't be guessed). No bank details.
CREATE OR REPLACE FUNCTION public.gw_public_receipt(p_order_id UUID)
RETURNS JSONB
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT jsonb_build_object(
    'id', o.id, 'order_number', o.order_number, 'created_at', o.created_at, 'due_date', o.due_date,
    'order_status', o.order_status, 'payment_status', o.payment_status,
    'total_amount', o.total_amount, 'advance_amount', o.advance_amount,
    'balance_amount', o.balance_amount, 'discount_amount', o.discount_amount,
    'customers', (SELECT jsonb_build_object('name', c.name, 'mobile', c.mobile, 'address', c.address)
                  FROM public.customers c WHERE c.id = o.customer_id),
    'branches', (SELECT jsonb_build_object('name', b.name, 'phone', b.phone, 'address', b.address)
                 FROM public.branches b WHERE b.id = o.branch_id),
    'vendors', (SELECT jsonb_build_object(
                  'name', v.name, 'phone', v.phone, 'address', v.address,
                  'vendor_payments', (SELECT jsonb_build_object(
                      'upi_id', vp.upi_id, 'qr_code_url', vp.qr_code_url,
                      'qr_code_text', vp.qr_code_text, 'account_holder_name', vp.account_holder_name)
                    FROM public.vendor_payments vp WHERE vp.vendor_id = v.id))
                FROM public.vendors v WHERE v.id = o.vendor_id),
    'order_items', coalesce((SELECT jsonb_agg(jsonb_build_object(
                      'id', i.id, 'quantity', i.quantity, 'wash_price', i.wash_price,
                      'iron_price', i.iron_price, 'dry_clean_price', i.dry_clean_price,
                      'subtotal', i.subtotal, 'custom_item_name', i.custom_item_name,
                      'cloth_types', (SELECT jsonb_build_object('name', ct.name)
                                      FROM public.cloth_types ct WHERE ct.id = i.cloth_type_id)))
                    FROM public.order_items i WHERE i.order_id = o.id), '[]'::jsonb)
  )
  FROM public.orders o WHERE o.id = p_order_id;
$$;
GRANT EXECUTE ON FUNCTION public.gw_public_receipt(UUID) TO anon, authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';
