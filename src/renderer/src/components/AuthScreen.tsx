/**
 * AuthScreen — email + password login / account creation.
 * Passwords are never stored by us; Supabase handles bcrypt hashing.
 */
import React, { useState } from 'react'
import { UtensilsCrossed, Eye, EyeOff } from 'lucide-react'
import { supabase } from '../store/supabase'
import styles from './AuthScreen.module.css'

interface Props {
  onSignedIn: (userId: string) => void
}

type Mode = 'signin' | 'signup'

export default function AuthScreen({ onSignedIn }: Props) {
  const [mode,    setMode]    = useState<Mode>('signin')
  const [email,   setEmail]   = useState('')
  const [password, setPassword] = useState('')
  const [showPw,  setShowPw]  = useState(false)
  const [loading, setLoading] = useState(false)
  const [error,   setError]   = useState('')

  function switchMode(m: Mode) {
    setMode(m)
    setError('')
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    setLoading(true)

    if (mode === 'signup') {
      const { data, error: err } = await supabase!.auth.signUp({ email, password })
      if (err) { setError(err.message); setLoading(false); return }
      if (data.user) { onSignedIn(data.user.id); return }
    } else {
      const { data, error: err } = await supabase!.auth.signInWithPassword({ email, password })
      if (err) { setError(err.message); setLoading(false); return }
      if (data.user) { onSignedIn(data.user.id); return }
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
