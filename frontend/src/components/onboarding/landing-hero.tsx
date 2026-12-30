import { ArrowRight, BarChart3, Boxes, CircleCheck, Package, ShieldCheck, Truck } from 'lucide-react'
import StockFlowLandingSections from '@/components/stockflow-landing-section'

export function LandingHero({
  onExploreDemo,
  onSignIn,
}: {
  onExploreDemo: () => void
  onSignIn: () => void
}) {
  return (
    <>
      <section className="landing-content">
        <div className="landing-copy">
          <span className="eyebrow">
            <span className="eyebrow-dot" /> FOR INDEPENDENT RETAILERS AND GROWING TEAMS
          </span>
          <h1>
            Know what&apos;s in stock.
            <br />
            <span>Know what&apos;s next.</span>
          </h1>
          <p className="landing-description">
            StockFlow brings products, purchasing, and sales into one clear view—helping businesses catch stock issues
            early and make confident next moves.
          </p>
          <div className="landing-actions">
            <button className="onboarding-primary" onClick={onExploreDemo}>
              Explore the demo <ArrowRight size={16} />
            </button>
            <button className="onboarding-secondary" onClick={onSignIn}>
              Sign in to the demo
            </button>
          </div>
          <div className="landing-proof">
            <div className="proof-icon">
              <ShieldCheck size={17} />
            </div>
            <span>
              <strong>Made for real-world stock days</strong>
              <small>Products, purchase orders, and sales in one place.</small>
            </span>
          </div>
        </div>
        <div className="landing-visual" aria-label="Preview of the StockFlow inventory dashboard">
          <div className="visual-topline">
            <div>
              <span className="visual-kicker">SAMPLE WORKSPACE</span>
              <strong>Inventory at a glance</strong>
            </div>
            <span className="live-pill">
              <i /> DEMO PREVIEW
            </span>
          </div>
          <div className="visual-metrics">
            <div>
              <span>Stock value</span>
              <strong>₦8.49m</strong>
              <small>
                <b>↑ 8.2%</b> this month
              </small>
            </div>
            <div>
              <span>Products</span>
              <strong>186</strong>
              <small>Across 4 categories</small>
            </div>
          </div>
          <div className="visual-chart-head">
            <div>
              <strong>Sales performance</strong>
              <span>Revenue over the last 30 days</span>
            </div>
            <BarChart3 size={19} />
          </div>
          <div className="visual-bars" aria-hidden="true">
            {[35, 48, 42, 62, 54, 74, 60, 82, 70, 91, 78, 100].map((height, index) => (
              <i key={index} style={{ height: `${height}%` }} />
            ))}
          </div>
          <div className="visual-stock">
            <div className="visual-stock-icon">
              <Package size={17} />
            </div>
            <div>
              <strong>Stock that needs a look</strong>
              <span>4 products are below their reorder point</span>
            </div>
            <span className="visual-stock-count">4</span>
          </div>
          <div className="visual-footer">
            <span>
              <Boxes size={14} /> Products
            </span>
            <span>
              <Truck size={14} /> Suppliers
            </span>
            <span>
              <CircleCheck size={14} /> Orders
            </span>
          </div>
        </div>
        <div className="landing-bottom">
          <span>Everything connected, from first count to final order.</span>
          <div>
            <span>PRODUCTS</span>
            <span>ORDERS</span>
            <span>SUPPLIERS</span>
            <span>REPORTS</span>
          </div>
        </div>
      </section>
      <StockFlowLandingSections onExploreDemo={onExploreDemo} />
    </>
  )
}
