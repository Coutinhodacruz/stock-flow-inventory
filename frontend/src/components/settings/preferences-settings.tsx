import { SaveButton } from '@/components/settings/setting-controls'

export function PreferencesSettings() {
  return (
    <>
      <div className="panel-title">Preferences</div>
      <p className="page-subtitle settings-description">Set the defaults your team sees across StockFlow.</p>
      <div className="settings-section">
        <div className="settings-control">
          <div>
            <h3>Time zone</h3>
            <p>Used for order timestamps and daily summaries.</p>
          </div>
          <select className="form-input settings-field" aria-label="Time zone" defaultValue="Africa/Lagos">
            <option value="Africa/Lagos">Africa/Lagos (WAT)</option>
            <option value="Europe/London">Europe/London (GMT)</option>
            <option value="America/New_York">America/New_York (ET)</option>
          </select>
        </div>
      </div>
      <div className="settings-section">
        <div className="settings-control">
          <div>
            <h3>Date format</h3>
            <p>Choose how dates appear in tables and exports.</p>
          </div>
          <select className="form-input settings-field" aria-label="Date format" defaultValue="DD MMM YYYY">
            <option>DD MMM YYYY</option>
            <option>MM/DD/YYYY</option>
            <option>YYYY-MM-DD</option>
          </select>
        </div>
      </div>
      <div className="settings-section">
        <div className="settings-control">
          <div>
            <h3>Inventory valuation</h3>
            <p>Method used to estimate the value of current stock.</p>
          </div>
          <select className="form-input settings-field" aria-label="Inventory valuation" defaultValue="Weighted average">
            <option>Weighted average</option>
            <option>FIFO</option>
          </select>
        </div>
      </div>
      <div className="settings-section">
        <div className="settings-control">
          <div>
            <h3>Default low-stock threshold</h3>
            <p>Suggested when you add a new product.</p>
          </div>
          <input
            className="form-input settings-field"
            aria-label="Default low-stock threshold"
            type="number"
            min="0"
            defaultValue="10"
          />
        </div>
      </div>
      <SaveButton />
    </>
  )
}
