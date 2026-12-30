'use client'

import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useMemo, useState, type ReactNode } from 'react'
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Bell,
  Boxes,
  ChevronDown,
  CircleHelp,
  Ellipsis,
  Home,
  Menu,
  Package,
  Search,
  Settings,
  ShoppingBag,
  ShoppingCart,
  Sparkles,
  Truck,
  Users,
} from 'lucide-react'
import { OrderForm } from '@/components/dashboard/order-form'
import { ProductForm } from '@/components/dashboard/product-form'
import { StockForm } from '@/components/dashboard/stock-form'
import { useStockFlow } from '@/components/providers/stockflow-provider'
import { Logo } from '@/components/shared/logo'

type NavItem = {
  label: string
  href: string
  icon: typeof Home
  group: string
  count?: string
}

const navigation: NavItem[] = [
  { label: 'Overview', href: '/dashboard', icon: Home, group: 'WORKSPACE' },
  { label: 'Products', href: '/dashboard/products', icon: Package, group: 'WORKSPACE' },
  { label: 'Stock ledger', href: '/dashboard/ledger', icon: Boxes, group: 'WORKSPACE' },
  { label: 'Sales orders', href: '/dashboard/sales-orders', icon: ShoppingBag, group: 'WORKSPACE', count: '4' },
  { label: 'Purchase orders', href: '/dashboard/purchase-orders', icon: ShoppingCart, group: 'WORKSPACE' },
  { label: 'Suppliers', href: '/dashboard/suppliers', icon: Truck, group: 'MANAGE' },
  { label: 'Reports', href: '/dashboard/reports', icon: BarChart3, group: 'MANAGE' },
  { label: 'Activity', href: '/dashboard/activity', icon: Activity, group: 'MANAGE' },
  { label: 'Team & roles', href: '/dashboard/team', icon: Users, group: 'SETTINGS' },
  { label: 'Settings', href: '/dashboard/settings', icon: Settings, group: 'SETTINGS' },
]

