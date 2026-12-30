'use client'

import { ProductsPage } from '@/components/dashboard/products-page'
import { useStockFlow } from '@/components/providers/stockflow-provider'

export default function ProductsRoute() {
  const { products, setModal, setAdjustProduct, openImport, exportCsv } = useStockFlow()

  return (
    <ProductsPage
      products={products}
      onAdd={() => setModal('product')}
      onAdjust={(product) => {
        setAdjustProduct(product)
        setModal('stock')
      }}
      onImport={openImport}
      onExport={exportCsv}
    />
  )
}
