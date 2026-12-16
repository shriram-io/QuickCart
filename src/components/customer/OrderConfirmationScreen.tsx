import { useEffect, useState } from 'react'
import {
CheckCircle2,
Clock,
CreditCard,
RefreshCw,
ShoppingBag,
Store,
XCircle,
} from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { formatPrice, type OrderSummary } from '../../types/shopping'

type RazorpayCheckoutResponse = {
razorpay_payment_id: string
razorpay_order_id: string
razorpay_signature: string
}

type RazorpayOptions = {
key: string
amount: number
currency: string
name: string
description: string
order_id: string
handler: (response: RazorpayCheckoutResponse) => void
modal?: { ondismiss?: () => void }
theme?: { color?: string }
}

declare global {
interface Window {
Razorpay?: new (options: RazorpayOptions) => { open: () => void }
}
}

function loadRazorpayScript(): Promise<boolean> {
if (typeof window === 'undefined') return Promise.resolve(false)
if (window.Razorpay) return Promise.resolve(true)
return new Promise(resolve => {
const existing = document.querySelector('script[src="https://checkout.razorpay.com/v1/checkout.js"]')
if (existing) {
  existing.addEventListener('load', () => resolve(true), { once: true })
  existing.addEventListener('error', () => resolve(false), { once: true })
  return
}
const script = document.createElement('script')
script.src = 'https://checkout.razorpay.com/v1/checkout.js'
script.async = true
script.onload = () => resolve(true)
script.onerror = () => resolve(false)
document.body.appendChild(script)
})
}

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
const [launchingPay, setLaunchingPay] = useState(false)
const [paymentMessage, setPaymentMessage] = useState('')
const [awaitingWebhook, setAwaitingWebhook] = useState(false)

const status = order?.status ?? 'awaiting_cashier_payment'
const isPaid = status === 'paid'
const isCancelled = status === 'cancelled' || status === 'expired'
const isOnlineOrder = (order?.payment_method ?? 'cashier') === 'online'
const isPendingPayment =
status === 'awaiting_cashier_payment' || status === 'awaiting_payment'
const canPayOnline = Boolean(order?.id) && isOnlineOrder && status === 'awaiting_payment'
const canCancel = Boolean(order?.id) && isPendingPayment

useEffect(() => {
if (!awaitingWebhook || isPaid || isCancelled) return
const timer = window.setInterval(() => {
  void onRefreshOrder()
}, 2500)
return () => window.clearInterval(timer)
}, [awaitingWebhook, isPaid, isCancelled, onRefreshOrder])

const handlePayOnlineClick = async () => {
if (!order?.id || launchingPay || !canPayOnline) return
setLaunchingPay(true)
setPaymentMessage('')

try {
  const loaded = await loadRazorpayScript()
  if (!loaded || !window.Razorpay) {
    throw new Error('Could not load Razorpay Checkout. Check your internet connection and retry.')
  }

  const { data, error } = await supabase.functions.invoke('create-razorpay-order', {
    body: { orderId: order.id },
  })

  if (error) {
    throw new Error(error.message || 'Could not initialize online payment.')
  }

  const payload = data as {
    keyId?: string
    razorpayOrderId?: string
    amountMinor?: number
    currencyCode?: string
    orderNumber?: string
    storeName?: string
    error?: string
  }

  if (payload?.error || !payload?.keyId || !payload?.razorpayOrderId || !payload?.amountMinor) {
    throw new Error(payload?.error || 'Online payment gateway is not configured yet.')
  }

  const rzp = new window.Razorpay({
    key: payload.keyId,
    amount: payload.amountMinor,
    currency: payload.currencyCode || order.currency_code || 'INR',
    name: payload.storeName || storeName,
    description: `Order ${payload.orderNumber || order.order_number || order.id}`,
    order_id: payload.razorpayOrderId,
    theme: { color: '#15803d' },
    handler: () => {
      setAwaitingWebhook(true)
      setPaymentMessage('Payment authorized — waiting for instant webhook confirmation...')
      void onRefreshOrder()
    },
    modal: {
      ondismiss: () => {
        setLaunchingPay(false)
      },
    },
  })

  rzp.open()
} catch (err) {
  setPaymentMessage(
    err instanceof Error ? err.message : 'Could not start online payment.',
  )
} finally {
  setLaunchingPay(false)
}
}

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
            : isOnlineOrder
              ? 'AWAITING ONLINE PAYMENT'
              : 'PENDING CASHIER PAYMENT'}
      </span>

      <h1>
        {isPaid
          ? 'Payment confirmed'
          : isCancelled
            ? 'Order cancelled'
            : isOnlineOrder
              ? 'Complete your UPI / Online payment'
              : 'Proceed to cashier counter'}
      </h1>

      <p>
        {isPaid
          ? 'Thank you for shopping with QuickCart. Your digital receipt is below.'
          : isCancelled
            ? 'This order has been cancelled and any reserved stock has been released.'
            : isOnlineOrder
              ? 'Tap Pay Online Now below to pay via UPI, card, or wallet. Your receipt unlocks automatically once confirmed.'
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
        <strong>{isOnlineOrder ? 'Online (UPI / Razorpay)' : 'Cashier Counter'}</strong>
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
              {isPaid
                ? 'Total Paid'
                : isOnlineOrder
                  ? 'Amount Due Online'
                  : 'Amount Due at Cashier'}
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

    {paymentMessage && (
      <div className={awaitingWebhook && !isPaid ? 'lookup-loading' : 'app-error'}>
        <p style={{ margin: 0 }}>{paymentMessage}</p>
      </div>
    )}

    {cancelError && <p className="app-error">{cancelError}</p>}

    <div className="confirmation-actions">
      {canPayOnline && (
        <button
          className="primary-button"
          type="button"
          disabled={launchingPay || cancelling}
          onClick={() => void handlePayOnlineClick()}
        >
          <CreditCard size={18} />
          {launchingPay ? 'Opening UPI / Checkout...' : 'Pay Online Now (UPI / Card)'}
        </button>
      )}

      {isPendingPayment && (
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
          disabled={cancelling || orderLoading || launchingPay}
          onClick={() => void handleCancelClick()}
        >
          <XCircle size={16} />
          {cancelling ? 'Cancelling Order...' : 'Cancel Unpaid Order'}
        </button>
      )}

      <button
        className={canPayOnline ? 'secondary-button' : 'primary-button'}
        type="button"
        disabled={cancelling || launchingPay}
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