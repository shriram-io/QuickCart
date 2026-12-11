export type OnlinePaymentIntentSummary = {
  orderId: string
  orderNumber: string
  amountMajor: number
  amountMinor: number
  currencyCode: string
  provider: 'razorpay'
}

export function toMinorCurrencyUnits(majorAmount: number): number {
  if (!Number.isFinite(majorAmount) || majorAmount < 0) return 0
  return Math.round(majorAmount * 100)
}

export function fromMinorCurrencyUnits(minorAmount: number): number {
  if (!Number.isFinite(minorAmount) || minorAmount < 0) return 0
  return Math.round(minorAmount) / 100
}

export function validateWebhookAmountMatch(
  expectedOrderMajor: number,
  expectedCurrency: string,
  webhookMinorAmount: number,
  webhookCurrency: string,
): { valid: boolean; reason?: string } {
  const normalizedExpectedCurrency = expectedCurrency.trim().toUpperCase()
  const normalizedWebhookCurrency = webhookCurrency.trim().toUpperCase()

  if (normalizedExpectedCurrency !== normalizedWebhookCurrency) {
    return {
      valid: false,
      reason: `Currency mismatch: expected ${normalizedExpectedCurrency}, received ${normalizedWebhookCurrency}.`,
    }
  }

  const expectedMinor = toMinorCurrencyUnits(expectedOrderMajor)
  if (expectedMinor !== Math.round(webhookMinorAmount)) {
    return {
      valid: false,
      reason: `Amount mismatch: expected ${expectedMinor} minor units, received ${webhookMinorAmount}.`,
    }
  }

  return { valid: true }
}

export function buildOnlinePaymentPayload(
  orderId: string,
  orderNumber: string,
  totalAmountMajor: number,
  currencyCode = 'INR',
): OnlinePaymentIntentSummary {
  return {
    orderId,
    orderNumber,
    amountMajor: Math.round(totalAmountMajor * 100) / 100,
    amountMinor: toMinorCurrencyUnits(totalAmountMajor),
    currencyCode: currencyCode.trim().toUpperCase(),
    provider: 'razorpay',
  }
}