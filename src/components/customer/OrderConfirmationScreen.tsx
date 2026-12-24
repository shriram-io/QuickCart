import { useEffect, useMemo, useState } from 'react'
import QRCode from 'qrcode'
import {
CheckCircle2,
Clock,
CreditCard,
ExternalLink,
Printer,
QrCode,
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

function buildUpiIntentUri(params: {
upiId: string
payeeName: string
amount: number
currencyCode: string
orderRef: string
}): string {
const cleanUpi = params.upiId.trim()
const cleanName = (params.payeeName.trim() || 'QuickCart Store').slice(0, 50)
const formattedAmount = Math.max(0, Number(params.amount || 0)).toFixed(2)
const cleanCurrency = (params.currencyCode || 'INR').trim().toUpperCase()
const cleanNote = `Order ${params.orderRef}`.slice(0, 50)

const query = new URLSearchParams({
pa: cleanUpi,
pn: cleanName,
am: formattedAmount,
cu: cleanCurrency,
tn: cleanNote,
})
return `upi://pay?${query.toString()}`
}

type OrderConfirmationScreenProps = {
  storeAddress?: string | null
  storeCity?: string | null
  storeState?: string | null
  storePhone?: string | null
  storeGst?: string | null
  storeFssai?: string | null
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
  storeAddress,
  storeCity,
  storeState,
  storePhone,
  storeGst,
  storeFssai,
storeName,
order,
orderIdFallback,
orderLoading,
orderError,
onRefreshOrder,
onCancelOrder,
onDone,
}: OrderConfirmationScreenProps) {
const [liveDeliveryEta, setLiveDeliveryEta] = useState<string | null>(null)

  useEffect(() => {
    const orderId = order?.id
    if (!orderId) return
    let active = true
    const fetchEta = async () => {
      const { data } = await supabase
        .from('orders')
        .select('delivery_eta')
        .eq('id', orderId)
        .maybeSingle()
      if (active && data && typeof data.delivery_eta === 'string' && data.delivery_eta.trim()) {
        setLiveDeliveryEta(data.delivery_eta.trim())
      }
    }
    void fetchEta()
    const timer = window.setInterval(() => {
      void fetchEta()
    }, 5000)
    return () => {
      active = false
      window.clearInterval(timer)
    }
  }, [order?.id])

  const [cancelling, setCancelling] = useState(false)
const [cancelError, setCancelError] = useState('')
const [launchingPay, setLaunchingPay] = useState(false)
const [paymentMessage, setPaymentMessage] = useState('')
const [awaitingWebhook, setAwaitingWebhook] = useState(false)
const [storeUpi, setStoreUpi] = useState<{ id: string; name: string } | null>(null)
const [upiQrDataUrl, setUpiQrDataUrl] = useState('')

const status = order?.status ?? 'awaiting_cashier_payment'
const isPaid = status === 'paid'
const isCancelled = status === 'cancelled' || status === 'expired'
const isOnlineOrder = (order?.payment_method ?? 'cashier') === 'online'
const isPendingPayment =
status === 'awaiting_cashier_payment' || status === 'awaiting_payment'
const canPayOnline = Boolean(order?.id) && isOnlineOrder && status === 'awaiting_payment'
const canCancel = Boolean(order?.id) && isPendingPayment

useEffect(() => {
const storeId = order?.store_id
if (!storeId || isPaid || isCancelled) return
let active = true
void supabase
  .from('store_payment_settings')
  .select('merchant_upi_id, merchant_upi_name')
  .eq('store_id', storeId)
  .maybeSingle()
  .then(({ data }) => {
    if (!active) return
    const row = data as { merchant_upi_id?: string | null; merchant_upi_name?: string | null } | null
    const upiId = row?.merchant_upi_id?.trim() ?? ''
    if (upiId) {
      setStoreUpi({
        id: upiId,
        name: row?.merchant_upi_name?.trim() || storeName,
      })
    } else {
      setStoreUpi(null)
    }
  })
return () => {
  active = false
}
}, [order?.store_id, storeName, isPaid, isCancelled])

const upiIntentUri = useMemo(() => {
if (!storeUpi || !order || isPaid || isCancelled || Number(order.total_amount) <= 0) {
  return ''
}
return buildUpiIntentUri({
  upiId: storeUpi.id,
  payeeName: storeUpi.name,
  amount: Number(order.total_amount),
  currencyCode: order.currency_code || 'INR',
  orderRef: order.order_number || order.id,
})
}, [storeUpi, order, isPaid, isCancelled])

useEffect(() => {
if (!upiIntentUri) {
  setUpiQrDataUrl('')
  return
}
let active = true
void QRCode.toDataURL(upiIntentUri, {
  width: 220,
  margin: 1,
  errorCorrectionLevel: 'M',
})
  .then(url => {
    if (active) setUpiQrDataUrl(url)
  })
  .catch(() => {
    if (active) setUpiQrDataUrl('')
  })
return () => {
  active = false
}
}, [upiIntentUri])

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
  <section className="cart-section" id="quickcart-receipt">

    <div className="qc-print-invoice" aria-hidden="true">
      <div className="qci-header">
        <div className="qci-brand">
          <div className="qci-cart-icon">
            <svg viewBox="0 0 24 24" width="38" height="38" fill="none" stroke="#166534" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/>
              <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"/>
            </svg>
          </div>
          <div>
            <div className="qci-logo-text">Quick<span>Cart</span></div>
            <div className="qci-tagline">Scan &bull; Shop &bull; Self-Checkout</div>
          </div>
        </div>
        <div className="qci-right-motto">
          Smarter Shopping.<br />A Better Tomorrow.
        </div>
      </div>

      <div className="qci-store-row">
        <div className="qci-store-left">
          <div className="qci-store-name">{storeName}</div>
          <div className="qci-store-addr">
            {[storeAddress, storeCity, storeState].filter(Boolean).join(', ') || 'Address not provided'}
          </div>
          {storePhone && <div className="qci-store-phone">Phone: {storePhone}</div>}
        </div>
        <div className="qci-store-right">
          {storeGst?.trim() && <div><strong>GSTIN:</strong> {storeGst.trim()}</div>}
          {storeFssai?.trim() && <div><strong>FSSAI No:</strong> {storeFssai.trim()}</div>}
        </div>
      </div>

      <div className="qci-meta-strip">
        <div>
          <small>Bill No.</small>
          <strong>{order?.order_number || orderIdFallback || '?'}</strong>
        </div>
        <div>
          <small>Date &amp; Time</small>
          <strong>
            {(() => {
              const o = order as {
                paid_at?: string | null;
                created_at?: string | null;
                cancelled_at?: string | null;
                verification_events?: { created_at?: string }[];
              } | null;
              const dt =
                o?.paid_at ||
                o?.created_at ||
                o?.verification_events?.[0]?.created_at ||
                o?.cancelled_at;
              return dt
                ? new Date(dt).toLocaleString('en-IN', {
                    day: '2-digit',
                    month: '2-digit',
                    year: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  })
                : '?';
            })()}
          </strong>
        </div>
        <div>
          <small>Store</small>
          <strong>{storeName}</strong>
        </div>
      </div>

      <table className="qci-table">
        <thead>
          <tr>
            <th>#</th>
            <th>Product Name</th>
            <th className="num">Qty</th>
            <th className="num">Unit Price</th>
            <th className="num">Total</th>
          </tr>
        </thead>
        <tbody>
          {(order?.order_items ?? []).map((item, idx) => (
            <tr key={item.id}>
              <td>{idx + 1}</td>
              <td>{item.product_name}</td>
              <td className="num">{item.quantity}</td>
              <td className="num">{formatPrice(Number(item.unit_price), item.currency_code)}</td>
              <td className="num">
                {formatPrice(Number(item.line_total ?? Number(item.unit_price) * Number(item.quantity)), item.currency_code)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="qci-bottom-split">
        <div className="qci-pay-box">
          <div className={`qci-pay-badge ${isPaid ? 'paid' : 'pending'}`}>
            {isPaid ? '?' : '?'}
          </div>
          <div>
            <div className="qci-pay-title">
              {isPaid ? 'Payment Successful' : isCancelled ? 'Order Cancelled' : 'Pending Payment'}
            </div>
            <div className="qci-pay-sub">
              {isOnlineOrder ? 'Online (UPI / Razorpay)' : upiIntentUri ? 'Store UPI / Cashier' : 'Cashier Counter'}
            </div>
          </div>
        </div>

        <div className="qci-totals">
          <div className="qci-total-line">
            <span>Subtotal :</span>
            <strong>{formatPrice(Number(order?.subtotal ?? order?.total_amount ?? 0), order?.currency_code ?? 'INR')}</strong>
          </div>
          {Number(order?.tax_amount ?? 0) > 0 && (
            <div className="qci-total-line">
              <span>Tax / GST :</span>
              <strong>{formatPrice(Number(order?.tax_amount ?? 0), order?.currency_code ?? 'INR')}</strong>
            </div>
          )}
          <div className="qci-grand-total">
            <span>Total :</span>
            <strong>{formatPrice(Number(order?.total_amount ?? 0), order?.currency_code ?? 'INR')}</strong>
          </div>
        </div>
      </div>

      <div className="qci-footer">
        <div className="qci-thanks">Thank you for shopping with QuickCart!</div>
        <div className="qci-subthanks">Come again soon!</div>
        <div className="qci-barcode-strip" />
        <div className="qci-barcode-label">{order?.order_number || orderIdFallback || 'QUICKCART'}</div>
        <div className="qci-wave" />
      </div>
    </div>

    {(order as unknown as { fulfillment_mode?: string } | null)?.fulfillment_mode === 'delivery' && (
        <div
          style={{
            marginBottom: '12px',
            padding: '12px',
            borderRadius: '10px',
            background: '#f0fdf4',
            border: '1px solid #86efac',
            color: '#14532d',
            fontSize: '13px',
          }}
        >
          <strong>Home Delivery ETA:</strong>{' '}
          {liveDeliveryEta || (order as unknown as { delivery_eta?: string | null } | null)?.delivery_eta ||
            'The store will update your delivery time shortly.'}
        </div>
      )}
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
              : upiIntentUri
                ? 'Pay via UPI or at cashier counter'
                : 'Proceed to cashier counter'}
      </h1>

      <p>
        {isPaid
          ? 'Thank you for shopping with QuickCart. Your digital receipt is below.'
          : isCancelled
            ? 'This order has been cancelled and any reserved stock has been released.'
            : isOnlineOrder
              ? 'Tap Pay Online Now below to pay via UPI, card, or wallet. Your receipt unlocks automatically once confirmed.'
              : upiIntentUri
                ? 'Tap Pay via UPI App below (exact bill amount autofilled) or scan the QR, then show your order reference at the counter for instant receipt verification.'
                : 'Show your order number at the cashier counter to verify your cart and complete payment.'}
      </p>
    </div>

    {upiIntentUri && !isOnlineOrder && (
      <div
        className="order-meta-box"
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: '0.75rem',
          textAlign: 'center',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontWeight: 600 }}>
          <QrCode size={18} />
          <span>
            Instant Store UPI Payment ({formatPrice(Number(order?.total_amount ?? 0), order?.currency_code ?? 'INR')})
          </span>
        </div>

        {upiQrDataUrl && (
          <img
            src={upiQrDataUrl}
            alt={`UPI QR code for ${storeUpi?.name ?? storeName}`}
            style={{
              width: '190px',
              height: '190px',
              borderRadius: '10px',
              border: '1px solid #e2e8f0',
              padding: '6px',
              background: '#ffffff',
            }}
          />
        )}

        <small style={{ color: '#475569' }}>
          Payee: <strong>{storeUpi?.name}</strong> ({storeUpi?.id})
        </small>

        <div style={{ display: 'flex', gap: '0.5rem', width: '100%', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="secondary-button"
            style={{ flex: 1, minWidth: '140px' }}
            onClick={() => {
              if (storeUpi?.id) {
                void navigator.clipboard?.writeText(storeUpi.id)
                setPaymentMessage(`Copied UPI ID: ${storeUpi.id} — paste in PhonePe/GPay and pay ${formatPrice(Number(order?.total_amount ?? 0), order?.currency_code ?? 'INR')}.`)
              }
            }}
          >
            Copy UPI ID
          </button>
          <button
            type="button"
            className="secondary-button"
            style={{ flex: 1, minWidth: '140px' }}
            onClick={() => {
              const amt = Number(order?.total_amount ?? 0).toFixed(2)
              void navigator.clipboard?.writeText(amt)
              setPaymentMessage(`Copied exact amount: ${amt}`)
            }}
          >
            Copy Amount ({Number(order?.total_amount ?? 0).toFixed(2)})
          </button>
        </div>

        <a
          href={upiIntentUri}
          className="primary-button"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '0.5rem',
            textDecoration: 'none',
            width: '100%',
          }}
        >
          <ExternalLink size={18} />
          Open UPI App ({formatPrice(Number(order?.total_amount ?? 0), order?.currency_code ?? 'INR')})
        </a>

        <small style={{ color: '#64748b' }}>
          Tip: Scan this QR from a counter display or use Copy UPI ID if your UPI app blocks direct browser links on personal UPI IDs.
        </small>
      </div>
    )}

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
      {(storeAddress || storeCity || storeState) && (
        <div className="order-meta-row">
          <span>Address</span>
          <small style={{ textAlign: 'right' }}>
            {[storeAddress, storeCity, storeState].filter(Boolean).join(', ')}
          </small>
        </div>
      )}
      {storePhone && (
        <div className="order-meta-row">
          <span>Phone</span>
          <strong>{storePhone}</strong>
        </div>
      )}
      {storeGst?.trim() && (
        <div className="order-meta-row">
          <span>GST No.</span>
          <small className="mono-id">{storeGst.trim()}</small>
        </div>
      )}
      {storeFssai?.trim() && (
        <div className="order-meta-row">
          <span>FSSAI No.</span>
          <small className="mono-id">{storeFssai.trim()}</small>
        </div>
      )}

      <div className="order-meta-row">
        <span>Payment method</span>
        <strong>
          {isOnlineOrder
            ? 'Online (UPI / Razorpay)'
            : upiIntentUri
              ? 'Store UPI / Cashier Counter'
              : 'Cashier Counter'}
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
          <h3>Items ({order.order_items.length} ? {order.order_items.reduce((sum, i) => sum + Number(i.quantity || 0), 0)} qty)</h3>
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
            <>
              <div className="order-meta-row">
                <span>CGST</span>
                <span>{formatPrice(Number(order.tax_amount) / 2, order.currency_code)}</span>
              </div>
              <div className="order-meta-row">
                <span>SGST</span>
                <span>{formatPrice(Number(order.tax_amount) / 2, order.currency_code)}</span>
              </div>
            </>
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
                  : 'Amount Due'}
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

    <div className="confirmation-actions no-print">
      {order && (
        <button
          className="secondary-button"
          type="button"
          onClick={() => window.print()}
        >
          <Printer size={16} />
          Download Receipt (PDF)
        </button>
      )}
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
        className={canPayOnline || upiIntentUri ? 'secondary-button' : 'primary-button'}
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