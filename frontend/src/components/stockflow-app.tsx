'use client'

import { useMemo, useState } from 'react'
import {
  Activity,
  AlertTriangle,
  ArrowDownRight,
  BarChart3,
  Bell,
  Boxes,
  Check,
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
import { ActivityPage } from '@/components/dashboard/activity-page'
import { AICopilotPage } from '@/components/dashboard/ai-copilot-page'
import { LedgerPage } from '@/components/dashboard/ledger-page'
import { OrderForm } from '@/components/dashboard/order-form'
import { OrdersPage } from '@/components/dashboard/orders-page'
import { OverviewPage } from '@/components/dashboard/overview-page'
import { ProductForm } from '@/components/dashboard/product-form'
import { ProductsPage } from '@/components/dashboard/products-page'
import { ReportsPage } from '@/components/dashboard/reports-page'
import { StockForm } from '@/components/dashboard/stock-form'
import { SuppliersPage } from '@/components/dashboard/suppliers-page'
import { TeamPage } from '@/components/dashboard/team-page'
import type { ActivityItem, Section } from '@/components/dashboard/types'
import { Logo } from '@/components/shared/logo'
import StockFlowSettings from '@/components/stockflow-settings'
import {
  formatNaira,
  ledger as initialLedger,
  products as initialProducts,
  purchaseOrders as initialPurchaseOrders,
  salesOrders as initialSalesOrders,
  type Order,
  type Product,
} from '@/lib/demo-data'

type ToastState = string | null

const navigation: { label: Section; icon: typeof Home; group: string; count?: string }[] = [
  { label: 'Overview', icon: Home, group: 'WORKSPACE' },
  { label: 'Products', icon: Package, group: 'WORKSPACE' },
  { label: 'Stock ledger', icon: Boxes, group: 'WORKSPACE' },
  { label: 'Sales orders', icon: ShoppingBag, group: 'WORKSPACE', count: '4' },
  { label: 'Purchase orders', icon: ShoppingCart, group: 'WORKSPACE' },
  { label: 'Suppliers', icon: Truck, group: 'MANAGE' },
  { label: 'Reports', icon: BarChart3, group: 'MANAGE' },
  { label: 'Activity', icon: Activity, group: 'MANAGE' },
  { label: 'Team & roles', icon: Users, group: 'SETTINGS' },
  { label: 'Settings', icon: Settings, group: 'SETTINGS' },
]

const initialActivity: ActivityItem[] = [
  { title: 'Tomi Adeyemi fulfilled order SO-2025-083', detail: '2 items · Adaeze Okafor', time: '9:18 AM', icon: Check },
  {
    title: 'Stock received for Everyday tote bag',
    detail: '+40 units · PO-2025-029',
    time: '10:38 AM',
    icon: ArrowDownRight,
  },
  {
    title: 'New sales order SO-2025-084 confirmed',
    detail: '4 items · The Goodlife Store',
    time: '10:42 AM',
    icon: ShoppingBag,
  },
  { title: 'Chidi Nwosu adjusted Botanical candle', detail: '−3 units · Manual count', time: 'Yesterday', icon: Boxes },
  { title: 'Purchase order PO-2025-031 created', detail: 'Aso Textiles · ₦285,000', time: 'Yesterday', icon: Truck },
]

export default function StockFlowApp({
  organizationName,
  userName,
  userEmail,
}: {
  organizationName: string
  userName: string
  userEmail: string
}) {
  const [section, setSection] = useState<Section>('Overview')
  const [products, setProducts] = useState(initialProducts)
  const [sales, setSales] = useState(initialSalesOrders)
  const [purchases, setPurchases] = useState(initialPurchaseOrders)
  const [entries, setEntries] = useState(initialLedger)
  const [activities, setActivities] = useState(initialActivity)
  const [modal, setModal] = useState<'product' | 'sales' | 'purchase' | 'stock' | null>(null)
  const [adjustProduct, setAdjustProduct] = useState<Product | undefined>()
  const [toast, setToast] = useState<ToastState>(null)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [globalSearch, setGlobalSearch] = useState('')
  const [notificationOpen, setNotificationOpen] = useState(false)

  const notify = (message: string) => {
    setToast(message)
    window.setTimeout(() => setToast(null), 2800)
  }

  const goTo = (next: Section) => {
    setSection(next)
    setMobileOpen(false)
    setNotificationOpen(false)
  }

  const productSave = (product: Product) => {
    setProducts((items) => [product, ...items])
    setModal(null)
    setActivities((items) => [
      {
        title: `Tomi Adeyemi added ${product.name}`,
        detail: `${product.sku} · ${product.stock} units`,
        time: 'Just now',
        icon: Package,
      },
      ...items,
    ])
    notify(`${product.name} added to your catalog.`)
  }

  const saveOrder = (order: Order, type: 'sales' | 'purchase') => {
    if (type === 'sales') {
      setSales((items) => [order, ...items])
    } else {
      setPurchases((items) => [order, ...items])
    }
    setModal(null)
    setActivities((items) => [
      {
        title: `${type === 'sales' ? 'Sales' : 'Purchase'} order ${order.id} created`,
        detail: `${order.customer} · ${formatNaira(order.total)}`,
        time: 'Just now',
        icon: ShoppingBag,
      },
      ...items,
    ])
    notify(`${type === 'sales' ? 'Sales' : 'Purchase'} order saved as draft.`)
  }

  const updateOrder = (order: Order, type: 'Sales' | 'Purchase') => {
    const nextStatus: Order['status'] =
      order.status === 'Draft' ? 'Confirmed' : order.status === 'Confirmed' ? 'Fulfilled' : order.status
    if (nextStatus === order.status) {
      notify(`${order.id} is ${order.status.toLowerCase()}.`)
      return
    }
    const updater = (items: Order[]) =>
      items.map((item) => (item.id === order.id ? { ...item, status: nextStatus } : item))
    if (type === 'Sales') {
      setSales(updater)
    } else {
      setPurchases(updater)
    }
    if (nextStatus === 'Fulfilled') {
      setActivities((items) => [
        {
          title: `${order.id} marked fulfilled`,
          detail: `${order.customer} · ${order.items} line items`,
          time: 'Just now',
          icon: Check,
        },
        ...items,
      ])
      notify(`${order.id} marked fulfilled. Stock ledger updated in this demo.`)
    } else {
      notify(`${order.id} confirmed.`)
    }
  }

  const saveMovement = (product: Product, movement: string, quantity: number) => {
    const delta = movement === 'Stock in' ? quantity : -quantity
    const balance = Math.max(0, product.stock + delta)
    setProducts((items) =>
      items.map((item) =>
        item.id === product.id
          ? {
              ...item,
              stock: balance,
              status: balance === 0 ? 'Out of stock' : balance <= item.threshold ? 'Low stock' : 'In stock',
            }
          : item,
      ),
    )
    setEntries((items) => [
      {
        id: `MOV-${String(893 + items.length).padStart(4, '0')}`,
        product: product.name,
        sku: product.sku,
        type: movement,
        change: delta > 0 ? `+${delta}` : `−${Math.abs(delta)}`,
        balance,
        reference: 'Manual count',
        by: 'Tomi Adeyemi',
        time: 'Just now',
      },
      ...items,
    ])
    setActivities((items) => [
      {
        title: `${movement} recorded for ${product.name}`,
        detail: `${delta > 0 ? '+' : ''}${delta} units · balance ${balance}`,
        time: 'Just now',
        icon: Boxes,
      },
      ...items,
    ])
    setModal(null)
    setAdjustProduct(undefined)
    notify('Stock movement recorded in the demo ledger.')
  }

  const exportCsv = () => {
    const rows = [
      ['Product', 'SKU', 'Category', 'Variant', 'Stock', 'Threshold', 'Cost NGN', 'Price NGN'],
      ...products.map((item) => [
        item.name,
        item.sku,
        item.category,
        item.variant,
        String(item.stock),
        String(item.threshold),
        String(item.cost),
        String(item.price),
      ]),
    ]
    const blob = new Blob([rows.map((row) => row.map((value) => `"${value.replaceAll('"', '""')}"`).join(',')).join('\n')], {
      type: 'text/csv',
    })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = 'stockflow-products.csv'
    anchor.click()
    URL.revokeObjectURL(url)
    notify('Product CSV exported.')
  }

  const openImport = () => document.getElementById('stockflow-csv-import')?.click()
  const importCsv = (file?: File) => {
    if (!file) return
    notify(`“${file.name}” selected. CSV import is simulated in this demo.`)
  }

  const groups = [...new Set(navigation.map((item) => item.group))]
  const activeNav = navigation.find((item) => item.label === section)
  const heading = section === 'AI Co-Pilot' ? null : activeNav?.label ?? 'Overview'
  const globalResults = useMemo(
    () => products.filter((item) => `${item.name} ${item.sku}`.toLowerCase().includes(globalSearch.toLowerCase())).slice(0, 4),
    [products, globalSearch],
  )

  return (
    <div className="app-shell">
      <aside className={`sidebar${mobileOpen ? ' open' : ''}`}>
        <Logo />
        <button className="workspace-switch" onClick={() => notify('You’re viewing the Studio Ade demo workspace.')}>
          <span className="workspace-avatar">
            {organizationName
              .split(/\s+/)
              .map((part) => part[0])
              .slice(0, 2)
              .join('')
              .toUpperCase()}
          </span>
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
                  return (
                    <button
                      className={`nav-item${section === item.label ? ' active' : ''}`}
                      key={item.label}
                      onClick={() => goTo(item.label)}
                    >
                      <Icon />
                      {item.label}
                      {item.count && <span className="nav-count">{item.count}</span>}
                    </button>
                  )
                })}
              {group === 'WORKSPACE' && (
                <button
                  className={`nav-item${section === 'AI Co-Pilot' ? ' active' : ''}`}
                  onClick={() => goTo('AI Co-Pilot')}
                >
                  <Sparkles />
                  AI Co-Pilot
                  <span className="nav-count">AI</span>
                </button>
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
            <div className="user-avatar">
              {userName
                .split(/\s+/)
                .map((part) => part[0])
                .slice(0, 2)
                .join('')
                .toUpperCase()}
            </div>
            <div>
              <span className="user-name">{userName}</span>
              <span className="user-email">{userEmail}</span>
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
              <strong>{heading ?? 'AI Co-Pilot'}</strong>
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
            <button className="icon-button" aria-label="Help center" onClick={() => notify('Help center · Demo workspace')}>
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
              {userName
                .split(/\s+/)
                .map((part) => part[0])
                .slice(0, 2)
                .join('')
                .toUpperCase()}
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
                      goTo('Products')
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
                    onClick={() => goTo('Products')}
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
          {section === 'Overview' && (
            <OverviewPage products={products} onNavigate={goTo} onCreateOrder={() => setModal('sales')} />
          )}
          {section === 'Products' && (
            <ProductsPage
              products={products}
              onAdd={() => setModal('product')}
              onAdjust={(product) => {
                setAdjustProduct(product)
                setModal('stock')
              }}
              onImport={openImport}
              onExport={exportCsv}
            />
          )}
          {section === 'Stock ledger' && (
            <LedgerPage
              entries={entries}
              onAdjust={() => {
                setAdjustProduct(undefined)
                setModal('stock')
              }}
            />
          )}
          {section === 'Sales orders' && (
            <OrdersPage
              type="Sales"
              orders={sales}
              onCreate={() => setModal('sales')}
              onUpdate={(order) => updateOrder(order, 'Sales')}
            />
          )}
          {section === 'Purchase orders' && (
            <OrdersPage
              type="Purchase"
              orders={purchases}
              onCreate={() => setModal('purchase')}
              onUpdate={(order) => updateOrder(order, 'Purchase')}
            />
          )}
          {section === 'Suppliers' && <SuppliersPage />}
          {section === 'Reports' && <ReportsPage />}
          {section === 'Activity' && <ActivityPage activities={activities} />}
          {section === 'Team & roles' && <TeamPage />}
          {section === 'Settings' && <StockFlowSettings />}
          {section === 'AI Co-Pilot' && <AICopilotPage onClose={() => goTo('Overview')} />}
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
