/**
 * Settings modal — houses backup/restore, update check, and other utility actions.
 * Keeps the header clean on both desktop and mobile.
 *
 * Group management (create/join, members, requests, roles) lives in its own
 * full-page GroupPage, opened from the header's Groups button — not here.
 */
import React, { useState } from 'react'
import { X, Download, DatabaseBackup, RefreshCw, LogOut, UserCog, Dumbbell } from 'lucide-react'
import { AccountType } from '../types'
import { useCoachLink } from '../store/coachStore'
import styles from './Settings.module.css'

interface Props {
  checking: boolean               // true while checking for SW update
  accountType: AccountType
  coachLink: ReturnType<typeof useCoachLink>   // only rendered for 'normal' accounts
  onExport: () => void
  onImport: () => void
  onCheckUpdate: () => void
  onSignOut: () => void           // signs out of the account
  onEditProfile: () => void       // opens the profile editor (name, avatar, goals)
  onClose: () => void
}

export default function Settings({
  checking, accountType, coachLink,
  onExport, onImport, onCheckUpdate, onSignOut, onEditProfile,
  onClose,
}: Props) {
  return (
    <div className={styles.overlay} onClick={onClose}>
      <div className={styles.modal} onClick={e => e.stopPropagation()}>

        {/* Header */}
        <div className={styles.header}>
          <h2 className={styles.title}>Settings</h2>
          <button className={styles.closeBtn} onClick={onClose}><X size={20} /></button>
        </div>

        <div className={styles.body}>

          {/* ── Account section ──────────────────────────────────────── */}
          <section className={styles.section}>
            <p className={styles.sectionLabel}>Account</p>

            <button className={styles.row} onClick={() => { onEditProfile(); onClose() }}>
              <div className={styles.rowIcon}><UserCog size={18} /></div>
              <div className={styles.rowText}>
                <span className={styles.rowTitle}>Edit Profile</span>
                <span className={styles.rowSub}>Change your name, photo, and fitness goals</span>
              </div>
            </button>
          </section>

          {/* ── Coach section: normal accounts, plus admin test accounts which
              get both this and the Coach Dashboard so one login can exercise
              both sides of the coach/client relationship ──────────────────── */}
          {(accountType === 'normal' || accountType === 'admin') && (
            <section className={styles.section}>
              <p className={styles.sectionLabel}>Coach</p>
              <CoachLinkSection coachLink={coachLink} />
            </section>
          )}

          {/* ── Data section ────────────────────────────────────────── */}
          <section className={styles.section}>
            <p className={styles.sectionLabel}>Data</p>

            <button className={styles.row} onClick={() => { onExport(); onClose() }}>
              <div className={styles.rowIcon}><Download size={18} /></div>
              <div className={styles.rowText}>
                <span className={styles.rowTitle}>Save Backup</span>
                <span className={styles.rowSub}>Download your recipes as a JSON file</span>
              </div>
            </button>

            <button className={styles.row} onClick={() => { onImport(); onClose() }}>
              <div className={styles.rowIcon}><DatabaseBackup size={18} /></div>
              <div className={styles.rowText}>
                <span className={styles.rowTitle}>Restore Backup</span>
                <span className={styles.rowSub}>Load recipes from a saved JSON file</span>
              </div>
            </button>
          </section>

          {/* ── App section ─────────────────────────────────────────── */}
          <section className={styles.section}>
            <p className={styles.sectionLabel}>App</p>

            <button
              className={styles.row}
              onClick={() => { onCheckUpdate(); onClose() }}
              disabled={checking}
            >
              <div className={styles.rowIcon}>
                <RefreshCw size={18} className={checking ? styles.spinning : undefined} />
              </div>
              <div className={styles.rowText}>
                <span className={styles.rowTitle}>Check for Updates</span>
                <span className={styles.rowSub}>{checking ? 'Checking…' : 'See if a newer version is available'}</span>
              </div>
            </button>

            <button className={`${styles.row} ${styles.rowDanger}`} onClick={() => { onSignOut(); onClose() }}>
              <div className={styles.rowIcon}><LogOut size={18} /></div>
              <div className={styles.rowText}>
                <span className={styles.rowTitle}>Sign Out</span>
                <span className={styles.rowSub}>Log out of your account on this device</span>
              </div>
            </button>
          </section>

        </div>
      </div>
    </div>
  )
}

// ── Coach linking (normal accounts) ─────────────────────────────────────────

function CoachLinkSection({ coachLink }: { coachLink: ReturnType<typeof useCoachLink> }) {
  const { loading, coach, myRequests, requestLink, cancelMyRequest, unlink } = coachLink
  const [code,    setCode]    = useState('')
  const [busy,    setBusy]    = useState(false)
  const [error,   setError]   = useState('')

  if (loading) return null

  if (coach) {
    return (
      <div className={styles.row}>
        <div className={styles.rowIcon}><Dumbbell size={18} /></div>
        <div className={styles.rowText}>
          <span className={styles.rowTitle}>Linked with {coach.name}</span>
          <span className={styles.rowSub}>Your coach can see your daily log and send you recipes</span>
        </div>
        <button
          className={styles.unlinkBtn}
          onClick={() => { if (confirm(`Unlink from ${coach.name}?`)) unlink() }}
        >
          Unlink
        </button>
      </div>
    )
  }

  const pending = myRequests.find(r => r.status === 'pending')
  if (pending) {
    return (
      <div className={styles.row}>
        <div className={styles.rowIcon}><Dumbbell size={18} /></div>
        <div className={styles.rowText}>
          <span className={styles.rowTitle}>Request sent</span>
          <span className={styles.rowSub}>Waiting for your coach to approve it</span>
        </div>
        <button className={styles.unlinkBtn} onClick={() => cancelMyRequest(pending.id)}>Cancel</button>
      </div>
    )
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (code.trim().length < 6) { setError('Enter the full 6-character code.'); return }
    setBusy(true); setError('')
    const err = await requestLink(code.trim())
    setBusy(false)
    if (err) { setError(err); return }
    setCode('')
  }

  return (
    <form className={styles.coachCodeRow} onSubmit={handleSubmit}>
      <input
        className={styles.coachCodeInput}
        placeholder="Enter coach code"
        value={code}
        onChange={e => { setCode(e.target.value.toUpperCase()); setError('') }}
        maxLength={6}
      />
      <button type="submit" className={styles.coachCodeBtn} disabled={busy}>
        {busy ? '…' : 'Link'}
      </button>
      {error && <p className={styles.coachCodeError}>{error}</p>}
    </form>
  )
}
