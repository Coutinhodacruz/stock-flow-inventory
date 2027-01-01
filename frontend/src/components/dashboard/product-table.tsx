import { Ellipsis } from 'lucide-react'
import { DataTable } from '@/components/shared/data-table'
import { Status } from '@/components/shared/status-pill'
import { formatNaira, type Product } from '@/lib/demo-data'

export function ProductTable({ products, onAdjust }: { products: Product[]; onAdjust: (product: Product) => void }) {
  return (
    <DataTable headers={['PRODUCT', 'SKU', 'CATEGORY', 'STOCK ON HAND', 'COST PRICE', 'SELLING PRICE', 'STATUS', '']}>
      {products.map((product) => (
        <tr key={product.id}>
          <td>
            <div className="product-cell">
              <div className="product-thumb">{product.category.slice(0, 2).toUpperCase()}</div>
              <div>
                <span className="product-name">{product.name}</span>
                <span className="product-variant">{product.variant}</span>
              </div>
            </div>
          </td>
          <td className="mono">{product.sku}</td>
          <td>{product.category}</td>
          <td>
            <span className="qty-cell">{product.stock}</span>
            <span style={{ color: '#99a29a' }}> / {product.threshold} min</span>
          </td>
          <td>{formatNaira(product.cost)}</td>
          <td>{formatNaira(product.price)}</td>
          <td>
            <Status value={product.status} />
          </td>
          <td>
            <button
              className="close-button"
              aria-label={`Adjust stock for ${product.name}`}
              onClick={() => onAdjust(product)}
            >
              <Ellipsis />
            </button>
          </td>
        </tr>
      ))}
    </DataTable>
  )
}
