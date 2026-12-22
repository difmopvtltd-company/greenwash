-- ============================================================
-- GreenWashCo — Missing customer tables
-- Creates account_deletion_requests and scheduled_orders.
-- Run this in the Supabase SQL Editor. It is safe to run twice.
--
-- Use this INSTEAD of the matching parts of 20260626_customer_portal.sql and
-- 20260630_add_account_deletion_requests.sql: those give everyone full access.
-- ============================================================

BEGIN;

-- ------------------------------------------------------------
-- 1. Who is asking?
-- SECURITY DEFINER lets these keep working once user_profiles and customers are locked down.
-- ------------------------------------------------------------

-- Role of the logged-in staff member, or NULL
CREATE OR REPLACE FUNCTION public.gw_staff_role()
RETURNS TEXT
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT role FROM public.user_profiles
  WHERE id = auth.uid() AND is_active;
$$;

-- Vendor of the logged-in vendor user, or NULL
CREATE OR REPLACE FUNCTION public.gw_staff_vendor_id()
RETURNS UUID
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT vendor_id FROM public.user_profiles
  WHERE id = auth.uid() AND role = 'vendor' AND is_active;
$$;

-- Does this customer record belong to the logged-in customer?
-- Customer logins use <mobile>@customer.greenwashco.com, so match on the mobile number.
-- The customer_id in user metadata is not used because users can change it themselves.
CREATE OR REPLACE FUNCTION public.gw_is_own_customer(target_customer_id UUID)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.customers c
    WHERE c.id = target_customer_id
      AND (auth.jwt() ->> 'email') ~ '^[0-9]{10,}@customer\.greenwashco\.com$'
      AND right(regexp_replace(c.mobile, '\D', '', 'g'), 10)
        = right(split_part(auth.jwt() ->> 'email', '@', 1), 10)
  );
$$;

-- ------------------------------------------------------------
-- 2. Account deletion requests
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.account_deletion_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  phone_or_email TEXT NOT NULL,
  reason TEXT,
  status TEXT CHECK (status IN ('pending', 'completed')) DEFAULT 'pending' NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL
);

ALTER TABLE public.account_deletion_requests ENABLE ROW LEVEL SECURITY;
GRANT INSERT ON public.account_deletion_requests TO anon, authenticated;
GRANT SELECT, UPDATE, DELETE ON public.account_deletion_requests TO authenticated;

DROP POLICY IF EXISTS "Allow Public Insert" ON public.account_deletion_requests;
DROP POLICY IF EXISTS "Allow Authenticated Access" ON public.account_deletion_requests;
DROP POLICY IF EXISTS "Anyone can submit a request" ON public.account_deletion_requests;
DROP POLICY IF EXISTS "Admins manage requests" ON public.account_deletion_requests;

CREATE POLICY "Anyone can submit a request" ON public.account_deletion_requests
  FOR INSERT TO anon, authenticated
  WITH CHECK (
    status = 'pending'
    AND length(phone_or_email) BETWEEN 1 AND 255
    AND length(coalesce(reason, '')) <= 5000
  );

CREATE POLICY "Admins manage requests" ON public.account_deletion_requests
  FOR ALL TO authenticated
  USING (public.gw_staff_role() IN ('admin', 'super_admin'))
  WITH CHECK (public.gw_staff_role() IN ('admin', 'super_admin'));

-- ------------------------------------------------------------
-- 3. Scheduled pickups
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.scheduled_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  vendor_id   UUID REFERENCES public.vendors(id) ON DELETE SET NULL,
  schedule_type TEXT CHECK (schedule_type IN ('one_time', 'weekly', 'monthly')) DEFAULT 'one_time',
  pickup_date DATE NOT NULL,
  pickup_time TEXT,
  notes TEXT,
  status TEXT CHECK (status IN ('pending', 'confirmed', 'cancelled')) DEFAULT 'pending',
  created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_scheduled_orders_customer_id ON public.scheduled_orders(customer_id);
CREATE INDEX IF NOT EXISTS idx_scheduled_orders_vendor_id   ON public.scheduled_orders(vendor_id);

ALTER TABLE public.scheduled_orders ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.scheduled_orders TO authenticated;

DROP POLICY IF EXISTS "Public Read/Write Access" ON public.scheduled_orders;
DROP POLICY IF EXISTS "Customers view own pickups" ON public.scheduled_orders;
DROP POLICY IF EXISTS "Customers book own pickups" ON public.scheduled_orders;
DROP POLICY IF EXISTS "Customers cancel own pickups" ON public.scheduled_orders;
DROP POLICY IF EXISTS "Vendors view their pickups" ON public.scheduled_orders;
DROP POLICY IF EXISTS "Vendors update their pickups" ON public.scheduled_orders;
DROP POLICY IF EXISTS "Admins manage pickups" ON public.scheduled_orders;

CREATE POLICY "Customers view own pickups" ON public.scheduled_orders
  FOR SELECT TO authenticated USING (public.gw_is_own_customer(customer_id));
CREATE POLICY "Customers book own pickups" ON public.scheduled_orders
  FOR INSERT TO authenticated
  WITH CHECK (status = 'pending' AND public.gw_is_own_customer(customer_id));
CREATE POLICY "Customers cancel own pickups" ON public.scheduled_orders
  FOR DELETE TO authenticated USING (public.gw_is_own_customer(customer_id));

CREATE POLICY "Vendors view their pickups" ON public.scheduled_orders
  FOR SELECT TO authenticated USING (vendor_id = public.gw_staff_vendor_id());
CREATE POLICY "Vendors update their pickups" ON public.scheduled_orders
  FOR UPDATE TO authenticated
  USING (vendor_id = public.gw_staff_vendor_id())
  WITH CHECK (vendor_id = public.gw_staff_vendor_id());

CREATE POLICY "Admins manage pickups" ON public.scheduled_orders
  FOR ALL TO authenticated
  USING (public.gw_staff_role() IN ('admin', 'super_admin'))
  WITH CHECK (public.gw_staff_role() IN ('admin', 'super_admin'));

COMMIT;

-- Make the API notice the new tables straight away
NOTIFY pgrst, 'reload schema';

-- ------------------------------------------------------------
-- OPTIONAL: clear the leftover balance on orders already marked paid.
-- Look at the rows first, then remove the "--" from the UPDATE to run it.
-- ------------------------------------------------------------
-- SELECT id, order_number, total_amount, advance_amount, balance_amount
--   FROM public.orders WHERE payment_status = 'paid' AND balance_amount > 0;
-- UPDATE public.orders SET balance_amount = 0
--   WHERE payment_status = 'paid' AND balance_amount > 0;
