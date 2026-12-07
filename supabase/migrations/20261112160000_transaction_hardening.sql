
BEGIN;

-- =========================================================
-- 1. CHECKOUT: serialize idempotency keys and validate input
-- =========================================================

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

    -- Serialize requests using the same idempotency key.
    PERFORM pg_catalog.pg_advisory_xact_lock(
        pg_catalog.hashtextextended(p_idempotency_key::text, 0)
    );

    -- Check for an existing request after acquiring the lock.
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

    -- Lock the shopping session.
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

    -- Lock product prices and inventory in deterministic order.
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

    -- Save item snapshots and reserve inventory.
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

    RETURN v_order_id;
END;
$function$;


-- =========================================================
-- 2. CANCEL: lock order, payment, then inventory
-- =========================================================

CREATE OR REPLACE FUNCTION public.cancel_unpaid_order(
    p_order_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
    v_customer_id uuid;
    v_store_id uuid;
    v_order_status text;

    v_payment_id uuid;
    v_payment_status text;

    v_item record;
    v_inventory_id uuid;
    v_reserved integer;
BEGIN
    IF (SELECT auth.uid()) IS NULL THEN
        RAISE EXCEPTION 'Authentication required';
    END IF;

    SELECT
        o.customer_id,
        o.store_id,
        o.status
    INTO
        v_customer_id,
        v_store_id,
        v_order_status
    FROM public.orders o
    WHERE o.id = p_order_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Order not found';
    END IF;

    IF v_customer_id <> (SELECT auth.uid())
       AND NOT public.has_store_role(
           v_store_id,
           ARRAY['owner', 'manager']
       ) THEN
        RAISE EXCEPTION 'Not authorized to cancel order';
    END IF;

    -- Lock the payment after locking the order.
    SELECT p.id, p.status
    INTO v_payment_id, v_payment_status
    FROM public.payments p
    WHERE p.order_id = p_order_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Order payment not found';
    END IF;

    IF v_order_status = 'cancelled' THEN
        IF v_payment_status <> 'cancelled' THEN
            RAISE EXCEPTION
                'Cancelled order and payment states are inconsistent';
        END IF;

        RETURN;
    END IF;

    IF v_order_status NOT IN (
        'awaiting_payment',
        'awaiting_cashier_payment'
    ) OR v_payment_status <> 'pending' THEN
        RAISE EXCEPTION 'Only pending unpaid orders can be cancelled';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM public.order_items oi
        WHERE oi.order_id = p_order_id
    ) THEN
        RAISE EXCEPTION 'Order has no items';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM public.order_items oi
        WHERE oi.order_id = p_order_id
          AND oi.store_product_id IS NULL
    ) THEN
        RAISE EXCEPTION
            'Order contains an item with a missing store product reference';
    END IF;

    -- Aggregate quantities to handle repeated product references.
    FOR v_item IN
        SELECT
            oi.store_product_id,
            sum(oi.quantity)::integer AS quantity
        FROM public.order_items oi
        WHERE oi.order_id = p_order_id
        GROUP BY oi.store_product_id
        ORDER BY oi.store_product_id
    LOOP
        SELECT i.id, i.reserved
        INTO v_inventory_id, v_reserved
        FROM public.inventory i
        WHERE i.store_product_id = v_item.store_product_id
        FOR UPDATE;

        IF NOT FOUND OR v_reserved < v_item.quantity THEN
            RAISE EXCEPTION 'Reserved inventory is inconsistent';
        END IF;

        UPDATE public.inventory
        SET
            reserved = reserved - v_item.quantity,
            updated_at = now()
        WHERE id = v_inventory_id;
    END LOOP;

    UPDATE public.payments
    SET
        status = 'cancelled',
        updated_at = now()
    WHERE id = v_payment_id
      AND status = 'pending';

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Payment cancellation failed';
    END IF;

    UPDATE public.orders
    SET
        status = 'cancelled',
        cancelled_at = now(),
        updated_at = now()
    WHERE id = p_order_id
      AND status IN ('awaiting_payment', 'awaiting_cashier_payment');

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Order cancellation failed';
    END IF;
END;
$function$;


-- =========================================================
-- 3. CASHIER: explicit order -> payment lock sequence
-- =========================================================

CREATE OR REPLACE FUNCTION public.confirm_cashier_payment(
    p_order_id uuid
)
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


-- =========================================================
-- 4. ONLINE PAYMENT: explicit order -> payment lock sequence
-- =========================================================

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
BEGIN
    IF (SELECT auth.role()) IS DISTINCT FROM 'service_role' THEN
        RAISE EXCEPTION 'Service role required';
    END IF;

    IF p_payment_id IS NULL
       OR p_provider IS NULL
       OR length(trim(p_provider)) = 0
       OR p_provider_reference IS NULL
       OR length(trim(p_provider_reference)) = 0 THEN
        RAISE EXCEPTION 'Valid payment, provider and reference are required';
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

    IF v_payment_status = 'paid' THEN
        IF v_order_status <> 'paid'
           OR v_existing_provider IS DISTINCT FROM p_provider
           OR v_existing_reference IS DISTINCT FROM p_provider_reference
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
        provider = trim(p_provider),
        provider_reference = trim(p_provider_reference),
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


