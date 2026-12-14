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
            className="secondary-button customer-cart-cta"
            type="button"
            onClick={onOpenCart}
          >
            <ShoppingCart size={18} />
            My Cart ({cartQuantity})
          </button>
        </div>
      </section>
    </section>
  )
}