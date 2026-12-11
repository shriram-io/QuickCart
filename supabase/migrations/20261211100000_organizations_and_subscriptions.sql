-- Day 5: Multi-Organization & Subscription Foundation (FC-12, FC-13, FR-024, FR-028)
BEGIN;

-- 1. Organizations (tenant root above stores/branches)
CREATE TABLE IF NOT EXISTS public.organizations (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name text NOT NULL CHECK (char_length(trim(name)) > 0),
    slug text NOT NULL UNIQUE CHECK (char_length(trim(slug)) > 0),
    status text NOT NULL DEFAULT 'active'
        CHECK (status IN ('active', 'suspended', 'archived')),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2. Organization-level memberships (chain_admin / billing_owner / member)
CREATE TABLE IF NOT EXISTS public.organization_members (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    role text NOT NULL DEFAULT 'chain_admin'
        CHECK (role IN ('chain_admin', 'billing_owner', 'member')),
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (organization_id, user_id)
);

-- 3. Subscriptions & configurable plan limits (no hardcoded pricing in app logic)
CREATE TABLE IF NOT EXISTS public.subscriptions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id uuid NOT NULL UNIQUE REFERENCES public.organizations(id) ON DELETE CASCADE,
    plan_code text NOT NULL DEFAULT 'pilot_starter',
    plan_name text NOT NULL DEFAULT 'Pilot Starter',
    status text NOT NULL DEFAULT 'trialing'
        CHECK (status IN ('trialing', 'active', 'past_due', 'canceled', 'paused')),
    billing_provider text,
    billing_reference text,
    max_stores integer NOT NULL DEFAULT 3 CHECK (max_stores >= 1),
    monthly_order_limit integer NOT NULL DEFAULT 2500 CHECK (monthly_order_limit >= 1),
    current_period_start timestamptz NOT NULL DEFAULT date_trunc('month', now()),
    current_period_end timestamptz NOT NULL DEFAULT (date_trunc('month', now()) + interval '1 month'),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

-- 4. Usage events for metered SaaS tracking (idempotent per event key)
CREATE TABLE IF NOT EXISTS public.usage_events (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    store_id uuid REFERENCES public.stores(id) ON DELETE SET NULL,
    event_type text NOT NULL CHECK (char_length(trim(event_type)) > 0),
    quantity integer NOT NULL DEFAULT 1 CHECK (quantity >= 1),
    idempotency_key text NOT NULL UNIQUE,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_usage_events_org_created
    ON public.usage_events (organization_id, created_at DESC);

-- 5. Link stores to organizations
ALTER TABLE public.stores
    ADD COLUMN IF NOT EXISTS organization_id uuid REFERENCES public.organizations(id) ON DELETE RESTRICT;

CREATE INDEX IF NOT EXISTS idx_stores_organization_id
    ON public.stores (organization_id);

-- 6. Backfill default organization for existing stores & owners
DO $$
DECLARE
    v_default_org_id uuid;
BEGIN
    SELECT id INTO v_default_org_id
    FROM public.organizations
    WHERE slug = 'quickcart-retail-group'
    LIMIT 1;

    IF v_default_org_id IS NULL THEN
        INSERT INTO public.organizations (name, slug, status)
        VALUES ('QuickCart Retail Group', 'quickcart-retail-group', 'active')
        RETURNING id INTO v_default_org_id;
    END IF;

    UPDATE public.stores
    SET organization_id = v_default_org_id
    WHERE organization_id IS NULL;

    INSERT INTO public.subscriptions (
        organization_id,
        plan_code,
        plan_name,
        status,
        max_stores,
        monthly_order_limit
    )
    VALUES (
        v_default_org_id,
        'pilot_starter',
        'Pilot Starter',
        'trialing',
        3,
        2500
    )
    ON CONFLICT (organization_id) DO NOTHING;

    INSERT INTO public.organization_members (organization_id, user_id, role)
    SELECT DISTINCT s.organization_id, sm.user_id, 'chain_admin'
    FROM public.store_members sm
    JOIN public.stores s ON s.id = sm.store_id
    WHERE sm.role = 'owner'
      AND s.organization_id IS NOT NULL
    ON CONFLICT (organization_id, user_id) DO NOTHING;
END $$;

-- 7. Helper function for organization-level authorization
CREATE OR REPLACE FUNCTION public.has_org_role(p_org_id uuid, p_roles text[])
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.organization_members om
        WHERE om.organization_id = p_org_id
          AND om.user_id = auth.uid()
          AND om.role = ANY (p_roles)
    );
$$;

REVOKE ALL ON FUNCTION public.has_org_role(uuid, text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.has_org_role(uuid, text[]) TO authenticated;

-- 8. Server-side RPC to create a new store/branch inside an organization (respecting subscription max_stores)
CREATE OR REPLACE FUNCTION public.create_organization_branch(
    p_organization_id uuid,
    p_name text,
    p_slug text,
    p_city text DEFAULT NULL,
    p_state text DEFAULT NULL,
    p_address_line text DEFAULT NULL,
    p_phone text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_clean_name text := trim(COALESCE(p_name, ''));
    v_clean_slug text := lower(trim(COALESCE(p_slug, '')));
    v_max_stores integer;
    v_current_stores integer;
    v_new_store_id uuid;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Authentication required';
    END IF;

    IF NOT public.has_org_role(p_organization_id, ARRAY['chain_admin', 'billing_owner']) THEN
        RAISE EXCEPTION 'Only chain administrators can create new branches';
    END IF;

    IF v_clean_name = '' OR v_clean_slug = '' THEN
        RAISE EXCEPTION 'Branch name and slug code are required';
    END IF;

    SELECT max_stores INTO v_max_stores
    FROM public.subscriptions
    WHERE organization_id = p_organization_id
      AND status IN ('trialing', 'active');

    IF v_max_stores IS NULL THEN
        RAISE EXCEPTION 'An active or trialing organization subscription is required';
    END IF;

    SELECT count(*)::integer INTO v_current_stores
    FROM public.stores
    WHERE organization_id = p_organization_id
      AND is_active = true;

    IF v_current_stores >= v_max_stores THEN
        RAISE EXCEPTION 'Branch limit reached (% of % stores used on current plan)', v_current_stores, v_max_stores;
    END IF;

    INSERT INTO public.stores (
        organization_id,
        name,
        slug,
        city,
        state,
        address_line,
        phone,
        is_active
    )
    VALUES (
        p_organization_id,
        v_clean_name,
        v_clean_slug,
        NULLIF(trim(COALESCE(p_city, '')), ''),
        NULLIF(trim(COALESCE(p_state, '')), ''),
        NULLIF(trim(COALESCE(p_address_line, '')), ''),
        NULLIF(trim(COALESCE(p_phone, '')), ''),
        true
    )
    RETURNING id INTO v_new_store_id;

    -- Assign the creating chain admin as store owner and initialize default settings
    INSERT INTO public.store_members (store_id, user_id, role)
    VALUES (v_new_store_id, auth.uid(), 'owner')
    ON CONFLICT DO NOTHING;

    INSERT INTO public.store_payment_settings (store_id, cashier_payment_enabled, online_payment_enabled)
    VALUES (v_new_store_id, true, false)
    ON CONFLICT (store_id) DO NOTHING;

    INSERT INTO public.store_verification_settings (store_id, policy_mode)
    VALUES (v_new_store_id, 'mandatory')
    ON CONFLICT (store_id) DO NOTHING;

    RETURN v_new_store_id;
END;
$$;

REVOKE ALL ON FUNCTION public.create_organization_branch(uuid, text, text, text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_organization_branch(uuid, text, text, text, text, text, text) TO authenticated;

-- 9. Enable RLS & Grants
ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organization_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.usage_events ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON public.organizations TO authenticated;
GRANT SELECT ON public.organization_members TO authenticated;
GRANT SELECT ON public.subscriptions TO authenticated;
GRANT SELECT ON public.usage_events TO authenticated;

DROP POLICY IF EXISTS "Org members and store staff can read organization" ON public.organizations;
CREATE POLICY "Org members and store staff can read organization"
    ON public.organizations
    FOR SELECT
    TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.organization_members om
            WHERE om.organization_id = organizations.id
              AND om.user_id = auth.uid()
        )
        OR EXISTS (
            SELECT 1
            FROM public.stores s
            JOIN public.store_members sm ON sm.store_id = s.id
            WHERE s.organization_id = organizations.id
              AND sm.user_id = auth.uid()
        )
    );

DROP POLICY IF EXISTS "Users can read own org memberships or chain admin can read all" ON public.organization_members;
CREATE POLICY "Users can read own org memberships or chain admin can read all"
    ON public.organization_members
    FOR SELECT
    TO authenticated
    USING (
        user_id = auth.uid()
        OR public.has_org_role(organization_id, ARRAY['chain_admin', 'billing_owner'])
    );

DROP POLICY IF EXISTS "Org members and store owners can read subscription" ON public.subscriptions;
CREATE POLICY "Org members and store owners can read subscription"
    ON public.subscriptions
    FOR SELECT
    TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.organization_members om
            WHERE om.organization_id = subscriptions.organization_id
              AND om.user_id = auth.uid()
        )
        OR EXISTS (
            SELECT 1
            FROM public.stores s
            JOIN public.store_members sm ON sm.store_id = s.id
            WHERE s.organization_id = subscriptions.organization_id
              AND sm.user_id = auth.uid()
              AND sm.role IN ('owner', 'manager')
        )
    );

DROP POLICY IF EXISTS "Org admins can read usage events" ON public.usage_events;
CREATE POLICY "Org admins can read usage events"
    ON public.usage_events
    FOR SELECT
    TO authenticated
    USING (
        public.has_org_role(organization_id, ARRAY['chain_admin', 'billing_owner'])
    );

COMMIT;