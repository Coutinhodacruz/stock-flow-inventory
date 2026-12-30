import { Field, Modal } from '@/components/shared/modal-drawer'
import type { Product } from '@/lib/demo-data'

export function ProductForm({ onClose, onSave }: { onClose: () => void; onSave: (product: Product) => void }) {
  return (
    <Modal title="Add a product" subtitle="Add a product and its starting variant to your catalog." onClose={onClose}>
      <form
        onSubmit={(event) => {
          event.preventDefault()
          const form = new FormData(event.currentTarget)
          onSave({
            id: `PRD-${Math.floor(1050 + Math.random() * 100)}`,
            name: String(form.get('name')),
            sku: String(form.get('sku')),
            category: String(form.get('category')),
            variant: String(form.get('variant')),
            stock: Number(form.get('stock')),
            threshold: Number(form.get('threshold')),
            cost: Number(form.get('cost')),
            price: Number(form.get('price')),
            supplier: 'New supplier',
            status:
              Number(form.get('stock')) === 0
                ? 'Out of stock'
                : Number(form.get('stock')) <= Number(form.get('threshold'))
                  ? 'Low stock'
                  : 'In stock',
          })
        }}
      >
        <div className="form-grid">
          <label className="form-field full">
            <span className="form-label">Product name</span>
            <input name="name" className="form-input" placeholder="e.g. Linen wrap dress" required />
          </label>
          <Field label="SKU" placeholder="e.g. APP-LIN-042" name="sku" />
          <label className="form-field">
            <span className="form-label">Category</span>
            <select className="form-input" name="category">
              <option>Apparel</option>
              <option>Bags</option>
              <option>Homeware</option>
              <option>Accessories</option>
            </select>
          </label>
          <Field label="Variant" placeholder="Color / Size" name="variant" />
          <Field label="Initial stock" type="number" defaultValue="0" name="stock" />
          <Field label="Low stock threshold" type="number" defaultValue="10" name="threshold" />
          <Field label="Cost price (NGN)" type="number" defaultValue="0" name="cost" />
          <Field label="Selling price (NGN)" type="number" defaultValue="0" name="price" />
        </div>
        <div className="form-actions">
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button className="btn btn-primary">Add to catalog</button>
        </div>
      </form>
    </Modal>
  )
}
