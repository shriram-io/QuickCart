import { describe, expect, it } from 'vitest'
import {
  evaluateSubscriptionQuotas,
  slugifyBranchName,
} from '../../src/lib/tenantSubscription'

describe('slugifyBranchName', () => {
  it('normalizes branch names into clean URL-safe slugs', () => {
    expect(slugifyBranchName('  Deolai Fresh Mart #2!  ')).toBe(
      'deolai-fresh-mart-2',
    )
    expect(slugifyBranchName('CIDCO N-5 Express')).toBe('cidco-n-5-express')
  })
})

describe('evaluateSubscriptionQuotas', () => {
  it('allows branch creation when subscription is active/trialing and under max_stores', () => {
    const result = evaluateSubscriptionQuotas(
      {
        status: 'trialing',
        max_stores: 3,
        monthly_order_limit: 2500,
      },
      1,
      500,
    )

    expect(result.isBillingActive).toBe(true)
    expect(result.canCreateBranch).toBe(true)
    expect(result.storesRemaining).toBe(2)
    expect(result.orderUsagePercent).toBe(20)
    expect(result.isNearOrderLimit).toBe(false)
  })

  it('blocks branch creation when store quota is reached or billing is past_due', () => {
    const atLimit = evaluateSubscriptionQuotas(
      {
        status: 'active',
        max_stores: 2,
        monthly_order_limit: 1000,
      },
      2,
      850,
    )
    expect(atLimit.canCreateBranch).toBe(false)
    expect(atLimit.storesRemaining).toBe(0)
    expect(atLimit.isNearOrderLimit).toBe(true)

    const pastDue = evaluateSubscriptionQuotas(
      {
        status: 'past_due',
        max_stores: 5,
        monthly_order_limit: 5000,
      },
      1,
      100,
    )
    expect(pastDue.isBillingActive).toBe(false)
    expect(pastDue.canCreateBranch).toBe(false)
  })
})