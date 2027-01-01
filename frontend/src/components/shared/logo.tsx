import { Boxes } from 'lucide-react'

export function Logo() {
  return (
    <div className="brand-row">
      <div className="brand-mark">
        <Boxes size={17} strokeWidth={2.2} />
      </div>
      <span className="brand-name">stockflow</span>
    </div>
  )
}
