'use client'

import { OrdersPage } from '@/components/dashboard/orders-page'
import { useStockFlow } from '@/components/providers/stockflow-provider'

export default function SalesOrdersRoute() {
  const { sales, setModal, updateOrder } = useStockFlow()

  return (
    <OrdersPage
      type="Sales"
      orders={sales}
      onCreate={() => setModal('sales')}
      onUpdate={(order) => updateOrder(order, 'Sales')}
    />
  )
}
