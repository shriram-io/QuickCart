import { useCallback, useEffect, useState } from 'react'
import {
  AlertTriangle,
  BarChart3,
  Building2,
  Check,
  Copy,
  CreditCard,
  Download,
  PlusCircle,
  QrCode,
  RefreshCw,
  Save,
  Store,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react'
import QRCode from 'qrcode'
import { buildStoreEntryUrl } from '../../lib/storeEntry'
import { supabase } from '../../lib/supabase'
import {
  evaluateSubscriptionQuotas,
  slugifyBranchName,
  type OrganizationSummary,
  type SubscriptionSummary,
} from '../../lib/tenantSubscription'
import {
  formatPrice,
  type StoreDetails,
  type StoreInfo,
  type StoreMemberRow,
  type StorePaymentSettings,
  type StoreRole,
} from '../../types/shopping'

type OwnerStoreAdminProps = {
  storeId: string
  currentUserId: string
  currentRole: StoreRole
  onStoreUpdated: () => Promise<void>
}

type OrderReportMetrics = {
  paidCount: number
  grossRevenue: number
  pendingCount: number
  pendingAmount: number
  closedCount: number
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

function formatTimestamp(iso: string) {
  try {
    return new Intl.DateTimeFormat('en-IN', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(iso))
  } catch {
    return iso
  }
}

export function OwnerStoreAdmin({
  storeId,
  currentUserId,
  currentRole,
  onStoreUpdated,
}: OwnerStoreAdminProps) {
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')

  // Organization, Subscription & Branches (FR-024, FR-028)
  const [organization, setOrganization] = useState<OrganizationSummary | null>(
    null,
  )
  const [subscription, setSubscription] = useState<SubscriptionSummary | null>(
    null,
  )
  const [orgBranches, setOrgBranches] = useState<StoreInfo[]>([])
  const [orgMonthlyOrders, setOrgMonthlyOrders] = useState(0)
  const [isChainAdmin, setIsChainAdmin] = useState(false)
  const [showBranchForm, setShowBranchForm] = useState(false)
  const [branchName, setBranchName] = useState('')
  const [branchSlug, setBranchSlug] = useState('')
  const [branchCity, setBranchCity] = useState('')
  const [branchState, setBranchState] = useState('')
  const [branchSaving, setBranchSaving] = useState(false)
  const [branchMessage, setBranchMessage] = useState('')
  const [branchError, setBranchError] = useState('')

  // Sales metrics
  const [metrics, setMetrics] = useState<OrderReportMetrics>({
    paidCount: 0,
    grossRevenue: 0,
    pendingCount: 0,
    pendingAmount: 0,
    closedCount: 0,
  })

  // Store Entrance QR & Deep Link
  const [qrDataUrl, setQrDataUrl] = useState('')
  const [copiedLink, setCopiedLink] = useState(false)

  // Payment settings
  const [paymentSettings, setPaymentSettings] =
    useState<StorePaymentSettings | null>(null)
  const [paymentSaving, setPaymentSaving] = useState(false)
  const [paymentMessage, setPaymentMessage] = useState('')
  const [paymentError, setPaymentError] = useState('')

  // Store profile
  const [storeDetails, setStoreDetails] = useState<StoreDetails | null>(null)
  const [storeName, setStoreName] = useState('')
  const [storePhone, setStorePhone] = useState('')
  const [storeAddress, setStoreAddress] = useState('')
  const [storeCity, setStoreCity] = useState('')
  const [storeState, setStoreState] = useState('')
  const [storePostalCode, setStorePostalCode] = useState('')
  const [storeSaving, setStoreSaving] = useState(false)
  const [storeMessage, setStoreMessage] = useState('')
  const [storeError, setStoreError] = useState('')

  // Staff roster
  const [members, setMembers] = useState<StoreMemberRow[]>([])
  const [newMemberUserId, setNewMemberUserId] = useState('')
  const [newMemberRole, setNewMemberRole] = useState<StoreRole>('staff')
  const [memberSaving, setMemberSaving] = useState(false)
  const [memberMessage, setMemberMessage] = useState('')
  const [memberError, setMemberError] = useState('')

  const loadAdminData = useCallback(async () => {
    if (!storeId) return

    setLoading(true)
    setLoadError('')

    try {
      const [storeRes, paymentRes, membersRes, ordersRes] = await Promise.all([
        supabase
          .from('stores')
          .select(
            'id, organization_id, name, slug, description, address_line, city, state, postal_code, phone, timezone, is_active',
          )
          .eq('id', storeId)
          .single(),
        supabase
          .from('store_payment_settings')
          .select('store_id, online_payment_enabled, cashier_payment_enabled, merchant_upi_id, merchant_upi_name, delivery_enabled, delivery_min_order_amount')
          .eq('store_id', storeId)
          .maybeSingle(),
        supabase
          .from('store_members')
          .select('id, store_id, user_id, role, created_at')
          .eq('store_id', storeId)
          .order('created_at', { ascending: true }),
        supabase
          .from('orders')
          .select('status, total_amount, placed_at')
          .eq('store_id', storeId),
      ])

      if (storeRes.error) throw new Error(storeRes.error.message)
      if (paymentRes.error) throw new Error(paymentRes.error.message)
      if (membersRes.error) throw new Error(membersRes.error.message)
      if (ordersRes.error) throw new Error(ordersRes.error.message)

      const details = storeRes.data as StoreDetails
      setStoreDetails(details)
      setStoreName(details.name)
      setStorePhone(details.phone ?? '')
      setStoreAddress(details.address_line ?? '')
      setStoreCity(details.city ?? '')
      setStoreState(details.state ?? '')
      setStorePostalCode(details.postal_code ?? '')

      // Load organization, subscription, and sibling branches when organization_id is linked
      if (details.organization_id) {
        const [orgRes, subRes, branchesRes, orgMemberRes] = await Promise.all([
          supabase
            .from('organizations')
            .select('id, name, slug, status')
            .eq('id', details.organization_id)
            .maybeSingle(),
          supabase
            .from('subscriptions')
            .select(
              'id, organization_id, plan_code, plan_name, status, max_stores, monthly_order_limit, current_period_start, current_period_end',
            )
            .eq('organization_id', details.organization_id)
            .maybeSingle(),
          supabase
            .from('stores')
            .select('id, organization_id, name, slug, city, state')
            .eq('organization_id', details.organization_id)
            .eq('is_active', true)
            .order('name'),
          supabase
            .from('organization_members')
            .select('role')
            .eq('organization_id', details.organization_id)
            .eq('user_id', currentUserId)
            .maybeSingle(),
        ])

        setOrganization((orgRes.data as OrganizationSummary | null) ?? null)
        const subData = (subRes.data as SubscriptionSummary | null) ?? null
        setSubscription(subData)
        setOrgBranches((branchesRes.data ?? []) as StoreInfo[])
        setIsChainAdmin(
          orgMemberRes.data?.role === 'chain_admin' ||
            orgMemberRes.data?.role === 'billing_owner',
        )

        const periodStartMs = subData?.current_period_start
          ? new Date(subData.current_period_start).getTime()
          : 0
        const periodOrders = (ordersRes.data ?? []).filter(row => {
          if (!periodStartMs) return true
          return new Date(row.placed_at).getTime() >= periodStartMs
        }).length
        setOrgMonthlyOrders(periodOrders)
      } else {
        setOrganization(null)
        setSubscription(null)
        setOrgBranches([])
        setIsChainAdmin(false)
      }

      const origin =
        typeof window !== 'undefined'
          ? window.location.origin
          : 'https://quickcart.app'
      const entryUrl = buildStoreEntryUrl(origin, details.slug)
      const generatedQr = await QRCode.toDataURL(entryUrl, {
        width: 240,
        margin: 2,
        color: {
          dark: '#14251b',
          light: '#ffffff',
        },
      })
      setQrDataUrl(generatedQr)

      if (paymentRes.data) {
        setPaymentSettings(paymentRes.data as StorePaymentSettings)
      }

      setMembers((membersRes.data ?? []) as StoreMemberRow[])

      const computed: OrderReportMetrics = {
        paidCount: 0,
        grossRevenue: 0,
        pendingCount: 0,
        pendingAmount: 0,
        closedCount: 0,
      }

      for (const row of ordersRes.data ?? []) {
        const amt = Number(row.total_amount) || 0
        if (row.status === 'paid') {
          computed.paidCount += 1
          computed.grossRevenue += amt
        } else if (
          row.status === 'awaiting_cashier_payment' ||
          row.status === 'awaiting_payment'
        ) {
          computed.pendingCount += 1
          computed.pendingAmount += amt
        } else {
          computed.closedCount += 1
        }
      }

      setMetrics(computed)
    } catch (err) {
      setLoadError(
        err instanceof Error
          ? `Could not load store administration data: ${err.message}`
          : 'Could not load store administration data.',
      )
    } finally {
      setLoading(false)
    }
  }, [storeId, currentUserId])

  useEffect(() => {
    void loadAdminData()
  }, [loadAdminData])

  const entryUrl = storeDetails
    ? buildStoreEntryUrl(
        typeof window !== 'undefined'
          ? window.location.origin
          : 'https://quickcart.app',
        storeDetails.slug,
      )
    : ''

  const handleCopyEntryUrl = async () => {
    if (!entryUrl) return
    try {
      await navigator.clipboard.writeText(entryUrl)
      setCopiedLink(true)
      window.setTimeout(() => setCopiedLink(false), 2000)
    } catch {
      setCopiedLink(false)
    }
  }

  const handleCreateBranch = async (
    event: React.FormEvent<HTMLFormElement>,
  ) => {
    event.preventDefault()
    if (!organization || branchSaving) return

    const cleanName = branchName.trim()
    const cleanSlug = slugifyBranchName(branchSlug || cleanName)
    if (!cleanName || !cleanSlug) {
      setBranchError('Enter a valid branch name and URL slug.')
      return
    }

    setBranchSaving(true)
    setBranchError('')
    setBranchMessage('')

    try {
      const { error } = await supabase.rpc('create_organization_branch', {
        p_organization_id: organization.id,
        p_name: cleanName,
        p_slug: cleanSlug,
        p_city: branchCity.trim() || null,
        p_state: branchState.trim() || null,
        p_address_line: null,
        p_phone: null,
      })

      if (error) throw new Error(error.message)

      setBranchName('')
      setBranchSlug('')
      setBranchCity('')
      setBranchState('')
      setShowBranchForm(false)
      setBranchMessage(`Branch "${cleanName}" (${cleanSlug}) created.`)
      await onStoreUpdated()
      await loadAdminData()
    } catch (err) {
      setBranchError(
        err instanceof Error ? err.message : 'Could not create branch.',
      )
    } finally {
      setBranchSaving(false)
    }
  }

  const handleSavePayments = async (
    event: React.FormEvent<HTMLFormElement>,
  ) => {
    event.preventDefault()
    if (!paymentSettings || paymentSaving) return

    if (
      !paymentSettings.cashier_payment_enabled &&
      !paymentSettings.online_payment_enabled
    ) {
      setPaymentError(
        'Keep at least one payment method enabled so customers can complete checkout.',
      )
      return
    }

    setPaymentSaving(true)
    setPaymentError('')
    setPaymentMessage('')

    try {
      const { error } = await supabase
        .from('store_payment_settings')
        .update({
          cashier_payment_enabled: paymentSettings.cashier_payment_enabled,
          online_payment_enabled: paymentSettings.online_payment_enabled,
          delivery_enabled: Boolean(paymentSettings.delivery_enabled),
          delivery_min_order_amount: Number(paymentSettings.delivery_min_order_amount ?? 0),
          merchant_upi_id: paymentSettings.merchant_upi_id?.trim() || null,
          merchant_upi_name: paymentSettings.merchant_upi_name?.trim() || null,
        })
        .eq('store_id', storeId)

      if (error) throw new Error(error.message)

      setPaymentMessage('Store payment settings updated.')
      await loadAdminData()
    } catch (err) {
      setPaymentError(
        err instanceof Error
          ? err.message
          : 'Could not update payment settings.',
      )
    } finally {
      setPaymentSaving(false)
    }
  }

  const handleSaveStoreProfile = async (
    event: React.FormEvent<HTMLFormElement>,
  ) => {
    event.preventDefault()
    if (storeSaving || !storeName.trim()) return

    setStoreSaving(true)
    setStoreError('')
    setStoreMessage('')

    try {
      const { error } = await supabase
        .from('stores')
        .update({
          name: storeName.trim(),
          phone: storePhone.trim() || null,
          address_line: storeAddress.trim() || null,
          city: storeCity.trim() || null,
          state: storeState.trim() || null,
          postal_code: storePostalCode.trim() || null,
        })
        .eq('id', storeId)

      if (error) throw new Error(error.message)

      setStoreMessage('Store profile updated.')
      await onStoreUpdated()
      await loadAdminData()
    } catch (err) {
      setStoreError(
        err instanceof Error ? err.message : 'Could not update store profile.',
      )
    } finally {
      setStoreSaving(false)
    }
  }

  const handleAddMember = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (memberSaving) return

    const trimmedUserId = newMemberUserId.trim()
    if (!UUID_REGEX.test(trimmedUserId)) {
      setMemberError(
        'Enter a valid Supabase Auth User UUID (e.g. from Authentication → Users).',
      )
      return
    }

    setMemberSaving(true)
    setMemberError('')
    setMemberMessage('')

    try {
      const { error } = await supabase.from('store_members').insert({
        store_id: storeId,
        user_id: trimmedUserId,
        role: newMemberRole,
      })

      if (error) throw new Error(error.message)

      setNewMemberUserId('')
      setNewMemberRole('staff')
      setMemberMessage(`Added member with role "${newMemberRole}".`)
      await loadAdminData()
    } catch (err) {
      setMemberError(
        err instanceof Error
          ? err.message
          : 'Could not add store member. Verify the User UUID exists.',
      )
    } finally {
      setMemberSaving(false)
    }
  }

  const handleRemoveMember = async (member: StoreMemberRow) => {
    if (memberSaving) return

    if (member.user_id === currentUserId) {
      setMemberError('You cannot remove your own active store membership.')
      return
    }

    setMemberSaving(true)
    setMemberError('')
    setMemberMessage('')

    try {
      const { error } = await supabase
        .from('store_members')
        .delete()
        .eq('id', member.id)
        .eq('store_id', storeId)

      if (error) throw new Error(error.message)

      setMemberMessage('Store member removed.')
      await loadAdminData()
    } catch (err) {
      setMemberError(
        err instanceof Error ? err.message : 'Could not remove store member.',
      )
    } finally {
      setMemberSaving(false)
    }
  }

  if (loading) {
    return (
      <section className="entry-card">
        <div className="lookup-loading">
          <RefreshCw size={22} />
          <p>Loading store administration...</p>
        </div>
      </section>
    )
  }

  const quota = subscription
    ? evaluateSubscriptionQuotas(
        subscription,
        orgBranches.length,
        orgMonthlyOrders,
      )
    : null

  return (
    <section className="entry-card">
      <div className="cart-heading">
        <div>
          <h2>Store &amp; Team Administration</h2>
          <p>{storeDetails?.name ?? 'Store configuration & reports'}</p>
        </div>

        <button
          className="secondary-button"
          type="button"
          disabled={loading}
          onClick={() => void loadAdminData()}
        >
          <RefreshCw size={15} />
          Refresh
        </button>
      </div>

      {loadError && <p className="app-error">{loadError}</p>}

      {/* 0. Organization, Subscription Plan & Multi-Branch Governance (FR-024, FR-028) */}
      {organization && subscription && quota && (
        <div className="verification-record-box">
          <div className="staff-order-card-top">
            <strong style={{ fontSize: 14 }}>
              <Building2
                size={15}
                style={{ verticalAlign: 'text-bottom', marginRight: 6 }}
              />
              {organization.name}
            </strong>
            <span
              className={`order-status-badge ${
                quota.isBillingActive ? 'paid' : 'cancelled'
              }`}
            >
              {subscription.plan_name} · {subscription.status.toUpperCase()}
            </span>
          </div>

          <div className="store-stats" style={{ marginBottom: 4 }}>
            <div className="stat-card">
              <div>
                <small>Active Branches</small>
                <strong>
                  {quota.storesUsed} / {subscription.max_stores}
                </strong>
              </div>
            </div>

            <div className="stat-card">
              <div>
                <small>Monthly Checkouts</small>
                <strong>
                  {quota.monthlyOrdersUsed} / {subscription.monthly_order_limit}
                </strong>
              </div>
            </div>
          </div>

          {orgBranches.length > 0 && (
            <div className="order-meta-box">
              <strong style={{ fontSize: 12 }}>Organization Branches</strong>
              {orgBranches.map(branch => (
                <div className="order-meta-row" key={branch.id}>
                  <span>
                    <strong>{branch.name}</strong> ({branch.slug})
                  </span>
                  <small>
                    {[branch.city, branch.state].filter(Boolean).join(', ') ||
                      'Active'}
                  </small>
                </div>
              ))}
            </div>
          )}

          {isChainAdmin && quota.canCreateBranch && !showBranchForm && (
            <button
              className="secondary-button"
              type="button"
              onClick={() => {
                setBranchError('')
                setBranchMessage('')
                setShowBranchForm(true)
              }}
              style={{ width: '100%' }}
            >
              <PlusCircle size={15} />
              Add Organization Branch
            </button>
          )}

          {showBranchForm && (
            <form
              className="policy-form"
              onSubmit={event => void handleCreateBranch(event)}
            >
              <div className="policy-field">
                <label className="manual-code-label" htmlFor="new-branch-name">
                  Branch name *
                </label>
                <input
                  id="new-branch-name"
                  type="text"
                  value={branchName}
                  disabled={branchSaving}
                  onChange={event => {
                    const val = event.target.value
                    setBranchName(val)
                    setBranchSlug(slugifyBranchName(val))
                  }}
                  placeholder="e.g. QuickCart CIDCO Branch"
                  required
                />
              </div>

              <div className="policy-field">
                <label className="manual-code-label" htmlFor="new-branch-slug">
                  Store QR code slug *
                </label>
                <input
                  id="new-branch-slug"
                  type="text"
                  value={branchSlug}
                  disabled={branchSaving}
                  onChange={event =>
                    setBranchSlug(slugifyBranchName(event.target.value))
                  }
                  placeholder="quickcart-cidco-branch"
                  required
                />
              </div>

              <div className="verification-record-buttons">
                <div className="policy-field">
                  <label className="manual-code-label" htmlFor="new-branch-city">
                    City
                  </label>
                  <input
                    id="new-branch-city"
                    type="text"
                    value={branchCity}
                    disabled={branchSaving}
                    onChange={event => setBranchCity(event.target.value)}
                  />
                </div>

                <div className="policy-field">
                  <label
                    className="manual-code-label"
                    htmlFor="new-branch-state"
                  >
                    State
                  </label>
                  <input
                    id="new-branch-state"
                    type="text"
                    value={branchState}
                    disabled={branchSaving}
                    onChange={event => setBranchState(event.target.value)}
                  />
                </div>
              </div>

              <div className="verification-record-buttons">
                <button
                  className="secondary-button"
                  type="button"
                  disabled={branchSaving}
                  onClick={() => setShowBranchForm(false)}
                >
                  Cancel
                </button>
                <button
                  className="primary-button"
                  type="submit"
                  disabled={branchSaving}
                  style={{ minHeight: 45 }}
                >
                  {branchSaving ? 'Creating...' : 'Create Branch'}
                </button>
              </div>
            </form>
          )}

          {branchError && <p className="app-error">{branchError}</p>}
          {branchMessage && (
            <p className="app-info-banner" role="status">
              {branchMessage}
            </p>
          )}
        </div>
      )}

      {/* 1. Store Entrance QR & Deep Link (FR-002) */}
      {storeDetails && (
        <div className="verification-record-box">
          <strong style={{ fontSize: 14 }}>
            <QrCode
              size={15}
              style={{ verticalAlign: 'text-bottom', marginRight: 6 }}
            />
            Store Entrance QR &amp; Deep Link
          </strong>

          <p style={{ margin: 0, fontSize: 12, color: '#647269' }}>
            Display this QR code at your store entrance or share store code{' '}
            <strong className="mono-id">{storeDetails.slug}</strong> so
            customers open this branch directly.
          </p>

          {qrDataUrl && (
            <div className="store-qr-preview">
              <img
                src={qrDataUrl}
                alt={`Store entry QR code for ${storeDetails.name}`}
              />
              <small className="mono-id">{entryUrl}</small>
            </div>
          )}

          <div className="verification-record-buttons">
            <button
              className="secondary-button"
              type="button"
              onClick={() => void handleCopyEntryUrl()}
            >
              {copiedLink ? <Check size={15} /> : <Copy size={15} />}
              {copiedLink ? 'Link Copied' : 'Copy Entry Link'}
            </button>

            {qrDataUrl && (
              <a
                className="secondary-button"
                href={qrDataUrl}
                download={`${storeDetails.slug}-entrance-qr.png`}
                style={{ textDecoration: 'none' }}
              >
                <Download size={15} />
                Download QR PNG
              </a>
            )}
          </div>
        </div>
      )}

      {/* 2. Sales & Order Summary */}
      <div className="verification-record-box">
        <strong style={{ fontSize: 14 }}>
          <BarChart3
            size={15}
            style={{ verticalAlign: 'text-bottom', marginRight: 6 }}
          />
          Sales &amp; Order Overview
        </strong>

        <div className="store-stats" style={{ marginBottom: 4 }}>
          <div className="stat-card">
            <div>
              <small>Paid Orders ({metrics.paidCount})</small>
              <strong>{formatPrice(metrics.grossRevenue, 'INR')}</strong>
            </div>
          </div>

          <div className="stat-card">
            <div>
              <small>Awaiting Cashier ({metrics.pendingCount})</small>
              <strong>{formatPrice(metrics.pendingAmount, 'INR')}</strong>
            </div>
          </div>
        </div>

        <small style={{ color: '#647269' }}>
          Closed / cancelled orders: {metrics.closedCount}
        </small>
      </div>

      {/* 3. Payment Method Configuration */}
      {paymentSettings && (
        <form
          className="verification-record-box"
          onSubmit={event => void handleSavePayments(event)}
        >
          <strong style={{ fontSize: 14 }}>
            <CreditCard
              size={15}
              style={{ verticalAlign: 'text-bottom', marginRight: 6 }}
            />
            Checkout Payment Methods
          </strong>

          <label className="catalog-checkbox-row">
            <input
              type="checkbox"
              checked={paymentSettings.cashier_payment_enabled}
              disabled={paymentSaving}
              onChange={event =>
                setPaymentSettings({
                  ...paymentSettings,
                  cashier_payment_enabled: event.target.checked,
                })
              }
            />
            <span>Enable Pay at Cashier Counter</span>
          </label>

          <label className="catalog-checkbox-row">
            <input
              type="checkbox"
              checked={paymentSettings.online_payment_enabled}
              disabled={paymentSaving}
              onChange={event =>
                setPaymentSettings({
                  ...paymentSettings,
                  online_payment_enabled: event.target.checked,
                })
              }
            />
            <span>Enable Online Payment</span>
          </label>

      <div className="catalog-field-grid" style={{ marginTop: '0.75rem' }}>
        <label className="field-label">
          <span>Store UPI ID (VPA) for Instant Autofill Checkout</span>
          <input
            type="text"
            placeholder="e.g. mystore@ybl or 9876543210@okbizaxis"
            value={paymentSettings.merchant_upi_id ?? ''}
            disabled={paymentSaving}
            onChange={event =>
              setPaymentSettings({
                ...paymentSettings,
                merchant_upi_id: event.target.value,
              })
            }
          />
        </label>
        <label className="field-label">
          <span>UPI Merchant Display Name</span>
          <input
            type="text"
            placeholder="e.g. QuickCart Supermarket"
            value={paymentSettings.merchant_upi_name ?? ''}
            disabled={paymentSaving}
            onChange={event =>
              setPaymentSettings({
                ...paymentSettings,
                merchant_upi_name: event.target.value,
              })
            }
          />
        </label>
      </div>

      
        <div
          style={{
            marginTop: '12px',
            padding: '12px',
            borderRadius: '10px',
            border: '1px solid #d1fae5',
            background: '#f0fdf4',
          }}
        >
          <label
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              fontSize: '14px',
              fontWeight: 600,
              color: '#14532d',
              cursor: 'pointer',
            }}
          >
            <input
              type="checkbox"
              checked={Boolean(paymentSettings.delivery_enabled)}
              disabled={paymentSaving}
              onChange={event =>
                setPaymentSettings({
                  ...paymentSettings,
                  delivery_enabled: event.target.checked,
                })
              }
            />
            Enable Online Shop &amp; Home Delivery
          </label>
          <p style={{ margin: '4px 0 8px 24px', fontSize: '12px', color: '#475569' }}>
            Allow shoppers to browse your catalog, enter a delivery address, and place orders from home.
          </p>
          {paymentSettings.delivery_enabled && (
            <div style={{ marginLeft: '24px' }}>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px', color: '#14532d' }}>
                Minimum Order Amount for Home Delivery (Rs.)
              </label>
              <input
                type="number"
                min={0}
                step={1}
                disabled={paymentSaving}
                value={paymentSettings.delivery_min_order_amount ?? 0}
                onChange={event =>
                  setPaymentSettings({
                    ...paymentSettings,
                    delivery_min_order_amount: Math.max(0, Number(event.target.value) || 0),
                  })
                }
                placeholder="e.g. 300"
                style={{
                  width: '180px',
                  padding: '8px 10px',
                  borderRadius: '8px',
                  border: '1px solid #cbd5e1',
                  background: '#ffffff',
                }}
              />
            </div>
          )}
        </div>

      {paymentSettings.online_payment_enabled && (
            <div className="verification-gate-banner pending">
              <div className="verification-gate-top">
                <AlertTriangle size={16} />
                <strong>Online payment webhook note</strong>
              </div>
              <p>
                Keep Online Payment disabled unless your backend gateway calls{' '}
                <code>record_verified_online_payment</code> after payment
                settlement.
              </p>
            </div>
          )}

          {paymentError && <p className="app-error">{paymentError}</p>}
          {paymentMessage && (
            <p className="app-info-banner" role="status">
              {paymentMessage}
            </p>
          )}

          <button
            className="secondary-button"
            type="submit"
            disabled={paymentSaving}
            style={{ width: '100%' }}
          >
            <Save size={15} />
            {paymentSaving ? 'Saving...' : 'Save Payment Settings'}
          </button>
        </form>
      )}

      {/* 4. Store Profile & Address */}
      <form
        className="verification-record-box"
        onSubmit={event => void handleSaveStoreProfile(event)}
      >
        <strong style={{ fontSize: 14 }}>
          <Store
            size={15}
            style={{ verticalAlign: 'text-bottom', marginRight: 6 }}
          />
          Store Profile &amp; Location
        </strong>

        <div className="policy-field">
          <label className="manual-code-label" htmlFor="admin-store-name">
            Store name *
          </label>
          <input
            id="admin-store-name"
            type="text"
            value={storeName}
            disabled={storeSaving}
            onChange={event => setStoreName(event.target.value)}
            required
          />
        </div>

        <div className="policy-field">
          <label className="manual-code-label" htmlFor="admin-store-phone">
            Contact phone
          </label>
          <input
            id="admin-store-phone"
            type="text"
            value={storePhone}
            disabled={storeSaving}
            onChange={event => setStorePhone(event.target.value)}
            placeholder="+91 98765 43210"
          />
        </div>

        <div className="policy-field">
          <label className="manual-code-label" htmlFor="admin-store-address">
            Street address
          </label>
          <input
            id="admin-store-address"
            type="text"
            value={storeAddress}
            disabled={storeSaving}
            onChange={event => setStoreAddress(event.target.value)}
            placeholder="Shop 4, Main Market Road"
          />
        </div>

        <div className="verification-record-buttons">
          <div className="policy-field">
            <label className="manual-code-label" htmlFor="admin-store-city">
              City
            </label>
            <input
              id="admin-store-city"
              type="text"
              value={storeCity}
              disabled={storeSaving}
              onChange={event => setStoreCity(event.target.value)}
            />
          </div>

          <div className="policy-field">
            <label className="manual-code-label" htmlFor="admin-store-state">
              State
            </label>
            <input
              id="admin-store-state"
              type="text"
              value={storeState}
              disabled={storeSaving}
              onChange={event => setStoreState(event.target.value)}
            />
          </div>
        </div>

        <div className="policy-field">
          <label className="manual-code-label" htmlFor="admin-store-postal">
            Postal code
          </label>
          <input
            id="admin-store-postal"
            type="text"
            value={storePostalCode}
            disabled={storeSaving}
            onChange={event => setStorePostalCode(event.target.value)}
          />
        </div>

        {storeError && <p className="app-error">{storeError}</p>}
        {storeMessage && (
          <p className="app-info-banner" role="status">
            {storeMessage}
          </p>
        )}

        <button
          className="secondary-button"
          type="submit"
          disabled={storeSaving}
          style={{ width: '100%' }}
        >
          <Save size={15} />
          {storeSaving ? 'Saving...' : 'Save Store Profile'}
        </button>
      </form>

      {/* 5. Staff & Role Management */}
      <div className="verification-record-box">
        <strong style={{ fontSize: 14 }}>
          <Users
            size={15}
            style={{ verticalAlign: 'text-bottom', marginRight: 6 }}
          />
          Store Team &amp; Roles ({members.length})
        </strong>

        <div className="order-meta-box" style={{ marginTop: 4 }}>
          {members.map(member => {
            const isSelf = member.user_id === currentUserId
            return (
              <div className="order-meta-row" key={member.id}>
                <span>
                  <strong style={{ textTransform: 'uppercase' }}>
                    {member.role}
                  </strong>
                  {isSelf ? ' (You)' : ''}
                  <br />
                  <small className="mono-id">{member.user_id}</small>
                  <br />
                  <small>Added {formatTimestamp(member.created_at)}</small>
                </span>

                {!isSelf && (
                  <button
                    type="button"
                    className="danger-outline-button"
                    style={{
                      width: 'auto',
                      minHeight: 36,
                      padding: '4px 10px',
                    }}
                    disabled={memberSaving}
                    onClick={() => void handleRemoveMember(member)}
                  >
                    <Trash2 size={14} />
                    Remove
                  </button>
                )}
              </div>
            )
          })}
        </div>

        <form
          className="policy-form"
          style={{ marginTop: 8 }}
          onSubmit={event => void handleAddMember(event)}
        >
          <div className="policy-field">
            <label className="manual-code-label" htmlFor="new-member-uuid">
              Assign staff/manager by Supabase User UUID
            </label>
            <input
              id="new-member-uuid"
              type="text"
              value={newMemberUserId}
              disabled={memberSaving}
              onChange={event => setNewMemberUserId(event.target.value)}
              placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
            />
          </div>

          <div className="verification-record-buttons">
            <select
              className="policy-select"
              value={newMemberRole}
              disabled={memberSaving}
              onChange={event =>
                setNewMemberRole(event.target.value as StoreRole)
              }
              aria-label="Member role"
            >
              <option value="staff">Staff (Cashier &amp; Verify)</option>
              <option value="manager">Manager (Full Ops)</option>
              {currentRole === 'owner' && (
                <option value="owner">Co-Owner</option>
              )}
            </select>

            <button
              className="primary-button"
              type="submit"
              disabled={memberSaving || !newMemberUserId.trim()}
              style={{ minHeight: 45 }}
            >
              <UserPlus size={16} />
              {memberSaving ? 'Adding...' : 'Assign Role'}
            </button>
          </div>
        </form>

        {memberError && <p className="app-error">{memberError}</p>}
        {memberMessage && (
          <p className="app-info-banner" role="status">
            {memberMessage}
          </p>
        )}
      </div>
    </section>
  )
}