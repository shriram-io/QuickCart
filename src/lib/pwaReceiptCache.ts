import type { OrderSummary } from '../types/shopping'

const STORAGE_KEY = 'quickcart_last_receipt_v1'
const HISTORY_STORAGE_KEY = 'quickcart_receipt_history_v1'
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000 // 30 days
const MAX_HISTORY_ITEMS = 25

type CachedReceiptEnvelope = {
  savedAt: number
  order: OrderSummary
}

export function saveCachedReceipt(
  order: OrderSummary,
  storage: Pick<Storage, 'getItem' | 'setItem'> | undefined = typeof window !== 'undefined'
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

    const existing = loadCachedReceiptHistory(storage, nowMs)
    const merged = [order, ...existing.filter(item => item.id !== order.id)].slice(
      0,
      MAX_HISTORY_ITEMS,
    )
    const envelopes: CachedReceiptEnvelope[] = merged.map(entry => ({
      savedAt: nowMs,
      order: entry,
    }))
    storage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(envelopes))
  } catch {
    // Ignore storage quota / private-browsing errors cleanly.
  }
}

export function loadCachedReceiptHistory(
  storage: Pick<Storage, 'getItem'> | undefined = typeof window !== 'undefined'
    ? window.localStorage
    : undefined,
  nowMs = Date.now(),
): OrderSummary[] {
  if (!storage) return []
  try {
    const raw = storage.getItem(HISTORY_STORAGE_KEY)
    if (!raw) {
      const single = loadCachedReceipt(undefined, storage as Storage, nowMs)
      return single ? [single] : []
    }
    const parsed = JSON.parse(raw) as Partial<CachedReceiptEnvelope>[]
    if (!Array.isArray(parsed)) return []

    return parsed
      .filter(
        item =>
          typeof item?.savedAt === 'number' &&
          nowMs - item.savedAt <= MAX_AGE_MS &&
          Boolean(item?.order?.id),
      )
      .map(item => item.order as OrderSummary)
  } catch {
    return []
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
    if (expectedOrderId) {
      const historyMatch = loadCachedReceiptHistory(storage, nowMs).find(
        item => item.id === expectedOrderId,
      )
      if (historyMatch) return historyMatch
    }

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
    storage.removeItem(HISTORY_STORAGE_KEY)
  } catch {
    // Ignore storage errors cleanly.
  }
}