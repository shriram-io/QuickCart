import { useEffect, useState } from 'react'
import { AlertTriangle, BarChart3, History, IndianRupee, ShoppingCart } from 'lucide-react'
import { supabase } from '../../lib/supabase'

type OrderRow = {
  id: string
  order_number?: string | null
  total_amount: number
  status: string
  created_at: string
}

type OwnerAnalyticsPanelProps = {
  mode: 'analytics' | 'history'
  storeId: string
}

export function OwnerAnalyticsPanel({ mode, storeId }: OwnerAnalyticsPanelProps) {
  const [orders, setOrders] = useState<OrderRow[]>([])
  const [lowStockCount, setLowStockCount] = useState(0)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let mounted = true
    async function load() {
      setLoading(true)
      const [ordersRes, invRes] = await Promise.all([
        supabase
          .from('orders')
          .select('id, order_number, total_amount, status, created_at')
          .eq('store_id', storeId)
          .order('created_at', { ascending: false })
          .limit(50),
        supabase
          .from('inventory')
          .select('id, stock_quantity, reorder_level')
          .eq('store_id', storeId),
      ])

      if (!mounted) return
      if (ordersRes.data) setOrders(ordersRes.data as OrderRow[])
      if (invRes.data) {
        const low = invRes.data.filter(
          (r: { stock_quantity: number; reorder_level: number }) =>
            Number(r.stock_quantity) <= Number(r.reorder_level ?? 5),
        ).length
        setLowStockCount(low)
      }
      setLoading(false)
    }
    void load()
    return () => {
      mounted = false
    }
  }, [storeId])

  const totalRevenue = orders.reduce((sum, o) => sum + Number(o.total_amount || 0), 0)
  const avgOrder = orders.length > 0 ? totalRevenue / orders.length : 0

  if (loading) {
    return (
      <section className="qc-panel">
        <p style={{ color: '#64748b', margin: 0 }}>Loading store data...</p>
      </section>
    )
  }

  if (mode === 'history') {
    return (
      <section className="qc-panel">
        <div className="qc-panel-header">
          <History size={20} />
          <div>
            <h2>Order History</h2>
            <p>Recent completed and in-progress customer checkouts.</p>
          </div>
        </div>
        {orders.length === 0 ? (
          <p style={{ color: '#64748b', fontSize: 14 }}>No orders recorded yet.</p>
        ) : (
          <div className="qc-table-wrap">
            <table className="qc-table">
              <thead>
                <tr>
                  <th>Order</th>
                  <th>Date</th>
                  <th>Status</th>
                  <th style={{ textAlign: 'right' }}>Total</th>
                </tr>
              </thead>
              <tbody>
                {orders.map(o => (
                  <tr key={o.id}>
                    <td className="mono-id">{o.order_number || o.id.slice(0, 8)}</td>
                    <td>{new Date(o.created_at).toLocaleString()}</td>
                    <td>
                      <span className="qc-badge">{o.status}</span>
                    </td>
                    <td style={{ textAlign: 'right', fontWeight: 600 }}>
                      ₹{Number(o.total_amount).toFixed(2)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    )
  }

  return (
    <section className="qc-panel">
      <div className="qc-panel-header">
        <BarChart3 size={20} />
        <div>
          <h2>Store Analytics</h2>
          <p>Live snapshot from your last {orders.length} orders and inventory.</p>
        </div>
      </div>

      <div className="qc-kpi-grid">
        <div className="qc-kpi-card">
          <IndianRupee size={16} />
          <small>Total Revenue</small>
          <strong>₹{totalRevenue.toFixed(2)}</strong>
        </div>
        <div className="qc-kpi-card">
          <ShoppingCart size={16} />
          <small>Orders</small>
          <strong>{orders.length}</strong>
        </div>
        <div className="qc-kpi-card">
          <BarChart3 size={16} />
          <small>Avg. Order Value</small>
          <strong>₹{avgOrder.toFixed(2)}</strong>
        </div>
        <div className="qc-kpi-card">
          <AlertTriangle size={16} />
          <small>Low Stock Items</small>
          <strong>{lowStockCount}</strong>
        </div>
      </div>
    </section>
  )
}