'use client'

import { useState } from 'react'
import { Bell, Building2, CreditCard, LockKeyhole, SlidersHorizontal } from 'lucide-react'
import { BillingSettings } from '@/components/settings/billing-settings'
import { NotificationsSettings } from '@/components/settings/notifications-settings'
import { PreferencesSettings } from '@/components/settings/preferences-settings'
import { PrivacySettings } from '@/components/settings/privacy-settings'
import { WorkspaceSettings } from '@/components/settings/workspace-settings'

const sections = [
  { label: 'Workspace', icon: Building2 },
  { label: 'Preferences', icon: SlidersHorizontal },
  { label: 'Notifications', icon: Bell },
  { label: 'Plan & billing', icon: CreditCard },
  { label: 'Data & privacy', icon: LockKeyhole },
] as const

type Section = (typeof sections)[number]['label']

export default function StockFlowSettings() {
  const [activeSection, setActiveSection] = useState<Section>('Workspace')
  const content = {
    Workspace: <WorkspaceSettings />,
    Preferences: <PreferencesSettings />,
    Notifications: <NotificationsSettings />,
    'Plan & billing': <BillingSettings />,
    'Data & privacy': <PrivacySettings />,
  }[activeSection]

  return (
    <>
      <div className="page-heading">
        <div>
          <h1 className="page-title">Settings</h1>
          <p className="page-subtitle">Configure workspace details, preferences, and notifications.</p>
        </div>
      </div>
      <div className="settings-layout">
        <nav className="settings-nav" aria-label="Settings sections">
          {sections.map(({ label, icon: Icon }) => (
            <button
              type="button"
              key={label}
              className={`nav-item${activeSection === label ? ' active' : ''}`}
              aria-current={activeSection === label ? 'page' : undefined}
              onClick={() => setActiveSection(label)}
            >
              <Icon />
              {label}
            </button>
          ))}
        </nav>
        <section className="panel settings-content" aria-live="polite">
          {content}
        </section>
      </div>
    </>
  )
}
