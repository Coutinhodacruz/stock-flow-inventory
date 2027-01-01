'use client'

import { ArrowRight, BarChart3, Boxes, ClipboardCheck, PackageCheck, ShoppingCart, Truck } from 'lucide-react'

type StockFlowLandingSectionsProps = {
  onGetStarted: () => void
}

const capabilities = [
  {
    icon: Boxes,
    title: 'Products and stock',
    description: 'Keep your catalog, on-hand quantities, and reorder points together.',
  },
  {
    icon: ShoppingCart,
    title: 'Purchasing and suppliers',
    description: 'See what is on order and keep incoming stock connected to suppliers.',
  },
  {
    icon: BarChart3,
    title: 'Sales and performance',
    description: 'Follow customer orders and understand how sales affect inventory.',
  },
]

const workflow = [
  {
    icon: PackageCheck,
    title: 'Know what you have',
    description: 'See available stock and spot products that need a closer look.',
  },
  {
    icon: ClipboardCheck,
    title: 'Plan what comes next',
    description: 'Use reorder points and supplier details to prepare your next purchase.',
  },
  {
    icon: Truck,
    title: 'Keep orders moving',
    description: 'Track sales and incoming purchases without losing sight of stock.',
  },
]

const outcomes = [
  'Catch low stock before it becomes a missed sale',
  'Keep products, purchases, and sales in context',
  'Give your team a shared view of daily inventory work',
]

export default function StockFlowLandingSections({ onGetStarted }: StockFlowLandingSectionsProps) {
  return (
    <div className="landing-sections">
      <section className="landing-section" aria-labelledby="landing-capabilities-title">
        <div className="landing-section-heading">
          <span className="landing-section-kicker">ONE CONNECTED WORKSPACE</span>
          <h2 id="landing-capabilities-title">Everything your stock touches, connected.</h2>
          <p>Bring the moving parts of inventory together, from the product shelf to the supplier order.</p>
        </div>
        <div className="landing-capabilities">
          {capabilities.map(({ icon: Icon, title, description }) => (
            <article className="landing-capability" key={title}>
              <span className="landing-section-icon"><Icon size={19} /></span>
              <h3>{title}</h3>
              <p>{description}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="landing-section landing-workflow-section" aria-labelledby="landing-workflow-title">
        <div className="landing-section-heading">
          <span className="landing-section-kicker">A CLEARER DAILY RHYTHM</span>
          <h2 id="landing-workflow-title">From a stock check to the next good decision.</h2>
          <p>StockFlow helps make everyday inventory work easier to follow, step by step.</p>
        </div>
        <div className="landing-workflow">
          {workflow.map(({ icon: Icon, title, description }, index) => (
            <article className="landing-workflow-step" key={title}>
              <div className="landing-step-top"><span className="landing-step-number">{String(index + 1).padStart(2, '0')}</span><Icon size={18} /></div>
              <h3>{title}</h3>
              <p>{description}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="landing-section landing-outcomes" aria-labelledby="landing-outcomes-title">
        <div className="landing-outcomes-copy">
          <span className="landing-section-kicker">LESS GUESSWORK, MORE CLARITY</span>
          <h2 id="landing-outcomes-title">A steadier view of the work behind every order.</h2>
          <p>When stock, purchasing, and sales live in one place, it is easier to see what needs attention and keep the day moving.</p>
        </div>
        <ul className="landing-outcomes-list">
          {outcomes.map((outcome) => <li key={outcome}><span><PackageCheck size={16} /></span>{outcome}</li>)}
        </ul>
      </section>

      <section className="landing-close" aria-labelledby="landing-close-title">
        <div>
          <span className="landing-section-kicker">GET STARTED TODAY</span>
          <h2 id="landing-close-title">See your inventory with a little more clarity.</h2>
          <p>Set up your workspace in minutes and bring products, orders, and suppliers into one place.</p>
        </div>
        <button className="onboarding-primary" onClick={onGetStarted}>Get started free <ArrowRight size={16} /></button>
      </section>
    </div>
  )
}
