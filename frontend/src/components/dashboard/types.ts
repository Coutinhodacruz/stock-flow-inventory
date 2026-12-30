import type { Check } from 'lucide-react'

export type Section =
  | 'Overview'
  | 'Products'
  | 'Stock ledger'
  | 'Sales orders'
  | 'Purchase orders'
  | 'Suppliers'
  | 'Reports'
  | 'Activity'
  | 'Team & roles'
  | 'Settings'
  | 'AI Co-Pilot'

export type ActivityItem = {
  title: string
  detail: string
  time: string
  icon: typeof Check
}
