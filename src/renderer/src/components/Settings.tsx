/**
 * Settings modal — houses backup/restore, update check, and other utility actions.
 * Keeps the header clean on both desktop and mobile.
 */
import React from 'react'
import { X, Download, DatabaseBackup, RefreshCw, LogOut, Users, UserCog } from 'lucide-react'
import styles from './Settings.module.css'

interface Props {
  groupCode?: string              // defined when in group mode
  checking: boolean               // true while checking for SW update
  onExport: () => void
  onImport: () => void
  onCheckUpdate: () => void
  onLeaveGroup: () => void        // leaves group (switches back to solo)
  onSignOut: () => void           // signs out of the account
  onViewMembers?: () => void      // opens Group Members modal (group mode only)
  onEditProfile: () => void       // opens the profile editor (name, avatar, goals)
  onClose: () => void
}

export default function Settings({
  groupCode, checking,
  onExport, onImport, onCheckUpdate, onLeaveGroup, onSignOut, onViewMembers, onEditProfile,
  onClose,
}: Props) {
  const inGroup = Boolean(groupCode)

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

          {/* ── Group section (group mode only) ─────────────────────── */}
          {inGroup && (
            <section className={styles.section}>
              <p className={styles.sectionLabel}>Group</p>

              <button className={styles.row} onClick={() => { onViewMembers?.(); onClose() }}>
                <div className={styles.rowIcon}><Users size={18} /></div>
                <div className={styles.rowText}>
                  <span className={styles.rowTitle}>View Members</span>
                  <span className={styles.rowSub}>See group members and their goals</span>
                </div>
              </button>

              <button className={styles.row} onClick={() => navigator.clipboard.writeText(groupCode!)}>
                <div className={styles.rowIcon}><span className={styles.codeIcon}>#</span></div>
                <div className={styles.rowText}>
                  <span className={styles.rowTitle}>Copy Group Code</span>
                  <span className={styles.rowSub}>{groupCode} — tap to copy</span>
                </div>
              </button>

              <button className={`${styles.row} ${styles.rowDanger}`} onClick={() => { onLeaveGroup(); onClose() }}>
                <div className={styles.rowIcon}><LogOut size={18} /></div>
                <div className={styles.rowText}>
                  <span className={styles.rowTitle}>Leave Group</span>
                  <span className={styles.rowSub}>Switch back to solo mode</span>
                </div>
              </button>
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
