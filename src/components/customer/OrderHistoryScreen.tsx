import { useCallback, useEffect, useState } from 'react'
import {
  ArrowLeft,
  ChevronRight,
  Clock,
  ReceiptText,
  RefreshCw,
  ScanLine,
} from 'lucide-react'
import { supabase } from '../../lib/supabase'
import {
  loadCachedReceiptHistory,
  saveCachedReceipt,
} from '../../lib/pwaReceiptCache'
import { formatPrice, type OrderSummary } from '../../types/shopping'

type OrderHistoryScreenProps = {
  storeName: string
  onBackHome: () => void
  onOpenScanner: () => void
  onSelectOrder: (order: OrderSummary) => void
}

function formatOrderDate(iso: string | null) {
  if (!iso) return ''
  try {
    return new Intl.DateTimeFormat('en-IN', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(iso))
  } catch {
    return iso
  }
}

export function OrderHistoryScreen({
  storeName,
  onBackHome,
  onOpenScanner,
  onSelectOrder,
}: OrderHistoryScreenProps) {
  const [orders, setOrders] = useState<OrderSummary[]>(() =>
    loadCachedReceiptHistory(),
  )
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const fetchHistory = useCallback(async () => {
    setLoading(true)
    setError('')

    const cached = loadCachedReceiptHistory()

    try {
      const { data, error: queryError } = await supabase
        .from('orders')
        .select(`
          id,
          order_number,
          store_id,
          status,
          payment_method,
          currency_code,
          subtotal,
          tax_amount,
          discount_amount,
          total_amount,
          placed_at,
          paid_at,
          cancelled_at,
          order_items (
            id,
            order_id,
            product_name,
            brand,
            barcode,
            sku,
            quantity,
            unit_price,
            line_total,
            currency_code
          )
        `)
        .order('placed_at', { ascending: false })
        .limit(30)

      if (queryError) throw new Error(queryError.message)

      const remoteOrders = (data ?? []) as unknown as OrderSummary[]
      for (const item of remoteOrders) {
        saveCachedReceipt(item)
      }

      const byId = new Map<string, OrderSummary>()
      for (const item of [...remoteOrders, ...cached]) {
        if (!byId.has(item.id)) {
          byId.set(item.id, item)
        }
      }

      const combined = Array.from(byId.values()).sort(
        (a, b) =>
          new Date(b.placed_at).getTime() - new Date(a.placed_at).getTime(),
      )
      setOrders(combined)
    } catch (fetchErr) {
      setOrders(cached)
      if (cached.length === 0) {
        setError(
          fetchErr instanceof Error
            ? `Could not load past orders: ${fetchErr.message}`
            : 'Could not load past orders.',
        )
      }
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void fetchHistory()
  }, [fetchHistory])

  return (
    <section className="shopping-workspace">
      <div className="customer-nav-bar">
        <button className="text-button" type="button" onClick={onBackHome}>
          <ArrowLeft size={16} />
          Shopping Home
        </button>

        <button
          className="secondary-button"
          type="button"
          disabled={loading}
          onClick={() => void fetchHistory()}
        >
          <RefreshCw size={15} />
          Refresh
        </button>
      </div>

      <section className="cart-section">
        <div className="cart-heading">
          <div>
            <h2>
              <ReceiptText size={20} />
              My Past Orders
            </h2>
            <p>
              {storeName} · {orders.length} receipt
              {orders.length === 1 ? '' : 's'}
            </p>
          </div>
        </div>

        {error && <p className="app-error">{error}</p>}

        {loading && orders.length === 0 ? (
          <p className="cart-empty">Loading order history...</p>
        ) : orders.length === 0 ? (
          <div className="cart-empty">
            <Clock size={32} />
            <h3>No past orders yet</h3>
            <p>
              Your completed checkouts and exit receipts will appear here
              automatically.
            </p>
            <button
              className="primary-button empty-cart-scan-btn"
              type="button"
              onClick={onOpenScanner}
            >
              <ScanLine size={18} />
              Start Scanning
              <ChevronRight size={18} />
            </button>
          </div>
        ) : (
          <div className="staff-order-list">
            {orders.map(order => {
              const totalUnits = order.order_items.reduce(
                (sum, item) => sum + item.quantity,
                0,
              )
              const isPaid = order.status === 'paid'
              const isCancelled =
                order.status === 'cancelled' || order.status === 'expired'

              return (
                <button
                  key={order.id}
                  type="button"
                  className="staff-order-card"
                  onClick={() => onSelectOrder(order)}
                >
                  <div className="staff-order-card-top">
                    <strong>{order.order_number}</strong>
                    <span
                      className={`order-status-badge ${
                        isPaid ? 'paid' : isCancelled ? 'cancelled' : 'pending'
                      }`}
                    >
                      {isPaid
                        ? 'PAID'
                        : isCancelled
                          ? order.status.toUpperCase()
                          : 'AWAITING CASHIER'}
                    </span>
                  </div>

                  <div className="staff-order-card-meta">
                    <span>
                      {totalUnits} item{totalUnits === 1 ? '' : 's'} ·{' '}
                      {formatOrderDate(order.placed_at)}
                    </span>
                    <strong>
                      {formatPrice(
                        Number(order.total_amount),
                        order.currency_code,
                      )}
                    </strong>
                  </div>
                </button>
              )
            })}
          </div>
        )}
      </section>
    </section>
  )
}