import { useState } from 'react'
import {
  CheckCircle2,
  Clock,
  RefreshCw,
  ShoppingBag,
  Store,
  XCircle,
} from 'lucide-react'
import { formatPrice, type OrderSummary } from '../../types/shopping'

type OrderConfirmationScreenProps = {
  storeName: string
  order: OrderSummary | null
  orderIdFallback: string
  orderLoading: boolean
  orderError: string
  onRefreshOrder: () => Promise<void>
  onCancelOrder: (orderId: string) => Promise<void>
  onDone: () => void
}

export function OrderConfirmationScreen({
  storeName,
  order,
  orderIdFallback,
  orderLoading,
  orderError,
  onRefreshOrder,
  onCancelOrder,
  onDone,
}: OrderConfirmationScreenProps) {
  const [cancelling, setCancelling] = useState(false)
  const [cancelError, setCancelError] = useState('')

  const status = order?.status ?? 'awaiting_cashier_payment'
  const isPaid = status === 'paid'
  const isCancelled = status === 'cancelled' || status === 'expired'
  const isPendingCashier = status === 'awaiting_cashier_payment'
  const canCancel =
    Boolean(order?.id) &&
    (status === 'awaiting_cashier_payment' || status === 'awaiting_payment')

  const handleCancelClick = async () => {
    if (!order?.id || cancelling || !canCancel) return
    setCancelling(true)
    setCancelError('')

    try {
      await onCancelOrder(order.id)
    } catch (err) {
      setCancelError(
        err instanceof Error ? err.message : 'Could not cancel order.',
      )
    } finally {
      setCancelling(false)
    }
  }

  return (
    <section className="shopping-workspace">
      <section className="cart-section">
        <div className="confirmation-header">
          <div
            className={`confirmation-status-icon ${
              isPaid ? 'paid' : isCancelled ? 'cancelled' : 'pending'
            }`}
          >
            {isPaid ? (
              <CheckCircle2 size={30} />
            ) : isCancelled ? (
              <XCircle size={30} />
            ) : (
              <Clock size={30} />
            )}
          </div>

          <span
            className={`order-status-badge ${
              isPaid ? 'paid' : isCancelled ? 'cancelled' : 'pending'
            }`}
          >
            {isPaid
              ? 'PAID'
              : isCancelled
                ? status.toUpperCase()
                : 'PENDING CASHIER PAYMENT'}
          </span>

          <h1>
            {isPaid
              ? 'Payment confirmed'
              : isCancelled
                ? 'Order cancelled'
                : 'Proceed to cashier counter'}
          </h1>

          <p>
            {isPaid
              ? 'Thank you for shopping with QuickCart. Your digital receipt is below.'
              : isCancelled
                ? 'This order has been cancelled and any reserved stock has been released.'
                : 'Show your order number at the cashier counter to verify your cart and complete payment.'}
          </p>
        </div>

        <div className="order-meta-box">
          <div className="order-meta-row">
            <span>Order reference</span>
            <strong>{order?.order_number || orderIdFallback}</strong>
          </div>

          {order?.order_number && (
            <div className="order-meta-row">
              <span>Order ID</span>
              <small className="mono-id">{order.id}</small>
            </div>
          )}

          <div className="order-meta-row">
            <span>Store</span>
            <strong>{storeName}</strong>
          </div>

          <div className="order-meta-row">
            <span>Payment method</span>
            <strong>
              {(order?.payment_method ?? 'cashier') === 'cashier'
                ? 'Cashier Counter'
                : 'Online'}
            </strong>
          </div>

          <div className="order-meta-row">
            <span>Payment status</span>
            <strong>
              {isPaid
                ? 'Paid'
                : isCancelled
                  ? 'Cancelled'
                  : 'Pending — Not paid yet'}
            </strong>
          </div>
        </div>

        {orderError && (
          <div className="app-error">
            <p style={{ margin: 0 }}>{orderError}</p>
          </div>
        )}

        {orderLoading && !order && (
          <div className="lookup-loading">
            <RefreshCw size={20} />
            <p>Loading server order details...</p>
          </div>
        )}

        {order && (
          <>
            <div className="order-items-block">
              <h3>Items ({order.order_items.length})</h3>
              {order.order_items.map(item => (
                <div className="checkout-summary-row" key={item.id}>
                  <div className="checkout-summary-item-name">
                    <strong>{item.product_name}</strong>
                    <small>
                      {item.quantity} ×{' '}
                      {formatPrice(
                        Number(item.unit_price),
                        item.currency_code,
                      )}
                      {item.sku ? ` · SKU ${item.sku}` : ''}
                    </small>
                  </div>
                  <strong>
                    {formatPrice(Number(item.line_total), item.currency_code)}
                  </strong>
                </div>
              ))}
            </div>

            <div className="order-totals-block">
              <div className="order-meta-row">
                <span>Subtotal</span>
                <span>
                  {formatPrice(Number(order.subtotal), order.currency_code)}
                </span>
              </div>
              {Number(order.tax_amount) > 0 && (
                <div className="order-meta-row">
                  <span>Tax</span>
                  <span>
                    {formatPrice(Number(order.tax_amount), order.currency_code)}
                  </span>
                </div>
              )}
              {Number(order.discount_amount) > 0 && (
                <div className="order-meta-row">
                  <span>Discount</span>
                  <span>
                    -
                    {formatPrice(
                      Number(order.discount_amount),
                      order.currency_code,
                    )}
                  </span>
                </div>
              )}
              <div className="cart-total-row">
                <span>
                  {isPaid ? 'Total Paid' : 'Amount Due at Cashier'}
                </span>
                <strong>
                  {formatPrice(
                    Number(order.total_amount),
                    order.currency_code,
                  )}
                </strong>
              </div>
            </div>
          </>
        )}

        {cancelError && <p className="app-error">{cancelError}</p>}

        <div className="confirmation-actions">
          {isPendingCashier && (
            <button
              className="secondary-button"
              type="button"
              disabled={orderLoading || cancelling}
              onClick={() => void onRefreshOrder()}
            >
              <RefreshCw size={16} />
              {orderLoading ? 'Checking status...' : 'Refresh Payment Status'}
            </button>
          )}

          {canCancel && (
            <button
              className="danger-outline-button"
              type="button"
              disabled={cancelling || orderLoading}
              onClick={() => void handleCancelClick()}
            >
              <XCircle size={16} />
              {cancelling ? 'Cancelling Order...' : 'Cancel Unpaid Order'}
            </button>
          )}

          <button
            className="primary-button"
            type="button"
            disabled={cancelling}
            onClick={onDone}
          >
            {isPaid || isCancelled ? (
              <>
                <Store size={18} />
                Back to Store Selection
              </>
            ) : (
              <>
                <ShoppingBag size={18} />
                Done
              </>
            )}
          </button>
        </div>
      </section>
    </section>
  )
}