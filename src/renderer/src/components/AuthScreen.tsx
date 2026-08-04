/**
 * AuthScreen — email + password login / account creation.
 * Passwords are never stored by us; Supabase handles bcrypt hashing.
 */
import React, { useState } from 'react'
import { UtensilsCrossed, Eye, EyeOff, User, Dumbbell, ShieldCheck } from 'lucide-react'
import { supabase } from '../store/supabase'
import { AccountType } from '../types'
import styles from './AuthScreen.module.css'

interface Props {
  onSignedIn: (userId: string) => void
}

type Mode = 'signin' | 'signup'

// Read by myProfile.ts's createProfile() during first-run setup, right after
// a fresh signup — keeps the auth screen from needing to know about the
// profile-creation flow that happens several screens later.
const PENDING_ACCOUNT_TYPE_KEY = 'macromenu_pending_account_type'

export default function AuthScreen({ onSignedIn }: Props) {
  const [mode,    setMode]    = useState<Mode>('signin')
  const [email,   setEmail]   = useState('')
  const [password, setPassword] = useState('')
  const [showPw,  setShowPw]  = useState(false)
  const [accountType, setAccountType] = useState<AccountType>('normal')
  const [loading, setLoading] = useState(false)
  const [error,   setError]   = useState('')
  const [info,    setInfo]    = useState('')

  function switchMode(m: Mode) {
    setMode(m)
    setError('')
    setInfo('')
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    setInfo('')
    setLoading(true)

    if (mode === 'signup') {
      const { data, error: err } = await supabase!.auth.signUp({ email, password })
      if (err) { setError(err.message); setLoading(false); return }
      // Stash the chosen account type for SetupProfile's createProfile() to
      // read once the account is actually authenticated (see note below).
      localStorage.setItem(PENDING_ACCOUNT_TYPE_KEY, accountType)
      // Without an active session (email confirmation required), the account
      // exists but isn't actually authenticated yet — don't fake a sign-in,
      // or the profile setup that follows will never sync to Supabase.
      if (data.user && !data.session) {
        setInfo('Account created — check your email to confirm it, then sign in.')
        setMode('signin')
        setLoading(false)
        return
      }
      if (data.session && data.user) { onSignedIn(data.user.id); return }
    } else {
      const { data, error: err } = await supabase!.auth.signInWithPassword({ email, password })
      if (err) { setError(err.message); setLoading(false); return }
      if (data.session && data.user) { onSignedIn(data.user.id); return }
    }

    setLoading(false)
  }

  return (
    <div className={styles.page}>

      {/* Logo */}
      <div className={styles.logoWrap}>
        <div className={styles.logoIcon}><UtensilsCrossed size={28} /></div>
        <span className={styles.logoText}>MacroMenu</span>
      </div>

      <div className={styles.card}>

        {/* Sign In / Create Account tabs */}
        <div className={styles.tabs}>
          <button
            type="button"
            className={mode === 'signin' ? styles.tabActive : styles.tab}
            onClick={() => switchMode('signin')}
          >
            Sign In
          </button>
          <button
            type="button"
            className={mode === 'signup' ? styles.tabActive : styles.tab}
            onClick={() => switchMode('signup')}
          >
            Create Account
          </button>
        </div>

        <form className={styles.form} onSubmit={handleSubmit}>

          {mode === 'signup' && (
            <div className={styles.field}>
              <label className={styles.label}>Account type</label>
              <div className={styles.accountTypeRow}>
                <button
                  type="button"
                  className={accountType === 'normal' ? styles.accountTypeCardActive : styles.accountTypeCard}
                  onClick={() => setAccountType('normal')}
                >
                  <User size={18} />
                  <span className={styles.accountTypeLabel}>Normal Account</span>
                  <span className={styles.accountTypeSub}>Track your own recipes & macros</span>
                </button>
                <button
                  type="button"
                  className={accountType === 'coach' ? styles.accountTypeCardActive : styles.accountTypeCard}
                  onClick={() => setAccountType('coach')}
                >
                  <Dumbbell size={18} />
                  <span className={styles.accountTypeLabel}>Coach Account</span>
                  <span className={styles.accountTypeSub}>Manage clients & share recipes</span>
                </button>
                <button
                  type="button"
                  className={accountType === 'admin' ? styles.accountTypeCardActive : styles.accountTypeCard}
                  onClick={() => setAccountType('admin')}
                >
                  <ShieldCheck size={18} />
                  <span className={styles.accountTypeLabel}>Admin (testing)</span>
                  <span className={styles.accountTypeSub}>Full access, for QA</span>
                </button>
              </div>
            </div>
          )}

          <div className={styles.field}>
            <label className={styles.label}>Email</label>
            <input
              className={styles.input}
              type="email"
              value={email}
              onChange={e => setEmail(e.target.value)}
              placeholder="you@example.com"
              autoComplete="email"
              required
            />
          </div>

          <div className={styles.field}>
            <label className={styles.label}>Password</label>
            <div className={styles.pwRow}>
              <input
                className={styles.input}
                type={showPw ? 'text' : 'password'}
                value={password}
                onChange={e => setPassword(e.target.value)}
                placeholder="Min. 6 characters"
                autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                minLength={6}
                required
              />
              <button
                type="button"
                className={styles.eyeBtn}
                onClick={() => setShowPw(v => !v)}
                tabIndex={-1}
              >
                {showPw ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>

          {error && <p className={styles.error}>{error}</p>}
          {info && <p className={styles.info}>{info}</p>}

          <button type="submit" className={styles.submitBtn} disabled={loading}>
            {loading ? 'Please wait…' : mode === 'signup' ? 'Create Account' : 'Sign In'}
          </button>

        </form>
      </div>

      <p className={styles.hint}>
        Your password is securely hashed by Supabase — we never see it.
      </p>
    </div>
  )
}
