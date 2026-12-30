import type { ReactNode } from 'react'
import { X } from 'lucide-react'

type ModalProps = {
  title: string
  subtitle: string
  onClose: () => void
  children: ReactNode
}

export function Modal({ title, subtitle, onClose, children }: ModalProps) {
  return (
    <div
      className="drawer-overlay"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <aside className="drawer" role="dialog" aria-modal="true" aria-label={title}>
        <div className="drawer-head">
          <div>
            <h2 className="drawer-title">{title}</h2>
            <p className="drawer-subtitle">{subtitle}</p>
          </div>
          <button className="close-button" onClick={onClose} aria-label="Close">
            <X />
          </button>
        </div>
        {children}
      </aside>
    </div>
  )
}

type FieldProps = {
  label: string
  placeholder?: string
  type?: string
  defaultValue?: string
  name?: string
}

export function Field({ label, placeholder, type = 'text', defaultValue, name }: FieldProps) {
  return (
    <label className="form-field">
      <span className="form-label">{label}</span>
      <input
        className="form-input"
        name={name}
        placeholder={placeholder}
        type={type}
        defaultValue={defaultValue}
        required
      />
    </label>
  )
}
