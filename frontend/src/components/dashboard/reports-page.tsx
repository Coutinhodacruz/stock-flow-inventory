'use client'

import { Activity, ArrowUpRight, BarChart3, Boxes, Download } from 'lucide-react'
import { ActionButton } from '@/components/shared/action-button'
import { Metric } from '@/components/shared/metric-card'
import { PageHeading } from '@/components/shared/page-heading'
import { ChartPanel } from '@/components/dashboard/chart-panel'

const topSelling = [
  { name: 'Linen wrap dress', value: '₦714,000', units: 17 },
  { name: 'Everyday tote bag', value: '₦512,500', units: 41 },
  { name: 'Weekend duffel', value: '₦390,000', units: 10 },
  { name: 'Ceramic pour-over set', value: '₦277,500', units: 15 },
]

const categoryBreakdown = [
  ['Apparel', '₦3,420,000', '40%'],
  ['Bags', '₦2,160,000', '25%'],
  ['Homeware', '₦1,870,000', '22%'],
  ['Accessories', '₦1,042,500', '13%'],
]

export function ReportsPage() {
  return (
    <>
      <PageHeading title="Reports" subtitle="Understand inventory health and business performance at a glance.">
        <ActionButton icon={Download} onClick={() => window.print()}>
          Download report
        </ActionButton>
      </PageHeading>
      <div className="metrics-grid">
        <Metric title="Gross sales" value="₦2,846,500" note="June 1 – June 20" trend="↑ 12.8%" icon={ArrowUpRight} />
        <Metric title="Gross margin" value="54.2%" note="Weighted average" trend="↑ 2.1%" icon={BarChart3} />
        <Metric title="Inventory turnover" value="3.8×" note="Last 30 days" icon={Activity} />
        <Metric title="Sell-through rate" value="68.4%" note="Last 30 days" icon={Boxes} />
      </div>
      <div className="dashboard-grid">
        <ChartPanel />
        <section className="panel">
          <div className="panel-head">
            <div>
              <h2 className="panel-title">Top selling products</h2>
              <div className="panel-caption">By revenue this month</div>
            </div>
          </div>
          <div className="stock-list">
            {topSelling.map((item, index) => (
              <div className="stock-row" key={item.name}>
                <div className="stock-thumb">0{index + 1}</div>
                <div className="stock-info">
                  <span className="stock-product">{item.name}</span>
                  <span className="stock-sku">{item.units} units sold</span>
                </div>
                <div className="stock-qty">{item.value}</div>
              </div>
            ))}
          </div>
        </section>
      </div>
      <section className="panel section-spacer">
        <div className="panel-head">
          <div>
            <h2 className="panel-title">Inventory by category</h2>
            <div className="panel-caption">Current stock value breakdown</div>
          </div>
        </div>
        <div className="stock-list">
          {categoryBreakdown.map(([name, value, pct]) => (
            <div className="stock-row" key={name}>
              <div className="stock-info">
                <span className="stock-product">{name}</span>
              </div>
              <div style={{ flex: 2, height: 6, borderRadius: 6, background: '#edf1ec' }}>
                <span style={{ display: 'block', height: '100%', width: pct, borderRadius: 6, background: '#477258' }} />
              </div>
              <div className="stock-qty">{value}</div>
            </div>
          ))}
        </div>
      </section>
    </>
  )
}
