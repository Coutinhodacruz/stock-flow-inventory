'use client'

import { useState } from 'react'
import { Database, Globe } from 'lucide-react'
import { notifySettings, SaveButton } from '@/components/settings/setting-controls'

export function PrivacySettings() {
  const [retention, setRetention] = useState('12 months')

  return (
    <>
      <div className="panel-title">Data &amp; privacy</div>
      <p className="page-subtitle settings-description">Manage data exports and workspace privacy controls.</p>
      <div className="settings-section">
        <div className="settings-control">
          <div>
            <h3>Export workspace data</h3>
            <p>Download a copy of products, orders, and stock history.</p>
          </div>
          <button
            className="btn"
            onClick={() => notifySettings('Your demo workspace export is being prepared.')}
          >
            Request export
          </button>
        </div>
      </div>
      <div className="settings-section">
        <div className="settings-control">
          <div>
            <h3>Activity retention</h3>
            <p>How long to keep workspace activity visible.</p>
          </div>
          <select
            className="form-input settings-field"
            aria-label="Activity retention"
            value={retention}
            onChange={(event) => setRetention(event.target.value)}
          >
            <option>3 months</option>
            <option>6 months</option>
            <option>12 months</option>
            <option>24 months</option>
          </select>
        </div>
      </div>
      <div className="settings-section">
        <div className="settings-control">
          <div>
            <h3>Workspace access</h3>
            <p>Only invited members can access this workspace.</p>
          </div>
          <span className="privacy-status">
            <Database size={14} /> Private workspace
          </span>
        </div>
      </div>
      <div className="privacy-note">
        <Globe size={15} />
        <span>
          Workspace data is visible only to members with the right role. This prototype uses sample data and does not
          store real customer information.
        </span>
      </div>
      <SaveButton />
    </>
  )
}
