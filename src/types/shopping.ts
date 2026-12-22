export type StoreInfo = {
  id: string
  organization_id?: string | null
  name: string
  slug: string
  city: string | null
  state: string | null
  address?: string | null
  phone?: string | null
  gst_number?: string | null
  fssai_number?: string | null
}

export type StoreDetails = {
  id: string
  organization_id?: string | null
  name: string
  slug: string
  description: string | null
  address_line: string | null
  city: string | null
  state: string | null
  postal_code: string | null
  phone: string | null
  timezone: string
  is_active: boolean
  delivery_enabled?: boolean
  delivery_min_order_amount?: number
}

export type StoreRole = 'owner' | 'manager' | 'staff'

export type StoreMemberRow = {
  id: string
  store_id: string
  user_id: string
  role: StoreRole
  created_at: string
}

export type StoreProduct = {
  id: string
  sku: string
  price: number
  currency_code: string
  is_available: boolean
}

export type ProductInfo = {
  id: string
  name: string
  brand: string | null
  unit_label: string | null
  image_url: string | null
  storeProduct: StoreProduct
}

export type CartItem = {
  id: string
  session_id: string
  store_product_id: string
  quantity: number
  unit_price_at_add: number
  currency_code: string
  store_products: {
    sku: string | null
    products: {
      name: string
      brand: string | null
      unit_label: string | null
      image_url: string | null
    }
  }
}

export type CustomerScreen =
  | 'home'
  | 'scanner'
  | 'cart'
  | 'checkout'
  | 'confirmation'
  | 'history'

export type PaymentMethod = 'cashier' | 'online'

export type StorePaymentSettings = {
  store_id: string
  online_payment_enabled: boolean
  cashier_payment_enabled: boolean
  merchant_upi_id?: string | null
  merchant_upi_name?: string | null
  delivery_enabled?: boolean
  delivery_min_order_amount?: number
}

export type VerificationPolicyMode =
  | 'disabled'
  | 'random'
  | 'risk_based'
  | 'mandatory'

export type StoreVerificationSettings = {
  store_id: string
  policy_mode: VerificationPolicyMode
  random_check_percent: number
  risk_amount_threshold: number
  risk_item_count_threshold: number
}

export type OrderItemSummary = {
  id: string
  order_id: string
  product_name: string
  brand: string | null
  barcode: string | null
  sku: string | null
  quantity: number
  unit_price: number
  line_total: number
  currency_code: string
}

export type VerificationEvent = {
  id: string
  order_id: string
  store_id: string
  performed_by: string | null
  verification_type: string
  result: string
  notes: string | null
  created_at: string
}

export type OrderSummary = {
  id: string
  order_number: string
  store_id: string
  status: string
  payment_method: string
  currency_code: string
  subtotal: number
  tax_amount: number
  discount_amount: number
  total_amount: number
  placed_at: string
  paid_at: string | null
  cancelled_at: string | null
  fulfillment_mode?: 'in_store' | 'delivery'
  delivery_address?: string | null
  delivery_phone?: string | null
  order_items: OrderItemSummary[]
  verification_events?: VerificationEvent[]
}

export type ManagedStoreProduct = {
  id: string
  store_id: string
  product_id: string
  sku: string | null
  price: number
  currency_code: string
  is_available: boolean
  products: {
    id: string
    name: string
    brand: string | null
    category: string | null
    unit_label: string | null
    image_url: string | null
    is_active: boolean
    product_barcodes: {
      id: string
      barcode: string
      barcode_format: string | null
    }[]
  }
  inventory:
    | {
        id: string
        on_hand: number
        reserved: number
      }[]
    | {
        id: string
        on_hand: number
        reserved: number
      }
    | null
}

export type InventoryMovementEntry = {
  id: string
  inventory_id: string
  quantity_delta: number
  quantity_after: number
  reason: string
  notes: string | null
  performed_by: string | null
  created_at: string
}

export function formatPrice(amount: number, currency: string) {
  try {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency,
      maximumFractionDigits: 2,
    }).format(amount)
  } catch {
    return `${currency} ${amount.toFixed(2)}`
  }
}