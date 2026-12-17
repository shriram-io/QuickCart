GRANT SELECT, UPDATE ON public.stores TO authenticated;

DROP POLICY IF EXISTS "Store owners and managers can update their store" ON public.stores;

CREATE POLICY "Store owners and managers can update their store"
  ON public.stores
  FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.store_members sm
      WHERE sm.store_id = stores.id
        AND sm.user_id = auth.uid()
        AND sm.role IN ('owner', 'manager')
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.store_members sm
      WHERE sm.store_id = stores.id
        AND sm.user_id = auth.uid()
        AND sm.role IN ('owner', 'manager')
    )
  );