import { notifySettings } from '@/components/settings/setting-controls'

export function BillingSettings() {
  return (
    <>
      <div className="panel-title">Plan &amp; billing</div>
      <p className="page-subtitle settings-description">Review your plan, usage, and billing details.</p>
      <section className="billing-current">
        <div>
          <span className="billing-eyebrow">CURRENT PLAN</span>
          <h3>Growth</h3>
          <p>For growing teams managing everyday inventory.</p>
        </div>
        <div className="billing-price">
          ₦6,000<span> / month</span>
        </div>
        <button className="btn" onClick={() => notifySettings('Plan management is shown as a demo preview.')}>
          Manage plan
        </button>
      </section>
      <div className="billing-usage">
        <div>
          <span>Orders this month</span>
          <strong>
            38 <small>of 100</small>
          </strong>
        </div>
        <div className="trial-bar">
          <span />
        </div>
        <p>Usage resets on the first day of each month.</p>
      </div>
      <div className="panel-title billing-history-title">Recent invoices</div>
      <div className="billing-invoice">
        <div>
          <strong>Growth plan · June 2025</strong>
          <span>Paid · Jun 1, 2025</span>
        </div>
        <strong>₦6,000</strong>
        <button className="panel-link" onClick={() => window.print()}>
          View invoice
        </button>
      </div>
      <div className="billing-invoice">
        <div>
          <strong>Growth plan · May 2025</strong>
          <span>Paid · May 1, 2025</span>
        </div>
        <strong>₦6,000</strong>
        <button className="panel-link" onClick={() => window.print()}>
          View invoice
        </button>
      </div>
    </>
  )
}
