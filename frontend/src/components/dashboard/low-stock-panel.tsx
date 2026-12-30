import type { Product } from '@/lib/demo-data'

export function LowStockPanel({ products, onNavigate }: { products: Product[]; onNavigate: () => void }) {
  const lows = products.filter((product) => product.stock <= product.threshold).slice(0, 4)

  return (
    <section className="panel">
      <div className="panel-head">
        <div>
          <h2 className="panel-title">Needs attention</h2>
          <div className="panel-caption">Products at or below threshold</div>
        </div>
        <button className="panel-link" onClick={onNavigate}>
          View all
        </button>
      </div>
      <div className="stock-list">
        {lows.length ? (
          lows.map((product) => (
            <div className="stock-row" key={product.id}>
              <div className="stock-thumb">{product.category.slice(0, 2).toUpperCase()}</div>
              <div className="stock-info">
                <span className="stock-product">{product.name}</span>
                <span className="stock-sku">{product.sku}</span>
              </div>
              <div className="stock-qty">
                {product.stock}
                <span className="stock-threshold">Min {product.threshold}</span>
              </div>
            </div>
          ))
        ) : (
          <div className="empty-state">Everything is stocked up.</div>
        )}
      </div>
    </section>
  )
}
