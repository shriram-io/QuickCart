BEGIN;

CREATE OR REPLACE FUNCTION public.upsert_store_catalog_product(
    p_store_id uuid,
    p_name text,
    p_price numeric,
    p_sku text DEFAULT NULL,
    p_barcode text DEFAULT NULL,
    p_barcode_format text DEFAULT NULL,
    p_brand text DEFAULT NULL,
    p_category text DEFAULT NULL,
    p_unit_label text DEFAULT NULL,
    p_image_url text DEFAULT NULL,
    p_currency_code text DEFAULT 'INR'
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
    v_clean_name text;
    v_clean_barcode text;
    v_clean_sku text;
    v_product_id uuid;
    v_store_product_id uuid;
BEGIN
    IF (SELECT auth.uid()) IS NULL THEN
        RAISE EXCEPTION 'Authentication required';
    END IF;

    IF p_store_id IS NULL OR NOT public.has_store_role(
        p_store_id,
        ARRAY['owner'::text, 'manager'::text]
    ) THEN
        RAISE EXCEPTION 'Only store owners and managers can manage products';
    END IF;

    v_clean_name := NULLIF(TRIM(BOTH FROM COALESCE(p_name, '')), '');
    IF v_clean_name IS NULL THEN
        RAISE EXCEPTION 'Product name is required';
    END IF;

    IF p_price IS NULL OR p_price < 0 THEN
        RAISE EXCEPTION 'Product price must be zero or greater';
    END IF;

    IF COALESCE(p_currency_code, 'INR') <> 'INR' THEN
        RAISE EXCEPTION 'Only INR currency is currently supported';
    END IF;

    v_clean_barcode := NULLIF(TRIM(BOTH FROM COALESCE(p_barcode, '')), '');
    v_clean_sku := NULLIF(TRIM(BOTH FROM COALESCE(p_sku, '')), '');

    -- Reuse existing active product if barcode already exists globally
    IF v_clean_barcode IS NOT NULL THEN
        SELECT pb.product_id
        INTO v_product_id
        FROM public.product_barcodes pb
        JOIN public.products p ON p.id = pb.product_id
        WHERE pb.barcode = v_clean_barcode
          AND p.is_active = true
        LIMIT 1;
    END IF;

    IF v_product_id IS NULL THEN
        INSERT INTO public.products (
            name,
            brand,
            category,
            unit_label,
            image_url,
            is_active
        )
        VALUES (
            v_clean_name,
            NULLIF(TRIM(BOTH FROM COALESCE(p_brand, '')), ''),
            NULLIF(TRIM(BOTH FROM COALESCE(p_category, '')), ''),
            NULLIF(TRIM(BOTH FROM COALESCE(p_unit_label, '')), ''),
            NULLIF(TRIM(BOTH FROM COALESCE(p_image_url, '')), ''),
            true
        )
        RETURNING id INTO v_product_id;

        IF v_clean_barcode IS NOT NULL THEN
            INSERT INTO public.product_barcodes (
                product_id,
                barcode,
                barcode_format
            )
            VALUES (
                v_product_id,
                v_clean_barcode,
                NULLIF(TRIM(BOTH FROM COALESCE(p_barcode_format, '')), '')
            );
        END IF;
    END IF;

    -- Link or update store_products entry for this store
    SELECT sp.id
    INTO v_store_product_id
    FROM public.store_products sp
    WHERE sp.store_id = p_store_id
      AND sp.product_id = v_product_id
    FOR UPDATE;

    IF FOUND THEN
        UPDATE public.store_products
        SET
            sku = COALESCE(v_clean_sku, sku),
            price = p_price,
            currency_code = 'INR',
            is_available = true,
            updated_at = now()
        WHERE id = v_store_product_id;
    ELSE
        INSERT INTO public.store_products (
            store_id,
            product_id,
            sku,
            price,
            currency_code,
            is_available
        )
        VALUES (
            p_store_id,
            v_product_id,
            v_clean_sku,
            p_price,
            'INR',
            true
        )
        RETURNING id INTO v_store_product_id;
    END IF;

    RETURN v_store_product_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.upsert_store_catalog_product(
    uuid, text, numeric, text, text, text, text, text, text, text, text
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.upsert_store_catalog_product(
    uuid, text, numeric, text, text, text, text, text, text, text, text
) TO authenticated;

CREATE OR REPLACE FUNCTION public.add_store_product_barcode(
    p_store_id uuid,
    p_product_id uuid,
    p_barcode text,
    p_barcode_format text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
    v_clean_barcode text;
    v_barcode_id uuid;
BEGIN
    IF (SELECT auth.uid()) IS NULL THEN
        RAISE EXCEPTION 'Authentication required';
    END IF;

    IF p_store_id IS NULL OR NOT public.has_store_role(
        p_store_id,
        ARRAY['owner'::text, 'manager'::text]
    ) THEN
        RAISE EXCEPTION 'Only store owners and managers can manage barcodes';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM public.store_products sp
        WHERE sp.store_id = p_store_id
          AND sp.product_id = p_product_id
    ) THEN
        RAISE EXCEPTION 'Product is not linked to this store';
    END IF;

    v_clean_barcode := NULLIF(TRIM(BOTH FROM COALESCE(p_barcode, '')), '');
    IF v_clean_barcode IS NULL THEN
        RAISE EXCEPTION 'Barcode value is required';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM public.product_barcodes pb
        WHERE pb.barcode = v_clean_barcode
    ) THEN
        RAISE EXCEPTION 'This barcode is already registered';
    END IF;

    INSERT INTO public.product_barcodes (
        product_id,
        barcode,
        barcode_format
    )
    VALUES (
        p_product_id,
        v_clean_barcode,
        NULLIF(TRIM(BOTH FROM COALESCE(p_barcode_format, '')), '')
    )
    RETURNING id INTO v_barcode_id;

    RETURN v_barcode_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.add_store_product_barcode(uuid, uuid, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.add_store_product_barcode(uuid, uuid, text, text) TO authenticated;

COMMIT;
