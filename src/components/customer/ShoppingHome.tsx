import { supabase } from '../../lib/supabase'
import { useEffect, useState } from 'react'
import {
ArrowLeft,
ChevronRight,
MapPin,
ReceiptText,
ScanLine,
ShoppingCart,
} from 'lucide-react'
import { formatPrice, type StoreInfo } from '../../types/shopping'

type ShoppingHomeProps = {
store: StoreInfo | null
cartQuantity: number
cartTotal: number
currencyCode: string
cartLoading: boolean
onOpenScanner: () => void
onOpenCart: () => void
onOpenHistory: () => void
onExitStore: () => void
}

export function ShoppingHome({
store,
cartQuantity,
cartTotal,
currencyCode,
cartLoading,
onOpenScanner,
onOpenCart,
onOpenHistory,
onExitStore,
}: ShoppingHomeProps) {
const locationLabel = [store?.city, store?.state].filter(Boolean).join(', ')

  const [liveDelivery, setLiveDelivery] = useState<{ enabled: boolean; minAmount: number }>({
    enabled: Boolean((store as { delivery_enabled?: boolean } | null)?.delivery_enabled),
    minAmount: Number((store as { delivery_min_order_amount?: number } | null)?.delivery_min_order_amount ?? 0),
  })

  useEffect(() => {
    const storeId = (store as { id?: string } | null)?.id
    if (!storeId) return
    let active = true
    void supabase
      .from('store_payment_settings')
      .select('delivery_enabled, delivery_min_order_amount')
      .eq('store_id', storeId)
      .maybeSingle()
      .then(({ data }) => {
        if (!active || !data) return
        setLiveDelivery({
          enabled: Boolean(data.delivery_enabled),
          minAmount: Number(data.delivery_min_order_amount ?? 0),
        })
      })
    return () => {
      active = false
    }
  }, [store])

return (
<section className="shopping-workspace">
  <div className="customer-nav-bar">
    <button
      className="text-button"
      type="button"
      onClick={onExitStore}
    >
      <ArrowLeft size={16} />
      Change store
    </button>

    <span className="gps-status">
      <span className="status-dot" />
      Session active
    </span>
  </div>

  <section className="featured-store">
    <div className="location-row">
      <span className="location-badge">
        <MapPin size={13} />
        SHOPPING AT
      </span>
    </div>

    <h2>{store?.name ?? 'Your supermarket'}</h2>

    {locationLabel && (
      <div className="store-meta">
        <span>
          <MapPin size={14} />
          {locationLabel}
        </span>
      </div>
    )}

    <div className="store-stats">
      <div className="stat-card">
        <ShoppingCart size={19} />
        <div>
          <small>Items in cart</small>
          <strong>
            {cartLoading
              ? 'Updating...'
              : `${cartQuantity} item${cartQuantity === 1 ? '' : 's'}`}
          </strong>
        </div>
      </div>

      <div className="stat-card">
        <ScanLine size={19} />
        <div>
          <small>Estimated subtotal</small>
          <strong>
            {cartLoading ? '...' : formatPrice(cartTotal, currencyCode)}
          </strong>
        </div>
      </div>
    </div>

    <div className="customer-home-actions">
      <button
        className="primary-button"
        type="button"
        onClick={onOpenScanner}
      >
        <ScanLine size={18} />
        Scan or Search Products
        <ChevronRight size={18} />
      </button>

      <button
        type="button"
        disabled={!liveDelivery.enabled}
        onClick={onOpenScanner}
        style={{
          marginTop: '10px',
          width: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '13px 16px',
          borderRadius: '12px',
          border: liveDelivery.enabled
            ? '1.5px solid #14532d'
            : '1.5px solid #cbd5e1',
          background: liveDelivery.enabled
            ? '#f0fdf4'
            : '#f1f5f9',
          color: liveDelivery.enabled
            ? '#14532d'
            : '#64748b',
          fontWeight: 600,
          fontSize: '14px',
          cursor: liveDelivery.enabled
            ? 'pointer'
            : 'not-allowed',
          opacity: liveDelivery.enabled ? 1 : 0.72,
        }}
      >
        <span>
          Shop Online (Home Delivery)
          {!liveDelivery.enabled
            ? ' - Disabled by store'
            : liveDelivery.minAmount > 0
              ? ` | Min Rs. ${liveDelivery.minAmount}`
              : ''}
        </span>
        <ChevronRight size={18} />
      </button>

      <button
        className="secondary-button customer-cart-cta"
        type="button"
        onClick={onOpenCart}
      >
        <ShoppingCart size={18} />
        My Cart ({cartQuantity})
      </button>

      <button
        className="secondary-button customer-cart-cta"
        type="button"
        onClick={onOpenHistory}
      >
        <ReceiptText size={18} />
        Past Orders &amp; Receipts
      </button>
    </div>
  </section>
</section>
)
}