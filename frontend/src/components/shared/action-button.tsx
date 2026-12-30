import type { ReactNode } from 'react'
import type { Plus } from 'lucide-react'

type ActionButtonProps = {
  children: ReactNode
  primary?: boolean
  onClick?: () => void
  icon?: typeof Plus
  quiet?: boolean
}

export function ActionButton({ children, primary = false, onClick, icon: Icon, quiet = false }: ActionButtonProps) {
  return (
    <button
      className={`btn${primary ? ' btn-primary' : ''}${quiet ? ' btn-quiet' : ''}`}
      onClick={onClick}
    >
      {Icon && <Icon />} {children}
    </button>
  )
}
