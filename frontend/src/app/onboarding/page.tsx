'use client'

import type { FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { OnboardingNav } from '@/components/onboarding/onboarding-nav'
import { OrganizationStep } from '@/components/onboarding/organization-step'
import { useStockFlow } from '@/components/providers/stockflow-provider'

export default function OnboardingPage() {
  const router = useRouter()
  const { organizationName, setOrganizationName, industry, setIndustry, fullName, email } = useStockFlow()

  const createOrganization = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    router.push('/dashboard')
  }

  return (
    <main className="onboarding-shell">
      <OnboardingNav variant="organization" />
      <OrganizationStep
        organizationName={organizationName}
        industry={industry}
        userLabel={fullName || email}
        onOrganizationNameChange={setOrganizationName}
        onIndustryChange={setIndustry}
        onSubmit={createOrganization}
      />
    </main>
  )
}
