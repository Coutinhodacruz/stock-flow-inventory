'use client'

import { useState } from 'react'
import { BarChart3, Check, ChevronRight, ClipboardList, Download, Filter, Plus, Search, Truck } from 'lucide-react'
import { ActionButton } from '@/components/shared/action-button'
import { DataTable } from '@/components/shared/data-table'
import { Metric } from '@/components/shared/metric-card'
import { PageHeading } from '@/components/shared/page-heading'
import { Status } from '@/components/shared/status-pill'
import { formatNaira, type Order } from '@/lib/demo-data'

export function OrdersPage({
  type,
  orders,
  onCreate,
  onUpdate,
}: {
  type: 'Sales' | 'Purchase'
  orders: Order[]
  onCreate: () => void
  onUpdate: (order: Order) => void
}) {
  const [filter, setFilter] = useState('All orders')
  const [search, setSearch] = useState('')
  const filtered = orders.filter(
    (order) =>
      (filter === 'All orders' || order.status === filter) &&
      `${order.id} ${order.customer}`.toLowerCase().includes(search.toLowerCase()),
  )
  const isSales = type === 'Sales'

  return (
    <>
      <PageHeading
        title={`${type} orders`}
        subtitle={isSales ? 'Track customer orders from draft to fulfillment.' : 'Manage supplier purchases and incoming stock.'}
      >
        <ActionButton icon={Download} onClick={() => window.print()}>
          Export
        </ActionButton>
        <ActionButton primary icon={Plus} onClick={onCreate}>
          New {isSales ? 'sales' : 'purchase'} order
        </ActionButton>
      </PageHeading>
      <div className="metrics-grid">
        <Metric title="Total orders" value={isSales ? '128' : '31'} note="This month" icon={ClipboardList} />
        <Metric
          title={isSales ? 'Awaiting fulfillment' : 'Awaiting delivery'}
          value={isSales ? '12' : '3'}
          note="Needs attention"
          icon={Truck}
        />
        <Metric title="Completed" value={isSales ? '106' : '24'} note="This month" icon={Check} />
        <Metric
          title={isSales ? 'Sales value' : 'Purchase value'}
          value={isSales ? '₦2.85m' : '₦1.24m'}
          note="This month"
          icon={BarChart3}
        />
      </div>
      <section className="panel table-panel">
        <div className="tabs-row" style={{ paddingTop: 14 }}>
          <button
            className={`tab-button ${filter === 'All orders' ? 'active' : ''}`}
            onClick={() => setFilter('All orders')}
          >
            All orders
          </button>
          {(['Draft', 'Confirmed', 'Fulfilled', 'Cancelled'] as const).map((status) => (
            <button
              key={status}
              className={`tab-button ${filter === status ? 'active' : ''}`}
              onClick={() => setFilter(status)}
            >
              {status}
            </button>
          ))}
        </div>
        <div className="table-toolbar">
          <div className="table-toolbar-left">
            <label className="table-search">
              <Search />
              <input
                aria-label={`Search ${type} orders`}
                placeholder="Search by order or customer..."
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </label>
          </div>
          <div className="table-toolbar-right">
            <button className="filter-button">
              <Filter /> Filter
            </button>
          </div>
        </div>
        <DataTable
          headers={[
            'ORDER',
            isSales ? 'CUSTOMER' : 'SUPPLIER',
            'DATE',
            'ITEMS',
            isSales ? 'CHANNEL' : 'DELIVERY',
            'TOTAL',
            'STATUS',
            'ACTION',
          ]}
        >
          {filtered.map((order) => (
            <tr key={order.id}>
              <td className="mono">{order.id}</td>
              <td>{order.customer}</td>
              <td>{order.date}</td>
              <td>{order.items} items</td>
              <td>{order.channel}</td>
              <td>{formatNaira(order.total)}</td>
              <td>
                <Status value={order.status} />
              </td>
              <td>
                <button className="filter-button" onClick={() => onUpdate(order)}>
                  {order.status === 'Draft'
                    ? 'Confirm'
                    : order.status === 'Confirmed'
                      ? isSales
                        ? 'Fulfill'
                        : 'Receive'
                      : 'View'}
                </button>
              </td>
            </tr>
          ))}
        </DataTable>
        <div className="table-footer">
          <span>
            {filtered.length} {type.toLowerCase()} orders
          </span>
          <div className="pagination">
            <button className="page-num current">1</button>
            <button className="page-num">2</button>
            <button className="page-num">3</button>
            <button className="page-num">
              <ChevronRight />
            </button>
          </div>
        </div>
      </section>
    </>
  )
}
