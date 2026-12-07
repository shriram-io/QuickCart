
BEGIN;

CREATE OR REPLACE FUNCTION public.record_verified_online_payment(
    p_payment_id uuid,
    p_provider text,
    p_provider_reference text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
    v_order_id uuid;
    v_order_status text;
    v_method text;

    v_payment_status text;
    v_existing_provider text;
    v_existing_reference text;

    v_provider text;
    v_provider_reference text;
BEGIN
    IF (SELECT auth.role()) IS DISTINCT FROM 'service_role' THEN
        RAISE EXCEPTION 'Service role required';
    END IF;

    -- Normalize inputs once and use the normalized values everywhere.
    v_provider := NULLIF(btrim(p_provider), '');
    v_provider_reference := NULLIF(btrim(p_provider_reference), '');

    IF p_payment_id IS NULL
       OR v_provider IS NULL
       OR v_provider_reference IS NULL THEN
        RAISE EXCEPTION
            'Valid payment, provider and reference are required';
    END IF;

    -- Read the parent order ID, then lock order first.
    SELECT p.order_id
    INTO v_order_id
    FROM public.payments p
    WHERE p.id = p_payment_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Payment not found';
    END IF;

    SELECT o.status
    INTO v_order_status
    FROM public.orders o
    WHERE o.id = v_order_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Order not found';
    END IF;

    -- Lock payment second.
    SELECT
        p.method,
        p.status,
        p.provider,
        p.provider_reference
    INTO
        v_method,
        v_payment_status,
        v_existing_provider,
        v_existing_reference
    FROM public.payments p
    WHERE p.id = p_payment_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Payment not found';
    END IF;

    IF v_method <> 'online' THEN
        RAISE EXCEPTION 'Not an online payment';
    END IF;

    -- A repeated webhook must match the original normalized values.
    IF v_payment_status = 'paid' THEN
        IF v_order_status <> 'paid'
           OR v_existing_provider IS DISTINCT FROM v_provider
           OR v_existing_reference IS DISTINCT FROM v_provider_reference
           OR NOT EXISTS (
               SELECT 1
               FROM public.orders o
               WHERE o.id = v_order_id
                 AND o.inventory_finalized_at IS NOT NULL
           ) THEN
            RAISE EXCEPTION
                'Previously paid payment has inconsistent state or reference';
        END IF;

        RETURN;
    END IF;

    IF v_payment_status <> 'pending'
       OR v_order_status <> 'awaiting_payment' THEN
        RAISE EXCEPTION
            'Payment or order is not awaiting confirmation';
    END IF;

    UPDATE public.payments
    SET
        status = 'paid',
        provider = v_provider,
        provider_reference = v_provider_reference,
        confirmed_at = now(),
        updated_at = now()
    WHERE id = p_payment_id
      AND status = 'pending';

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Payment update failed';
    END IF;

    UPDATE public.orders
    SET
        status = 'paid',
        paid_at = now(),
        updated_at = now()
    WHERE id = v_order_id
      AND status = 'awaiting_payment';

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Order update failed';
    END IF;

    PERFORM public.finalize_paid_order(v_order_id);
END;
$function$;

REVOKE ALL ON FUNCTION
    public.record_verified_online_payment(uuid, text, text)
FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION
    public.record_verified_online_payment(uuid, text, text)
TO service_role;

COMMIT;
