import type {
  CartItem,
  StoreVerificationSettings,
  VerificationPolicyMode,
} from '../types/shopping'

export function calculateCartSummary(items: CartItem[]) {
  let totalQuantity = 0
  let subtotal = 0

  for (const item of items) {
    const qty = Math.max(0, Math.floor(Number(item.quantity) || 0))
    const unitPrice = Math.max(0, Number(item.unit_price_at_add) || 0)
    totalQuantity += qty
    subtotal += qty * unitPrice
  }

  return {
    totalQuantity,
    subtotal: Math.round(subtotal * 100) / 100,
  }
}

export function evaluateVerificationRequirement(
  settings: Pick<
    StoreVerificationSettings,
    | 'policy_mode'
    | 'random_check_percent'
    | 'risk_amount_threshold'
    | 'risk_item_count_threshold'
  >,
  orderTotalAmount: number,
  totalUnitCount: number,
  randomSample0To99 = 50,
): { required: boolean; type: Exclude<VerificationPolicyMode, 'disabled'> | null } {
  if (settings.policy_mode === 'disabled') {
    return { required: false, type: null }
  }

  if (settings.policy_mode === 'mandatory') {
    return { required: true, type: 'mandatory' }
  }

  if (settings.policy_mode === 'risk_based') {
    const triggered =
      orderTotalAmount >= settings.risk_amount_threshold ||
      totalUnitCount >= settings.risk_item_count_threshold
    return triggered
      ? { required: true, type: 'risk_based' }
      : { required: false, type: null }
  }

  const selected = randomSample0To99 < settings.random_check_percent
  return selected
    ? { required: true, type: 'random' }
    : { required: false, type: null }
}

export function canConfirmCashierOrder(
  orderStatus: string,
  paymentMethod: string,
  latestVerificationResult: string | null,
): boolean {
  if (orderStatus !== 'awaiting_cashier_payment') return false
  if (paymentMethod !== 'cashier') return false
  if (
    latestVerificationResult !== null &&
    latestVerificationResult !== 'passed'
  ) {
    return false
  }
  return true
}
