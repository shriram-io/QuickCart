import { OwnerSidebarLayout, type WorkspaceTab } from './components/workspace/OwnerSidebarLayout'
import { StoreSettingsPanel } from './components/workspace/StoreSettingsPanel'
import { OwnerAnalyticsPanel } from './components/workspace/OwnerAnalyticsPanel'
import { lazy, Suspense } from 'react'
import { useCallback, useEffect, useState } from 'react'
import {
  ShoppingCart,
  MapPin,
  Clock,
  Wifi,
  Store,
  Users,
  QrCode,
  Camera,
  ChevronRight,
  ChevronDown,
  ShieldCheck,
  Search,
  LogOut,
  LockKeyhole,  Download,
} from 'lucide-react'

import { CartScreen } from './components/customer/CartScreen'
import { ShoppingHome } from './components/customer/ShoppingHome'
const CheckoutScreen = lazy(() => import('./components/customer/CheckoutScreen').then(m => ({ default: m.CheckoutScreen })))
const OrderConfirmationScreen = lazy(() => import('./components/customer/OrderConfirmationScreen').then(m => ({ default: m.OrderConfirmationScreen })))
const OrderHistoryScreen = lazy(() => import('./components/customer/OrderHistoryScreen').then(m => ({ default: m.OrderHistoryScreen })))
const ScannerScreen = lazy(() => import('./components/customer/ScannerScreen').then(m => ({ default: m.ScannerScreen })))
const OwnerCatalogInventory = lazy(() => import('./components/workspace/OwnerCatalogInventory').then(m => ({ default: m.OwnerCatalogInventory })))
const OwnerStoreAdmin = lazy(() => import('./components/workspace/OwnerStoreAdmin').then(m => ({ default: m.OwnerStoreAdmin })))
const StaffOrdersWorkspace = lazy(() => import('./components/workspace/StaffOrdersWorkspace').then(m => ({ default: m.StaffOrdersWorkspace })))
import { loadCachedReceipt, saveCachedReceipt } from './lib/pwaReceiptCache'
import { resolveStoreFromCode } from './lib/storeEntry'
import { supabase } from './lib/supabase'
import type {
  CartItem,
  CustomerScreen,
  OrderSummary,
  ProductInfo,
  StoreInfo,
  StoreProduct,
} from './types/shopping'
import './App.css'

type ShoppingSession = {
  id: string
  store_id: string
  expires_at: string
  updated_at: string
}

type StoreMembership = {
  store_id: string
  role: 'owner' | 'manager' | 'staff'
}

type AppMode = 'workspace' | 'customer'

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

