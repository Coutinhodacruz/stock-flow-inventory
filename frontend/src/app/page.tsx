'use client'

import { useRouter } from 'next/navigation'
import { LandingHero } from '@/components/onboarding/landing-hero'
import { OnboardingNav } from '@/components/onboarding/onboarding-nav'

export default function HomePage() {
  const router = useRouter()

  return (
    <main className="onboarding-shell">
      <OnboardingNav variant="landing" />
      <LandingHero
        onExploreDemo={() => router.push('/auth?mode=signup')}
        onSignIn={() => router.push('/auth?mode=login')}
      />
    </main>
  )
}
