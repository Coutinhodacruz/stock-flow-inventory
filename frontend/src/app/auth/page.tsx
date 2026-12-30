'use client'

import { Suspense, useEffect, useState, type FormEvent } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { AuthStep, type AuthMode } from '@/components/onboarding/auth-step'
import { OnboardingNav } from '@/components/onboarding/onboarding-nav'
import { useStockFlow } from '@/components/providers/stockflow-provider'

function AuthPageContent() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const initialMode: AuthMode = searchParams.get('mode') === 'login' ? 'login' : 'signup'

  const [authMode, setAuthMode] = useState<AuthMode>(initialMode)
  const { fullName, setFullName, email, setEmail, setOrganizationName } = useStockFlow()

  useEffect(() => {
    const modeParam = searchParams.get('mode')
    if (modeParam === 'login' || modeParam === 'signup') {
      setAuthMode(modeParam)
    }
  }, [searchParams])

  const submitAuth = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (authMode === 'signup') {
      router.push('/onboarding')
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
    router.push('/dashboard')
  }

  return (
    <main className="onboarding-shell">
      <OnboardingNav variant="auth" />
      <AuthStep
        authMode={authMode}
        fullName={fullName}
        email={email}
        onAuthModeChange={setAuthMode}
        onFullNameChange={setFullName}
        onEmailChange={setEmail}
        onSubmit={submitAuth}
      />
    </main>
  )
}

export default function AuthPage() {
  return (
    <Suspense fallback={<main className="onboarding-shell" />}>
      <AuthPageContent />
    </Suspense>
  )
}
