'use client'

import { useState, type FormEvent } from 'react'
import { ArrowRight, Boxes, ChevronLeft } from 'lucide-react'
import { AuthStep, type AuthMode } from '@/components/onboarding/auth-step'
import { LandingHero } from '@/components/onboarding/landing-hero'
import { OrganizationStep } from '@/components/onboarding/organization-step'
import StockFlowApp from '@/components/stockflow-app'

type Screen = 'landing' | 'auth' | 'organization' | 'dashboard'

export default function StockFlowOnboarding() {
  const [screen, setScreen] = useState<Screen>('landing')
  const [authMode, setAuthMode] = useState<AuthMode>('signup')
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [organizationName, setOrganizationName] = useState('')
  const [industry, setIndustry] = useState('Retail & ecommerce')

  const begin = (mode: AuthMode) => {
    setAuthMode(mode)
    setScreen('auth')
  }

  const submitAuth = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (authMode === 'signup') {
      setScreen('organization')
      return
    }
    const normalizedEmail = email.trim().toLowerCase()
    const inferredName =
      normalizedEmail === 'tomi@studioade.com'
        ? 'Tomi Adeyemi'
        : normalizedEmail
            .split('@')[0]
            .replace(/[._-]+/g, ' ')
            .replace(/\b\w/g, (letter) => letter.toUpperCase())
    setFullName(inferredName || 'Demo user')
    setEmail(normalizedEmail)
    setOrganizationName('Studio Ade')
    setScreen('dashboard')
  }

  const createOrganization = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setScreen('dashboard')
  }

  if (screen === 'dashboard') {
    return (
      <StockFlowApp
        organizationName={organizationName || 'Studio Ade'}
        userName={fullName || 'Tomi Adeyemi'}
        userEmail={email || 'tomi@studioade.com'}
      />
    )
  }

  return (
    <main className="onboarding-shell">
      <header className="onboarding-nav">
        <button className="onboarding-logo" onClick={() => setScreen('landing')} aria-label="StockFlow home">
          <span className="onboarding-logo-mark">
            <Boxes size={19} />
          </span>
          <span>stockflow</span>
        </button>
        {screen === 'landing' ? (
          <div className="onboarding-nav-actions">
            <span className="nav-prompt">Returning to the demo?</span>
            <button className="onboarding-link-button" onClick={() => begin('login')}>
              Sign in
            </button>
            <button className="onboarding-nav-cta" onClick={() => begin('signup')}>
              Explore the demo <ArrowRight size={15} />
            </button>
          </div>
        ) : (
          <button
            className="onboarding-back"
            onClick={() => setScreen(screen === 'organization' ? 'auth' : 'landing')}
          >
            <ChevronLeft size={16} /> {screen === 'organization' ? 'Back to account' : 'Back to home'}
          </button>
        )}
      </header>

      {screen === 'landing' && <LandingHero onExploreDemo={() => begin('signup')} onSignIn={() => begin('login')} />}

      {screen === 'auth' && (
        <AuthStep
          authMode={authMode}
          fullName={fullName}
          email={email}
          onAuthModeChange={setAuthMode}
          onFullNameChange={setFullName}
          onEmailChange={setEmail}
          onSubmit={submitAuth}
        />
      )}

      {screen === 'organization' && (
        <OrganizationStep
          organizationName={organizationName}
          industry={industry}
          userLabel={fullName || email}
          onOrganizationNameChange={setOrganizationName}
          onIndustryChange={setIndustry}
          onSubmit={createOrganization}
        />
      )}
    </main>
  )
}
