BEGIN;

-- 1. Store-level verification policy configuration
CREATE TABLE IF NOT EXISTS public.store_verification_settings (
    store_id uuid PRIMARY KEY REFERENCES public.stores(id) ON DELETE CASCADE,
    policy_mode text NOT NULL DEFAULT 'mandatory',
    random_check_percent integer NOT NULL DEFAULT 20,
    risk_amount_threshold numeric(12,2) NOT NULL DEFAULT 1000.00,
    risk_item_count_threshold integer NOT NULL DEFAULT 10,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT store_verification_policy_mode_check
        CHECK (policy_mode IN ('disabled', 'random', 'risk_based', 'mandatory')),
    CONSTRAINT store_verification_random_percent_check
        CHECK (random_check_percent >= 0 AND random_check_percent <= 100),
    CONSTRAINT store_verification_risk_amount_check
        CHECK (risk_amount_threshold >= 0),
    CONSTRAINT store_verification_risk_items_check
        CHECK (risk_item_count_threshold >= 1)
);

ALTER TABLE public.store_verification_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Store members can read verification settings"
    ON public.store_verification_settings;
CREATE POLICY "Store members can read verification settings"
    ON public.store_verification_settings
    FOR SELECT
    TO authenticated
    USING (public.is_store_member(store_id));

DROP POLICY IF EXISTS "Owners and managers can update verification settings"
    ON public.store_verification_settings;
CREATE POLICY "Owners and managers can update verification settings"
    ON public.store_verification_settings
    FOR UPDATE
    TO authenticated
    USING (public.has_store_role(store_id, ARRAY['owner'::text, 'manager'::text]))
    WITH CHECK (public.has_store_role(store_id, ARRAY['owner'::text, 'manager'::text]));

-- Keep updated_at current
DROP TRIGGER IF EXISTS set_store_verification_settings_updated_at
    ON public.store_verification_settings;
CREATE TRIGGER set_store_verification_settings_updated_at
    BEFORE UPDATE ON public.store_verification_settings
    FOR EACH ROW
    EXECUTE FUNCTION public.set_updated_at();

-- Auto-create default settings row when a store is created
CREATE OR REPLACE FUNCTION public.create_store_verification_settings()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
BEGIN
    INSERT INTO public.store_verification_settings (store_id)
    VALUES (NEW.id)
    ON CONFLICT (store_id) DO NOTHING;
    RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS on_store_created_verification_settings
    ON public.stores;
CREATE TRIGGER on_store_created_verification_settings
    AFTER INSERT ON public.stores
    FOR EACH ROW
    EXECUTE FUNCTION public.create_store_verification_settings();

-- Backfill existing stores (defaults to 'mandatory' for safe cashier operation)
INSERT INTO public.store_verification_settings (store_id)
SELECT id FROM public.stores
ON CONFLICT (store_id) DO NOTHING;

