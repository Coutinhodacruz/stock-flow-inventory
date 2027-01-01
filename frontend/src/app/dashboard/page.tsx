'use client'

import { useRouter } from 'next/navigation'
import { OverviewPage } from '@/components/dashboard/overview-page'
import type { Section } from '@/components/dashboard/types'
import { useStockFlow } from '@/components/providers/stockflow-provider'

const sectionToRoute: Record<Section, string> = {
  Overview: '/dashboard',
  Products: '/dashboard/products',
  'Stock ledger': '/dashboard/ledger',
  'Sales orders': '/dashboard/sales-orders',
  'Purchase orders': '/dashboard/purchase-orders',
  Suppliers: '/dashboard/suppliers',
  Reports: '/dashboard/reports',
  Activity: '/dashboard/activity',
  'Team & roles': '/dashboard/team',
  Settings: '/dashboard/settings',
  'AI Co-Pilot': '/dashboard/ai-copilot',
}

export default function DashboardOverviewRoute() {
  const router = useRouter()
  const { products, setModal } = useStockFlow()

  return (
    <OverviewPage
      products={products}
      onNavigate={(section) => router.push(sectionToRoute[section])}
      onCreateOrder={() => setModal('sales')}
    />
  )
}
