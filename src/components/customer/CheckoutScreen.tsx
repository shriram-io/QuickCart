import { useEffect, useState } from 'react'
import {
  ArrowLeft,
  Banknote,
  ChevronRight,
  CreditCard,
  Info,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react'
import { supabase } from '../../lib/supabase'
import {
  formatPrice,
  type CartItem,
  type PaymentMethod,
  type StorePaymentSettings,
} from '../../types/shopping'

type CheckoutScreenProps = {
  storeId: string
  storeName: string
  sessionId: string
  cartItems: CartItem[]
  cartTotal: number
  onBackToCart: () => void
  onOrderCreated: (orderId: string) => Promise<void>
}

function createIdempotencyKey() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, char => {
    const rand = Math.floor(Math.random() * 16)
    const value = char === 'x' ? rand : (rand & 0x3) | 0x8
    return value.toString(16)
  })
}

export function CheckoutScreen({
  storeId,
  storeName,
  sessionId,
  cartItems,
  cartTotal,
  onBackToCart,
  onOrderCreated,
}: CheckoutScreenProps) {
  const [paymentSettings, setPaymentSettings] =
    useState<StorePaymentSettings | null>(null)
  const [settingsLoading, setSettingsLoading] = useState(true)
  const [settingsError, setSettingsError] = useState('')

  const [selectedMethod, setSelectedMethod] =
    useState<PaymentMethod>('cashier')
  const [idempotencyKey, setIdempotencyKey] = useState<string>(() =>
    createIdempotencyKey(),
  )
  const [submitting, setSubmitting] = useState(false)
  const [fulfillmentMode, setFulfillmentMode] = useState<'in_store' | 'delivery'>('in_store')
  const [deliveryAddress, setDeliveryAddress] = useState('')
  const [deliveryPhone, setDeliveryPhone] = useState('')
  const [submitError, setSubmitError] = useState('')

  const currencyCode = cartItems[0]?.currency_code ?? 'INR'

  // Rotate idempotency key if session, cart contents, or payment method change.
  const cartFingerprint = cartItems
    .map(item => `${item.store_product_id}:${item.quantity}`)
    .join('|')

  useEffect(() => {
    setIdempotencyKey(createIdempotencyKey())
    setSubmitError('')
  }, [sessionId, cartFingerprint, selectedMethod])

  // Load store payment configuration from Supabase.
  useEffect(() => {
    if (!storeId) {
      setSettingsError('No supermarket selected.')
      setSettingsLoading(false)
      return
    }

    let cancelled = false

    const loadPaymentSettings = async () => {
      setSettingsLoading(true)
      setSettingsError('')

      try {
        const { data, error } = await supabase
          .from('store_payment_settings')
          .select('store_id, online_payment_enabled, cashier_payment_enabled, delivery_enabled, delivery_min_order_amount')
          .eq('store_id', storeId)
          .maybeSingle()

        if (error) throw new Error(error.message)
        if (cancelled) return

        if (!data) {
          setSettingsError(
            'Payment options are not configured for this supermarket yet.',
          )
          setPaymentSettings(null)
          return
        }

        const settings = data as StorePaymentSettings
        setPaymentSettings(settings)

        if (settings.cashier_payment_enabled) {
          setSelectedMethod('cashier')
        } else if (settings.online_payment_enabled) {
          setSelectedMethod('online')
        }
      } catch (loadError) {
        if (!cancelled) {
          setSettingsError(
            loadError instanceof Error
              ? `Could not load payment options: ${loadError.message}`
              : 'Could not load payment options.',
          )
        }
      } finally {
        if (!cancelled) setSettingsLoading(false)
      }
    }

    void loadPaymentSettings()

    return () => {
      cancelled = true
    }
  }, [storeId])

  const hasAvailableMethod = Boolean(
    paymentSettings &&
      ((selectedMethod === 'cashier' &&
        paymentSettings.cashier_payment_enabled) ||
        (selectedMethod === 'online' &&
          paymentSettings.online_payment_enabled)),
  )

  const handlePlaceOrder = async () => {
    if (
      submitting ||
      !sessionId ||
      cartItems.length === 0 ||
      belowDeliveryMin ||
      missingDeliveryDetails ||
              belowDeliveryMin ||
              missingDeliveryDetails ||
      !hasAvailableMethod
    ) {
      return
    }

    setSubmitting(true)
    setSubmitError('')

    try {
      const { data, error } = await supabase.rpc('checkout_cart', {
        p_session_id: sessionId,
        p_payment_method: selectedMethod,
        p_idempotency_key: idempotencyKey,
      })

      if (!error && data && fulfillmentMode === 'delivery') {
        const orderRow = Array.isArray(data) ? data[0] : data
        const createdOrderId =
          (orderRow as { id?: string; order_id?: string } | null)?.id ??
          (orderRow as { order_id?: string } | null)?.order_id
        if (createdOrderId) {
          await supabase
            .from('orders')
            .update({
              fulfillment_mode: 'delivery',
              delivery_address: deliveryAddress.trim(),
              delivery_phone: deliveryPhone.trim(),
            })
            .eq('id', createdOrderId)
        }
      }

      if (error) {
        throw new Error(error.message)
      }

      if (!data) {
        throw new Error('Checkout did not return an order ID.')
      }

      await onOrderCreated(data as string)
    } catch (checkoutError) {
      setSubmitError(
        checkoutError instanceof Error
          ? checkoutError.message
          : 'Checkout could not be completed. Please try again.',
      )
    } finally {
      setSubmitting(false)
    }
  }

  const deliveryEnabled = Boolean(paymentSettings?.delivery_enabled)
  const deliveryMinAmount = Number(paymentSettings?.delivery_min_order_amount ?? 0)
  const estimatedSubtotal = cartItems.reduce((sum, item) => {
    const rec = item as unknown as Record<string, unknown>;
    const sp = (rec.store_product ?? rec.store_products) as Record<string, unknown> | undefined;
    const lineTotal = Number(rec.line_total ?? rec.total_price ?? 0);
    if (lineTotal > 0) return sum + lineTotal;
    const unit = Number(
      sp?.price ??
      rec.unit_price ??
      rec.unit_price_snapshot ??
      rec.price_snapshot ??
      rec.price ??
      0,
    );
    return sum + unit * Number(rec.quantity ?? 1);
  }, 0)
  const belowDeliveryMin =
    fulfillmentMode === 'delivery' && deliveryMinAmount > 0 && estimatedSubtotal < deliveryMinAmount
  const missingDeliveryDetails =
    fulfillmentMode === 'delivery' &&
    (deliveryAddress.trim().length < 5 || deliveryPhone.trim().length < 10)

  return (
    <section className="shopping-workspace">
      <div className="customer-nav-bar">
        <button
          className="text-button"
          type="button"
          disabled={submitting}
          onClick={onBackToCart}
        >
          <ArrowLeft size={16} />
          Back to Cart
        </button>

        <span className="location-badge">
          <ShieldCheck size={13} />
          CHECKOUT
        </span>
      </div>

      <section className="cart-section">
        <div className="cart-heading">
          <div>
            <h2>Order Summary</h2>
            <p>{storeName}</p>
          </div>
        </div>

        <div className="checkout-items-list">
          {cartItems.map(item => (
            <div className="checkout-summary-row" key={item.id}>
              <div className="checkout-summary-item-name">
                <strong>{item.store_products.products.name}</strong>
                <small>
                  {item.quantity} ×{' '}
                  {formatPrice(
                    Number(item.unit_price_at_add),
                    item.currency_code,
                  )}
                </small>
              </div>
              <strong>
                {formatPrice(
                  Number(item.unit_price_at_add) * item.quantity,
                  item.currency_code,
                )}
              </strong>
            </div>
          ))}
        </div>

        <div className="cart-total-row">
          <span>Estimated Total</span>
          <strong>{formatPrice(cartTotal, currencyCode)}</strong>
        </div>

        <p className="cart-disclaimer">
          Final prices and stock availability are verified by the server when
          you place your order.
        </p>
      </section>

      <section className="cart-section">
        <div className="cart-heading">
          <div>
            <h2>Payment Method</h2>
            <p>Select how you want to pay at {storeName}.</p>
          </div>
        </div>

        {settingsLoading ? (
          <div className="lookup-loading">
            <RefreshCw size={20} />
            <p>Loading store payment options...</p>
          </div>
        ) : settingsError ? (
          <p className="app-error">{settingsError}</p>
        ) : paymentSettings ? (
          <div className="payment-methods-list">
            <button
              type="button"
              className={`payment-method-card ${
                selectedMethod === 'cashier' ? 'selected' : ''
              }`}
              disabled={!paymentSettings.cashier_payment_enabled || submitting}
              onClick={() => setSelectedMethod('cashier')}
            >
              <div className="payment-method-icon">
                <Banknote size={20} />
              </div>
              <div className="payment-method-info">
                <div className="payment-method-title-row">
                  <strong>Pay at Cashier Counter</strong>
                  <span className="location-badge">
                    {paymentSettings.cashier_payment_enabled
                      ? 'AVAILABLE'
                      : 'UNAVAILABLE'}
                  </span>
                </div>
                <p>
                  Reserve your items now and complete payment in person at the
                  QuickCart cashier desk.
                </p>
              </div>
            </button>

            <button
              type="button"
              className={`payment-method-card ${
                selectedMethod === 'online' ? 'selected' : ''
              }`}
              disabled={!paymentSettings.online_payment_enabled || submitting}
              onClick={() => setSelectedMethod('online')}
            >
              <div className="payment-method-icon">
                <CreditCard size={20} />
              </div>
              <div className="payment-method-info">
                <div className="payment-method-title-row">
                  <strong>Online Payment</strong>
                  <span className="status-pill-muted">
                    {paymentSettings.online_payment_enabled
                      ? 'AVAILABLE'
                      : 'DISABLED'}
                  </span>
                </div>
                <p>
                  {paymentSettings.online_payment_enabled
                    ? 'Pay digitally before leaving the store.'
                    : 'Online checkout is not enabled at this store yet.'}
                </p>
              </div>
            </button>
          </div>
        ) : null}

        {selectedMethod === 'cashier' &&
          paymentSettings?.cashier_payment_enabled && (
            <div className="checkout-note-box">
              <Info size={16} />
              <p>
                Placing this order sets your payment status to{' '}
                <strong>Pending Cashier Payment</strong> and holds stock for
                your cart until a cashier confirms payment.
              </p>
            </div>
          )}

        {submitError && <p className="app-error">{submitError}</p>}

        <div className="cart-footer-actions">
          
      <section className="checkout-card" style={{ marginTop: '12px', marginBottom: '12px' }}>
        <div style={{ fontWeight: 700, fontSize: '15px', marginBottom: '8px' }}>
          Fulfillment Option
        </div>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <button
            type="button"
            disabled={submitting}
            onClick={() => setFulfillmentMode('in_store')}
            style={{
              flex: 1,
              minWidth: '140px',
              padding: '10px 12px',
              borderRadius: '10px',
              border: fulfillmentMode === 'in_store' ? '2px solid #14532d' : '1px solid #cbd5e1',
              background: fulfillmentMode === 'in_store' ? '#f0fdf4' : '#ffffff',
              color: fulfillmentMode === 'in_store' ? '#14532d' : '#334155',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            In-Store Self-Scan
          </button>
          <button
            type="button"
            disabled={!deliveryEnabled || submitting}
            onClick={() => setFulfillmentMode('delivery')}
            style={{
              flex: 1,
              minWidth: '140px',
              padding: '10px 12px',
              borderRadius: '10px',
              border: fulfillmentMode === 'delivery' ? '2px solid #14532d' : '1px solid #cbd5e1',
              background: !deliveryEnabled
                ? '#f1f5f9'
                : fulfillmentMode === 'delivery'
                  ? '#f0fdf4'
                  : '#ffffff',
              color: !deliveryEnabled
                ? '#94a3b8'
                : fulfillmentMode === 'delivery'
                  ? '#14532d'
                  : '#334155',
              fontWeight: 600,
              cursor: !deliveryEnabled ? 'not-allowed' : 'pointer',
            }}
          >
            Home Delivery{!deliveryEnabled ? ' (Off)' : ''}
          </button>
        </div>

        {fulfillmentMode === 'delivery' && deliveryEnabled && (
          <div style={{ marginTop: '12px', display: 'grid', gap: '10px' }}>
            {belowDeliveryMin && (
              <div
                style={{
                  padding: '8px 10px',
                  borderRadius: '8px',
                  background: '#fef2f2',
                  border: '1px solid #fecaca',
                  color: '#991b1b',
                  fontSize: '12px',
                  fontWeight: 600,
                }}
              >
                Add ?{(deliveryMinAmount - estimatedSubtotal).toFixed(2)} more to reach the ?
                {deliveryMinAmount.toFixed(2)} minimum for home delivery.
              </div>
            )}
            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>
                Delivery Address
              </label>
              <textarea
                rows={2}
                value={deliveryAddress}
                disabled={submitting}
                onChange={event => setDeliveryAddress(event.target.value)}
                placeholder="House/Flat No., Street, Landmark, Area"
                style={{
                  width: '100%',
                  padding: '8px 10px',
                  borderRadius: '8px',
                  border: '1px solid #cbd5e1',
                  fontSize: '13px',
                }}
              />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>
                Contact Phone Number
              </label>
              <input
                type="tel"
                value={deliveryPhone}
                disabled={submitting}
                onChange={event => setDeliveryPhone(event.target.value)}
                placeholder="10-digit mobile number"
                style={{
                  width: '100%',
                  padding: '8px 10px',
                  borderRadius: '8px',
                  border: '1px solid #cbd5e1',
                  fontSize: '13px',
                }}
              />
            </div>
          </div>
        )}
      </section>

          <button
            className="primary-button"
            type="button"
            disabled={
              settingsLoading ||
              submitting ||
              cartItems.length === 0 ||
              !hasAvailableMethod
            }
            onClick={() => void handlePlaceOrder()}
          >
            {submitting
              ? 'Placing Order...'
              : 'Place Order & Pay at Cashier'}
            <ChevronRight size={18} />
          </button>
        </div>
      </section>
    </section>
  )
}