export function DashboardShell({ children }: { children: ReactNode }) {
  const pathname = usePathname()
  const router = useRouter()
  const {
    organizationName,
    fullName,
    email,
    products,
    modal,
    setModal,
    adjustProduct,
    setAdjustProduct,
    toast,
    notify,
    productSave,
    saveOrder,
    saveMovement,
    importCsv,
  } = useStockFlow()

  const [mobileOpen, setMobileOpen] = useState(false)
  const [globalSearch, setGlobalSearch] = useState('')
  const [notificationOpen, setNotificationOpen] = useState(false)

  const groups = [...new Set(navigation.map((item) => item.group))]
  const activeNav = navigation.find((item) => item.href === pathname)
  const heading = pathname === '/dashboard/ai-copilot' ? 'AI Co-Pilot' : activeNav?.label ?? 'Overview'

  const globalResults = useMemo(
    () =>
      products
        .filter((item) => `${item.name} ${item.sku}`.toLowerCase().includes(globalSearch.toLowerCase()))
        .slice(0, 4),
    [products, globalSearch],
  )

  const initials = (text: string) =>
    text
      .split(/\s+/)
      .map((part) => part[0])
      .slice(0, 2)
      .join('')
      .toUpperCase()

  return (
    <div className="app-shell">
      <aside className={`sidebar${mobileOpen ? ' open' : ''}`}>
        <Link href="/dashboard" onClick={() => setMobileOpen(false)}>
          <Logo />
        </Link>
        <button
          className="workspace-switch"
          onClick={() => notify(`You’re viewing the ${organizationName} demo workspace.`)}
        >
          <span className="workspace-avatar">{initials(organizationName)}</span>
          <span style={{ flex: 1 }}>
            <span className="workspace-name">{organizationName}</span>
            <span className="workspace-plan">Growth plan</span>
          </span>
          <ChevronDown size={14} color="#7f8981" />
        </button>

        {groups.map((group) => (
          <div key={group}>
            <div className="nav-label">{group}</div>
            <nav className="nav-list">
              {navigation
                .filter((item) => item.group === group)
                .map((item) => {
                  const Icon = item.icon
                  const isActive = pathname === item.href
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      className={`nav-item${isActive ? ' active' : ''}`}
                      onClick={() => {
                        setMobileOpen(false)
                        setNotificationOpen(false)
                      }}
                    >
                      <Icon />
                      {item.label}
                      {item.count && <span className="nav-count">{item.count}</span>}
                    </Link>
                  )
                })}
              {group === 'WORKSPACE' && (
                <Link
                  href="/dashboard/ai-copilot"
                  className={`nav-item${pathname === '/dashboard/ai-copilot' ? ' active' : ''}`}
                  onClick={() => {
                    setMobileOpen(false)
                    setNotificationOpen(false)
                  }}
                >
                  <Sparkles />
                  AI Co-Pilot
                  <span className="nav-count">AI</span>
                </Link>
              )}
            </nav>
          </div>
        ))}

        <div className="sidebar-bottom">
          <div className="trial-card">
            <div className="trial-title">
              Your workspace <span>38%</span>
            </div>
            <div className="trial-bar">
              <span />
            </div>
            <div className="trial-note">38 of 100 orders used this month</div>
          </div>
          <div className="user-row">
            <div className="user-avatar">{initials(fullName)}</div>
            <div>
              <span className="user-name">{fullName}</span>
              <span className="user-email">{email}</span>
            </div>
            <button className="user-more close-button" aria-label="Account menu">
              <Ellipsis />
            </button>
          </div>
        </div>
      </aside>

      {mobileOpen && (
        <button
          aria-label="Close navigation"
          onClick={() => setMobileOpen(false)}
          style={{ position: 'fixed', inset: 0, zIndex: 14, background: 'rgba(28,41,33,.25)', border: 0 }}
        />
      )}

      <main className="main-area">
        <header className="topbar">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <button
              className="icon-button mobile-menu"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation"
            >
              <Menu />
            </button>
            <div className="breadcrumb">
              {organizationName} <span style={{ margin: '0 7px', color: '#c0c7c0' }}>/</span>{' '}
              <strong>{heading}</strong>
            </div>
          </div>
          <div className="top-actions">
            <label className="search-top">
              <Search size={14} />
              <input
                placeholder="Search anything..."
                aria-label="Search products"
                value={globalSearch}
                onChange={(event) => setGlobalSearch(event.target.value)}
              />
              <kbd>⌘ K</kbd>
            </label>
            <button
              className="icon-button"
              aria-label="Help center"
              onClick={() => notify('Help center · Demo workspace')}
            >
              <CircleHelp />
            </button>
            <button
              className="icon-button"
              aria-label="Notifications"
              onClick={() => setNotificationOpen((value) => !value)}
            >
              <Bell />
              <span className="notification-dot" />
            </button>
            <div className="user-avatar" style={{ width: 30, height: 30 }}>
              {initials(fullName)}
            </div>
          </div>

          {globalSearch && (
            <div
              style={{
                position: 'absolute',
                right: 125,
                top: 55,
                width: 300,
                background: 'white',
                border: '1px solid var(--border)',
                borderRadius: 9,
                boxShadow: '0 12px 30px rgba(30,45,34,.12)',
                zIndex: 10,
                padding: 8,
              }}
            >
              {globalResults.length ? (
                globalResults.map((item) => (
                  <button
                    key={item.id}
                    onClick={() => {
                      setGlobalSearch('')
                      router.push('/dashboard/products')
                    }}
                    style={{
                      display: 'flex',
                      width: '100%',
                      justifyContent: 'space-between',
                      border: 0,
                      background: 'white',
                      padding: 9,
                      textAlign: 'left',
                      borderRadius: 6,
                      color: '#405046',
                      fontSize: 10,
                    }}
                  >
                    <span>
                      {item.name}
                      <small style={{ display: 'block', color: '#929c94' }}>{item.sku}</small>
                    </span>
                    <span>{item.stock} units</span>
                  </button>
                ))
              ) : (
                <div className="empty-state">No matching products</div>
              )}
            </div>
          )}

          {notificationOpen && (
            <div
              style={{
                position: 'absolute',
                right: 25,
                top: 56,
                width: 300,
                background: 'white',
                border: '1px solid var(--border)',
                borderRadius: 9,
                boxShadow: '0 12px 30px rgba(30,45,34,.12)',
                zIndex: 11,
                padding: 14,
              }}
            >
              <div className="panel-title" style={{ marginBottom: 10 }}>
                Notifications
              </div>
              {products
                .filter((product) => product.stock <= product.threshold)
                .slice(0, 3)
                .map((item) => (
                  <button
                    key={item.id}
                    onClick={() => {
                      setNotificationOpen(false)
                      router.push('/dashboard/products')
                    }}
                    style={{
                      display: 'flex',
                      width: '100%',
                      gap: 8,
                      alignItems: 'flex-start',
                      padding: '9px 0',
                      border: 0,
                      borderTop: '1px solid var(--border)',
                      background: 'white',
                      textAlign: 'left',
                      color: '#59645c',
                      fontSize: 10,
                    }}
                  >
                    <AlertTriangle size={14} color="#9a6e34" />
                    <span>
                      <strong>{item.name}</strong>
                      <br />
                      Only {item.stock} remaining · min {item.threshold}
                    </span>
                  </button>
                ))}
            </div>
          )}
        </header>

        <div className="content" onClick={() => notificationOpen && setNotificationOpen(false)}>
          {children}
          <div style={{ textAlign: 'center', color: '#a1aaa2', fontSize: 9, marginTop: 26 }}>
            StockFlow demo workspace · Sample data only · Built for clearer stock days
          </div>
        </div>
      </main>

      <input
        id="stockflow-csv-import"
        type="file"
        accept=".csv,text/csv"
        style={{ display: 'none' }}
        onChange={(event) => importCsv(event.target.files?.[0])}
      />
      {modal === 'product' && <ProductForm onClose={() => setModal(null)} onSave={productSave} />}
      {modal === 'sales' && (
        <OrderForm type="Sales" onClose={() => setModal(null)} onSave={(order) => saveOrder(order, 'sales')} />
      )}
      {modal === 'purchase' && (
        <OrderForm type="Purchase" onClose={() => setModal(null)} onSave={(order) => saveOrder(order, 'purchase')} />
      )}
      {modal === 'stock' && (
        <StockForm
          product={adjustProduct}
          products={products}
          onClose={() => {
            setModal(null)
            setAdjustProduct(undefined)
          }}
          onSave={saveMovement}
        />
      )}
      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </div>
  )
}
