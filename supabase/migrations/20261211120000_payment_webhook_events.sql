-- Day 6: Idempotent Payment Webhook Event Log (FR-015, FR-016, rules.md 2.6 & 3.2)
BEGIN;

CREATE TABLE IF NOT EXISTS public.payment_webhook_events (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    provider text NOT NULL CHECK (char_length(trim(provider)) > 0),
    provider_event_id text NOT NULL CHECK (char_length(trim(provider_event_id)) > 0),
    provider_payment_id text,
    order_id uuid REFERENCES public.orders(id) ON DELETE SET NULL,
    event_type text NOT NULL,
    amount_minor integer,
    currency_code text,
    processing_status text NOT NULL DEFAULT 'processed'
        CHECK (processing_status IN ('processed', 'ignored', 'rejected')),
    error_message text,
    received_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (provider, provider_event_id)
);

CREATE INDEX IF NOT EXISTS idx_payment_webhook_events_order_id
    ON public.payment_webhook_events (order_id);

ALTER TABLE public.payment_webhook_events ENABLE ROW LEVEL SECURITY;

-- Restrict direct client writes; only service_role Edge Functions insert webhook events.
-- Store owners/managers can inspect webhook audit records for orders belonging to their store.
GRANT SELECT ON public.payment_webhook_events TO authenticated;

DROP POLICY IF EXISTS "Store owners and managers can read order webhook events"
    ON public.payment_webhook_events;
CREATE POLICY "Store owners and managers can read order webhook events"
    ON public.payment_webhook_events
    FOR SELECT
    TO authenticated
    USING (
        order_id IS NOT NULL
        AND EXISTS (
            SELECT 1
            FROM public.orders o
            WHERE o.id = payment_webhook_events.order_id
              AND public.has_store_role(o.store_id, ARRAY['owner'::text, 'manager'::text])
        )
    );

COMMIT;