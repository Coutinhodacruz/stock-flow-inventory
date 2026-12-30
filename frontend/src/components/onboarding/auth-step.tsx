import type { FormEvent } from 'react'
import { ArrowRight, ShieldCheck, Sparkles } from 'lucide-react'

export type AuthMode = 'signup' | 'login'

type AuthStepProps = {
  authMode: AuthMode
  fullName: string
  email: string
  onAuthModeChange: (mode: AuthMode) => void
  onFullNameChange: (value: string) => void
  onEmailChange: (value: string) => void
  onSubmit: (event: FormEvent<HTMLFormElement>) => void
}

export function AuthStep({
  authMode,
  fullName,
  email,
  onAuthModeChange,
  onFullNameChange,
  onEmailChange,
  onSubmit,
}: AuthStepProps) {
  return (
    <section className="flow-card-wrap">
      <div className="flow-progress" aria-label="Step 1 of 3">
        <span className="complete" />
        <span />
        <span />
      </div>
      <div className="flow-card">
        <div className="flow-card-heading">
          <span className="flow-icon">
            <Sparkles size={19} />
          </span>
          <span className="demo-label">DEMO ACCOUNT</span>
          <h1>{authMode === 'signup' ? 'Get started with StockFlow' : 'Welcome back'}</h1>
          <p>
            {authMode === 'signup'
              ? 'Create a demo profile, then tailor a sample workspace to a business.'
              : 'Sign in to explore the StockFlow sample workspace.'}
          </p>
        </div>
        <div className="auth-tabs" role="tablist" aria-label="Account access">
          <button
            role="tab"
            aria-selected={authMode === 'signup'}
            className={authMode === 'signup' ? 'selected' : ''}
            onClick={() => onAuthModeChange('signup')}
          >
            Create demo profile
          </button>
          <button
            role="tab"
            aria-selected={authMode === 'login'}
            className={authMode === 'login' ? 'selected' : ''}
            onClick={() => onAuthModeChange('login')}
          >
            Sign in
          </button>
        </div>
        <form className="onboarding-form" onSubmit={onSubmit}>
          {authMode === 'signup' && (
            <label>
              Full name
              <input
                autoComplete="name"
                required
                value={fullName}
                onChange={(event) => onFullNameChange(event.target.value)}
                placeholder="e.g. Amara Okafor"
              />
            </label>
          )}
          <label>
            Work email
            <input
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(event) => onEmailChange(event.target.value)}
              placeholder="you@company.com"
            />
          </label>
          <label>
            Password
            <input
              type="password"
              autoComplete={authMode === 'signup' ? 'new-password' : 'current-password'}
              minLength={6}
              required
              placeholder="At least 6 characters"
            />
          </label>
          <button className="onboarding-primary form-submit" type="submit">
            {authMode === 'signup' ? 'Set up sample workspace' : 'Sign in to demo'} <ArrowRight size={16} />
          </button>
        </form>
        <p className="demo-disclaimer">
          <ShieldCheck size={14} /> Demo only. No account is created and nothing is sent or stored.
        </p>
      </div>
      <p className="flow-footnote">
        {authMode === 'signup' ? 'Already have a demo account?' : 'New to StockFlow?'}{' '}
        <button onClick={() => onAuthModeChange(authMode === 'signup' ? 'login' : 'signup')}>
          {authMode === 'signup' ? 'Sign in instead' : 'Create an account'}
        </button>
      </p>
    </section>
  )
}
