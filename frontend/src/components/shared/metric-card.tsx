import type { Package } from 'lucide-react'

type MetricProps = {
  title: string
  value: string
  note: string
  trend?: string
  icon: typeof Package
}

export function Metric({ title, value, note, trend, icon: Icon }: MetricProps) {
  return (
    <div className="metric-card">
      <div className="metric-label">
        {title}
        <Icon />
      </div>
      <div className="metric-value">{value}</div>
      <div className="metric-foot">
        {trend && <span className="metric-up">{trend}</span>}
        {note}
      </div>
    </div>
  )
}