function App() {
  const [stores, setStores] = useState<StoreInfo[]>([])
  const [selectedStore, setSelectedStore] = useState<StoreInfo | null>(null)
  const [showAllStores, setShowAllStores] = useState(false)

  // PWA install prompt state (PRD §5, NFR-009)
  const [installPromptEvent, setInstallPromptEvent] =
    useState<BeforeInstallPromptEvent | null>(null)

  // Store QR / deep-link / manual store code state (FR-002)
  const [pendingDeepLinkCode, setPendingDeepLinkCode] = useState<string>(() => {
    if (typeof window === 'undefined') return ''
    const params = new URLSearchParams(window.location.search)
    return params.get('store')?.trim() ?? ''
  })
  const [deepLinkNotice, setDeepLinkNotice] = useState('')
  const [showStoreCodeEntry, setShowStoreCodeEntry] = useState(false)
  const [storeCodeInput, setStoreCodeInput] = useState('')
  const [storeCodeError, setStoreCodeError] = useState('')

  const [userEmail, setUserEmail] = useState('')
  const [password, setPassword] = useState('')
  const [isAuthenticated, setIsAuthenticated] = useState(false)
  const [authUserId, setAuthUserId] = useState<string | null>(null)
  const [isGuestUser, setIsGuestUser] = useState(false)
  const [membership, setMembership] = useState<StoreMembership | null>(null)
  const [membershipLoading, setMembershipLoading] = useState(false)
  const [membershipError, setMembershipError] = useState('')
  const [offlineExitReceipt] = useState<OrderSummary | null>(() => loadCachedReceipt())
  const [appMode, setAppMode] = useState<AppMode>('customer')
  const [workspaceTab, setWorkspaceTab] = useState<WorkspaceTab>('orders')

  const [loading, setLoading] = useState(true)
  const [authLoading, setAuthLoading] = useState(false)
  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signin')
  const [authNotice, setAuthNotice] = useState('')
  const [newStoreName, setNewStoreName] = useState('')
  const [newStoreSlug, setNewStoreSlug] = useState('')
  const [newStoreCity, setNewStoreCity] = useState('')
  const [newStoreState, setNewStoreState] = useState('')
  const [newStoreAddress, setNewStoreAddress] = useState('')
  const [newStorePhone, setNewStorePhone] = useState('')
  const [newStoreGst, setNewStoreGst] = useState('')
  const [newStoreFssai, setNewStoreFssai] = useState('')
  const [creatingStore, setCreatingStore] = useState(false)
  const [skipStoreSetup, setSkipStoreSetup] = useState(false)
  const [shoppingLoading, setShoppingLoading] = useState(false)

  const [storesLoaded, setStoresLoaded] = useState(false)
  const [sessionRestoreLoading, setSessionRestoreLoading] = useState(false)
  const [sessionRestoreChecked, setSessionRestoreChecked] = useState(false)

  const [error, setError] = useState('')
  const [shoppingSessionId, setShoppingSessionId] = useState('')
  const [customerScreen, setCustomerScreen] = useState<CustomerScreen>('home')

  const [scannedBarcode, setScannedBarcode] = useState('')
  const [product, setProduct] = useState<ProductInfo | null>(null)
  const [lookupLoading, setLookupLoading] = useState(false)
  const [productNotFound, setProductNotFound] = useState(false)
  const [lookupSource, setLookupSource] = useState<'barcode' | 'name'>('barcode')
  const [lastAddedProductName, setLastAddedProductName] = useState('')

  const [cartItems, setCartItems] = useState<CartItem[]>([])
  const [cartLoading, setCartLoading] = useState(false)
  const [cartActionLoading, setCartActionLoading] = useState(false)

  const [activeOrderId, setActiveOrderId] = useState('')
  const [activeOrder, setActiveOrder] = useState<OrderSummary | null>(null)
  const [orderLoading, setOrderLoading] = useState(false)
  const [orderError, setOrderError] = useState('')

  // Listen for browser PWA install prompt.
  useEffect(() => {
    const handleBeforeInstall = (event: Event) => {
      event.preventDefault()
      setInstallPromptEvent(event as BeforeInstallPromptEvent)
    }
    const handleAppInstalled = () => {
      setInstallPromptEvent(null)
    }

    window.addEventListener('beforeinstallprompt', handleBeforeInstall)
    window.addEventListener('appinstalled', handleAppInstalled)
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall)
      window.removeEventListener('appinstalled', handleAppInstalled)
    }
  }, [])

  const handleInstallPwa = async () => {
    if (!installPromptEvent) return
    await installPromptEvent.prompt()
    const choice = await installPromptEvent.userChoice
    if (choice.outcome === 'accepted') {
      setInstallPromptEvent(null)
    }
  }

  // Restore the Supabase authentication session.
  useEffect(() => {
    let mounted = true

    const loadSession = async () => {
      const { data, error } = await supabase.auth.getSession()

      if (!mounted) return

      if (error) setError(error.message)

      setAuthUserId(data.session?.user.id ?? null)
        setIsGuestUser(Boolean(data.session?.user?.is_anonymous))
      setIsAuthenticated(Boolean(data.session))
      setLoading(false)
    }

    void loadSession()

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setAuthUserId(session?.user.id ?? null)
      setIsGuestUser(Boolean(session?.user?.is_anonymous))
      setIsAuthenticated(Boolean(session))
      if (!session) {
        setMembership(null)
        setMembershipError('')
        setAppMode('customer')
        setWorkspaceTab('orders')
      }
    })

    return () => {
      mounted = false
      subscription.unsubscribe()
    }
  }, [])

  // Load active stores from Supabase (including slug for FR-002 deep-link entry).
  const fetchActiveStores = useCallback(async () => {
    try {
      const { data, error } = await supabase
        .from('stores')
        .select('id, name, slug, city, state, address, phone, gst_number, fssai_number')
        .eq('is_active', true)
        .order('name')

      if (error) {
        throw new Error(error.message)
      }

      const availableStores = (data ?? []) as StoreInfo[]
      setStores(availableStores)

      setSelectedStore(prev => {
        if (prev) {
          const refreshed = availableStores.find(s => s.id === prev.id)
          if (refreshed) return refreshed
        }
        return availableStores[0] ?? null
      })
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? `Could not load stores: ${loadError.message}`
          : 'Could not load stores.',
      )
    } finally {
      setStoresLoaded(true)
    }
  }, [])

  useEffect(() => {
    void fetchActiveStores()
  }, [fetchActiveStores])

  // Apply ?store=<slug-or-id> deep link once active stores load (FR-002).
  useEffect(() => {
    if (!storesLoaded || !pendingDeepLinkCode) return

    const matchedStore = resolveStoreFromCode(stores, pendingDeepLinkCode)
    if (matchedStore) {
      setSelectedStore(matchedStore)
      setDeepLinkNotice(
        `Store matched from QR / entry link: ${matchedStore.name}.`,
      )
      setStoreCodeError('')
    } else {
      setStoreCodeError(
        `Store code "${pendingDeepLinkCode}" was not found or is inactive.`,
      )
      setShowStoreCodeEntry(true)
    }

    setPendingDeepLinkCode('')
    if (typeof window !== 'undefined' && window.location.search.includes('store=')) {
      const cleanUrl = `${window.location.pathname}${window.location.hash}`
      window.history.replaceState({}, '', cleanUrl)
    }
  }, [storesLoaded, pendingDeepLinkCode, stores])

  // Resolve the signed-in user's store role from database membership, never email.
  useEffect(() => {
    if (!isAuthenticated || !authUserId || !storesLoaded) {
      setMembership(null)
      setMembershipLoading(false)
      return
    }

    let cancelled = false

    const loadMembership = async () => {
      setMembershipLoading(true)
      setMembershipError('')

      try {
        const { data, error } = await supabase
          .from('store_members')
          .select('store_id, role')
          .eq('user_id', authUserId)

        if (error) throw new Error(error.message)
        if (cancelled) return

        const validMemberships = (data ?? []).filter(
          (item): item is StoreMembership =>
            item.role === 'owner' ||
            item.role === 'manager' ||
            item.role === 'staff',
        )

        const rolePriority: Record<StoreMembership['role'], number> = {
          owner: 0,
          manager: 1,
          staff: 2,
        }

        validMemberships.sort(
          (a, b) => rolePriority[a.role] - rolePriority[b.role],
        )

        const selectedMembership = validMemberships[0] ?? null
        setMembership(selectedMembership)

        if (selectedMembership) {
          const memberStore = stores.find(
            store => store.id === selectedMembership.store_id,
          )
          setSelectedStore(memberStore ?? null)
          setAppMode('workspace')
        } else {
          setAppMode('customer')
        }
      } catch (loadError) {
        if (!cancelled) {
          setMembership(null)
          setMembershipError(
            loadError instanceof Error
              ? `Could not verify store access: ${loadError.message}`
              : 'Could not verify store access.',
          )
        }
      } finally {
        if (!cancelled) setMembershipLoading(false)
      }
    }

    void loadMembership()

    return () => {
      cancelled = true
    }
  }, [isAuthenticated, authUserId, storesLoaded, stores])

  // Restore the customer's most recently updated active, unexpired session.
  useEffect(() => {
    if (!isAuthenticated) {
      setSessionRestoreChecked(false)
      setIsGuestUser(false)
    setShoppingSessionId('')
      setCustomerScreen('home')
      setCartItems([])
      setActiveOrderId('')
      setActiveOrder(null)
      return
    }

    if (!storesLoaded || sessionRestoreChecked) return

    let cancelled = false

    const restoreSession = async () => {
      setSessionRestoreLoading(true)
      setError('')

      try {
        const { data, error } = await supabase
          .from('shopping_sessions')
          .select('id, store_id, expires_at, updated_at')
          .eq('status', 'active')
          .gt('expires_at', new Date().toISOString())
          .order('updated_at', { ascending: false })
          .limit(1)
          .maybeSingle()

        if (error) {
          throw new Error(error.message)
        }

        if (cancelled) return

        if (data) {
          const session = data as ShoppingSession

          const matchingStore = stores.find(
            store => store.id === session.store_id,
          )

          if (!matchingStore) {
            setError(
              'Your previous shopping session belongs to a store that is currently unavailable.',
            )
            return
          }

          setSelectedStore(matchingStore)
          setShoppingSessionId(session.id)
          setCustomerScreen('home')
          setScannedBarcode('')
          setProduct(null)
          setProductNotFound(false)
        }
      } catch (restoreError) {
        if (!cancelled) {
          setError(
            restoreError instanceof Error
              ? `Session restoration failed: ${restoreError.message}`
              : 'Could not restore your shopping session.',
          )
        }
      } finally {
        if (!cancelled) {
          setSessionRestoreLoading(false)
          setSessionRestoreChecked(true)
        }
      }
    }

    void restoreSession()

    return () => {
      cancelled = true
    }
  }, [isAuthenticated, storesLoaded, sessionRestoreChecked, stores])

  const handleLogin = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError('')
    setAuthLoading(true)

    try {
      setAuthNotice('')
      if (authMode === 'signup') {
        const { error } = await supabase.auth.signUp({
          email: userEmail.trim(),
          password,
        })
        if (error) throw new Error(error.message)
        setAuthNotice('Account created! Check your email to confirm (if required), then sign in.')
        setAuthMode('signin')
        setPassword('')
        return
      }
      const { error } = await supabase.auth.signInWithPassword({
        email: userEmail.trim(),
        password,
      })

      if (error) setError(error.message)
    } finally {
      setAuthLoading(false)
    }
  }

  const handleGuestLogin = async () => {
    setError('')
    setAuthLoading(true)

    try {
      const { error } = await supabase.auth.signInAnonymously()
      if (error) setError(error.message)
    } finally {
      setAuthLoading(false)
    }
  }

  useEffect(() => {
    if (!pendingDeepLinkCode || isAuthenticated || authLoading) return
    void handleGuestLogin()
  }, [pendingDeepLinkCode, isAuthenticated, authLoading])

  
  const [showUpgradeModal, setShowUpgradeModal] = useState(false)
  const [upgradeEmail, setUpgradeEmail] = useState('')
  const [upgradePassword, setUpgradePassword] = useState('')
  const [upgradeLoading, setUpgradeLoading] = useState(false)
  const [upgradeMsg, setUpgradeMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)

  const handleUpgradeGuest = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!upgradeEmail.trim() || upgradePassword.length < 6) {
      setUpgradeMsg({ type: 'err', text: 'Enter a valid email and a password of at least 6 characters.' })
      return
    }
    setUpgradeLoading(true)
    setUpgradeMsg(null)
    try {
      const { error } = await supabase.auth.updateUser({
        email: upgradeEmail.trim(),
        password: upgradePassword,
      })
      if (error) {
        setUpgradeMsg({ type: 'err', text: error.message })
      } else {
        setUpgradeMsg({
          type: 'ok',
          text: 'Account saved! Check your email to confirm. Your cart and orders stay linked.',
        })
        setUpgradePassword('')
      }
    } finally {
      setUpgradeLoading(false)
    }
  }

  const handleLogout = async () => {
    setError('')

    const { error } = await supabase.auth.signOut()

    if (error) {
      setError(error.message)
      return
    }

    setShoppingSessionId('')
    setCustomerScreen('home')
    setMembership(null)
    setMembershipError('')
    setAppMode('customer')
    setWorkspaceTab('orders')
    setScannedBarcode('')
    setProduct(null)
    setProductNotFound(false)
    setLastAddedProductName('')
    setCartItems([])
    setActiveOrderId('')
    setActiveOrder(null)
    setOrderError('')
    setSessionRestoreChecked(false)
  }

  const handleApplyStoreCode = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setStoreCodeError('')
    setDeepLinkNotice('')

    const matched = resolveStoreFromCode(stores, storeCodeInput)
    if (!matched) {
      setStoreCodeError(
        'No active supermarket matched that store code or entry link.',
      )
      return
    }

    setSelectedStore(matched)
    setStoreCodeInput('')
    setShowStoreCodeEntry(false)
    setDeepLinkNotice(`Selected store: ${matched.name}.`)
  }

  const handleCreateStore = async (e: React.FormEvent) => {
    e.preventDefault()
    const cleanName = newStoreName.trim()
    const cleanSlug = newStoreSlug
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/^-+|-+$/g, '')

    if (!cleanName || cleanSlug.length < 3) {
      setError('Enter a store name and a store code with at least 3 letters or numbers.')
      return
    }

    setCreatingStore(true)
    setError('')
    try {
      const { error: rpcError } = await supabase.rpc('create_store_with_owner', {
        p_name: cleanName,
        p_slug: cleanSlug,
        p_city: newStoreCity.trim() || null,
        p_state: newStoreState.trim() || null,
        p_address: newStoreAddress.trim() || null,
        p_phone: newStorePhone.trim() || null,
        p_gst_number: newStoreGst.trim() || null,
        p_fssai_number: newStoreFssai.trim() || null,
      })
      if (rpcError) throw new Error(rpcError.message)

      setNewStoreName('')
      setNewStoreSlug('')
      setNewStoreCity('')
      setNewStoreState('')
      setNewStoreAddress('')
      setNewStorePhone('')
      setNewStoreGst('')
      setNewStoreFssai('')
      await fetchActiveStores()
      window.location.reload()
    } catch (createError) {
      setError(
        createError instanceof Error
          ? createError.message
          : 'Could not create your store.',
      )
    } finally {
      setCreatingStore(false)
    }
  }

  const handleStartShopping = async () => {
    if (!selectedStore) {
      setError('Please select a supermarket first.')
      return
    }

    setError('')
    setDeepLinkNotice('')
    setShoppingLoading(true)

    try {
      const { data, error } = await supabase.rpc('start_shopping_session', {
        p_store_id: selectedStore.id,
      })

      if (error) {
        throw new Error(error.message)
      }

      if (!data) {
        throw new Error('The database did not return a shopping session ID.')
      }

      setActiveOrderId('')
      setActiveOrder(null)
      setOrderError('')
      setShoppingSessionId(data as string)
      setCustomerScreen('home')
      setScannedBarcode('')
      setProduct(null)
      setProductNotFound(false)
      setLastAddedProductName('')
    } catch (startError) {
      setError(
        startError instanceof Error
          ? `Could not start shopping: ${startError.message}`
          : 'Could not start shopping.',
      )
    } finally {
      setShoppingLoading(false)
    }
  }

  // Load the current session's cart.
  const loadCart = useCallback(async (sessionId: string) => {
    setCartLoading(true)

    try {
      const { data, error } = await supabase
        .from('cart_items')
        .select(`
          id,
          session_id,
          store_product_id,
          quantity,
          unit_price_at_add,
          currency_code,
          store_products!inner (
            sku,
            products!inner (
              name,
              brand,
              unit_label,
              image_url
            )
          )
        `)
        .eq('session_id', sessionId)
        .order('created_at', { ascending: true })

      if (error) {
        throw new Error(error.message)
      }

      setCartItems((data ?? []) as unknown as CartItem[])
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? `Could not load cart: ${loadError.message}`
          : 'Could not load cart.',
      )
    } finally {
      setCartLoading(false)
    }
  }, [])

  // Retrieve server-validated order and order_items under RLS, with offline cached receipt fallback.
  const loadOrder = useCallback(async (orderId: string) => {
    setOrderLoading(true)
    setOrderError('')

    try {
      const { data, error } = await supabase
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
        .eq('id', orderId)
        .single()

      if (error) {
        throw new Error(error.message)
      }

      const loadedOrder = data as unknown as OrderSummary
      setActiveOrder(loadedOrder)
      saveCachedReceipt(loadedOrder)
    } catch (loadError) {
      const cached = loadCachedReceipt(orderId)
      if (cached) {
        setActiveOrder(cached)
        setOrderError(
          'Showing offline cached receipt copy. Reconnect to verify live order status.',
        )
      } else {
        setOrderError(
          loadError instanceof Error
            ? `Order created, but full details could not be loaded: ${loadError.message}`
            : 'Order created, but full details could not be loaded.',
        )
      }
    } finally {
      setOrderLoading(false)
    }
  }, [])

  // Automatically load cart whenever a session is restored or started.
  useEffect(() => {
    if (shoppingSessionId) {
      void loadCart(shoppingSessionId)
    } else {
      setCartItems([])
    }
  }, [shoppingSessionId, loadCart])

  const resetLookupState = useCallback(() => {
    setScannedBarcode('')
    setProduct(null)
    setProductNotFound(false)
    setLookupSource('barcode')
    setError('')
  }, [])

  const navigateCustomerScreen = useCallback((nextScreen: CustomerScreen) => {
    setError('')
    if (nextScreen !== 'scanner') {
      setLastAddedProductName('')
    }
    setCustomerScreen(nextScreen)
  }, [])

  // Look up a barcode against the selected store's catalogue.
  const handleScan = useCallback(
    async (barcode: string) => {
      if (!selectedStore) {
        setError('No store is selected.')
        return
      }

      setScannedBarcode(barcode)
      setLookupSource('barcode')
      setProduct(null)
      setProductNotFound(false)
      setLastAddedProductName('')
      setLookupLoading(true)
      setError('')

      try {
        const { data, error } = await supabase
          .from('product_barcodes')
          .select(`
            barcode,
            products!inner (
              id,
              name,
              brand,
              unit_label,
              image_url,
              is_active,
              store_products!inner (
                id,
                sku,
                price,
                currency_code,
                is_available,
                store_id
              )
            )
          `)
          .eq('barcode', barcode)
          .eq('products.is_active', true)
          .eq('products.store_products.store_id', selectedStore.id)
          .eq('products.store_products.is_available', true)
          .maybeSingle()

        if (error) throw new Error(error.message)

        if (!data || !data.products) {
          setProductNotFound(true)
          return
        }

        const productData = data.products as unknown as {
          id: string
          name: string
          brand: string | null
          unit_label: string | null
          image_url: string | null
          store_products: StoreProduct[]
        }

        const storeProduct = productData.store_products?.[0]

        if (!storeProduct) {
          setProductNotFound(true)
          return
        }

        setProduct({
          id: productData.id,
          name: productData.name,
          brand: productData.brand,
          unit_label: productData.unit_label,
          image_url: productData.image_url,
          storeProduct,
        })
      } catch (lookupError) {
        setError(
          lookupError instanceof Error
            ? lookupError.message
            : 'Product lookup failed.',
        )
      } finally {
        setLookupLoading(false)
      }
    },
    [selectedStore],
  )

  // A name-search result is already resolved to a store-specific product.
  const handleSelectSearchedProduct = (selectedProduct: ProductInfo) => {
    setProduct(selectedProduct)
    setLookupSource('name')
    setScannedBarcode('PRODUCT_SEARCH')
    setProductNotFound(false)
    setLastAddedProductName('')
    setError('')
  }

  // Add product through the database RPC.
  const handleAddToCart = async () => {
    if (!product || !shoppingSessionId) return

    const addedName = product.name
    setError('')
    setCartActionLoading(true)

    try {
      const { error } = await supabase.rpc('add_cart_item', {
        p_session_id: shoppingSessionId,
        p_store_product_id: product.storeProduct.id,
        p_quantity: 1,
      })

      if (error) throw new Error(error.message)

      await loadCart(shoppingSessionId)

      setLastAddedProductName(addedName)
      setProduct(null)
      setScannedBarcode('')
      setLookupSource('barcode')
    } catch (actionError) {
      setError(
        actionError instanceof Error
          ? actionError.message
          : 'Could not add product to cart.',
      )
    } finally {
      setCartActionLoading(false)
    }
  }

  // Update quantity through the database RPC.
  const handleQuantityChange = async (cartItemId: string, quantity: number) => {
    if (!shoppingSessionId || quantity < 1 || quantity > 99) return

    setError('')
    setCartActionLoading(true)

    try {
      const { error } = await supabase.rpc('set_cart_item_quantity', {
        p_cart_item_id: cartItemId,
        p_quantity: quantity,
      })

      if (error) throw new Error(error.message)

      await loadCart(shoppingSessionId)
    } catch (actionError) {
      setError(
        actionError instanceof Error
          ? actionError.message
          : 'Could not update quantity.',
      )
    } finally {
      setCartActionLoading(false)
    }
  }

  const handleRemoveFromCart = async (cartItemId: string) => {
    if (!shoppingSessionId) return

    setError('')
    setCartActionLoading(true)

    try {
      const { error } = await supabase.rpc('remove_cart_item', {
        p_cart_item_id: cartItemId,
      })

      if (error) throw new Error(error.message)

      await loadCart(shoppingSessionId)
    } catch (actionError) {
      setError(
        actionError instanceof Error
          ? actionError.message
          : 'Could not remove product.',
      )
    } finally {
      setCartActionLoading(false)
    }
  }

  // Called after checkout_cart returns the new order UUID.
