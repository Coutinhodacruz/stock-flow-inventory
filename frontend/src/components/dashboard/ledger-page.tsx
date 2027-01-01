'use client'

import { useState } from 'react'
import { Activity, ArrowDownRight, ArrowUpRight, Boxes, ChevronDown, ChevronRight, Download, Filter, Plus, Search } from 'lucide-react'
import { ActionButton } from '@/components/shared/action-button'
import { DataTable } from '@/components/shared/data-table'
import { Metric } from '@/components/shared/metric-card'
import { PageHeading } from '@/components/shared/page-heading'
import { Status } from '@/components/shared/status-pill'
import type { ledger as initialLedger } from '@/lib/demo-data'

export function LedgerPage({
  entries,
  onAdjust,
}: {
  entries: typeof initialLedger
  onAdjust: () => void
}) {
  const [query, setQuery] = useState('')
  const filtered = entries.filter((entry) =>
    `${entry.product} ${entry.sku} ${entry.id} ${entry.reference}`.toLowerCase().includes(query.toLowerCase()),
  )

  return (
    <>
      <PageHeading title="Stock ledger" subtitle="Trace every receipt, sale, and adjustment with a clear audit trail.">
        <ActionButton icon={Download} onClick={() => window.print()}>
          Export ledger
        </ActionButton>
        <ActionButton primary icon={Plus} onClick={onAdjust}>
          Record movement
        </ActionButton>
      </PageHeading>
      <div className="metrics-grid">
        <Metric title="Movements today" value="18" note="Across 9 products" icon={Activity} />
        <Metric title="Stock received" value="+124" note="Units this week" icon={ArrowDownRight} />
        <Metric title="Stock dispatched" value="−86" note="Units this week" icon={ArrowUpRight} />
        <Metric title="Adjustments" value="3" note="This month" icon={Boxes} />
      </div>
      <section className="panel table-panel">
        <div className="table-toolbar">
          <div className="table-toolbar-left">
            <label className="table-search">
              <Search />
              <input
                placeholder="Search ledger..."
                aria-label="Search stock ledger"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </label>
            <button className="filter-button">
              <Filter /> Movement type
            </button>
          </div>
          <div className="table-toolbar-right">
            <button className="filter-button">
              Last 30 days <ChevronDown />
            </button>
          </div>
        </div>
        <DataTable headers={['MOVEMENT', 'PRODUCT', 'TYPE', 'CHANGE', 'BALANCE AFTER', 'REFERENCE', 'PERFORMED BY', 'DATE']}>
          {filtered.map((entry) => (
            <tr key={entry.id}>
              <td className="mono">{entry.id}</td>
              <td>
                <span className="product-name">{entry.product}</span>
                <span className="product-variant">{entry.sku}</span>
              </td>
              <td>
                <Status value={entry.type} />
              </td>
              <td style={{ color: entry.change.startsWith('+') ? '#668b3c' : '#74513b', fontWeight: 650 }}>
                {entry.change}
              </td>
              <td>{entry.balance} units</td>
              <td className="mono">{entry.reference}</td>
              <td>{entry.by}</td>
              <td>{entry.time}</td>
            </tr>
          ))}
        </DataTable>
        <div className="table-footer">
          <span>Showing {filtered.length} recent ledger entries · Ledger entries cannot be edited or deleted</span>
          <div className="pagination">
            <button className="page-num current">1</button>
            <button className="page-num">
              <ChevronRight />
            </button>
          </div>
        </div>
      </section>
    </>
  )
}
