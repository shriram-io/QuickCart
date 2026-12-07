
BEGIN;

CREATE OR REPLACE FUNCTION public.start_shopping_session(
    p_store_id uuid
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
    v_customer_id uuid;
    v_session_id uuid;
BEGIN
    -- Require an authenticated customer.
    v_customer_id := (SELECT auth.uid());

    IF v_customer_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required';
    END IF;

    IF p_store_id IS NULL THEN
        RAISE EXCEPTION 'Store ID is required';
    END IF;

    -- Only active stores can start shopping sessions.
    IF NOT EXISTS (
        SELECT 1
        FROM public.stores s
        WHERE s.id = p_store_id
          AND s.is_active = true
    ) THEN
        RAISE EXCEPTION 'Store not found or inactive';
    END IF;

    -- Serialize session creation for this customer/store pair.
    -- Hash collisions can cause extra serialization, not duplicate sessions.
    PERFORM pg_advisory_xact_lock(
        hashtextextended(
            v_customer_id::text || ':' || p_store_id::text,
            0
        )
    );

    -- Retire expired active sessions.
    -- Existing cart items are deliberately preserved.
    UPDATE public.shopping_sessions
    SET
        status = 'expired',
        updated_at = now()
    WHERE customer_id = v_customer_id
      AND store_id = p_store_id
      AND status = 'active'
      AND expires_at <= now();

    -- Reuse an active session only if it has not expired.
    SELECT ss.id
    INTO v_session_id
    FROM public.shopping_sessions ss
    WHERE ss.customer_id = v_customer_id
      AND ss.store_id = p_store_id
      AND ss.status = 'active'
      AND ss.expires_at > now()
    FOR UPDATE;

    IF FOUND THEN
        UPDATE public.shopping_sessions
        SET
            expires_at = now() + interval '2 hours',
            updated_at = now()
        WHERE id = v_session_id;

        RETURN v_session_id;
    END IF;

    -- No valid active session exists. Create a fresh one.
    INSERT INTO public.shopping_sessions (
        customer_id,
        store_id,
        status,
        expires_at
    )
    VALUES (
        v_customer_id,
        p_store_id,
        'active',
        now() + interval '2 hours'
    )
    RETURNING id INTO v_session_id;

    RETURN v_session_id;
END;
$function$;

COMMIT;
