export function notifySettings(message: string) {
  window.dispatchEvent(new CustomEvent('stockflow-toast', { detail: message }))
}

export function SettingSwitch({
  label,
  description,
  checked,
  onChange,
}: {
  label: string
  description: string
  checked: boolean
  onChange: () => void
}) {
  return (
    <div className="settings-section">
      <div className="settings-control">
        <div>
          <h3>{label}</h3>
          <p>{description}</p>
        </div>
        <button
          type="button"
          role="switch"
          aria-label={label}
          aria-checked={checked}
          className={`toggle${checked ? ' on' : ''}`}
          onClick={onChange}
        >
          <span />
        </button>
      </div>
    </div>
  )
}

export function SaveButton({ label = 'Save changes' }: { label?: string }) {
  return (
    <div className="settings-save">
      <button
        className="btn btn-primary"
        onClick={() => notifySettings('Settings saved in this demo workspace.')}
      >
        {label}
      </button>
    </div>
  )
}