-- =========================================================
-- 5. FINALIZE: validate all items and aggregate inventory
-- =========================================================

CREATE OR REPLACE FUNCTION public.finalize_paid_order(
    p_order_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
    v_order_status text;
    v_store_id uuid;
    v_finalized_at timestamptz;

    v_payment_status text;

    v_item record;
    v_inventory_id uuid;
    v_on_hand integer;
    v_reserved integer;
BEGIN
    -- Lock order first.
    SELECT
        o.status,
        o.store_id,
        o.inventory_finalized_at
    INTO
        v_order_status,
        v_store_id,
        v_finalized_at
    FROM public.orders o
    WHERE o.id = p_order_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Order not found';
    END IF;

    IF v_order_status <> 'paid' THEN
        RAISE EXCEPTION 'Order is not paid';
    END IF;

    -- Lock payment second.
    SELECT p.status
    INTO v_payment_status
    FROM public.payments p
    WHERE p.order_id = p_order_id
    FOR UPDATE;

    IF NOT FOUND OR v_payment_status <> 'paid' THEN
        RAISE EXCEPTION 'Order payment has not been confirmed';
    END IF;

    IF v_finalized_at IS NOT NULL THEN
        RETURN;
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM public.order_items oi
        WHERE oi.order_id = p_order_id
    ) THEN
        RAISE EXCEPTION 'Order has no items';
    END IF;

    -- Never silently skip missing or incorrect product references.
    IF EXISTS (
        SELECT 1
        FROM public.order_items oi
        LEFT JOIN public.store_products sp
            ON sp.id = oi.store_product_id
           AND sp.store_id = v_store_id
        WHERE oi.order_id = p_order_id
          AND (
              oi.store_product_id IS NULL
              OR sp.id IS NULL
          )
    ) THEN
        RAISE EXCEPTION
            'Order contains a missing or invalid store product reference';
    END IF;

    -- Aggregate quantities before touching inventory.
    FOR v_item IN
        SELECT
            oi.store_product_id,
            sum(oi.quantity)::integer AS quantity
        FROM public.order_items oi
        WHERE oi.order_id = p_order_id
        GROUP BY oi.store_product_id
        ORDER BY oi.store_product_id
    LOOP
        SELECT
            i.id,
            i.on_hand,
            i.reserved
        INTO
            v_inventory_id,
            v_on_hand,
            v_reserved
        FROM public.inventory i
        WHERE i.store_product_id = v_item.store_product_id
        FOR UPDATE;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Inventory record missing';
        END IF;

        IF v_on_hand < v_item.quantity
           OR v_reserved < v_item.quantity THEN
            RAISE EXCEPTION 'Reserved inventory is inconsistent';
        END IF;

        UPDATE public.inventory
        SET
            on_hand = on_hand - v_item.quantity,
            reserved = reserved - v_item.quantity,
            updated_at = now()
        WHERE id = v_inventory_id;

        INSERT INTO public.inventory_movements (
            inventory_id,
            quantity_delta,
            quantity_after,
            reason,
            notes
        )
        VALUES (
            v_inventory_id,
            -v_item.quantity,
            v_on_hand - v_item.quantity,
            'sale',
            'Completed order ' || p_order_id::text
        );
    END LOOP;

    UPDATE public.orders
    SET
        inventory_finalized_at = now(),
        updated_at = now()
    WHERE id = p_order_id
      AND inventory_finalized_at IS NULL;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Could not mark inventory as finalized';
    END IF;
END;
$function$;


-- =========================================================
-- 6. RESTORE INTENDED FUNCTION EXECUTION PERMISSIONS
-- =========================================================

REVOKE ALL ON FUNCTION public.checkout_cart(uuid, text, uuid)
FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.checkout_cart(uuid, text, uuid)
TO authenticated;

REVOKE ALL ON FUNCTION public.cancel_unpaid_order(uuid)
FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.cancel_unpaid_order(uuid)
TO authenticated;

REVOKE ALL ON FUNCTION public.confirm_cashier_payment(uuid)
FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.confirm_cashier_payment(uuid)
TO authenticated;

REVOKE ALL ON FUNCTION public.record_verified_online_payment(uuid, text, text)
FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.record_verified_online_payment(uuid, text, text)
TO service_role;

REVOKE ALL ON FUNCTION public.finalize_paid_order(uuid)
FROM PUBLIC, anon, authenticated, service_role;

COMMIT;
