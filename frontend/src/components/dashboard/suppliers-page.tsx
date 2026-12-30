'use client'

import { BarChart3, ClipboardList, Download, Ellipsis, Package, Plus, Truck } from 'lucide-react'
import { ActionButton } from '@/components/shared/action-button'
import { Metric } from '@/components/shared/metric-card'
import { PageHeading } from '@/components/shared/page-heading'
import { Status } from '@/components/shared/status-pill'
import { formatNaira, suppliers } from '@/lib/demo-data'

export function SuppliersPage() {
  return (
    <>
      <PageHeading title="Suppliers" subtitle="Keep supplier details, purchasing, and incoming stock in sync.">
        <ActionButton icon={Download} onClick={() => window.print()}>
          Export
        </ActionButton>
        <ActionButton
          primary
          icon={Plus}
          onClick={() =>
            window.dispatchEvent(
              new CustomEvent('stockflow-toast', { detail: 'Supplier form is ready for your next vendor.' }),
            )
          }
        >
          Add supplier
        </ActionButton>
      </PageHeading>
      <div className="metrics-grid">
        <Metric title="Active suppliers" value="04" note="Across your catalog" icon={Truck} />
        <Metric title="Open purchase orders" value="03" note="Awaiting delivery" icon={ClipboardList} />
        <Metric title="Outstanding balance" value="₦527,000" note="Across 2 suppliers" icon={BarChart3} />
        <Metric title="Products supplied" value="46" note="From active partners" icon={Package} />
      </div>
      <div className="simple-grid">
        {suppliers.map((supplier) => (
          <article className="supplier-card" key={supplier.name}>
            <div className="supplier-top">
              <div className="supplier-avatar">{supplier.initials}</div>
              <div>
                <h3>{supplier.name}</h3>
                <p>{supplier.contact}</p>
              </div>
              <button
                className="close-button"
                style={{ marginLeft: 'auto' }}
                aria-label={`More options for ${supplier.name}`}
              >
                <Ellipsis />
              </button>
            </div>
            <div style={{ fontSize: 10, color: '#849087', marginTop: 13 }}>{supplier.email}</div>
            <div className="supplier-stats">
              <div>
                Products<strong>{supplier.products}</strong>
              </div>
              <div>
                Outstanding<strong>{formatNaira(supplier.balance)}</strong>
              </div>
              <Status value={supplier.status} />
            </div>
          </article>
        ))}
      </div>
    </>
  )
}
