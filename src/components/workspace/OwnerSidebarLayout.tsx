import { useState, type ReactNode } from 'react'
import {
  BarChart3,
  Boxes,
  History,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  ReceiptText,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Store,
  UserCog,
  X,
} from 'lucide-react'

export type WorkspaceTab =
  | 'orders'
  | 'catalog'
  | 'analytics'
  | 'history'
  | 'settings'
  | 'account'
  | 'admin'

type OwnerSidebarLayoutProps = {
  storeName: string
  role: string
  isActive: boolean
  activeTab: WorkspaceTab
  isManagerOrOwner: boolean
  onSelectTab: (tab: WorkspaceTab) => void
  onSwitchToCustomer: () => void
  onSignOut: () => void
  children: ReactNode
}

export function OwnerSidebarLayout({
  storeName,
  role,
  isActive,
  activeTab,
  isManagerOrOwner,
  onSelectTab,
  onSwitchToCustomer,
  onSignOut,
  children,
}: OwnerSidebarLayoutProps) {
  const [mobileOpen, setMobileOpen] = useState(false)
  const [collapsed, setCollapsed] = useState(false)

  const handleNav = (tab: WorkspaceTab) => {
    onSelectTab(tab)
    setMobileOpen(false)
  }

  return (
    <div className="qc-shell">
      <header className="qc-mobile-topbar">
        <button
          type="button"
          className="qc-icon-btn"
          onClick={() => setMobileOpen(true)}
          aria-label="Open menu"
        >
          <Menu size={20} />
        </button>
        <div className="qc-mobile-brand">
          <Store size={18} />
          <span>{storeName}</span>
        </div>
        <button
          type="button"
          className="qc-icon-btn"
          onClick={onSwitchToCustomer}
          title="Customer View"
        >
          <ShoppingBag size={18} />
        </button>
      </header>

      {mobileOpen && (
        <div
          className="qc-sidebar-backdrop"
          onClick={() => setMobileOpen(false)}
        />
      )}

      <aside className={`qc-sidebar ${mobileOpen ? 'open' : ''} ${collapsed ? 'collapsed' : ''}`}>
        <div className="qc-sidebar-header">
          <div className="qc-brand-mark">
            <Store size={18} />
          </div>
          <div className="qc-brand-meta">
            <strong className="qc-store-title">{storeName}</strong>
            <span className="qc-role-pill">
              <span
                className={`qc-status-dot ${isActive ? 'active' : 'pending'}`}
              />
              {role.toUpperCase()}
            </span>
          </div>
          <button
            type="button"
            className="qc-icon-btn qc-desktop-collapse-btn"
            onClick={() => setCollapsed(c => !c)}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
          </button>
          <button
            type="button"
            className="qc-icon-btn qc-mobile-close"
            onClick={() => setMobileOpen(false)}
            aria-label="Close menu"
          >
            <X size={18} />
          </button>
        </div>

        <nav className="qc-sidebar-nav" aria-label="Workspace navigation">
          <div className="qc-nav-group">
            <span className="qc-nav-label">Operations</span>
            <button
              type="button"
              className={`qc-nav-item ${activeTab === 'orders' ? 'active' : ''}`}
              onClick={() => handleNav('orders')}
            >
              <ReceiptText size={16} />
              <span>Orders Queue</span>
            </button>
            {isManagerOrOwner && (
              <button
                type="button"
                className={`qc-nav-item ${activeTab === 'catalog' ? 'active' : ''}`}
                onClick={() => handleNav('catalog')}
              >
                <Boxes size={16} />
                <span>Catalog &amp; Inventory</span>
              </button>
            )}
          </div>

          {isManagerOrOwner && (
            <div className="qc-nav-group">
              <span className="qc-nav-label">Insights</span>
              <button
                type="button"
                className={`qc-nav-item ${activeTab === 'analytics' ? 'active' : ''}`}
                onClick={() => handleNav('analytics')}
              >
                <BarChart3 size={16} />
                <span>Analytics</span>
              </button>
              <button
                type="button"
                className={`qc-nav-item ${activeTab === 'history' ? 'active' : ''}`}
                onClick={() => handleNav('history')}
              >
                <History size={16} />
                <span>Order History</span>
              </button>
            </div>
          )}

          <div className="qc-nav-group">
            <span className="qc-nav-label">Management</span>
            {isManagerOrOwner && (
              <button
                type="button"
                className={`qc-nav-item ${activeTab === 'settings' ? 'active' : ''}`}
                onClick={() => handleNav('settings')}
              >
                <Settings size={16} />
                <span>Store Settings</span>
              </button>
            )}
            {isManagerOrOwner && (
              <button
                type="button"
                className={`qc-nav-item ${activeTab === 'admin' ? 'active' : ''}`}
                onClick={() => handleNav('admin')}
              >
                <ShieldCheck size={16} />
                <span>Admin &amp; Staff</span>
              </button>
            )}
            <button
              type="button"
              className={`qc-nav-item ${activeTab === 'account' ? 'active' : ''}`}
              onClick={() => handleNav('account')}
            >
              <UserCog size={16} />
              <span>Account &amp; Password</span>
            </button>
          </div>
        </nav>

        <div className="qc-sidebar-footer">
          <button
            type="button"
            className="qc-nav-item"
            onClick={onSwitchToCustomer}
          >
            <ShoppingBag size={16} />
            <span>Customer App</span>
          </button>
          <button
            type="button"
            className="qc-nav-item qc-nav-danger"
            onClick={onSignOut}
          >
            <LogOut size={16} />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      <main className="qc-main-canvas">{children}</main>
    </div>
  )
}
