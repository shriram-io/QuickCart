import { useCallback, useEffect, useState } from 'react'
import {
  AlertTriangle,
  ArrowLeft,
  Banknote,
  CheckCircle2,
  CheckSquare,
  Clock,
  Download,
  PackageCheck,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Square,
  XCircle,
} from 'lucide-react'
import { supabase } from '../../lib/supabase'
import {
  formatPrice,
  type OrderSummary,
  type StoreRole,
  type StoreVerificationSettings,
  type VerificationEvent,
  type VerificationPolicyMode,
} from '../../types/shopping'

type StaffOrdersWorkspaceProps = {
  storeId: string
  storeName: string
  role: StoreRole
}

type WorkspaceSection = 'orders' | 'policy'
type OrderTab = 'pending' | 'history' | 'delivery'

function formatTimestamp(iso: string | null) {
  if (!iso) return 'â€”'
  try {
    return new Intl.DateTimeFormat('en-IN', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(iso))
  } catch {
    return iso
  }
}

function getLatestVerificationEvent(
  events?: VerificationEvent[],
): VerificationEvent | null {
  if (!events || events.length === 0) return null
  const sorted = [...events].sort(
    (a, b) =>
      new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
  )
  return sorted[0] ?? null
}

function formatVerificationType(type: string) {
  if (type === 'risk_based') return 'Risk-based check'
  if (type === 'random') return 'Random audit check'
  return 'Mandatory check'
}