// Automatically refresh the active order on the confirmation screen via
// Supabase Realtime + a 3-second polling fallback until finalized.
useEffect(() => {
if (!activeOrderId || customerScreen !== 'confirmation') return

const terminalStatuses = ['confirmed', 'paid', 'completed', 'cancelled', 'expired', 'failed']
const currentStatus = activeOrder?.status?.toLowerCase() ?? ''
if (terminalStatuses.includes(currentStatus)) return

const channel = supabase
  .channel(`order-status-${activeOrderId}`)
  .on(
    'postgres_changes',
    {
      event: 'UPDATE',
      schema: 'public',
      table: 'orders',
      filter: `id=eq.${activeOrderId}`,
    },
    () => {
      void loadOrder(activeOrderId)
    },
  )
  .subscribe()

const pollInterval = window.setInterval(() => {
  void loadOrder(activeOrderId)
}, 3000)

return () => {
  window.clearInterval(pollInterval)
  void supabase.removeChannel(channel)
}
}, [activeOrderId, customerScreen, activeOrder?.status, loadOrder])
  const handleOrderCreated = async (orderId: string) => {
    setActiveOrderId(orderId)
    setActiveOrder(null)
    setShoppingSessionId('')
    setCartItems([])
    resetLookupState()
    setCustomerScreen('confirmation')
    await loadOrder(orderId)
  }

  // Cancel an unpaid order via cancel_unpaid_order RPC and reload its updated status.
  const handleCancelUnpaidOrder = async (orderId: string) => {
    const { error } = await supabase.rpc('cancel_unpaid_order', {
      p_order_id: orderId,
    })

    if (error) {
      throw new Error(error.message)
    }

    await loadOrder(orderId)
  }

  const cartTotal = cartItems.reduce(
    (total, item) => total + Number(item.unit_price_at_add) * item.quantity,
    0,
  )

  const cartQuantity = cartItems.reduce(
    (total, item) => total + item.quantity,
    0,
  )

  if (
    loading ||
    (isAuthenticated &&
      (!authUserId ||
        !storesLoaded ||
        membershipLoading ||
        sessionRestoreLoading))
  ) {
    return (
      <main className="app-shell auth-loading">
        <ShoppingCart size={32} />
        <p>
          {loading
            ? 'Loading QuickCart...'
            : membershipLoading
              ? 'Checking your store access...'
              : 'Restoring your shopping session...'}
        </p>
      </main>
    )
  }

  // Customer authentication screen.
  if (!isAuthenticated) {
    return (
      <main className="app-shell">
        <header className="topbar">
          <div className="brand">
            <span className="brand-icon">
              <ShoppingCart size={22} />
            </span>
            <div>
              <strong>QuickCart</strong>
              <small>EXPRESS SELF-SCAN</small>
            </div>
          </div>
          {installPromptEvent && (
            <button
              className="secondary-button"
              type="button"
              onClick={() => void handleInstallPwa()}
            >
              <Download size={15} /> Install App
            </button>
          )}
        </header>

        <section className="auth-card">
          <div className="auth-icon">
            <LockKeyhole size={27} />
          </div>

          <h1>Welcome back</h1>
          <p>
            {pendingDeepLinkCode
              ? `Sign in to open store "${pendingDeepLinkCode}".`
              : 'Sign in to start your supermarket shopping session.'}
          </p>

          <form onSubmit={handleLogin}>
            <label htmlFor="email">Email address</label>
            <input
              id="email"
              type="email"
              autoComplete="email"
              placeholder="Enter your email"
              value={userEmail}
              onChange={event => setUserEmail(event.target.value)}
              required
            />

            <label htmlFor="password">Password</label>
            <input
              id="password"
              type="password"
              autoComplete="current-password"
              placeholder="Enter your password"
              value={password}
              onChange={event => setPassword(event.target.value)}
              required
            />

            {error && <p className="app-error">{error}</p>}

            <button
              className="primary-button"
              type="submit"
              disabled={authLoading}
            >
              {authLoading
                ? authMode === 'signup'
                  ? 'Creating account...'
                  : 'Signing in...'
                : authMode === 'signup'
                  ? 'Create account'
                  : 'Sign in'}
              <ChevronRight size={18} />
            </button>
            {authNotice && (
              <p className="store-code-notice" style={{ marginTop: '0.5rem' }}>
                {authNotice}
              </p>
            )}
            <button
              type="button"
              className="secondary-button"
              style={{ marginTop: '0.5rem' }}
              onClick={() => {
                setAuthMode(prev => (prev === 'signin' ? 'signup' : 'signin'))
                setError('')
                setAuthNotice('')
              }}
            >
              {authMode === 'signin'
                ? 'New store owner? Create account'
                : 'Already have an account? Sign in'}
            </button>

            <button
              className="secondary-button"
              type="button"
              disabled={authLoading}
              onClick={() => void handleGuestLogin()}
              style={{ width: '100%', marginTop: '0.75rem', justifyContent: 'center' }}
            >
              {authLoading ? 'Starting guest session...' : 'Continue as Guest Shopper'}
            </button>
          </form>

          <p className="auth-note">
            Secure customer authentication powered by Supabase.
          </p>
        </section>

        <footer className="app-footer">
          <ShieldCheck size={14} />
          <span>QuickCart · Secure shopping experience</span>
        </footer>
      </main>
    )
  }

  // Fail closed if membership lookup failed: do not silently guess the user's role.
  if (isAuthenticated && membershipError) {
    return (
      <main className="app-shell">
        <header className="topbar">
          <div className="brand">
            <span className="brand-icon">
              <ShoppingCart size={22} />
            </span>
            <div>
              <strong>QuickCart</strong>
              <small>ACCESS CHECK</small>
            </div>
          </div>
          <button
            className="icon-button"
            aria-label="Sign out"
            onClick={handleLogout}
          >
            <LogOut size={19} />
          </button>
        </header>
        <section className="auth-card">
          <ShieldCheck size={30} />
          <h1>We couldn&apos;t verify your access</h1>
          <p>{membershipError}</p>
          <p>
            Please retry after checking your connection. QuickCart won&apos;t
            assume a role when the membership check fails.
          </p>
          <button
            className="primary-button"
            onClick={() => window.location.reload()}
          >
            Retry access check
          </button>
          {offlineExitReceipt && (
            <div style={{ marginTop: 16, paddingTop: 14, borderTop: '1px solid #d9e2dc', textAlign: 'left' }}>
              <strong style={{ display: 'block', marginBottom: 4 }}>Offline Exit Receipt Pass</strong>
              <p style={{ margin: '0 0 8px', fontSize: 14 }}>Order <strong>{offlineExitReceipt.order_number}</strong> &middot; {offlineExitReceipt.status.toUpperCase()} &middot; {offlineExitReceipt.currency_code} {Number(offlineExitReceipt.total_amount).toFixed(2)}</p>
              <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13 }}>
                {offlineExitReceipt.order_items.map(item => (
                  <li key={item.id}>{item.product_name} &times; {item.quantity}</li>
                ))}
              </ul>
            </div>
          )}
        </section>
      </main>
    )
  }

  // Store workspace for owners, managers and staff. Customer shopping remains a separate mode.
  if (membership && appMode === 'workspace') {
    return (
      <Suspense fallback={<div className="lookup-loading"><p>Loading workspace...</p></div>}>
        {(() => {
    const isManagerOrOwner =
      membership.role === 'owner' || membership.role === 'manager'

    const roleTitle =
      membership.role === 'owner'
        ? 'Owner workspace'
        : membership.role === 'manager'
          ? 'Manager workspace'
          : 'Staff workspace'

    const roleDescription =
      membership.role === 'owner'
        ? 'Manage products, inventory, verification policies, store profile, and cashier payments.'
        : membership.role === 'manager'
          ? 'Manage store catalogue, stock adjustments, team access, and cashier verification.'
          : 'Verify customer carts and confirm pending cashier payments.'

    return (
      <main className="app-shell">
        <header className="topbar">
          <div className="brand">
            <span className="brand-icon">
              <Store size={22} />
            </span>
            <div>
              <strong>QuickCart</strong>
              <small>STORE WORKSPACE</small>
            </div>
          </div>
          {installPromptEvent && (
            <button
              className="secondary-button"
              type="button"
              onClick={() => void handleInstallPwa()}
            >
              <Download size={15} /> Install
            </button>
          )}
          <button
            className="icon-button"
            aria-label="Sign out"
            onClick={handleLogout}
          >
            <LogOut size={19} />
          </button>
        </header>

        <section className="intro">
          <span className="location-badge">
            <ShieldCheck size={14} /> VERIFIED STORE ACCESS
          </span>
          <h1>{roleTitle}</h1>
          <p>{roleDescription}</p>
        </section>

        <section className="featured-store">
          <div className="location-row">
            <span className="location-badge">
              <Store size={13} /> YOUR STORE
            </span>
            <span className="gps-status">
              <span className="status-dot" /> Membership active
            </span>
          </div>
          <h2>{selectedStore?.name ?? 'Assigned store unavailable'}</h2>
          <div className="store-meta">
            <span>
              <MapPin size={15} />{' '}
              {[selectedStore?.city, selectedStore?.state]
                .filter(Boolean)
                .join(', ') || 'Location not provided'}
            </span>
            <span>
              <Users size={15} /> Role: {membership.role}
            </span>
          </div>
          {!selectedStore ? (
            <p className="app-error">
              Your store is created and waiting for activation. Please complete your subscription payment and contact QuickCart support to go live.
            </p>
          ) : (
            <div className="workspace-mode-switch">
              <button
                className="secondary-button"
                type="button"
                onClick={() => setAppMode('customer')}
                style={{ width: '100%' }}
              >
                <ShoppingCart size={17} /> Switch to customer shopping mode
              </button>
            </div>
          )}
        </section>

        {selectedStore && isManagerOrOwner && (
          <OwnerSidebarLayout
            storeName={selectedStore.name}
            role={membership.role}
            isActive={true}
            activeTab={workspaceTab}
            isManagerOrOwner={isManagerOrOwner}
            onSelectTab={setWorkspaceTab}
            onSwitchToCustomer={() => setAppMode('customer')}
            onSignOut={() => void supabase.auth.signOut()}
          >
            {workspaceTab === 'catalog' && isManagerOrOwner ? (
              <OwnerCatalogInventory
                storeId={selectedStore.id}
                storeName={selectedStore.name}
              />
            ) : workspaceTab === 'analytics' && isManagerOrOwner ? (
              <OwnerAnalyticsPanel mode="analytics" storeId={selectedStore.id} />
            ) : workspaceTab === 'history' && isManagerOrOwner ? (
              <OwnerAnalyticsPanel mode="history" storeId={selectedStore.id} />
            ) : workspaceTab === 'settings' && isManagerOrOwner ? (
              <StoreSettingsPanel
                mode="store"
                storeId={selectedStore.id}
                initialStore={selectedStore}
                userEmail={userEmail}
                onStoreUpdated={() => void fetchActiveStores()}
              />
            ) : workspaceTab === 'account' ? (
              <StoreSettingsPanel
                mode="account"
                storeId={selectedStore.id}
                initialStore={selectedStore}
                userEmail={userEmail}
              />
            ) : workspaceTab === 'admin' && isManagerOrOwner && authUserId ? (
              <OwnerStoreAdmin
                storeId={selectedStore.id}
                currentUserId={authUserId}
                currentRole={membership.role}
                onStoreUpdated={fetchActiveStores}
              />
            ) : (
              <StaffOrdersWorkspace
                storeId={selectedStore.id}
                storeName={selectedStore.name}
                role={membership.role}
              />
            )}
          </OwnerSidebarLayout>)}

        <footer className="app-footer">
          <ShieldCheck size={14} />
          <span>QuickCart · Store access verified from membership</span>
        </footer>
      </main>
    )
        })()}
      </Suspense>
    )
  }

  // Self-serve onboarding for newly signed-up store owners with no store yet.
  if (
    authUserId &&
    !membership &&
    appMode === 'customer' &&
    !shoppingSessionId &&
    !skipStoreSetup &&
    !activeOrderId &&
    userEmail.trim() !== ''
  ) {
    return (
      <main className="app-shell">
        <section className="featured-store" style={{ maxWidth: '480px', margin: '2rem auto' }}>
          <h2>Create Your Store</h2>
          <p className="store-code-notice" style={{ marginBottom: '1rem' }}>
            Welcome! Set up your supermarket to open your own isolated Owner Workspace.
          </p>
          <form onSubmit={handleCreateStore} style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            <input
              type="text"
              placeholder="Store name (e.g., Laxmi Supermart)"
              value={newStoreName}
              onChange={e => {
                const nextName = e.target.value
                setNewStoreName(nextName)
                setNewStoreSlug(
                  nextName
                    .toLowerCase()
                    .replace(/[^a-z0-9]+/g, '-')
                    .replace(/^-+|-+$/g, ''),
                )
              }}
              required
            />
            <input
              type="text"
              placeholder="Store code / URL slug (e.g., laxmi-supermart)"
              value={newStoreSlug}
              onChange={e => setNewStoreSlug(e.target.value)}
              required
            />
            <input
              type="text"
              placeholder="City (optional)"
              value={newStoreCity}
              onChange={e => setNewStoreCity(e.target.value)}
            />
            <input
              type="text"
              placeholder="State (optional)"
              value={newStoreState}
              onChange={e => setNewStoreState(e.target.value)}
            />
            <input
              type="text"
              placeholder="Store Address (optional — printed on receipt)"
              value={newStoreAddress}
              onChange={e => setNewStoreAddress(e.target.value)}
            />
            <input
              type="tel"
              placeholder="Phone Number (optional — printed on receipt)"
              value={newStorePhone}
              onChange={e => setNewStorePhone(e.target.value)}
            />
            <input
              type="text"
              placeholder="GST Number (optional — e.g. 27AABCU9603R1ZM)"
              value={newStoreGst}
              onChange={e => setNewStoreGst(e.target.value.toUpperCase())}
            />
            <input
              type="text"
              placeholder="FSSAI Number (optional — 14 digits)"
              value={newStoreFssai}
              onChange={e => setNewStoreFssai(e.target.value)}
            />
            {error && <p className="app-error">{error}</p>}
            <button type="submit" className="primary-button" disabled={creatingStore}>
              {creatingStore ? 'Creating store...' : 'Create Store & Open Workspace'}
            </button>
            <button
              type="button"
              className="secondary-button"
              onClick={() => setSkipStoreSetup(true)}
            >
              Skip — Continue as Shopper
            </button>
          </form>
        </section>
      </main>
    )
  }

  // Order confirmation / receipt screen (displayed immediately after checkout).
  if (activeOrderId && customerScreen === 'confirmation') {
    return (
      <main className="app-shell">
        <header className="topbar">
          <div className="brand">
            <span className="brand-icon">
              <ShoppingCart size={22} />
            </span>
            <div>
              <strong>QuickCart</strong>
              <small>ORDER RECEIPT</small>
            </div>
          </div>

          {membership && (
            <button
              className="secondary-button"
              type="button"
              onClick={() => setAppMode('workspace')}
            >
              <Store size={16} /> Workspace
            </button>
          )}
          <button
            className="icon-button"
            aria-label="Sign out"
            onClick={handleLogout}
          >
            <LogOut size={19} />
          </button>
        </header>

        <Suspense fallback={<div className="lookup-loading"><p>Loading receipt...</p></div>}><OrderConfirmationScreen
          storeName={selectedStore?.name ?? 'Your supermarket'}
          storeAddress={selectedStore?.address}
          storeCity={selectedStore?.city}
          storeState={selectedStore?.state}
          storePhone={selectedStore?.phone}
          storeGst={selectedStore?.gst_number}
          storeFssai={selectedStore?.fssai_number}
          order={activeOrder}
          orderIdFallback={activeOrderId}
          orderLoading={orderLoading}
          orderError={orderError}
          onRefreshOrder={() => loadOrder(activeOrderId)}
          onCancelOrder={handleCancelUnpaidOrder}
          onDone={() => {
            setActiveOrderId('')
            setActiveOrder(null)
            setOrderError('')
            setCustomerScreen('home')
          }}
        /></Suspense>

        <footer className="app-footer">
          <ShieldCheck size={14} />
          <span>QuickCart · Secure shopping experience</span>
        </footer>
      </main>
    )
  }

  // Active shopping session with dedicated screens: Home, Scanner, Cart, and Checkout.
  if (shoppingSessionId) {
    return (
      <main className="app-shell">
        <header className="topbar">
          <div className="brand">
            <span className="brand-icon">
              <ShoppingCart size={22} />
            </span>
            <div>
              <strong>QuickCart</strong>
              <small>EXPRESS SELF-SCAN</small>
            </div>
          </div>

          {membership && (
            <button
              className="secondary-button"
              type="button"
              onClick={() => setAppMode('workspace')}
            >
              <Store size={16} /> Workspace
            </button>
          )}
          <button
            className="icon-button"
            aria-label="Sign out"
            onClick={handleLogout}
          >
            <LogOut size={19} />
          </button>
        </header>

        {error && <p className="app-error">{error}</p>}

        {customerScreen === 'home' && (
          <ShoppingHome
            store={selectedStore}
            cartQuantity={cartQuantity}
            cartTotal={cartTotal}
            currencyCode={cartItems[0]?.currency_code ?? 'INR'}
            cartLoading={cartLoading}
            onOpenScanner={() => {
              resetLookupState()
              navigateCustomerScreen('scanner')
            }}
            onOpenCart={() => navigateCustomerScreen('cart')}
            onOpenHistory={() => navigateCustomerScreen('history')}
            onExitStore={() => {
              resetLookupState()
              setShoppingSessionId('')
              setCustomerScreen('home')
            }}
          />
        )}

        {customerScreen === 'scanner' && (
          <Suspense fallback={<div className="lookup-loading"><p>Loading scanner...</p></div>}><ScannerScreen
            storeId={selectedStore?.id ?? ''}
            cartQuantity={cartQuantity}
            scannedBarcode={scannedBarcode}
            lookupSource={lookupSource}
            product={product}
            lookupLoading={lookupLoading}
            productNotFound={productNotFound}
            cartActionLoading={cartActionLoading}
            lastAddedProductName={lastAddedProductName}
            onScan={handleScan}
            onProductSelect={handleSelectSearchedProduct}
            onAddToCart={() => void handleAddToCart()}
            onResetLookup={resetLookupState}
            onBackHome={() => {
              resetLookupState()
              navigateCustomerScreen('home')
            }}
            onOpenCart={() => {
              resetLookupState()
              navigateCustomerScreen('cart')
            }}
          /></Suspense>
        )}

        {customerScreen === 'cart' && (
          <CartScreen
            storeName={selectedStore?.name ?? 'Your supermarket'}
            cartItems={cartItems}
            cartQuantity={cartQuantity}
            cartTotal={cartTotal}
            cartLoading={cartLoading}
            cartActionLoading={cartActionLoading}
            checkoutNotice=""
            onRefreshCart={() => void loadCart(shoppingSessionId)}
            onQuantityChange={(itemId, qty) =>
              void handleQuantityChange(itemId, qty)
            }
            onRemoveItem={itemId => void handleRemoveFromCart(itemId)}
            onBackHome={() => navigateCustomerScreen('home')}
            onOpenScanner={() => {
              resetLookupState()
              navigateCustomerScreen('scanner')
            }}
            onProceedToCheckout={() => navigateCustomerScreen('checkout')}
          />
        )}

        {customerScreen === 'checkout' && (
          <Suspense fallback={<div className="lookup-loading"><p>Loading checkout...</p></div>}><CheckoutScreen
            storeId={selectedStore?.id ?? ''}
            storeName={selectedStore?.name ?? 'Your supermarket'}
            sessionId={shoppingSessionId}
            cartItems={cartItems}
            cartTotal={cartTotal}
            onBackToCart={() => navigateCustomerScreen('cart')}
        onOrderCreated={handleOrderCreated}
      /></Suspense>
    )}

    {customerScreen === 'history' && (
      <Suspense fallback={<div className="lookup-loading"><p>Loading orders...</p></div>}><OrderHistoryScreen
        storeName={selectedStore?.name ?? 'Your supermarket'}
        onBackHome={() => navigateCustomerScreen('home')}
        onOpenScanner={() => {
          resetLookupState()
          navigateCustomerScreen('scanner')
        }}
        onSelectOrder={order => {
          setActiveOrderId(order.id)
          setActiveOrder(order)
          navigateCustomerScreen('confirmation')
        }}
      /></Suspense>
    )}

        <footer className="app-footer">
          <ShieldCheck size={14} />
          <span>QuickCart · Secure shopping experience</span>
        </footer>
      </main>
    )
  }

  // Store selection screen.
  return (
    <main className="app-shell">
      <header className="topbar">
        <div className="brand">
          <span className="brand-icon">
            <ShoppingCart size={22} />
          </span>
          <div>
            <strong>QuickCart</strong>
            <small>EXPRESS SELF-SCAN</small>
          </div>
        </div>

        {installPromptEvent && (
          <button
            className="secondary-button"
            type="button"
            onClick={() => void handleInstallPwa()}
          >
            <Download size={15} /> Install
          </button>
        )}
        {membership && (
          <button
            className="secondary-button"
            type="button"
            onClick={() => setAppMode('workspace')}
          >
            <Store size={16} /> Workspace
          </button>
        )}
        <button
          className="icon-button"
          aria-label="Sign out"
          onClick={handleLogout}
        >
          <LogOut size={19} />
        </button>
      </header>

      <section className="intro">
        <h1>Scan, Bag &amp; Skip the Queue</h1>
        <p>Shop in-store with a faster, simpler checkout experience.</p>
      </section>

      {deepLinkNotice && (
        <p className="app-info-banner" role="status">
          {deepLinkNotice}
        </p>
      )}

      {error && <p className="app-error">{error}</p>}

      {selectedStore ? (
        <section className="featured-store">
          <div className="location-row">
            <span className="location-badge">
              <MapPin size={13} />
              STORE SELECTED
            </span>
            <span className="gps-status">
              <span className="status-dot" />
              Code: {selectedStore.slug}
            </span>
          </div>

          <h2>{selectedStore.name}</h2>

          <div className="store-meta">
            <span>
              <Clock size={15} />
              Store information
            </span>
            <span>
              <Wifi size={15} />
              Self-scan available
            </span>
          </div>

          <div className="store-stats">
            <div className="stat-card">
              <Store size={19} />
              <div>
                <small>Location</small>
                <strong>
                  {[selectedStore.city, selectedStore.state]
                    .filter(Boolean)
                    .join(', ') || 'Location not provided'}
                </strong>
              </div>
            </div>

            <div className="stat-card">
              <Users size={19} />
              <div>
                <small>Store status</small>
                <strong>Ready to shop</strong>
              </div>
            </div>
          </div>

          <button
            className="primary-button"
            onClick={handleStartShopping}
            disabled={shoppingLoading || sessionRestoreLoading}
          >
            <QrCode size={18} />
            {shoppingLoading ? 'Starting...' : 'Start Shopping'}
            <ChevronRight size={19} />
          </button>
        </section>
      ) : (
        <section className="empty-stores">
          <Store size={30} />
          <h2>No active supermarkets found</h2>
          <p>There are currently no stores available for shopping.</p>
        </section>
      )}

      <section className="entry-card">
        <div className="section-heading">
          <QrCode size={20} />
          <div>
            <h2>Store Entry</h2>
            <p>Enter a store code or paste an entrance QR link.</p>
          </div>
        </div>

        <div className="entry-options">
          <button
            className="secondary-button"
            type="button"
            onClick={() => {
              setStoreCodeError('')
              setShowStoreCodeEntry(true)
            }}
          >
            <QrCode size={17} />
            Paste QR Link
          </button>
          <button
            className="secondary-button"
            type="button"
            onClick={() => {
              setStoreCodeError('')
              setShowStoreCodeEntry(prev => !prev)
            }}
          >
            <Search size={17} />
            Enter Store Code
          </button>
        </div>

        {showStoreCodeEntry && (
          <form
            className="manual-code-row"
            style={{ marginTop: 12 }}
            onSubmit={handleApplyStoreCode}
          >
            <input
              type="text"
              value={storeCodeInput}
              onChange={event => setStoreCodeInput(event.target.value)}
              placeholder="e.g. quickcart-demo-market"
              aria-label="Store code or entry URL"
            />
            <button type="submit" disabled={!storeCodeInput.trim()}>
              Select
            </button>
          </form>
        )}

        {storeCodeError && (
          <p className="app-error" style={{ marginTop: 10 }}>
            {storeCodeError}
          </p>
        )}

        <div className="camera-info">
          <span className="camera-icon">
            <Camera size={24} />
          </span>
          <strong>Store entry assistance</strong>
          <p>
            Scan the entrance QR poster with your phone camera to open your
            supermarket directly in QuickCart.
          </p>
        </div>
      </section>

      <section className="nearby-section">
        <div className="section-title-row">
          <h2>Available Supermarkets</h2>
          <button
            className="text-button"
            onClick={() => setShowAllStores(!showAllStores)}
          >
            {showAllStores ? 'Show less' : 'View all'}
            <ChevronDown
              size={15}
              className={showAllStores ? 'rotate-icon' : ''}
            />
          </button>
        </div>

        {stores
          .filter(store => store.id !== selectedStore?.id)
          .slice(0, showAllStores ? undefined : 3)
          .map(store => (
            <article className="nearby-store" key={store.id}>
              <div className="nearby-store-info">
                <h3>{store.name}</h3>
                <p>
                  {[store.city, store.state].filter(Boolean).join(', ')}
                </p>
                <div className="feature-tags">
                  <span>Code: {store.slug}</span>
                </div>
              </div>

              <button
                className="select-button"
                onClick={() => {
                  setDeepLinkNotice('')
                  setSelectedStore(store)
                }}
              >
                Select
              </button>
            </article>
          ))}
      </section>

      <footer className="app-footer">
        <ShieldCheck size={14} />
        <span>QuickCart · Store policies vary by location</span>
      </footer>
    
      {isGuestUser && (
        <>
          <button
            type="button"
            onClick={() => {
              setUpgradeMsg(null)
              setShowUpgradeModal(true)
            }}
            style={{
              position: 'fixed',
              bottom: '16px',
              right: '16px',
              zIndex: 40,
              background: '#14532d',
              color: '#ffffff',
              border: 'none',
              borderRadius: '999px',
              padding: '10px 16px',
              fontSize: '13px',
              fontWeight: 600,
              boxShadow: '0 4px 14px rgba(20, 83, 45, 0.28)',
              cursor: 'pointer',
            }}
          >
            Save Guest Account
          </button>

          {showUpgradeModal && (
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Save Guest Account"
              style={{
                position: 'fixed',
                inset: 0,
                zIndex: 60,
                background: 'rgba(15, 23, 42, 0.5)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '16px',
              }}
            >
              <form
                onSubmit={handleUpgradeGuest}
                style={{
                  background: '#ffffff',
                  borderRadius: '14px',
                  padding: '24px',
                  width: '100%',
                  maxWidth: '380px',
                  boxShadow: '0 20px 40px rgba(15, 23, 42, 0.2)',
                }}
              >
                <h2 style={{ margin: '0 0 6px', fontSize: '18px', color: '#0f172a' }}>
                  Save your account
                </h2>
                <p style={{ margin: '0 0 16px', fontSize: '13px', color: '#475569' }}>
                  Add an email and password to keep your cart and receipts across devices.
                </p>

                <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>
                  Email
                </label>
                <input
                  type="email"
                  required
                  value={upgradeEmail}
                  onChange={(e) => setUpgradeEmail(e.target.value)}
                  placeholder="you@example.com"
                  style={{
                    width: '100%',
                    padding: '10px 12px',
                    borderRadius: '8px',
                    border: '1px solid #cbd5e1',
                    marginBottom: '12px',
                    boxSizing: 'border-box',
                  }}
                />

                <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>
                  Password (min 6 chars)
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={upgradePassword}
                  onChange={(e) => setUpgradePassword(e.target.value)}
                  placeholder="Create a password"
                  style={{
                    width: '100%',
                    padding: '10px 12px',
                    borderRadius: '8px',
                    border: '1px solid #cbd5e1',
                    marginBottom: '14px',
                    boxSizing: 'border-box',
                  }}
                />

                {upgradeMsg && (
                  <p
                    style={{
                      margin: '0 0 12px',
                      fontSize: '12px',
                      color: upgradeMsg.type === 'ok' ? '#15803d' : '#b91c1c',
                      fontWeight: 500,
                    }}
                  >
                    {upgradeMsg.text}
                  </p>
                )}

                <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
                  <button
                    type="button"
                    onClick={() => setShowUpgradeModal(false)}
                    style={{
                      padding: '9px 14px',
                      borderRadius: '8px',
                      border: '1px solid #cbd5e1',
                      background: '#ffffff',
                      color: '#334155',
                      cursor: 'pointer',
                    }}
                  >
                    Close
                  </button>
                  <button
                    type="submit"
                    disabled={upgradeLoading}
                    style={{
                      padding: '9px 16px',
                      borderRadius: '8px',
                      border: 'none',
                      background: '#14532d',
                      color: '#ffffff',
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    {upgradeLoading ? 'Saving...' : 'Save Account'}
                  </button>
                </div>
              </form>
            </div>
          )}
        </>
      )}

      </main>
  )
}

export default App