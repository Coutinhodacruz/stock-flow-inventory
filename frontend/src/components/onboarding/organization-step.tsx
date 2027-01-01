import type { FormEvent } from 'react'
import { ArrowRight, Boxes, Check } from 'lucide-react'

type OrganizationStepProps = {
  organizationName: string
  industry: string
  userLabel: string
  onOrganizationNameChange: (value: string) => void
  onIndustryChange: (value: string) => void
  onSubmit: (event: FormEvent<HTMLFormElement>) => void
}

export function OrganizationStep({
  organizationName,
  industry,
  userLabel,
  onOrganizationNameChange,
  onIndustryChange,
  onSubmit,
}: OrganizationStepProps) {
  return (
    <section className="flow-card-wrap organization-wrap">
      <div className="flow-progress" aria-label="Step 2 of 2">
        <span className="complete" />
        <span className="complete" />
      </div>
      <div className="flow-card">
        <div className="flow-card-heading">
          <span className="flow-icon">
            <Boxes size={19} />
          </span>
          <span className="step-label">STEP 2 OF 2</span>
          <h1>Set up your workspace</h1>
          <p>Add your business name and industry to tailor your catalog, orders, and reports.</p>
        </div>
        <form className="onboarding-form" onSubmit={onSubmit}>
          <label>
            Business or team name
            <input
              autoFocus
              required
              value={organizationName}
              onChange={(event) => onOrganizationNameChange(event.target.value)}
              placeholder="e.g. Northstar Goods"
            />
          </label>
          <label>
            What kind of business is it?
            <select value={industry} onChange={(event) => onIndustryChange(event.target.value)}>
              <option>Retail &amp; ecommerce</option>
              <option>Wholesale &amp; distribution</option>
              <option>Fashion &amp; apparel</option>
              <option>Food &amp; beverage</option>
              <option>Other</option>
            </select>
          </label>
          <div className="setup-summary">
            <div className="setup-check">
              <Check size={15} />
            </div>
            <span>
              <strong>Workspace ready to configure</strong>
              <small>Your catalog, stock ledger, and order workflows will be initialized.</small>
            </span>
          </div>
          <button className="onboarding-primary form-submit" type="submit">
            Launch workspace <ArrowRight size={16} />
          </button>
        </form>
      </div>
      <p className="flow-footnote">
        Setting up as <strong>{userLabel}</strong>
      </p>
    </section>
  )
}
