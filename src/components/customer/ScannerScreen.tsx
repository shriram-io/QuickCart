import {
  ArrowLeft,
  CheckCircle2,
  Package,
  Plus,
  RefreshCw,
  ScanLine,
  ShoppingCart,
} from 'lucide-react'
import BarcodeScannerWasm from '../../BarcodeScannerWasm'
import { formatPrice, type ProductInfo } from '../../types/shopping'

type ScannerScreenProps = {
  storeId: string
  cartQuantity: number
  scannedBarcode: string
  lookupSource: 'barcode' | 'name'
  product: ProductInfo | null
  lookupLoading: boolean
  productNotFound: boolean
  cartActionLoading: boolean
  lastAddedProductName: string
  onScan: (barcode: string) => void
  onProductSelect: (product: ProductInfo) => void
  onAddToCart: () => void
  onResetLookup: () => void
  onBackHome: () => void
  onOpenCart: () => void
}

export function ScannerScreen({
  storeId,
  cartQuantity,
  scannedBarcode,
  lookupSource,
  product,
  lookupLoading,
  productNotFound,
  cartActionLoading,
  lastAddedProductName,
  onScan,
  onProductSelect,
  onAddToCart,
  onResetLookup,
  onBackHome,
  onOpenCart,
}: ScannerScreenProps) {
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
          className="cart-count-button"
          type="button"
          onClick={onOpenCart}
        >
          <ShoppingCart size={16} />
          My Cart ({cartQuantity})
        </button>
      </div>

      {lastAddedProductName && (
        <div className="added-banner" role="status">
          <div className="added-banner-text">
            <CheckCircle2 size={17} />
            <span>
              Added <strong>{lastAddedProductName}</strong> to cart
            </span>
          </div>
          <button
            className="text-button"
            type="button"
            onClick={onOpenCart}
          >
            View Cart
          </button>
        </div>
      )}

      {scannedBarcode ? (
        <section className="product-result-card">
          <div className="product-result-heading">
            <div>
              <span className="location-badge">
                <ScanLine size={14} />
                {lookupSource === 'barcode'
                  ? 'BARCODE LOOKUP'
                  : 'PRODUCT NAME SEARCH'}
              </span>
              <h2>Product details</h2>
            </div>

            <button
              className="secondary-button"
              type="button"
              onClick={onResetLookup}
            >
              <RefreshCw size={16} />
              Scan another
            </button>
          </div>

          <p className="barcode-value">
            {lookupSource === 'barcode'
              ? scannedBarcode
              : 'Selected from product search'}
          </p>

          {lookupLoading && (
            <div className="lookup-loading">
              <RefreshCw size={22} />
              <p>Finding product and store price...</p>
            </div>
          )}

          {productNotFound && !lookupLoading && (
            <div className="product-not-found">
              <Package size={32} />
              <h3>Product not found</h3>
              <p>
                This barcode is not registered as an available product at this
                supermarket.
              </p>
            </div>
          )}

          {product && !lookupLoading && (
            <div className="product-details">
              {product.image_url ? (
                <img
                  className="product-image"
                  src={product.image_url}
                  alt={product.name}
                />
              ) : (
                <div className="product-image product-image-placeholder">
                  <Package size={38} />
                </div>
              )}

              <div className="product-information">
                <span className="product-available">
                  <span className="status-dot" />
                  Available
                </span>

                <h3>{product.name}</h3>

                {product.brand && <p>{product.brand}</p>}

                {product.unit_label && <p>{product.unit_label}</p>}

                <p className="product-sku">SKU: {product.storeProduct.sku}</p>

                <strong className="product-price">
                  {formatPrice(
                    product.storeProduct.price,
                    product.storeProduct.currency_code,
                  )}
                </strong>
              </div>

              <button
                className="primary-button add-product-button"
                type="button"
                disabled={cartActionLoading}
                onClick={onAddToCart}
              >
                <Plus size={19} />
                {cartActionLoading ? 'Adding...' : 'Add to Cart'}
              </button>
            </div>
          )}
        </section>
      ) : (
        <BarcodeScannerWasm
          storeId={storeId}
          onScan={onScan}
          onProductSelect={onProductSelect}
          onClose={onBackHome}
        />
      )}
    </section>
  )
}