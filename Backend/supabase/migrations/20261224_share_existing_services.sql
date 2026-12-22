-- ============================================================
-- GreenWashCo — Share the existing services with every branch
--
-- The original services were all assigned to the BBD branch by an earlier
-- migration, although every branch uses them. No vendor = shared.
-- Items and prices are not changed.
-- The date keeps services BBD adds later as its own if this is run again.
-- ============================================================
UPDATE public.categories
SET vendor_id = NULL
WHERE vendor_id = '23df1080-0ecd-49cd-b538-3b0d21ca5b8a'
  AND created_at < '2026-12-22';
