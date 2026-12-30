'use client'

import { useState } from 'react'
import { SaveButton } from '@/components/settings/setting-controls'

export function WorkspaceSettings() {
  const [currency, setCurrency] = useState('NGN — Nigerian Naira (₦)')

  return (
    <>
      <div className="panel-title">Workspace details</div>
      <p className="page-subtitle settings-description">Business identity and default workspace settings.</p>
      <div className="settings-section">
        <div className="settings-control">
          <div>
            <h3>Workspace name</h3>
            <p>Visible to everyone with access to this workspace.</p>
          </div>
          <input className="form-input settings-field" aria-label="Workspace name" defaultValue="Studio Ade" />
        </div>
      </div>
      <div className="settings-section">
        <div className="settings-control">
          <div>
            <h3>Workspace URL</h3>
            <p>Use this address to access your StockFlow workspace.</p>
          </div>
          <span className="mono">studio-ade.stockflow.app</span>
        </div>
      </div>
      <div className="settings-section">
        <div className="settings-control">
          <div>
            <h3>Default currency</h3>
            <p>Used for product prices, orders, and reports.</p>
          </div>
          <select
            className="form-input settings-field"
            aria-label="Default currency"
            value={currency}
            onChange={(event) => setCurrency(event.target.value)}
          >
            <option>NGN — Nigerian Naira (₦)</option>
            <option>USD — US Dollar ($)</option>
            <option>GBP — British Pound (£)</option>
          </select>
        </div>
      </div>
      <SaveButton />
    </>
  )
}
