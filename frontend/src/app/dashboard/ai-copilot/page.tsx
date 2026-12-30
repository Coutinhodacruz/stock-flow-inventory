'use client'

import { useRouter } from 'next/navigation'
import { AICopilotPage } from '@/components/dashboard/ai-copilot-page'

export default function AICopilotRoute() {
  const router = useRouter()
  return <AICopilotPage onClose={() => router.push('/dashboard')} />
}
