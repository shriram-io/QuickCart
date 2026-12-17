CREATE OR REPLACE FUNCTION public.remove_store_catalog_product(
  p_store_id uuid,
  p_store_product_id uuid
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_has_orders boolean;
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (
    SELECT 1
    FROM public.store_members sm
    WHERE sm.store_id = p_store_id
      AND sm.user_id = auth.uid()
      AND sm.role IN ('owner', 'manager')
  ) THEN
    RAISE EXCEPTION 'Only store owners or managers can remove catalog products';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.store_products sp
    WHERE sp.id = p_store_product_id
      AND sp.store_id = p_store_id
  ) THEN
    RAISE EXCEPTION 'Store product not found';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.order_items oi
    WHERE oi.store_product_id = p_store_product_id
  ) INTO v_has_orders;

  IF v_has_orders THEN
    UPDATE public.store_products
    SET is_available = false,
        updated_at = now()
    WHERE id = p_store_product_id
      AND store_id = p_store_id;

    RETURN 'hidden';
  END IF;

  DELETE FROM public.inventory_movements im
  USING public.inventory inv
  WHERE im.inventory_id = inv.id
    AND inv.store_product_id = p_store_product_id;

  DELETE FROM public.inventory
  WHERE store_product_id = p_store_product_id;

  DELETE FROM public.store_products
  WHERE id = p_store_product_id
    AND store_id = p_store_id;

  RETURN 'deleted';
END;
$$;

GRANT EXECUTE ON FUNCTION public.remove_store_catalog_product(uuid, uuid) TO authenticated;