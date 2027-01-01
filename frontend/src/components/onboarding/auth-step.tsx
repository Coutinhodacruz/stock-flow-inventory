'use client'

import { useState, type FormEvent } from 'react'
import { ArrowRight, Boxes, Eye, EyeOff, LockKeyhole, ShieldCheck, ShoppingBag, Sparkles } from 'lucide-react'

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

const highlights = [
  {
    icon: Boxes,
    title: 'Immutable stock ledger',
    description: 'Every receipt, sale, and manual adjustment is recorded with a complete audit trail.',
  },
  {
    icon: ShoppingBag,
    title: 'Sales & purchase workflows',
    description: 'Confirm orders, reserve inventory automatically, and generate clean PDF invoices.',
  },
  {
    icon: Sparkles,
    title: 'AI Inventory Co-Pilot',
    description: 'Query supplier price lists and live stock velocity in plain English.',
  },
]

export function AuthStep({
  authMode,
  fullName,
  email,
  onAuthModeChange,
  onFullNameChange,
  onEmailChange,
  onSubmit,
}: AuthStepProps) {
  const [showPassword, setShowPassword] = useState(false)
  const isSignup = authMode === 'signup'

  return (
    <section className="auth-layout">
      <div className="auth-aside">
        <span className="auth-aside-kicker">
          <span className="eyebrow-dot" /> STOCKFLOW WORKSPACE
        </span>
        <h2>Inventory that stays ahead of your busiest days.</h2>
        <p className="auth-aside-copy">
          Bring products, suppliers, and multi-currency orders into one calm operational workspace built for growing
          teams.
        </p>
        <ul className="auth-highlights">
          {highlights.map(({ icon: Icon, title, description }) => (
            <li key={title}>
              <span className="auth-highlight-icon">
                <Icon size={16} />
              </span>
              <div>
                <strong>{title}</strong>
                <span>{description}</span>
              </div>
            </li>
          ))}
        </ul>
        <div className="auth-trust">
          <ShieldCheck size={15} />
          <span>Role-based workspace access · Encrypted in transit</span>
        </div>
      </div>

      <div>
        <div className="flow-card">
          <div className="flow-card-heading">
            <span className="flow-icon">
              <LockKeyhole size={18} />
            </span>
            <span className="step-label">{isSignup ? 'STEP 1 OF 2' : 'WORKSPACE ACCESS'}</span>
            <h1>{isSignup ? 'Create your account' : 'Welcome back'}</h1>
            <p>
              {isSignup
                ? 'Start your StockFlow workspace in under a minute.'
                : 'Sign in with your work email to open your workspace.'}
            </p>
          </div>

          <div className="auth-tabs" role="tablist" aria-label="Account access">
            <button
              type="button"
              role="tab"
              aria-selected={isSignup}
              className={isSignup ? 'selected' : ''}
              onClick={() => onAuthModeChange('signup')}
            >
              Create account
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={!isSignup}
              className={!isSignup ? 'selected' : ''}
              onClick={() => onAuthModeChange('login')}
            >
              Sign in
            </button>
          </div>

          <form className="onboarding-form" onSubmit={onSubmit}>
            {isSignup && (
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
              <div className="password-field">
                <input
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={isSignup ? 'new-password' : 'current-password'}
                  minLength={6}
                  required
                  placeholder={isSignup ? 'At least 6 characters' : 'Enter your password'}
                />
                <button
                  type="button"
                  className="password-toggle"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
            </label>

            {!isSignup && (
              <div className="auth-meta-row">
                <label className="auth-remember">
                  <input type="checkbox" defaultChecked />
                  Remember this device
                </label>
                <button type="button" className="auth-forgot">
                  Forgot password?
                </button>
              </div>
            )}

            <button className="onboarding-primary form-submit" type="submit">
              {isSignup ? 'Continue to workspace setup' : 'Sign in'} <ArrowRight size={16} />
            </button>
          </form>

          {isSignup && (
            <p className="auth-legal">
              By creating an account, you agree to StockFlow&apos;s Terms of Service and Privacy Policy.
            </p>
          )}
        </div>

        <p className="flow-footnote">
          {isSignup ? 'Already have an account?' : 'New to StockFlow?'}{' '}
          <button type="button" onClick={() => onAuthModeChange(isSignup ? 'login' : 'signup')}>
            {isSignup ? 'Sign in instead' : 'Create an account'}
          </button>
        </p>
      </div>
    </section>
  )
}
