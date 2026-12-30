'use client'

import { OrdersPage } from '@/components/dashboard/orders-page'
import { useStockFlow } from '@/components/providers/stockflow-provider'

export default function PurchaseOrdersRoute() {
  const { purchases, setModal, updateOrder } = useStockFlow()

  return (
    <OrdersPage
      type="Purchase"
      orders={purchases}
      onCreate={() => setModal('purchase')}
      onUpdate={(order) => updateOrder(order, 'Purchase')}
    />
  )
}
