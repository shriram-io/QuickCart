import {
  ArrowLeft,
  ChevronRight,
  Minus,
  Plus,
  RefreshCw,
  ScanLine,
  ShoppingCart,
  Trash2,
} from 'lucide-react'
import { formatPrice, type CartItem } from '../../types/shopping'

type CartScreenProps = {
  storeName: string
  cartItems: CartItem[]
  cartQuantity: number
  cartTotal: number
  cartLoading: boolean
  cartActionLoading: boolean
  checkoutNotice: string
  onRefreshCart: () => void
  onQuantityChange: (cartItemId: string, quantity: number) => void
  onRemoveItem: (cartItemId: string) => void
  onBackHome: () => void
  onOpenScanner: () => void
  onProceedToCheckout: () => void
}

export function CartScreen({
  storeName,
  cartItems,
  cartQuantity,
  cartTotal,
  cartLoading,
  cartActionLoading,
  checkoutNotice,
  onRefreshCart,
  onQuantityChange,
  onRemoveItem,
  onBackHome,
  onOpenScanner,
  onProceedToCheckout,
}: CartScreenProps) {
  const currencyCode = cartItems[0]?.currency_code ?? 'INR'

  return (
    <section className="shopping-workspace">
      <div className="customer-nav-bar">
        <button
          className="text-button"
          type="button"
          onClick={onBackHome}
        >
          <ArrowLeft size={16} />
          Shopping Home
        </button>

        <button
          className="secondary-button"
          type="button"
          onClick={onOpenScanner}
        >
          <ScanLine size={15} />
          Scan More
        </button>
      </div>

      <section className="cart-section">
        <div className="cart-heading">
          <div>
            <h2>
              <ShoppingCart size={20} />
              My Cart
            </h2>
            <p>
              {storeName} · {cartQuantity} item{cartQuantity === 1 ? '' : 's'}
            </p>
          </div>

          <button
            className="secondary-button"
            type="button"
            disabled={cartLoading}
            onClick={onRefreshCart}
          >
            <RefreshCw size={15} />
            Refresh
          </button>
        </div>

        {cartLoading ? (
          <p className="cart-empty">Loading cart...</p>
        ) : cartItems.length === 0 ? (
          <div className="cart-empty">
            <ShoppingCart size={32} />
            <h3>Your cart is empty</h3>
            <p>Scan a product barcode or search by name to add items.</p>
            <button
              className="primary-button empty-cart-scan-btn"
              type="button"
              onClick={onOpenScanner}
            >
              <ScanLine size={18} />
              Scan Products
              <ChevronRight size={18} />
            </button>
          </div>
        ) : (
          <>
            <div className="cart-list">
              {cartItems.map(item => (
                <article className="cart-item" key={item.id}>
                  <div className="cart-item-information">
                    <strong>{item.store_products.products.name}</strong>

                    {item.store_products.products.unit_label && (
                      <small>{item.store_products.products.unit_label}</small>
                    )}

                    <small>
                      {formatPrice(
                        Number(item.unit_price_at_add),
                        item.currency_code,
                      )}{' '}
                      each
                    </small>
                  </div>

                  <div className="cart-item-actions">
                    <button
                      className="quantity-button"
                      type="button"
                      aria-label="Decrease quantity"
                      disabled={cartActionLoading}
                      onClick={() => {
                        if (item.quantity === 1) {
                          onRemoveItem(item.id)
                        } else {
                          onQuantityChange(item.id, item.quantity - 1)
                        }
                      }}
                    >
                      <Minus size={15} />
                    </button>

                    <strong>{item.quantity}</strong>

                    <button
                      className="quantity-button"
                      type="button"
                      aria-label="Increase quantity"
                      disabled={cartActionLoading || item.quantity >= 99}
                      onClick={() =>
                        onQuantityChange(item.id, item.quantity + 1)
                      }
                    >
                      <Plus size={15} />
                    </button>

                    <button
                      className="remove-cart-button"
                      type="button"
                      aria-label="Remove product"
                      disabled={cartActionLoading}
                      onClick={() => onRemoveItem(item.id)}
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>

                  <strong className="cart-item-total">
                    {formatPrice(
                      Number(item.unit_price_at_add) * item.quantity,
                      item.currency_code,
                    )}
                  </strong>
                </article>
              ))}
            </div>

            <div className="cart-total-row">
              <span>Subtotal</span>
              <strong>{formatPrice(cartTotal, currencyCode)}</strong>
            </div>

            <p className="cart-disclaimer">
              Final payable amount is calculated and validated by the server
              during checkout. Taxes and applicable discounts are not included
              in this subtotal.
            </p>

            {checkoutNotice && (
              <p className="app-info-banner" role="status">
                {checkoutNotice}
              </p>
            )}

            <div className="cart-footer-actions">
              <button
                className="primary-button"
                type="button"
                disabled={cartActionLoading}
                onClick={onProceedToCheckout}
              >
                Proceed to Checkout
                <ChevronRight size={18} />
              </button>
            </div>
          </>
        )}
      </section>
    </section>
  )
}