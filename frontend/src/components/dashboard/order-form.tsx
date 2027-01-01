import { Field, Modal } from '@/components/shared/modal-drawer'
import type { Order } from '@/lib/demo-data'

export function OrderForm({
  type,
  onClose,
  onSave,
}: {
  type: 'Sales' | 'Purchase'
  onClose: () => void
  onSave: (order: Order) => void
}) {
  const isSales = type === 'Sales'

  return (
    <Modal
      title={`New ${type.toLowerCase()} order`}
      subtitle={isSales ? 'Create an order for a customer.' : 'Create a purchase order for a supplier.'}
      onClose={onClose}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault()
          const form = new FormData(event.currentTarget)
          onSave({
            id: `${isSales ? 'SO' : 'PO'}-2025-${String(Math.floor(85 + Math.random() * 14)).padStart(3, '0')}`,
            customer: String(form.get('party')),
            date: 'Just now',
            items: Number(form.get('items')),
            total: Number(form.get('total')),
            status: 'Draft',
            channel: isSales ? 'Direct' : 'Due Jun 25',
          })
        }}
      >
        <div className="form-grid">
          <Field
            label={isSales ? 'Customer name' : 'Supplier'}
            placeholder={isSales ? 'Customer or business' : 'Supplier name'}
            name="party"
          />
          <label className="form-field">
            <span className="form-label">Order date</span>
            <input className="form-input" type="date" defaultValue="2025-06-20" />
          </label>
          <Field label="Number of line items" type="number" defaultValue="1" name="items" />
          <Field label="Order total (NGN)" type="number" defaultValue="0" name="total" />
          <label className="form-field full">
            <span className="form-label">Notes</span>
            <input className="form-input" placeholder="Optional order notes" />
          </label>
        </div>
        <div className="form-actions">
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button className="btn btn-primary">Save as draft</button>
        </div>
      </form>
    </Modal>
  )
}
