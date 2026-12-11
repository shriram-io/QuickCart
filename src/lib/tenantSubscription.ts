export type OrganizationSummary = {
  id: string
  name: string
  slug: string
  status: 'active' | 'suspended' | 'archived'
}

export type SubscriptionSummary = {
  id: string
  organization_id: string
  plan_code: string
  plan_name: string
  status: 'trialing' | 'active' | 'past_due' | 'canceled' | 'paused'
  max_stores: number
  monthly_order_limit: number
  current_period_start: string
  current_period_end: string
}

export type PlanQuotaEvaluation = {
  isBillingActive: boolean
  canCreateBranch: boolean
  storesUsed: number
  storesRemaining: number
  monthlyOrdersUsed: number
  orderUsagePercent: number
  isNearOrderLimit: boolean
}

export function slugifyBranchName(rawName: string): string {
  return rawName
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
}

export function evaluateSubscriptionQuotas(
  subscription: Pick<
    SubscriptionSummary,
    'status' | 'max_stores' | 'monthly_order_limit'
  >,
  activeStoreCount: number,
  monthlyOrderCount: number,
): PlanQuotaEvaluation {
  const isBillingActive =
    subscription.status === 'trialing' || subscription.status === 'active'
  const storesUsed = Math.max(0, Math.floor(activeStoreCount))
  const storesRemaining = Math.max(0, subscription.max_stores - storesUsed)
  const monthlyOrdersUsed = Math.max(0, Math.floor(monthlyOrderCount))
  const orderUsagePercent =
    subscription.monthly_order_limit > 0
      ? Math.min(
          100,
          Math.round(
            (monthlyOrdersUsed / subscription.monthly_order_limit) * 100,
          ),
        )
      : 0

  return {
    isBillingActive,
    canCreateBranch: isBillingActive && storesRemaining > 0,
    storesUsed,
    storesRemaining,
    monthlyOrdersUsed,
    orderUsagePercent,
    isNearOrderLimit: orderUsagePercent >= 80,
  }
}
