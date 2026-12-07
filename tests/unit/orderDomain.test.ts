import { describe, expect, it } from 'vitest'
import {
  calculateCartSummary,
  canConfirmCashierOrder,
  evaluateVerificationRequirement,
} from '../../src/lib/orderDomain'
import type { CartItem } from '../../src/types/shopping'

describe('calculateCartSummary', () => {
  it('computes authoritative subtotal and item count across cart lines', () => {
    const sampleCart: CartItem[] = [
      {
        id: 'item-1',
        session_id: 'sess-1',
        store_product_id: 'sp-1',
        quantity: 2,
        unit_price_at_add: 45.5,
        currency_code: 'INR',
        store_products: {
          sku: 'QC-MILK-001',
          products: {
            name: 'Whole Milk 500ml',
            brand: null,
            unit_label: '500ml',
            image_url: null,
          },
        },
      },
      {
        id: 'item-2',
        session_id: 'sess-1',
        store_product_id: 'sp-2',
        quantity: 3,
        unit_price_at_add: 20,
        currency_code: 'INR',
        store_products: {
          sku: 'QC-CHIPS-008',
          products: {
            name: 'Potato Chips 50g',
            brand: null,
            unit_label: '50g',
            image_url: null,
          },
        },
      },
    ]

    expect(calculateCartSummary(sampleCart)).toEqual({
      totalQuantity: 5,
      subtotal: 151,
    })
  })
})

describe('evaluateVerificationRequirement', () => {
  it('always requires verification under mandatory policy', () => {
    expect(
      evaluateVerificationRequirement(
        {
          policy_mode: 'mandatory',
          random_check_percent: 20,
          risk_amount_threshold: 1000,
          risk_item_count_threshold: 10,
        },
        50,
        1,
      ),
    ).toEqual({ required: true, type: 'mandatory' })
  })

  it('triggers risk_based verification only when amount or unit threshold is met', () => {
    const policy = {
      policy_mode: 'risk_based' as const,
      random_check_percent: 0,
      risk_amount_threshold: 1000,
      risk_item_count_threshold: 10,
    }

    expect(evaluateVerificationRequirement(policy, 999, 9)).toEqual({
      required: false,
      type: null,
    })
    expect(evaluateVerificationRequirement(policy, 1000, 2)).toEqual({
      required: true,
      type: 'risk_based',
    })
    expect(evaluateVerificationRequirement(policy, 250, 10)).toEqual({
      required: true,
      type: 'risk_based',
    })
  })

  it('evaluates random audit percentage deterministically for boundary draws', () => {
    const policy = {
      policy_mode: 'random' as const,
      random_check_percent: 25,
      risk_amount_threshold: 1000,
      risk_item_count_threshold: 10,
    }

    expect(evaluateVerificationRequirement(policy, 100, 1, 24)).toEqual({
      required: true,
      type: 'random',
    })
    expect(evaluateVerificationRequirement(policy, 100, 1, 25)).toEqual({
      required: false,
      type: null,
    })
  })
})

describe('canConfirmCashierOrder', () => {
  it('blocks cashier payment confirmation until pending or failed verification passes', () => {
    expect(
      canConfirmCashierOrder('awaiting_cashier_payment', 'cashier', 'pending'),
    ).toBe(false)
    expect(
      canConfirmCashierOrder('awaiting_cashier_payment', 'cashier', 'failed'),
    ).toBe(false)
    expect(
      canConfirmCashierOrder('awaiting_cashier_payment', 'cashier', 'passed'),
    ).toBe(true)
    expect(
      canConfirmCashierOrder('awaiting_cashier_payment', 'cashier', null),
    ).toBe(true)
    expect(canConfirmCashierOrder('paid', 'cashier', 'passed')).toBe(false)
  })
})