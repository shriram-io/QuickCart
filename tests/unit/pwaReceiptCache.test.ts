import { describe, expect, it } from 'vitest'
import {
  clearCachedReceipt,
  loadCachedReceipt,
  saveCachedReceipt,
} from '../../src/lib/pwaReceiptCache'
import type { OrderSummary } from '../../src/types/shopping'

function createMemoryStorage() {
  const map = new Map<string, string>()
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value)
    },
    removeItem: (key: string) => {
      map.delete(key)
    },
  }
}

const sampleOrder: OrderSummary = {
  id: 'ord-123',
  order_number: 'QC-20261211-0001',
  store_id: 'store-1',
  status: 'paid',
  payment_method: 'cashier',
  currency_code: 'INR',
  subtotal: 150,
  tax_amount: 0,
  discount_amount: 0,
  total_amount: 150,
  placed_at: '2026-12-11T10:00:00.000Z',
  paid_at: '2026-12-11T10:02:00.000Z',
  cancelled_at: null,
  order_items: [],
}

describe('pwaReceiptCache', () => {
  it('persists and retrieves a digital receipt for offline exit display', () => {
    const storage = createMemoryStorage()
    const baseTime = 1_700_000_000_000

    saveCachedReceipt(sampleOrder, storage, baseTime)
    expect(loadCachedReceipt('ord-123', storage, baseTime + 60_000)).toEqual(
      sampleOrder,
    )
    expect(loadCachedReceipt('other-id', storage, baseTime + 60_000)).toBeNull()
  })

  it('expires cached receipts older than 24 hours and supports manual clearing', () => {
    const storage = createMemoryStorage()
    const baseTime = 1_700_000_000_000
    const twentyFiveHours = 25 * 60 * 60 * 1000

    saveCachedReceipt(sampleOrder, storage, baseTime)
    expect(
      loadCachedReceipt('ord-123', storage, baseTime + twentyFiveHours),
    ).toBeNull()

    saveCachedReceipt(sampleOrder, storage, baseTime)
    clearCachedReceipt(storage)
    expect(loadCachedReceipt('ord-123', storage, baseTime)).toBeNull()
  })
})