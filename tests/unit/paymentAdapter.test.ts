import { describe, expect, it } from 'vitest'
import {
  buildOnlinePaymentPayload,
  fromMinorCurrencyUnits,
  toMinorCurrencyUnits,
  validateWebhookAmountMatch,
} from '../../src/lib/paymentAdapter'

describe('currency conversion helpers', () => {
  it('converts between INR major units and paise minor units accurately', () => {
    expect(toMinorCurrencyUnits(149.5)).toBe(14950)
    expect(fromMinorCurrencyUnits(14950)).toBe(149.5)
    expect(toMinorCurrencyUnits(-10)).toBe(0)
  })
})

describe('validateWebhookAmountMatch', () => {
  it('accepts matching currency and minor-unit amounts', () => {
    expect(validateWebhookAmountMatch(299.99, 'INR', 29999, 'inr')).toEqual({
      valid: true,
    })
  })

  it('rejects currency or amount tampering', () => {
    const currencyMismatch = validateWebhookAmountMatch(100, 'INR', 10000, 'USD')
    expect(currencyMismatch.valid).toBe(false)
    expect(currencyMismatch.reason).toContain('Currency mismatch')

    const amountMismatch = validateWebhookAmountMatch(100, 'INR', 9900, 'INR')
    expect(amountMismatch.valid).toBe(false)
    expect(amountMismatch.reason).toContain('Amount mismatch')
  })
})

describe('buildOnlinePaymentPayload', () => {
  it('constructs a normalized provider order payload', () => {
    expect(
      buildOnlinePaymentPayload('ord-1', 'QC-20261211-0009', 425.75, 'inr'),
    ).toEqual({
      orderId: 'ord-1',
      orderNumber: 'QC-20261211-0009',
      amountMajor: 425.75,
      amountMinor: 42575,
      currencyCode: 'INR',
      provider: 'razorpay',
    })
  })
})
