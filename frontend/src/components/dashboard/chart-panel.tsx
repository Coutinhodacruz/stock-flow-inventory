import { ArrowUpRight, ChevronDown } from 'lucide-react'

const data = [
  { day: 'May 20', a: 42, b: 24 },
  { day: 'May 23', a: 58, b: 37 },
  { day: 'May 26', a: 50, b: 31 },
  { day: 'May 29', a: 73, b: 51 },
  { day: 'Jun 01', a: 62, b: 42 },
  { day: 'Jun 04', a: 82, b: 57 },
  { day: 'Jun 07', a: 69, b: 48 },
  { day: 'Jun 10', a: 88, b: 62 },
  { day: 'Jun 13', a: 77, b: 54 },
  { day: 'Jun 16', a: 95, b: 68 },
  { day: 'Jun 19', a: 84, b: 59 },
  { day: 'Jun 22', a: 100, b: 72 },
]

export function ChartPanel() {
  return (
    <section className="panel">
      <div className="panel-head">
        <div>
          <h2 className="panel-title">Revenue overview</h2>
          <div className="panel-caption">Sales performance over the last 30 days</div>
        </div>
        <button className="filter-button">
          Last 30 days <ChevronDown />
        </button>
      </div>
      <div className="chart-wrap">
        <div className="chart-summary">
          <span className="chart-number">₦2,846,500</span>
          <span className="chart-change">
            <ArrowUpRight size={12} style={{ verticalAlign: 'middle' }} /> 12.8%
          </span>
        </div>
        <div className="chart-area">
          {data.map((item) => (
            <div className="chart-bar-group" key={item.day}>
              <div className="chart-bar" style={{ height: `${item.b}%` }} />
              <div className="chart-bar primary" style={{ height: `${item.a}%` }} />
              <span className="chart-x-label">{item.day}</span>
            </div>
          ))}
        </div>
        <div className="legend">
          <span>
            <i />
            This month
          </span>
          <span>
            <i className="light" />
            Last month
          </span>
        </div>
      </div>
    </section>
  )
}