export function StaffOrdersWorkspace({
  storeId,
  storeName,
  role,
}: StaffOrdersWorkspaceProps) {
  const [workspaceSection, setWorkspaceSection] =
    useState<WorkspaceSection>('orders')
  const [activeTab, setActiveTab] = useState<OrderTab>('pending')
  const [historyDateFilter, setHistoryDateFilter] = useState<'today' | '7d' | 'all'>('all')
  const [filterRefNowMs] = useState(() => Date.now())
  const [historyStatusFilter, setHistoryStatusFilter] = useState<'all' | 'paid' | 'cancelled'>('all')
  const [searchQuery, setSearchQuery] = useState('')
  const [orders, setOrders] = useState<OrderSummary[]>([])
  const [ordersLoading, setOrdersLoading] = useState(true)
  const [ordersError, setOrdersError] = useState('')

  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null)
  const [verifiedItemIds, setVerifiedItemIds] = useState<
    Record<string, boolean>
  >({})
  const [verificationNotes, setVerificationNotes] = useState('')
  const [confirmStepArmed, setConfirmStepArmed] = useState(false)
  const [actionLoading, setActionLoading] = useState(false)
  const [actionError, setActionError] = useState('')
  const [actionSuccess, setActionSuccess] = useState('')

  // Store verification policy state (visible to owners/managers)
  const [policySettings, setPolicySettings] =
    useState<StoreVerificationSettings | null>(null)
  const [policyLoading, setPolicyLoading] = useState(false)
  const [policySaving, setPolicySaving] = useState(false)
  const [policyError, setPolicyError] = useState('')
  const [policySuccess, setPolicySuccess] = useState('')

  const canManagePolicy = role === 'owner' || role === 'manager'
  const canCancelUnpaid = role === 'owner' || role === 'manager'

  const loadStoreOrders = useCallback(async () => {
    if (!storeId) {
      setOrders([])
      setOrdersLoading(false)
      return
    }

    setOrdersLoading(true)
    setOrdersError('')

    try {
      const { data, error } = await supabase
        .from('orders')
        .select(`
          id,
          order_number,
          store_id,
          status,
          payment_method,
          fulfillment_mode,
          delivery_address,
          delivery_phone,
          delivery_eta,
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
          ),
          verification_events (
            id,
            order_id,
            store_id,
            performed_by,
            verification_type,
            result,
            notes,
            created_at
          )
        `)
        .eq('store_id', storeId)
        .order('placed_at', { ascending: false })
        .limit(250)

      if (error) throw new Error(error.message)

      setOrders((data ?? []) as unknown as OrderSummary[])
    } catch (loadError) {
      setOrdersError(
        loadError instanceof Error
          ? `Could not load store orders: ${loadError.message}`
          : 'Could not load store orders.',
      )
    } finally {
      setOrdersLoading(false)
    }
  }, [storeId])

  const loadVerificationSettings = useCallback(async () => {
    if (!storeId) return

    setPolicyLoading(true)
    setPolicyError('')

    try {
      const { data, error } = await supabase
        .from('store_verification_settings')
        .select(
          'store_id, policy_mode, random_check_percent, risk_amount_threshold, risk_item_count_threshold',
        )
        .eq('store_id', storeId)
        .maybeSingle()

      if (error) throw new Error(error.message)

      if (data) {
        setPolicySettings({
          store_id: data.store_id,
          policy_mode: data.policy_mode as VerificationPolicyMode,
          random_check_percent: Number(data.random_check_percent),
          risk_amount_threshold: Number(data.risk_amount_threshold),
          risk_item_count_threshold: Number(data.risk_item_count_threshold),
        })
      }
    } catch (loadError) {
      setPolicyError(
        loadError instanceof Error
          ? `Could not load verification settings: ${loadError.message}`
          : 'Could not load verification settings.',
      )
    } finally {
      setPolicyLoading(false)
    }
  }, [storeId])

  useEffect(() => {
    void loadStoreOrders()
    void loadVerificationSettings()
  }, [loadStoreOrders, loadVerificationSettings])

  const selectedOrder =
    orders.find(order => order.id === selectedOrderId) ?? null

  useEffect(() => {
    setVerifiedItemIds({})
    setVerificationNotes('')
    setConfirmStepArmed(false)
    setActionError('')
  }, [selectedOrderId])

  const pendingOrders = orders
    .filter(order => order.status === 'awaiting_cashier_payment' && (order as { fulfillment_mode?: string })?.fulfillment_mode !== 'delivery')
    .slice()
    .sort(
      (a, b) =>
        new Date(a.placed_at).getTime() - new Date(b.placed_at).getTime(),
    )

  const historyOrders = orders.filter(
    order => order.status !== 'awaiting_cashier_payment',
  )

  const normalizedQuery = searchQuery.trim().toLowerCase()
  const todayStart = new Date(); todayStart.setHours(0, 0, 0, 0); const filteredHistoryOrders = historyOrders.filter(o => { if (historyStatusFilter === 'paid' && o.status !== 'paid') return false; if (historyStatusFilter === 'cancelled' && o.status !== 'cancelled' && o.status !== 'expired') return false; const ms = new Date(o.placed_at).getTime(); if (historyDateFilter === 'today' && ms < todayStart.getTime()) return false; if (historyDateFilter === '7d' && ms < filterRefNowMs - 604800000) return false; return true; }); const historyPaidOrders = filteredHistoryOrders.filter(o => o.status === 'paid'); const historyRevenueTotal = historyPaidOrders.reduce((s, o) => s + Number(o.total_amount || 0), 0); const historyCurrency = filteredHistoryOrders[0]?.currency_code ?? orders[0]?.currency_code ?? 'INR'; const handleExportHistoryCsv = () => { const rows = filteredHistoryOrders.map(o => [o.order_number, o.status, o.payment_method, o.order_items.reduce((s, i) => s + i.quantity, 0), o.subtotal, o.tax_amount, o.total_amount, o.currency_code, o.placed_at, o.paid_at ?? ''].map(v => '"' + String(v).replace(/"/g, '""') + '"').join(',')); const csv = ['Order Number,Status,Payment Method,Items,Subtotal,Tax,Total,Currency,Placed At,Paid At', ...rows].join('\n'); const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' })); const a = document.createElement('a'); a.href = url; a.download = 'quickcart-orders-' + historyDateFilter + '.csv'; a.click(); URL.revokeObjectURL(url); }; const deliveryOrders = orders.filter(
    o =>
      (o as { fulfillment_mode?: string })?.fulfillment_mode === 'delivery' &&
      o.status === 'awaiting_cashier_payment'
  );
  const [deliveryEtaDraft, setDeliveryEtaDraft] = useState('');
  const [savingEta, setSavingEta] = useState(false);

  const [etaFeedback, setEtaFeedback] = useState<string | null>(null);
  const handleSaveDeliveryEta = async (orderId: string) => {
    if (!deliveryEtaDraft.trim()) return;
    setSavingEta(true);
    setEtaFeedback(null);
    try {
      const { error } = await supabase.rpc('set_order_delivery_eta', {
        p_order_id: orderId,
        p_eta: deliveryEtaDraft.trim(),
      });
      if (error) {
        setEtaFeedback('Failed: ' + error.message);
        console.error('set_order_delivery_eta error:', error);
      } else {
        setEtaFeedback('Saved!');
        setDeliveryEtaDraft('');
        await loadStoreOrders();
      }
    } finally {
      setSavingEta(false);
    }
  };

  const visibleOrders = (
    activeTab === 'pending' ? pendingOrders : activeTab === 'delivery' ? deliveryOrders : filteredHistoryOrders
  ).filter(order => {
    if (!normalizedQuery) return true
    return (
      order.order_number.toLowerCase().includes(normalizedQuery) ||
      order.id.toLowerCase().includes(normalizedQuery)
    )
  })

  const toggleItemVerified = (itemId: string) => {
    setVerifiedItemIds(prev => ({
      ...prev,
      [itemId]: !prev[itemId],
    }))
  }

  const handleRecordVerification = async (
    order: OrderSummary,
    result: 'passed' | 'failed',
  ) => {
    if (actionLoading) return

    setActionLoading(true)
    setActionError('')
    setActionSuccess('')

    try {
      const { error } = await supabase.rpc('record_order_verification', {
        p_order_id: order.id,
        p_result: result,
        p_notes: verificationNotes.trim() || null,
      })

      if (error) throw new Error(error.message)

      setVerificationNotes('')
      setActionSuccess(
        result === 'passed'
          ? `Cart verification passed for ${order.order_number}. You can now confirm cashier payment.`
          : `Cart verification flagged as failed for ${order.order_number}. Payment confirmation remains blocked.`,
      )
      await loadStoreOrders()
    } catch (verifyError) {
      setActionError(
        verifyError instanceof Error
          ? verifyError.message
          : 'Could not record verification event.',
      )
    } finally {
      setActionLoading(false)
    }
  }

  const handleConfirmCashierPayment = async (order: OrderSummary) => {
    if (actionLoading) return

    setActionLoading(true)
    setActionError('')
    setActionSuccess('')

    try {
      const { error } = await supabase.rpc('confirm_cashier_payment', {
        p_order_id: order.id,
      })

      if (error) throw new Error(error.message)

      setConfirmStepArmed(false)
      setActionSuccess(
        `Cashier payment confirmed for ${order.order_number}. Stock has been finalized.`,
      )
      await loadStoreOrders()
    } catch (confirmError) {
      setActionError(
        confirmError instanceof Error
          ? confirmError.message
          : 'Could not confirm cashier payment.',
      )
    } finally {
      setActionLoading(false)
    }
  }

  const handleCancelOrder = async (order: OrderSummary) => {
    if (actionLoading || !canCancelUnpaid) return

    setActionLoading(true)
    setActionError('')
    setActionSuccess('')

    try {
      const { error } = await supabase.rpc('cancel_unpaid_order', {
        p_order_id: order.id,
      })

      if (error) throw new Error(error.message)

      setConfirmStepArmed(false)
      setActionSuccess(
        `Order ${order.order_number} cancelled and reserved stock released.`,
      )
      await loadStoreOrders()
    } catch (cancelError) {
      setActionError(
        cancelError instanceof Error
          ? cancelError.message
          : 'Could not cancel unpaid order.',
      )
    } finally {
      setActionLoading(false)
    }
  }

  const handleSaveVerificationPolicy = async (
    event: React.FormEvent<HTMLFormElement>,
  ) => {
    event.preventDefault()
    if (!policySettings || !canManagePolicy || policySaving) return

    setPolicySaving(true)
    setPolicyError('')
    setPolicySuccess('')

    try {
      const clampedPercent = Math.max(
        0,
        Math.min(100, Math.round(policySettings.random_check_percent)),
      )
      const clampedAmount = Math.max(0, Number(policySettings.risk_amount_threshold))
      const clampedItems = Math.max(
        1,
        Math.round(policySettings.risk_item_count_threshold),
      )

      const { error } = await supabase
        .from('store_verification_settings')
        .update({
          policy_mode: policySettings.policy_mode,
          random_check_percent: clampedPercent,
          risk_amount_threshold: clampedAmount,
          risk_item_count_threshold: clampedItems,
        })
        .eq('store_id', storeId)

      if (error) throw new Error(error.message)

      setPolicySuccess('Store verification policy updated.')
      await loadVerificationSettings()
    } catch (saveError) {
      setPolicyError(
        saveError instanceof Error
          ? saveError.message
          : 'Could not save verification settings.',
      )
    } finally {
      setPolicySaving(false)
    }
  }

  // Owner / Manager Policy Configuration View
  if (workspaceSection === 'policy' && canManagePolicy) {
    return (
      <section className="entry-card">
        <div className="customer-nav-bar">
          <button
            className="text-button"
            type="button"
            disabled={policySaving}
            onClick={() => {
              setPolicySuccess('')
              setPolicyError('')
              setWorkspaceSection('orders')
            }}
          >
            <ArrowLeft size={16} />
            Back to Cashier Desk
          </button>

          <span className="location-badge">
            <SlidersHorizontal size={13} />
            POLICY ENGINE
          </span>
        </div>

        <div className="cart-heading">
          <div>
            <h2>Checkout Verification Policy</h2>
            <p>Configure server-enforced cart inspection rules for {storeName}.</p>
          </div>
        </div>

        {policyLoading ? (
          <div className="lookup-loading">
            <RefreshCw size={20} />
            <p>Loading policy settings...</p>
          </div>
        ) : policySettings ? (
          <form
            className="policy-form"
            onSubmit={event => void handleSaveVerificationPolicy(event)}
          >
            <label className="manual-code-label" htmlFor="policy-mode">
              Verification mode
            </label>
            <select
              id="policy-mode"
              className="policy-select"
              value={policySettings.policy_mode}
              disabled={policySaving}
              onChange={event =>
                setPolicySettings({
                  ...policySettings,
                  policy_mode: event.target.value as VerificationPolicyMode,
                })
              }
            >
              <option value="mandatory">
                Mandatory â€” Require verification on every checkout
              </option>
              <option value="risk_based">
                Risk-based â€” Trigger on high amount or item count
              </option>
              <option value="random">
                Random â€” Audit a percentage of checkouts
              </option>
              <option value="disabled">
                Disabled â€” No mandatory verification block
              </option>
            </select>

            {policySettings.policy_mode === 'random' && (
              <div className="policy-field">
                <label
                  className="manual-code-label"
                  htmlFor="random-check-percent"
                >
                  Random audit percentage (0â€“100%)
                </label>
                <input
                  id="random-check-percent"
                  type="number"
                  min={0}
                  max={100}
                  value={policySettings.random_check_percent}
                  disabled={policySaving}
                  onChange={event =>
                    setPolicySettings({
                      ...policySettings,
                      random_check_percent: Number(event.target.value),
                    })
                  }
                />
              </div>
            )}

            {policySettings.policy_mode === 'risk_based' && (
              <>
                <div className="policy-field">
                  <label
                    className="manual-code-label"
                    htmlFor="risk-amount-threshold"
                  >
                    Risk order total threshold (INR)
                  </label>
                  <input
                    id="risk-amount-threshold"
                    type="number"
                    min={0}
                    step="0.01"
                    value={policySettings.risk_amount_threshold}
                    disabled={policySaving}
                    onChange={event =>
                      setPolicySettings({
                        ...policySettings,
                        risk_amount_threshold: Number(event.target.value),
                      })
                    }
                  />
                </div>

                <div className="policy-field">
                  <label
                    className="manual-code-label"
                    htmlFor="risk-item-threshold"
                  >
                    Risk total unit count threshold
                  </label>
                  <input
                    id="risk-item-threshold"
                    type="number"
                    min={1}
                    value={policySettings.risk_item_count_threshold}
                    disabled={policySaving}
                    onChange={event =>
                      setPolicySettings({
                        ...policySettings,
                        risk_item_count_threshold: Number(event.target.value),
                      })
                    }
                  />
                </div>
              </>
            )}

            {policyError && <p className="app-error">{policyError}</p>}
            {policySuccess && (
              <p className="app-info-banner" role="status">
                {policySuccess}
              </p>
            )}

            <button
              className="primary-button"
              type="submit"
              disabled={policySaving}
            >
              <ShieldCheck size={18} />
              {policySaving ? 'Saving Policy...' : 'Save Verification Policy'}
            </button>
          </form>
        ) : (
          <p className="app-error">
            {policyError || 'Verification settings were not found for this store.'}
          </p>
        )}
      </section>
    )
  }

  // Detailed Order Verification & Cashier Confirmation View
  if (selectedOrder) {
    const isPendingCashier =
      selectedOrder.status === 'awaiting_cashier_payment'
    const isPaid = selectedOrder.status === 'paid'
    const isCancelled =
      selectedOrder.status === 'cancelled' ||
      selectedOrder.status === 'expired'

    const latestVerification = getLatestVerificationEvent(
      selectedOrder.verification_events,
    )
    const verificationRequiredAndUnpassed = Boolean(
      latestVerification && latestVerification.result !== 'passed',
    )
    const verificationPassed = latestVerification?.result === 'passed'
    const verificationFailed = latestVerification?.result === 'failed'

    const totalLines = selectedOrder.order_items.length
    const checkedLines = selectedOrder.order_items.filter(
      item => verifiedItemIds[item.id],
    ).length
    const allItemsChecked = totalLines > 0 && checkedLines === totalLines

    const totalUnits = selectedOrder.order_items.reduce(
      (sum, item) => sum + item.quantity,
      0,
    )

    return (
      <section className="entry-card">
        <div className="customer-nav-bar">
          <button
            className="text-button"
            type="button"
            disabled={actionLoading}
            onClick={() => {
              setSelectedOrderId(null)
              setActionSuccess('')
              setActionError('')
            }}
          >
            <ArrowLeft size={16} />
            Back to Order Queue
          </button>

          <button
            className="secondary-button"
            type="button"
            disabled={ordersLoading || actionLoading}
            onClick={() => void loadStoreOrders()}
          >
            <RefreshCw size={15} />
            Refresh
          </button>
        </div>

        <div className="staff-order-detail-header">
          <div>
            <span
              className={`order-status-badge ${
                isPaid ? 'paid' : isCancelled ? 'cancelled' : 'pending'
              }`}
            >
              {isPaid
                ? 'PAID & FINALIZED'
                : isCancelled
                  ? selectedOrder.status.toUpperCase()
                  : 'AWAITING CASHIER PAYMENT'}
            </span>
            <h2>{selectedOrder.order_number}</h2>
            <small className="mono-id">ID: {selectedOrder.id}</small>
            {(selectedOrder as { fulfillment_mode?: string })?.fulfillment_mode === 'delivery' ? (
              <div
                style={{
                  marginTop: '10px',
                  padding: '12px',
                  borderRadius: '10px',
                  background: '#f0fdf4',
                  border: '1px solid #86efac',
                  fontSize: '13px',
                  color: '#14532d',
                  display: 'grid',
                  gap: '4px',
                }}
              >
                <div style={{ fontWeight: 700, fontSize: '14px' }}>
                  Home Delivery Details
                </div>
                <div>
                  <strong>Address:</strong>{' '}
                  {(selectedOrder as { delivery_address?: string | null }).delivery_address || 'Not provided'}
                </div>
                <div>
                  <strong>Phone:</strong>{' '}
                  {(selectedOrder as { delivery_phone?: string | null }).delivery_phone || 'Not provided'}
                </div>
                <div>
                  <strong>Payment Status:</strong>{' '}
                  <span style={{ fontWeight: 700, color: selectedOrder.status === 'paid' ? '#166534' : '#b45309' }}>
                    {selectedOrder.status === 'paid'
                      ? 'PAID'
                      : selectedOrder.payment_method === 'online'
                        ? 'NOT PAID YET (Online Pending)'
                        : 'NOT PAID YET (Collect Payment on Delivery / Cashier)'}
                  </span>
                </div>
                <div style={{ marginTop: '6px', display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' }}>
                  <strong>Delivery Time:</strong>{' '}
                  <span>{(selectedOrder as { delivery_eta?: string | null }).delivery_eta || 'Not set yet'}</span>
                </div>
                <div style={{ display: 'flex', gap: '6px', marginTop: '4px' }}>
                  <input
                    type="text"
                    placeholder="e.g. Today, 6:30 PM or 30 mins"
                    value={deliveryEtaDraft}
                    onChange={e => setDeliveryEtaDraft(e.target.value)}
                    style={{
                      flex: 1,
                      padding: '6px 8px',
                      borderRadius: '6px',
                      border: '1px solid #86efac',
                      fontSize: '12px',
                    }}
                  />
                  <button
                    type="button"
                    disabled={savingEta || !deliveryEtaDraft.trim()}
                    onClick={() => void handleSaveDeliveryEta(selectedOrder.id)}
                    style={{
                      padding: '6px 10px',
                      borderRadius: '6px',
                      border: 'none',
                      background: '#15803d',
                      color: '#fff',
                      fontSize: '12px',
                      fontWeight: 600,
                      cursor: savingEta || !deliveryEtaDraft.trim() ? 'not-allowed' : 'pointer',
                    }}
                  >
                    {savingEta ? 'Saving...' : 'Set ETA'}
                  </button>
                </div>
                {etaFeedback && (
                  <div style={{ fontSize: '12px', fontWeight: 600, color: etaFeedback.startsWith('Failed') ? '#dc2626' : '#15803d', marginTop: '4px' }}>
                    {etaFeedback}
                  </div>
                )}
              </div>
            ) : (
              <div
                style={{
                  marginTop: '8px',
                  fontSize: '12px',
                  fontWeight: 600,
                  color: '#64748b',
                }}
              >
                Fulfillment: In-Store Self-Scan ? Payment:{' '}
                {selectedOrder.status === 'paid' ? 'PAID' : 'UNPAID'}
              </div>
            )}
            {(selectedOrder as { fulfillment_mode?: string })?.fulfillment_mode === 'delivery' ? (
              <div
                style={{
                  marginTop: '10px',
                  padding: '10px 12px',
                  borderRadius: '10px',
                  background: '#f0fdf4',
                  border: '1px solid #86efac',
                  fontSize: '13px',
                  color: '#14532d',
                }}
              >
                <div style={{ fontWeight: 700, marginBottom: '4px' }}>
                  Home Delivery Order
                </div>
                <div>
                  <strong>Address:</strong>{' '}
                  {(selectedOrder as { delivery_address?: string | null }).delivery_address || 'Not provided'}
                </div>
                <div>
                  <strong>Phone:</strong>{' '}
                  {(selectedOrder as { delivery_phone?: string | null }).delivery_phone || 'Not provided'}
                </div>
              </div>
            ) : (
              <div
                style={{
                  marginTop: '8px',
                  fontSize: '12px',
                  fontWeight: 600,
                  color: '#64748b',
                }}
              >
                Fulfillment: In-Store Self-Scan
              </div>
            )}
          </div>

          <strong className="staff-order-total-hero">
            {formatPrice(
              Number(selectedOrder.total_amount),
              selectedOrder.currency_code,
            )}
          </strong>
        </div>

        {/* Server-evaluated Verification Gate Status */}
        {latestVerification ? (
          <div
            className={`verification-gate-banner ${
              verificationPassed
                ? 'passed'
                : verificationFailed
                  ? 'failed'
                  : 'pending'
            }`}
          >
            <div className="verification-gate-top">
              {verificationPassed ? (
                <ShieldCheck size={18} />
              ) : verificationFailed ? (
                <ShieldAlert size={18} />
              ) : (
                <AlertTriangle size={18} />
              )}
              <strong>
                {formatVerificationType(latestVerification.verification_type)} Â·{' '}
                {latestVerification.result.toUpperCase()}
              </strong>
            </div>
            {latestVerification.notes && <p>{latestVerification.notes}</p>}
          </div>
        ) : (
          <div className="verification-gate-banner neutral">
            <div className="verification-gate-top">
              <ShieldCheck size={18} />
              <strong>No mandatory verification required by store policy</strong>
            </div>
          </div>
        )}

        <div className="order-meta-box">
          <div className="order-meta-row">
            <span>Placed at</span>
            <strong>{formatTimestamp(selectedOrder.placed_at)}</strong>
          </div>
          <div className="order-meta-row">
            <span>Payment method</span>
            <strong>
              {selectedOrder.payment_method === 'cashier'
                ? 'Cashier Counter'
                : 'Online'}
            </strong>
          </div>
          <div className="order-meta-row">
            <span>Items / Units</span>
            <strong>
              {totalLines} line{totalLines === 1 ? '' : 's'} ({totalUnits} unit
              {totalUnits === 1 ? '' : 's'})
            </strong>
          </div>
          {selectedOrder.paid_at && (
            <div className="order-meta-row">
              <span>Paid at</span>
              <strong>{formatTimestamp(selectedOrder.paid_at)}</strong>
            </div>
          )}
          {selectedOrder.cancelled_at && (
            <div className="order-meta-row">
              <span>Cancelled at</span>
              <strong>{formatTimestamp(selectedOrder.cancelled_at)}</strong>
            </div>
          )}
        </div>

        <div className="staff-verification-box">
          <div className="staff-verification-header">
            <div>
              <h3>
                <PackageCheck size={17} />
                Cart Verification Checklist
              </h3>
              <p>
                {isPendingCashier
                  ? 'Tap each item as you verify it in the customerâ€™s basket.'
                  : 'Recorded order item snapshot.'}
              </p>
            </div>
            {isPendingCashier && (
              <span className="location-badge">
                {checkedLines}/{totalLines} CHECKED
              </span>
            )}
          </div>

          <div className="staff-verify-list">
            {selectedOrder.order_items.map(item => {
              const checked = Boolean(verifiedItemIds[item.id])
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`staff-verify-item ${checked ? 'checked' : ''}`}
                  disabled={!isPendingCashier || actionLoading}
                  onClick={() => toggleItemVerified(item.id)}
                >
                  <span className="staff-verify-checkbox">
                    {isPendingCashier ? (
                      checked ? (
                        <CheckSquare size={19} />
                      ) : (
                        <Square size={19} />
                      )
                    ) : (
                      <CheckCircle2 size={17} />
                    )}
                  </span>

                  <span className="staff-verify-item-info">
                    <strong>
                      {item.quantity} Ã— {item.product_name}
                    </strong>
                    <small>
                      {[
                        item.brand,
                        item.sku ? `SKU ${item.sku}` : null,
                        item.barcode ? `Barcode ${item.barcode}` : null,
                      ]
                        .filter(Boolean)
                        .join(' Â· ')}
                    </small>
                  </span>

                  <strong className="staff-verify-price">
                    {formatPrice(Number(item.line_total), item.currency_code)}
                  </strong>
                </button>
              )
            })}
          </div>

          {isPendingCashier && totalLines > 1 && !allItemsChecked && (
            <button
              className="text-button"
              type="button"
              onClick={() => {
                const all: Record<string, boolean> = {}
                for (const item of selectedOrder.order_items) {
                  all[item.id] = true
                }
                setVerifiedItemIds(all)
              }}
            >
              Mark all {totalLines} items checked
            </button>
          )}
        </div>

        {/* Record Server-Audited Verification Outcome */}
        {isPendingCashier && (
          <div className="verification-record-box">
            <label
              className="manual-code-label"
              htmlFor="staff-verification-notes"
            >
              Verification note (optional)
            </label>
            <input
              id="staff-verification-notes"
              type="text"
              className="verification-note-input"
              value={verificationNotes}
              disabled={actionLoading}
              onChange={event => setVerificationNotes(event.target.value)}
              placeholder="e.g. Bag contents matched receipt"
            />

            <div className="verification-record-buttons">
              <button
                className="secondary-button"
                type="button"
                disabled={actionLoading}
                onClick={() =>
                  void handleRecordVerification(selectedOrder, 'passed')
                }
              >
                <ShieldCheck size={16} />
                {verificationPassed ? 'Re-record Passed' : 'Pass Verification'}
              </button>

              <button
                className="danger-outline-button"
                type="button"
                disabled={actionLoading}
                onClick={() =>
                  void handleRecordVerification(selectedOrder, 'failed')
                }
              >
                <ShieldAlert size={16} />
                Flag Failed
              </button>
            </div>
          </div>
        )}

        {selectedOrder.verification_events &&
          selectedOrder.verification_events.length > 0 && (
            <div className="order-meta-box">
              <strong style={{ fontSize: 13 }}>
                Verification Audit Trail ({selectedOrder.verification_events.length})
              </strong>
              {[...selectedOrder.verification_events]
                .sort(
                  (a, b) =>
                    new Date(b.created_at).getTime() -
                    new Date(a.created_at).getTime(),
                )
                .map(ev => (
                  <div className="order-meta-row" key={ev.id}>
                    <span>
                      {ev.verification_type} â†’ <strong>{ev.result}</strong>
                      {ev.notes ? ` (${ev.notes})` : ''}
                    </span>
                    <small>{formatTimestamp(ev.created_at)}</small>
                  </div>
                ))}
            </div>
          )}

        {actionSuccess && (
          <p className="app-info-banner" role="status">
            {actionSuccess}
          </p>
        )}

        {actionError && <p className="app-error">{actionError}</p>}

        {isPendingCashier && (
          <div className="confirmation-actions">
            {verificationRequiredAndUnpassed && (
              <p className="verification-block-hint">
                Record <strong>Pass Verification</strong> above before
                confirming cashier payment.
              </p>
            )}

            {!confirmStepArmed ? (
              <button
                className="primary-button"
                type="button"
                disabled={actionLoading || verificationRequiredAndUnpassed}
                onClick={() => {
                  setActionError('')
                  setConfirmStepArmed(true)
                }}
              >
                <Banknote size={18} />
                Confirm Cashier Payment
              </button>
            ) : (
              <div className="staff-confirm-panel">
                <p>
                  Confirm that you have collected{' '}
                  <strong>
                    {formatPrice(
                      Number(selectedOrder.total_amount),
                      selectedOrder.currency_code,
                    )}
                  </strong>{' '}
                  from the customer? This marks the order paid and deducts
                  inventory.
                </p>
                <div className="staff-confirm-buttons">
                  <button
                    className="secondary-button"
                    type="button"
                    disabled={actionLoading}
                    onClick={() => setConfirmStepArmed(false)}
                  >
                    Back
                  </button>
                  <button
                    className="primary-button"
                    type="button"
                    disabled={actionLoading || verificationRequiredAndUnpassed}
                    onClick={() =>
                      void handleConfirmCashierPayment(selectedOrder)
                    }
                  >
                    <ShieldCheck size={18} />
                    {actionLoading
                      ? 'Confirming...'
                      : 'Yes, Confirm Payment Received'}
                  </button>
                </div>
              </div>
            )}

            {canCancelUnpaid && (
              <button
                className="danger-outline-button"
                type="button"
                disabled={actionLoading}
                onClick={() => void handleCancelOrder(selectedOrder)}
              >
                <XCircle size={16} />
                Cancel Unpaid Order ({role} action)
              </button>
            )}
          </div>
        )}
      </section>
    )
  }

  // Queue View: Pending Cashier Payments & Recent Orders
  return (
    <section className="entry-card">
      <div className="cart-heading">
        <div>
          <h2>Cashier &amp; Order Desk</h2>
          <p>
            {storeName}
            {policySettings
              ? ` Â· Policy: ${policySettings.policy_mode.replace('_', ' ')}`
              : ''}
          </p>
        </div>

        <div className="desk-header-actions">
          {canManagePolicy && (
            <button
              className="secondary-button"
              type="button"
              onClick={() => {
                setPolicySuccess('')
                setPolicyError('')
                setWorkspaceSection('policy')
              }}
            >
              <SlidersHorizontal size={15} />
              Policy
            </button>
          )}
          <button
            className="secondary-button"
            type="button"
            disabled={ordersLoading}
            onClick={() => void loadStoreOrders()}
          >
            <RefreshCw size={15} />
            Refresh
          </button>
        </div>
      </div>

      <div className="staff-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'pending'}
          className={`staff-tab ${activeTab === 'pending' ? 'active' : ''}`}
          onClick={() => setActiveTab('pending')}
        >
          <Clock size={15} />
          Awaiting Cashier ({pendingOrders.length})
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'history'}
          className={`staff-tab ${activeTab === 'history' ? 'active' : ''}`}
          onClick={() => setActiveTab('history')}
        >
          <CheckCircle2 size={15} />
          Completed / Closed ({historyOrders.length})
        </button>
          <button
            type="button"
            className={activeTab === 'delivery' ? 'staff-tab active' : 'staff-tab'}
            onClick={() => setActiveTab('delivery')}
            style={{ position: 'relative', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
          >
            <span>Home Delivery</span>
            {deliveryOrders.length > 0 && (
              <span
                style={{
                  position: 'absolute',
                  top: '-6px',
                  right: '-6px',
                  minWidth: '20px',
                  height: '20px',
                  padding: '0 6px',
                  borderRadius: '999px',
                  background: '#dc2626',
                  color: '#ffffff',
                  fontSize: '11px',
                  fontWeight: 700,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  boxShadow: '0 1px 4px rgba(0,0,0,0.2)',
                }}
              >
                {deliveryOrders.length}
              </span>
            )}
          </button>
      </div>

      {activeTab === 'history' && (<div className="store-stats" style={{ marginBottom: 12 }}><div className="stat-card"><CheckCircle2 size={18} /><div><small>Paid orders ({historyDateFilter.toUpperCase()})</small><strong>{historyPaidOrders.length}</strong></div></div><div className="stat-card"><Banknote size={18} /><div><small>Collected revenue</small><strong>{formatPrice(historyRevenueTotal, historyCurrency)}</strong></div></div></div>)}{activeTab === 'history' && (<div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}><select className="policy-select" style={{ width: 'auto', flex: '1 1 110px' }} value={historyDateFilter} onChange={e => setHistoryDateFilter(e.target.value as 'today' | '7d' | 'all')}><option value="today">Today</option><option value="7d">Last 7 Days</option><option value="all">All Dates</option></select><select className="policy-select" style={{ width: 'auto', flex: '1 1 110px' }} value={historyStatusFilter} onChange={e => setHistoryStatusFilter(e.target.value as 'all' | 'paid' | 'cancelled')}><option value="all">All Statuses</option><option value="paid">Paid Only</option><option value="cancelled">Cancelled / Expired</option></select><button className="secondary-button" type="button" disabled={filteredHistoryOrders.length === 0} onClick={handleExportHistoryCsv}><Download size={15} />Export CSV</button></div>)}<div className="staff-search-row">
        <Search size={16} />
        <input
          type="search"
          value={searchQuery}
          onChange={event => setSearchQuery(event.target.value)}
          placeholder="Filter by order number or ID..."
          aria-label="Filter orders"
        />
      </div>

      {actionSuccess && (
        <p className="app-info-banner" role="status">
          {actionSuccess}
        </p>
      )}

      {ordersError && <p className="app-error">{ordersError}</p>}

      {ordersLoading ? (
        <div className="lookup-loading">
          <RefreshCw size={22} />
          <p>Loading store orders...</p>
        </div>
      ) : visibleOrders.length === 0 ? (
        <div className="cart-empty">
          <PackageCheck size={32} />
          <h3>
            {activeTab === 'pending'
              ? 'No orders awaiting cashier payment'
              : 'No completed or cancelled orders yet'}
          </h3>
          <p>
            {activeTab === 'pending'
              ? 'New customer cashier checkouts will appear here automatically when refreshed.'
              : 'Confirmed and cancelled orders for this store appear here.'}
          </p>
        </div>
      ) : (
        <div className="staff-order-list">
          {visibleOrders.map(order => {
            const unitCount = order.order_items.reduce(
              (sum, item) => sum + item.quantity,
              0,
            )
            const isPaid = order.status === 'paid'
            const isCancelled =
              order.status === 'cancelled' || order.status === 'expired'
            const latestVer = getLatestVerificationEvent(
              order.verification_events,
            )

            return (
              <button
                key={order.id}
                type="button"
                className="staff-order-card"
                onClick={() => {
                  setActionSuccess('')
                  setSelectedOrderId(order.id)
                }}
              >
                <div className="staff-order-card-top">
                  <strong>{order.order_number}</strong>
                  <div className="staff-order-badges">
                    <span
                      style={{
                        display: 'inline-block',
                        padding: '2px 7px',
                        borderRadius: '999px',
                        fontSize: '10px',
                        fontWeight: 700,
                        letterSpacing: '0.03em',
                        background:
                          (order as { fulfillment_mode?: string })?.fulfillment_mode === 'delivery'
                            ? '#dcfce7'
                            : '#f1f5f9',
                        color:
                          (order as { fulfillment_mode?: string })?.fulfillment_mode === 'delivery'
                            ? '#14532d'
                            : '#475569',
                        border:
                          (order as { fulfillment_mode?: string })?.fulfillment_mode === 'delivery'
                            ? '1px solid #86efac'
                            : '1px solid #cbd5e1',
                      }}
                    >
                      {(order as { fulfillment_mode?: string })?.fulfillment_mode === 'delivery'
                        ? 'HOME DELIVERY'
                        : 'IN-STORE'}
                    </span>
                    {latestVer && !isPaid && !isCancelled && (
                      <span
                        className={`order-status-badge ${
                          latestVer.result === 'passed'
                            ? 'paid'
                            : latestVer.result === 'failed'
                              ? 'cancelled'
                              : 'pending'
                        }`}
                      >
                        {latestVer.result === 'passed'
                          ? 'VERIFIED'
                          : latestVer.result === 'failed'
                            ? 'VERIFY FAILED'
                            : 'VERIFY REQ'}
                      </span>
                    )}
                    <span
                      className={`order-status-badge ${
                        isPaid ? 'paid' : isCancelled ? 'cancelled' : 'pending'
                      }`}
                    >
                      {isPaid
                        ? 'PAID'
                        : isCancelled
                          ? order.status.toUpperCase()
                          : 'PENDING'}
                    </span>
                  </div>
                </div>

                <div className="staff-order-card-meta">
                  <span>
                    {unitCount} item{unitCount === 1 ? '' : 's'} Â·{' '}
                    {formatTimestamp(order.placed_at)}
                  </span>
                  <strong>
                    {formatPrice(
                      Number(order.total_amount),
                      order.currency_code,
                    )}
                  </strong>
                </div>
              </button>
            )
          })}
        </div>
      )}
    </section>
  )
}
