import { AlertTriangle, Boxes, ChevronRight, ClipboardList, Download, Plus, ShoppingBag, Sparkles } from 'lucide-react'
import { ActionButton } from '@/components/shared/action-button'
import { DataTable } from '@/components/shared/data-table'
import { Metric } from '@/components/shared/metric-card'
import { PageHeading } from '@/components/shared/page-heading'
import { Status } from '@/components/shared/status-pill'
import { ChartPanel } from '@/components/dashboard/chart-panel'
import { LowStockPanel } from '@/components/dashboard/low-stock-panel'
import type { Section } from '@/components/dashboard/types'
import { formatNaira, salesOrders as initialSalesOrders, type Product } from '@/lib/demo-data'

export function OverviewPage({
  products,
  onNavigate,
  onCreateOrder,
}: {
  products: Product[]
  onNavigate: (section: Section) => void
  onCreateOrder: () => void
}) {
  const lowCount = products.filter((product) => product.stock <= product.threshold).length

  return (
    <>
      <PageHeading title="Inventory overview" subtitle="Stock levels, orders, and sales trends—together in one place.">
        <ActionButton icon={Download} onClick={() => window.print()}>
          Export report
        </ActionButton>
        <ActionButton primary icon={Plus} onClick={onCreateOrder}>
          New order
        </ActionButton>
      </PageHeading>
      {lowCount > 0 && (
        <div className="alert-banner">
          <div className="alert-icon">
            <AlertTriangle />
          </div>
          <div className="alert-copy">
            <strong>{lowCount} products need restocking</strong>
            {products
              .filter((product) => product.stock <= product.threshold)
              .slice(0, 2)
              .map((item) => item.name)
              .join(' · ')}
            {lowCount > 2 ? ` · +${lowCount - 2} more` : ''}
          </div>
          <button onClick={() => onNavigate('Products')}>
            Review stock <ChevronRight size={12} style={{ verticalAlign: 'middle' }} />
          </button>
        </div>
      )}
      <div className="metrics-grid">
        <Metric title="Total inventory value" value="₦8,492,500" note="vs. last month" trend="↑ 8.2%" icon={Boxes} />
        <Metric title="Sales this month" value="₦2,846,500" note="vs. last month" trend="↑ 12.8%" icon={ShoppingBag} />
        <Metric title="Orders this month" value="128" note="18 orders this week" trend="↑ 6.4%" icon={ClipboardList} />
        <Metric
          title="Low stock items"
          value={String(lowCount).padStart(2, '0')}
          note="of 186 active products"
          icon={AlertTriangle}
        />
      </div>
      <div className="dashboard-grid">
        <ChartPanel />
        <LowStockPanel products={products} onNavigate={() => onNavigate('Products')} />
      </div>
      <section className="panel table-panel">
        <div className="panel-head">
          <div>
            <h2 className="panel-title">Recent orders</h2>
            <div className="panel-caption">Latest customer orders and fulfillment status</div>
          </div>
          <button className="panel-link" onClick={() => onNavigate('Sales orders')}>
            All orders <ChevronRight size={12} style={{ verticalAlign: 'middle' }} />
          </button>
        </div>
        <DataTable headers={['ORDER', 'CUSTOMER', 'DATE', 'ITEMS', 'TOTAL', 'STATUS']}>
          {initialSalesOrders.slice(0, 4).map((order) => (
            <tr key={order.id}>
              <td className="mono">{order.id}</td>
              <td>{order.customer}</td>
              <td>{order.date}</td>
              <td>{order.items} items</td>
              <td>{formatNaira(order.total)}</td>
              <td>
                <Status value={order.status} />
              </td>
            </tr>
          ))}
        </DataTable>
      </section>
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 10 }}>
        <button className="panel-link" onClick={() => onNavigate('AI Co-Pilot')}>
          <Sparkles size={12} style={{ verticalAlign: 'middle' }} /> Ask StockFlow AI
        </button>
      </div>
    </>
  )
}
