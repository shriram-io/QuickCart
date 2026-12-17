ALTER TABLE public.store_payment_settings
  ADD COLUMN IF NOT EXISTS merchant_upi_id text,
  ADD COLUMN IF NOT EXISTS merchant_upi_name text;