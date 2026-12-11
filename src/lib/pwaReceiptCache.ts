import type { OrderSummary } from '../types/shopping'

const STORAGE_KEY = 'quickcart_last_receipt_v1'
const MAX_AGE_MS = 24 * 60 * 60 * 1000 // 24 hours

type CachedReceiptEnvelope = {
  savedAt: number
  order: OrderSummary
}

export function saveCachedReceipt(
  order: OrderSummary,
  storage: Pick<Storage, 'setItem'> | undefined = typeof window !== 'undefined'
    ? window.localStorage
    : undefined,
  nowMs = Date.now(),
): void {
  if (!storage || !order?.id) return
  try {
    const payload: CachedReceiptEnvelope = {
      savedAt: nowMs,
      order,
    }
    storage.setItem(STORAGE_KEY, JSON.stringify(payload))
  } catch {
    // Ignore storage quota / private-browsing errors cleanly.
  }
}

export function loadCachedReceipt(
  expectedOrderId?: string,
  storage: Pick<Storage, 'getItem' | 'removeItem'> | undefined = typeof window !==
  'undefined'
    ? window.localStorage
    : undefined,
  nowMs = Date.now(),
): OrderSummary | null {
  if (!storage) return null
  try {
    const raw = storage.getItem(STORAGE_KEY)
    if (!raw) return null

    const parsed = JSON.parse(raw) as Partial<CachedReceiptEnvelope>
    if (
      typeof parsed.savedAt !== 'number' ||
      !parsed.order ||
      typeof parsed.order.id !== 'string'
    ) {
      storage.removeItem(STORAGE_KEY)
      return null
    }

    if (nowMs - parsed.savedAt > MAX_AGE_MS) {
      storage.removeItem(STORAGE_KEY)
      return null
    }

    if (expectedOrderId && parsed.order.id !== expectedOrderId) {
      return null
    }

    return parsed.order
  } catch {
    return null
  }
}

export function clearCachedReceipt(
  storage: Pick<Storage, 'removeItem'> | undefined = typeof window !== 'undefined'
    ? window.localStorage
    : undefined,
): void {
  if (!storage) return
  try {
    storage.removeItem(STORAGE_KEY)
  } catch {
    // Ignore storage errors cleanly.
  }
}
