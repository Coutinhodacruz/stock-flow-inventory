'use client'

import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { ArrowDownRight, Boxes, Check, Package, ShoppingBag, Truck } from 'lucide-react'
import type { ActivityItem } from '@/components/dashboard/types'
import {
  formatNaira,
  ledger as initialLedger,
  products as initialProducts,
  purchaseOrders as initialPurchaseOrders,
  salesOrders as initialSalesOrders,
  type Order,
  type Product,
} from '@/lib/demo-data'

export type ModalType = 'product' | 'sales' | 'purchase' | 'stock' | null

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

type StockFlowContextValue = {
  fullName: string
  setFullName: (value: string) => void
  email: string
  setEmail: (value: string) => void
  organizationName: string
  setOrganizationName: (value: string) => void
  industry: string
  setIndustry: (value: string) => void
  products: Product[]
  sales: Order[]
  purchases: Order[]
  entries: typeof initialLedger
  activities: ActivityItem[]
  modal: ModalType
  setModal: (modal: ModalType) => void
  adjustProduct: Product | undefined
  setAdjustProduct: (product: Product | undefined) => void
  toast: string | null
  notify: (message: string) => void
  productSave: (product: Product) => void
  saveOrder: (order: Order, type: 'sales' | 'purchase') => void
  updateOrder: (order: Order, type: 'Sales' | 'Purchase') => void
  saveMovement: (product: Product, movement: string, quantity: number) => void
  exportCsv: () => void
  openImport: () => void
  importCsv: (file?: File) => void
}

const StockFlowContext = createContext<StockFlowContextValue | null>(null)

export function StockFlowProvider({ children }: { children: ReactNode }) {
  const [fullName, setFullName] = useState('Tomi Adeyemi')
  const [email, setEmail] = useState('tomi@studioade.com')
  const [organizationName, setOrganizationName] = useState('Studio Ade')
  const [industry, setIndustry] = useState('Retail & ecommerce')

  const [products, setProducts] = useState(initialProducts)
  const [sales, setSales] = useState(initialSalesOrders)
  const [purchases, setPurchases] = useState(initialPurchaseOrders)
  const [entries, setEntries] = useState(initialLedger)
  const [activities, setActivities] = useState(initialActivity)
  const [modal, setModal] = useState<ModalType>(null)
  const [adjustProduct, setAdjustProduct] = useState<Product | undefined>()
  const [toast, setToast] = useState<string | null>(null)

  const notify = (message: string) => {
    setToast(message)
    window.setTimeout(() => setToast(null), 2800)
  }

  useEffect(() => {
    const handler = (event: Event) => {
      const custom = event as CustomEvent<string>
      if (custom.detail) notify(custom.detail)
    }
    window.addEventListener('stockflow-toast', handler)
    return () => window.removeEventListener('stockflow-toast', handler)
  }, [])

  const productSave = (product: Product) => {
    setProducts((items) => [product, ...items])
    setModal(null)
    setActivities((items) => [
      {
        title: `${fullName || 'Tomi Adeyemi'} added ${product.name}`,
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
        by: fullName || 'Tomi Adeyemi',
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
    const blob = new Blob(
      [rows.map((row) => row.map((value) => `"${value.replaceAll('"', '""')}"`).join(',')).join('\n')],
      { type: 'text/csv' },
    )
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

  return (
    <StockFlowContext.Provider
      value={{
        fullName,
        setFullName,
        email,
        setEmail,
        organizationName,
        setOrganizationName,
        industry,
        setIndustry,
        products,
        sales,
        purchases,
        entries,
        activities,
        modal,
        setModal,
        adjustProduct,
        setAdjustProduct,
        toast,
        notify,
        productSave,
        saveOrder,
        updateOrder,
        saveMovement,
        exportCsv,
        openImport,
        importCsv,
      }}
    >
      {children}
    </StockFlowContext.Provider>
  )
}

export function useStockFlow() {
  const ctx = useContext(StockFlowContext)
  if (!ctx) {
    throw new Error('useStockFlow must be used inside StockFlowProvider')
  }
  return ctx
}
