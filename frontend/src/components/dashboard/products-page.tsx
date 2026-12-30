'use client'

import { useState } from 'react'
import { AlertTriangle, Boxes, Check, ChevronLeft, ChevronRight, Download, Ellipsis, Filter, Package, Plus, Search, Upload } from 'lucide-react'
import { ActionButton } from '@/components/shared/action-button'
import { Metric } from '@/components/shared/metric-card'
import { PageHeading } from '@/components/shared/page-heading'
import { ProductTable } from '@/components/dashboard/product-table'
import type { Product } from '@/lib/demo-data'

export function ProductsPage({
  products,
  onAdd,
  onAdjust,
  onImport,
  onExport,
}: {
  products: Product[]
  onAdd: () => void
  onAdjust: (product: Product) => void
  onImport: () => void
  onExport: () => void
}) {
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('All products')
  const filtered = products.filter(
    (product) =>
      `${product.name} ${product.sku} ${product.category}`.toLowerCase().includes(search.toLowerCase()) &&
      (filter === 'All products' || filter === product.status),
  )

  return (
    <>
      <PageHeading title="Products" subtitle={`${products.length} products · Catalog and stock levels for this business`}>
        <ActionButton icon={Upload} onClick={onImport}>
          Import CSV
        </ActionButton>
        <ActionButton icon={Download} onClick={onExport}>
          Export
        </ActionButton>
        <ActionButton primary icon={Plus} onClick={onAdd}>
          Add product
        </ActionButton>
      </PageHeading>
      <div className="metrics-grid">
        <Metric
          title="Active products"
          value={String(products.length).padStart(2, '0')}
          note="Across 4 categories"
          icon={Package}
        />
        <Metric
          title="In stock"
          value={String(products.filter((p) => p.stock > p.threshold).length).padStart(2, '0')}
          note="Above reorder point"
          icon={Check}
        />
        <Metric
          title="Low stock"
          value={String(products.filter((p) => p.stock > 0 && p.stock <= p.threshold).length).padStart(2, '0')}
          note="Reorder recommended"
          icon={AlertTriangle}
        />
        <Metric
          title="Out of stock"
          value={String(products.filter((p) => !p.stock).length).padStart(2, '0')}
          note="Needs replenishment"
          icon={Boxes}
        />
      </div>
      <section className="panel table-panel">
        <div className="table-toolbar">
          <div className="table-toolbar-left">
            <label className="table-search">
              <Search />
              <input
                aria-label="Search products"
                placeholder="Search products..."
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </label>
            <select
              className="filter-button"
              value={filter}
              onChange={(event) => setFilter(event.target.value)}
              aria-label="Filter products"
            >
              <option>All products</option>
              <option>In stock</option>
              <option>Low stock</option>
              <option>Out of stock</option>
            </select>
          </div>
          <div className="table-toolbar-right">
            <button className="filter-button">
              <Filter /> More filters
            </button>
            <button className="filter-button">
              <Ellipsis />
            </button>
          </div>
        </div>
        <ProductTable products={filtered} onAdjust={onAdjust} />
        <div className="table-footer">
          <span>
            Showing {filtered.length} of {products.length} products
          </span>
          <div className="pagination">
            <button className="page-num">
              <ChevronLeft />
            </button>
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
