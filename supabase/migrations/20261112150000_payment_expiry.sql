
BEGIN;

-- =========================================================
-- 1. ADD PAYMENT EXPIRY COLUMNS
-- =========================================================

ALTER TABLE public.orders
    ADD COLUMN IF NOT EXISTS payment_expires_at timestamptz,
    ADD COLUMN IF NOT EXISTS expired_at timestamptz;


-- =========================================================
-- 2. ENSURE EXPIRED TIMESTAMP CONSISTENCY
-- =========================================================

DO $migration$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_catalog.pg_constraint
        WHERE conrelid = 'public.orders'::regclass
          AND conname = 'orders_expired_timestamp_check'
    ) THEN
        ALTER TABLE public.orders
        ADD CONSTRAINT orders_expired_timestamp_check
        CHECK (
            (status = 'expired' AND expired_at IS NOT NULL)
            OR
            (status <> 'expired' AND expired_at IS NULL)
        );
    END IF;
END;
$migration$;


-- =========================================================
-- 3. SET EXPIRY WHEN AN ONLINE ORDER IS CREATED
-- =========================================================

CREATE OR REPLACE FUNCTION public.set_order_payment_expiry()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
BEGIN
    IF NEW.payment_method = 'online'
       AND NEW.status = 'awaiting_payment' THEN

        NEW.payment_expires_at := now() + interval '15 minutes';

    ELSE
        NEW.payment_expires_at := NULL;
    END IF;

    NEW.expired_at := NULL;

    RETURN NEW;
END;
$function$;

DO $migration$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_catalog.pg_trigger t
        JOIN pg_catalog.pg_class c
            ON c.oid = t.tgrelid
        JOIN pg_catalog.pg_namespace n
            ON n.oid = c.relnamespace
        WHERE n.nspname = 'public'
          AND c.relname = 'orders'
          AND t.tgname = 'orders_set_payment_expiry'
          AND NOT t.tgisinternal
    ) THEN
        CREATE TRIGGER orders_set_payment_expiry
        BEFORE INSERT ON public.orders
        FOR EACH ROW
        EXECUTE FUNCTION public.set_order_payment_expiry();
    END IF;
END;
$migration$;

REVOKE ALL ON FUNCTION public.set_order_payment_expiry()
FROM PUBLIC, anon, authenticated, service_role;


-- =========================================================
-- 4. INDEX FOR EXPIRY WORKER
-- =========================================================

CREATE INDEX IF NOT EXISTS orders_payment_expiry_idx
ON public.orders (payment_expires_at, id)
WHERE status = 'awaiting_payment'
  AND payment_method = 'online';


-- =========================================================
-- 5. EXPIRE UNPAID ONLINE ORDERS SAFELY
-- =========================================================

CREATE OR REPLACE FUNCTION public.expire_unpaid_orders()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
    v_order record;

    v_payment_id uuid;
    v_payment_status text;

    v_item record;

    v_inventory_id uuid;
    v_reserved integer;

    v_expired_count integer := 0;
BEGIN
    -- Lock eligible orders first.
    -- SKIP LOCKED prevents waiting on orders being processed elsewhere.
    FOR v_order IN
        SELECT
            o.id,
            o.store_id,
            o.status
        FROM public.orders o
        WHERE o.status = 'awaiting_payment'
          AND o.payment_method = 'online'
          AND o.payment_expires_at IS NOT NULL
          AND o.payment_expires_at <= now()
        ORDER BY o.payment_expires_at, o.id
        FOR UPDATE OF o SKIP LOCKED
    LOOP

        -- Lock the payment second.
        SELECT
            p.id,
            p.status
        INTO
            v_payment_id,
            v_payment_status
        FROM public.payments p
        WHERE p.order_id = v_order.id
        FOR UPDATE;

        IF NOT FOUND THEN
            RAISE EXCEPTION
                'Payment missing for order %', v_order.id;
        END IF;

        IF v_payment_status <> 'pending' THEN
            RAISE EXCEPTION
                'Unexpected payment status for order %: %',
                v_order.id,
                v_payment_status;
        END IF;

        -- Do not silently skip incomplete order items.
        IF NOT EXISTS (
            SELECT 1
            FROM public.order_items oi
            WHERE oi.order_id = v_order.id
        ) THEN
            RAISE EXCEPTION
                'Order % contains no items', v_order.id;
        END IF;

        IF EXISTS (
            SELECT 1
            FROM public.order_items oi
            LEFT JOIN public.store_products sp
                ON sp.id = oi.store_product_id
               AND sp.store_id = v_order.store_id
            WHERE oi.order_id = v_order.id
              AND (
                  oi.store_product_id IS NULL
                  OR sp.id IS NULL
              )
        ) THEN
            RAISE EXCEPTION
                'Order % contains a missing or invalid store product reference',
                v_order.id;
        END IF;

        -- Aggregate duplicate store product references.
        -- Lock inventory in deterministic order.
        FOR v_item IN
            SELECT
                oi.store_product_id,
                sum(oi.quantity)::integer AS quantity
            FROM public.order_items oi
            WHERE oi.order_id = v_order.id
            GROUP BY oi.store_product_id
            ORDER BY oi.store_product_id
        LOOP

            SELECT
                i.id,
                i.reserved
            INTO
                v_inventory_id,
                v_reserved
            FROM public.inventory i
            WHERE i.store_product_id = v_item.store_product_id
            FOR UPDATE;

            IF NOT FOUND THEN
                RAISE EXCEPTION
                    'Inventory record missing for store product %',
                    v_item.store_product_id;
            END IF;

            IF v_reserved < v_item.quantity THEN
                RAISE EXCEPTION
                    'Reserved inventory inconsistent for store product %',
                    v_item.store_product_id;
            END IF;

            -- Release reservation only.
            -- Do not change on_hand or create a sale movement.
            UPDATE public.inventory
            SET
                reserved = reserved - v_item.quantity,
                updated_at = now()
            WHERE id = v_inventory_id;

        END LOOP;

        -- Cancel the pending payment.
        UPDATE public.payments
        SET
            status = 'cancelled',
            updated_at = now()
        WHERE id = v_payment_id
          AND status = 'pending';

        IF NOT FOUND THEN
            RAISE EXCEPTION
                'Could not cancel payment for order %',
                v_order.id;
        END IF;

        -- Mark the order expired.
        UPDATE public.orders
        SET
            status = 'expired',
            expired_at = now(),
            updated_at = now()
        WHERE id = v_order.id
          AND status = 'awaiting_payment';

        IF NOT FOUND THEN
            RAISE EXCEPTION
                'Could not expire order %',
                v_order.id;
        END IF;

        v_expired_count := v_expired_count + 1;

    END LOOP;

    RETURN v_expired_count;
END;
$function$;


-- =========================================================
-- 6. RESTRICT EXPIRY FUNCTION EXECUTION
-- =========================================================

REVOKE ALL ON FUNCTION public.expire_unpaid_orders()
FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.expire_unpaid_orders()
TO postgres;

COMMIT;
