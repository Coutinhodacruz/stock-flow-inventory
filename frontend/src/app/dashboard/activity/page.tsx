'use client'

import { ActivityPage } from '@/components/dashboard/activity-page'
import { useStockFlow } from '@/components/providers/stockflow-provider'

export default function ActivityRoute() {
  const { activities } = useStockFlow()
  return <ActivityPage activities={activities} />
}
