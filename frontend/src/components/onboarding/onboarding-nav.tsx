import Link from 'next/link'
import { ArrowRight, Boxes, ChevronLeft } from 'lucide-react'

type OnboardingNavProps = {
  variant: 'landing' | 'auth' | 'organization'
}

export function OnboardingNav({ variant }: OnboardingNavProps) {
  return (
    <header className="onboarding-nav">
      <Link className="onboarding-logo" href="/" aria-label="StockFlow home">
        <span className="onboarding-logo-mark">
          <Boxes size={19} />
        </span>
        <span>stockflow</span>
      </Link>
      {variant === 'landing' ? (
        <div className="onboarding-nav-actions">
          <span className="nav-prompt">Returning to the demo?</span>
          <Link className="onboarding-link-button" href="/auth?mode=login">
            Sign in
          </Link>
          <Link className="onboarding-nav-cta" href="/auth?mode=signup">
            Explore the demo <ArrowRight size={15} />
          </Link>
        </div>
      ) : (
        <Link className="onboarding-back" href={variant === 'organization' ? '/auth' : '/'}>
          <ChevronLeft size={16} /> {variant === 'organization' ? 'Back to account' : 'Back to home'}
        </Link>
      )}
    </header>
  )
}
