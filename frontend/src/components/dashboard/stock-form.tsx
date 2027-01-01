'use client'

import { useState } from 'react'
import { Field, Modal } from '@/components/shared/modal-drawer'
import type { Product } from '@/lib/demo-data'

export function StockForm({
  product,
  products,
  onClose,
  onSave,
}: {
  product?: Product
  products: Product[]
  onClose: () => void
  onSave: (product: Product, type: string, quantity: number) => void
}) {
  const [selected, setSelected] = useState(product?.id ?? products[0]?.id ?? '')
  const [movement, setMovement] = useState('Stock in')
  const current = products.find((item) => item.id === selected) ?? products[0]

  return (
    <Modal title="Record stock movement" subtitle="Create an auditable inventory adjustment." onClose={onClose}>
      <form
        onSubmit={(event) => {
          event.preventDefault()
          const form = new FormData(event.currentTarget)
          onSave(current, movement, Number(form.get('quantity')))
        }}
      >
        <div className="form-grid">
          <label className="form-field full">
            <span className="form-label">Product</span>
            <select className="form-input" value={selected} onChange={(event) => setSelected(event.target.value)}>
              {products.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name} · {item.sku}
                </option>
              ))}
            </select>
          </label>
          <label className="form-field">
            <span className="form-label">Movement type</span>
            <select className="form-input" value={movement} onChange={(event) => setMovement(event.target.value)}>
              <option>Stock in</option>
              <option>Stock out</option>
              <option>Adjustment</option>
            </select>
          </label>
          <Field label="Quantity" type="number" defaultValue="1" name="quantity" />
          <Field label="Reference" placeholder="e.g. Manual count" name="reference" />
          <label className="form-field">
            <span className="form-label">Current balance</span>
            <input className="form-input" readOnly value={`${current?.stock ?? 0} units`} />
          </label>
        </div>
        <div className="form-actions">
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button className="btn btn-primary">Record movement</button>
        </div>
      </form>
    </Modal>
  )
}