-- 2. Server-side verification policy evaluation (called at checkout)
CREATE OR REPLACE FUNCTION public.evaluate_order_verification(p_order_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
    v_store_id uuid;
    v_total_amount numeric(12,2);
    v_total_units integer;
    v_policy_mode text;
    v_random_percent integer;
    v_risk_amount numeric(12,2);
    v_risk_items integer;
    v_selected_type text := NULL;
    v_reason_note text := NULL;
BEGIN
    SELECT o.store_id, o.total_amount
    INTO v_store_id, v_total_amount
    FROM public.orders o
    WHERE o.id = p_order_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Order not found';
    END IF;

    -- Idempotent: do not duplicate initial evaluation event
    IF EXISTS (
        SELECT 1
        FROM public.verification_events ve
        WHERE ve.order_id = p_order_id
    ) THEN
        RETURN;
    END IF;

    SELECT
        svs.policy_mode,
        svs.random_check_percent,
        svs.risk_amount_threshold,
        svs.risk_item_count_threshold
    INTO
        v_policy_mode,
        v_random_percent,
        v_risk_amount,
        v_risk_items
    FROM public.store_verification_settings svs
    WHERE svs.store_id = v_store_id;

    -- Default to mandatory if settings row is missing
    v_policy_mode := COALESCE(v_policy_mode, 'mandatory');

    IF v_policy_mode = 'disabled' THEN
        RETURN;
    ELSIF v_policy_mode = 'mandatory' THEN
        v_selected_type := 'mandatory';
        v_reason_note := 'Store policy requires verification on all checkouts';
    ELSIF v_policy_mode = 'risk_based' THEN
        SELECT COALESCE(SUM(oi.quantity), 0)::integer
        INTO v_total_units
        FROM public.order_items oi
        WHERE oi.order_id = p_order_id;

        IF v_total_amount >= v_risk_amount OR v_total_units >= v_risk_items THEN
            v_selected_type := 'risk_based';
            v_reason_note := format(
                'Triggered risk rule (total %s / %s units)',
                v_total_amount,
                v_total_units
            );
        END IF;
    ELSIF v_policy_mode = 'random' THEN
        IF floor(random() * 100)::integer < COALESCE(v_random_percent, 20) THEN
            v_selected_type := 'random';
            v_reason_note := format(
                'Selected by %s%% random audit policy',
                COALESCE(v_random_percent, 20)
            );
        END IF;
    END IF;

    IF v_selected_type IS NOT NULL THEN
        INSERT INTO public.verification_events (
            order_id,
            store_id,
            performed_by,
            verification_type,
            result,
            notes
        )
        VALUES (
            p_order_id,
            v_store_id,
            NULL,
            v_selected_type,
            'pending',
            v_reason_note
        );
    END IF;
END;
$function$;

REVOKE ALL ON FUNCTION public.evaluate_order_verification(uuid) FROM PUBLIC;

-- 3. Staff RPC to record verification outcome ('passed' or 'failed')
CREATE OR REPLACE FUNCTION public.record_order_verification(
    p_order_id uuid,
    p_result text,
    p_notes text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
    v_store_id uuid;
    v_order_status text;
    v_latest_type text;
BEGIN
    IF (SELECT auth.uid()) IS NULL THEN
        RAISE EXCEPTION 'Authentication required';
    END IF;

    IF p_result IS NULL OR p_result NOT IN ('passed', 'failed') THEN
        RAISE EXCEPTION 'Verification result must be passed or failed';
    END IF;

    SELECT o.store_id, o.status
    INTO v_store_id, v_order_status
    FROM public.orders o
    WHERE o.id = p_order_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Order not found';
    END IF;

    IF NOT public.has_store_role(
        v_store_id,
        ARRAY['owner'::text, 'manager'::text, 'staff'::text]
    ) THEN
        RAISE EXCEPTION 'Not authorized to verify orders for this store';
    END IF;

    IF v_order_status IN ('cancelled', 'expired') THEN
        RAISE EXCEPTION 'Cannot verify a cancelled or expired order';
    END IF;

    SELECT ve.verification_type
    INTO v_latest_type
    FROM public.verification_events ve
    WHERE ve.order_id = p_order_id
    ORDER BY ve.created_at DESC
    LIMIT 1;

    INSERT INTO public.verification_events (
        order_id,
        store_id,
        performed_by,
        verification_type,
        result,
        notes
    )
    VALUES (
        p_order_id,
        v_store_id,
        (SELECT auth.uid()),
        COALESCE(v_latest_type, 'mandatory'),
        p_result,
        NULLIF(TRIM(BOTH FROM COALESCE(p_notes, '')), '')
    );
END;
$function$;

REVOKE ALL ON FUNCTION public.record_order_verification(uuid, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.record_order_verification(uuid, text, text) TO authenticated;

-- 4. Update checkout_cart to evaluate store verification policy upon order creation
CREATE OR REPLACE FUNCTION public.checkout_cart(
    p_session_id uuid,
    p_payment_method text,
    p_idempotency_key uuid
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
    v_customer_id uuid;
    v_store_id uuid;
    v_session_status text;
    v_expires_at timestamptz;

    v_online_enabled boolean;
    v_cashier_enabled boolean;

    v_existing_order uuid;

    v_subtotal numeric(12,2) := 0;
    v_total numeric(12,2);

    v_cart_count integer;
    v_valid_count integer := 0;

    v_item record;
    v_order_id uuid;
BEGIN
    IF (SELECT auth.uid()) IS NULL THEN
        RAISE EXCEPTION 'Authentication required';
    END IF;

    IF p_session_id IS NULL
       OR p_idempotency_key IS NULL
       OR p_payment_method IS NULL
       OR p_payment_method NOT IN ('online', 'cashier') THEN
        RAISE EXCEPTION 'Invalid checkout request';
    END IF;

    PERFORM pg_catalog.pg_advisory_xact_lock(
        pg_catalog.hashtextextended(p_idempotency_key::text, 0)
    );

    SELECT o.id
    INTO v_existing_order
    FROM public.orders o
    WHERE o.idempotency_key = p_idempotency_key;

    IF FOUND THEN
        IF NOT EXISTS (
            SELECT 1
            FROM public.orders o
            WHERE o.id = v_existing_order
              AND o.customer_id = (SELECT auth.uid())
              AND o.shopping_session_id = p_session_id
              AND o.payment_method = p_payment_method
        ) THEN
            RAISE EXCEPTION
                'Idempotency key reused for a different request';
        END IF;

        RETURN v_existing_order;
    END IF;

    SELECT
        ss.customer_id,
        ss.store_id,
        ss.status,
        ss.expires_at
    INTO
        v_customer_id,
        v_store_id,
        v_session_status,
        v_expires_at
    FROM public.shopping_sessions ss
    WHERE ss.id = p_session_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Shopping session not found';
    END IF;

    IF v_customer_id <> (SELECT auth.uid()) THEN
        RAISE EXCEPTION 'Not authorized for this session';
    END IF;

    IF v_session_status <> 'active'
       OR v_expires_at <= now() THEN
        RAISE EXCEPTION 'Shopping session is inactive or expired';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM public.stores s
        WHERE s.id = v_store_id
          AND s.is_active = true
    ) THEN
        RAISE EXCEPTION 'Store is unavailable';
    END IF;

    SELECT
        ps.online_payment_enabled,
        ps.cashier_payment_enabled
    INTO
        v_online_enabled,
        v_cashier_enabled
    FROM public.store_payment_settings ps
    WHERE ps.store_id = v_store_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Store payment settings not configured';
    END IF;

    IF p_payment_method = 'online' AND NOT v_online_enabled THEN
        RAISE EXCEPTION 'Online payment is disabled at this store';
    END IF;

    IF p_payment_method = 'cashier' AND NOT v_cashier_enabled THEN
        RAISE EXCEPTION 'Cashier payment is disabled at this store';
    END IF;

    SELECT count(*)
    INTO v_cart_count
    FROM public.cart_items
    WHERE session_id = p_session_id;

    FOR v_item IN
        SELECT
            ci.store_product_id,
            ci.quantity,
            sp.price,
            sp.currency_code,
            i.on_hand,
            i.reserved
        FROM public.cart_items ci
        JOIN public.store_products sp
            ON sp.id = ci.store_product_id
        JOIN public.products p
            ON p.id = sp.product_id
        JOIN public.inventory i
            ON i.store_product_id = sp.id
        WHERE ci.session_id = p_session_id
          AND sp.store_id = v_store_id
          AND sp.is_available = true
          AND p.is_active = true
        ORDER BY ci.store_product_id
        FOR UPDATE OF sp, i
    LOOP
        v_valid_count := v_valid_count + 1;

        IF v_item.quantity > (v_item.on_hand - v_item.reserved) THEN
            RAISE EXCEPTION
                'Insufficient stock for one or more cart items';
        END IF;

        IF v_item.currency_code <> 'INR' THEN
            RAISE EXCEPTION 'Unsupported currency in cart';
        END IF;

        v_subtotal :=
            v_subtotal + (v_item.quantity * v_item.price);
    END LOOP;

    IF v_cart_count = 0 OR v_valid_count <> v_cart_count THEN
        RAISE EXCEPTION
            'Cart is empty or contains unavailable products';
    END IF;

    v_total := v_subtotal;

    INSERT INTO public.orders (
        customer_id,
        store_id,
        shopping_session_id,
        status,
        payment_method,
        currency_code,
        subtotal,
        tax_amount,
        discount_amount,
        total_amount,
        idempotency_key
    )
    VALUES (
        v_customer_id,
        v_store_id,
        p_session_id,
        CASE
            WHEN p_payment_method = 'cashier'
                THEN 'awaiting_cashier_payment'
            ELSE 'awaiting_payment'
        END,
        p_payment_method,
        'INR',
        v_subtotal,
        0,
        0,
        v_total,
        p_idempotency_key
    )
    RETURNING id INTO v_order_id;

    FOR v_item IN
        SELECT
            ci.store_product_id,
            ci.quantity,
            sp.product_id,
            sp.sku,
            sp.price,
            sp.currency_code,
            p.name,
            p.brand,
            pb.barcode
        FROM public.cart_items ci
        JOIN public.store_products sp
            ON sp.id = ci.store_product_id
        JOIN public.products p
            ON p.id = sp.product_id
        LEFT JOIN LATERAL (
            SELECT b.barcode
            FROM public.product_barcodes b
            WHERE b.product_id = p.id
            ORDER BY b.created_at
            LIMIT 1
        ) pb ON true
        WHERE ci.session_id = p_session_id
        ORDER BY ci.store_product_id
    LOOP
        INSERT INTO public.order_items (
            order_id,
            product_id,
            store_product_id,
            product_name,
            brand,
            barcode,
            sku,
            quantity,
            unit_price,
            line_total,
            currency_code
        )
        VALUES (
            v_order_id,
            v_item.product_id,
            v_item.store_product_id,
            v_item.name,
            v_item.brand,
            v_item.barcode,
            v_item.sku,
            v_item.quantity,
            v_item.price,
            v_item.quantity * v_item.price,
            v_item.currency_code
        );

        UPDATE public.inventory
        SET
            reserved = reserved + v_item.quantity,
            updated_at = now()
        WHERE store_product_id = v_item.store_product_id;
    END LOOP;

    INSERT INTO public.payments (
        order_id,
        method,
        status,
        amount,
        currency_code,
        idempotency_key
    )
    VALUES (
        v_order_id,
        p_payment_method,
        'pending',
        v_total,
        'INR',
        p_idempotency_key
    );

    UPDATE public.shopping_sessions
    SET
        status = 'checked_out',
        updated_at = now()
    WHERE id = p_session_id;

    PERFORM public.evaluate_order_verification(v_order_id);

    RETURN v_order_id;
END;
$function$;

-- 5. Update confirm_cashier_payment to enforce passing verification when required
CREATE OR REPLACE FUNCTION public.confirm_cashier_payment(p_order_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
    v_store_id uuid;
    v_order_status text;
    v_method text;

    v_payment_id uuid;
    v_payment_status text;
    v_latest_verification_result text;
BEGIN
    IF (SELECT auth.uid()) IS NULL THEN
        RAISE EXCEPTION 'Authentication required';
    END IF;

    SELECT
        o.store_id,
        o.status,
        o.payment_method
    INTO
        v_store_id,
        v_order_status,
        v_method
    FROM public.orders o
    WHERE o.id = p_order_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Order not found';
    END IF;

    SELECT p.id, p.status
    INTO v_payment_id, v_payment_status
    FROM public.payments p
    WHERE p.order_id = p_order_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Order payment not found';
    END IF;

    IF NOT public.has_store_role(
        v_store_id,
        ARRAY['owner', 'manager', 'staff']
    ) THEN
        RAISE EXCEPTION 'Not authorized to confirm payment';
    END IF;

    IF v_method <> 'cashier' THEN
        RAISE EXCEPTION 'This is not a cashier payment';
    END IF;

    IF v_order_status = 'paid' THEN
        IF v_payment_status <> 'paid' THEN
            RAISE EXCEPTION
                'Order and payment status are inconsistent';
        END IF;

        IF NOT EXISTS (
            SELECT 1
            FROM public.orders o
            WHERE o.id = p_order_id
              AND o.inventory_finalized_at IS NOT NULL
        ) THEN
            RAISE EXCEPTION
                'Paid order inventory is not finalized';
        END IF;

        RETURN;
    END IF;

    IF v_order_status <> 'awaiting_cashier_payment'
       OR v_payment_status <> 'pending' THEN
        RAISE EXCEPTION
            'Order or payment is not awaiting confirmation';
    END IF;

    -- Block payment confirmation if an active verification check has not passed
    SELECT ve.result
    INTO v_latest_verification_result
    FROM public.verification_events ve
    WHERE ve.order_id = p_order_id
    ORDER BY ve.created_at DESC
    LIMIT 1;

    IF v_latest_verification_result IS NOT NULL
       AND v_latest_verification_result <> 'passed' THEN
        RAISE EXCEPTION
            'Order requires passed staff verification before confirming payment';
    END IF;

    UPDATE public.payments
    SET
        status = 'paid',
        confirmed_by = (SELECT auth.uid()),
        confirmed_at = now(),
        updated_at = now()
    WHERE id = v_payment_id
      AND status = 'pending';

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Payment confirmation failed';
    END IF;

    UPDATE public.orders
    SET
        status = 'paid',
        paid_at = now(),
        updated_at = now()
    WHERE id = p_order_id
      AND status = 'awaiting_cashier_payment';

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Order status update failed';
    END IF;

    PERFORM public.finalize_paid_order(p_order_id);
END;
$function$;

COMMIT;