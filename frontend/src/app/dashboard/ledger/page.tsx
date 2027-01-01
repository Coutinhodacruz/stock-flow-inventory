'use client'

import { LedgerPage } from '@/components/dashboard/ledger-page'
import { useStockFlow } from '@/components/providers/stockflow-provider'

export default function LedgerRoute() {
  const { entries, setAdjustProduct, setModal } = useStockFlow()

  return (
    <LedgerPage
      entries={entries}
      onAdjust={() => {
        setAdjustProduct(undefined)
        setModal('stock')
      }}
    />
  )
}
