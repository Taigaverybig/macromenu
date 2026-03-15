/**
 * GroupSelect — first screen shown to new users.
 *
 * Three options:
 *  • Create a group  → generates a 6-char invite code, stores group UUID
 *  • Join a group    → enter someone's code to sync recipes with them
 *  • Continue solo   → localStorage-only, existing single-device behaviour
 */
import React, { useState } from 'react'
import { createGroup, joinGroup } from '../store/groupStore'
import { supabase } from '../store/supabase'
import { Copy, Check, Users, UserPlus, User } from 'lucide-react'
import styles from './GroupSelect.module.css'

type Panel = 'home' | 'create' | 'join' | 'created' | 'joined'

interface Props {
  /** Called with the group UUID (and invite code), or "solo" for single-device mode */
  onSelect: (groupIdOrSolo: string, code?: string) => void
}

export default function GroupSelect({ onSelect }: Props) {
  const [panel, setPanel] = useState<Panel>('home')

  // Create flow
  const [groupName, setGroupName] = useState('')
  const [createdGroup, setCreatedGroup] = useState<{ id: string; name: string; code: string } | null>(null)
  const [createLoading, setCreateLoading] = useState(false)
  const [createError, setCreateError] = useState('')
  const [copied, setCopied] = useState(false)

  // Join flow
  const [joinCode, setJoinCode] = useState('')
  const [joinLoading, setJoinLoading] = useState(false)
  const [joinError, setJoinError] = useState('')
  const [joinedGroup, setJoinedGroup] = useState<{ id: string; name: string; code: string } | null>(null)

  const notConfigured = !supabase

  async function handleCreate() {
    if (notConfigured) { setCreateError('Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to your .env file.'); return }
    setCreateLoading(true)
    setCreateError('')
    const group = await createGroup(groupName.trim() || 'My Group')
    setCreateLoading(false)
    if (!group) { setCreateError('Could not create group. Check your Supabase connection.'); return }
    setCreatedGroup(group)
    setPanel('created')
  }

  async function handleJoin() {
    if (notConfigured) { setJoinError('Supabase is not configured.'); return }
    if (joinCode.trim().length < 6) { setJoinError('Please enter the full 6-character code.'); return }
    setJoinLoading(true)
    setJoinError('')
    const group = await joinGroup(joinCode)
    setJoinLoading(false)
    if (!group) { setJoinError('Group not found. Double-check the code and try again.'); return }
    setJoinedGroup(group)
    setPanel('joined')
  }

  function handleCopyCode() {
    if (!createdGroup) return
    navigator.clipboard.writeText(createdGroup.code).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    })
  }

  return (
    <div className={styles.overlay}>
      {/* Logo */}
      <div className={styles.logo}>
        <span className={styles.logoIcon}>🍴</span>
        <span className={styles.logoText}>MACROMENU</span>
      </div>

      {/* ── Home panel: three option cards ── */}
      {panel === 'home' && (
        <>
          <h1 className={styles.heading}>Share Your Recipes</h1>
          <p className={styles.sub}>
            Cook together — everyone in the group sees every recipe in real time.
          </p>

          <div className={styles.cards}>
            {/* Create */}
            <button className={styles.optionCard} onClick={() => setPanel('create')}>
              <div className={styles.optionIcon} style={{ background: '#dc2626' }}>
                <Users size={28} color="#fff" />
              </div>
              <div className={styles.optionTitle}>Create a Group</div>
              <div className={styles.optionSub}>Start a new shared space and invite others with a code</div>
            </button>

            {/* Join */}
            <button className={styles.optionCard} onClick={() => setPanel('join')}>
              <div className={styles.optionIcon} style={{ background: '#2563eb' }}>
                <UserPlus size={28} color="#fff" />
              </div>
              <div className={styles.optionTitle}>Join a Group</div>
              <div className={styles.optionSub}>Enter a 6-character code someone shared with you</div>
            </button>

            {/* Solo */}
            <button className={styles.optionCard} onClick={() => onSelect('solo')}>
              <div className={styles.optionIcon} style={{ background: '#374151' }}>
                <User size={28} color="#fff" />
              </div>
              <div className={styles.optionTitle}>Continue Solo</div>
              <div className={styles.optionSub}>Use MacroMenu on this device only, no sharing</div>
            </button>
          </div>
        </>
      )}

      {/* ── Create panel ── */}
      {panel === 'create' && (
        <div className={styles.formPanel}>
          <button className={styles.back} onClick={() => { setPanel('home'); setCreateError('') }}>← Back</button>
          <h2 className={styles.formTitle}>Create a Group</h2>
          <p className={styles.formSub}>Give your group a name (optional). You'll get a code to share.</p>

          <input
            className={styles.input}
            placeholder="Group name (e.g. Family Meals)"
            value={groupName}
            onChange={e => setGroupName(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && handleCreate()}
            autoFocus
            maxLength={40}
          />

          {createError && <p className={styles.error}>{createError}</p>}

          <button className={styles.primaryBtn} onClick={handleCreate} disabled={createLoading}>
            {createLoading ? 'Creating…' : 'Create Group →'}
          </button>
        </div>
      )}

      {/* ── Created: show the code ── */}
      {panel === 'created' && createdGroup && (
        <div className={styles.formPanel}>
          <div className={styles.successBadge}>✓ Group Created!</div>
          <h2 className={styles.formTitle}>{createdGroup.name}</h2>
          <p className={styles.formSub}>
            Share this code with anyone you want to invite. They enter it on the Join screen.
          </p>

          <div className={styles.codeBox}>
            <span className={styles.codeText}>{createdGroup.code}</span>
            <button className={styles.copyBtn} onClick={handleCopyCode} title="Copy code">
              {copied ? <Check size={18} color="#22c55e" /> : <Copy size={18} />}
            </button>
          </div>

          <p className={styles.codeHint}>Keep this code safe — anyone with it can join your group.</p>

          <button className={styles.primaryBtn} onClick={() => onSelect(createdGroup.id, createdGroup.code)}>
            Start Using MacroMenu →
          </button>
        </div>
      )}

      {/* ── Join panel ── */}
      {panel === 'join' && (
        <div className={styles.formPanel}>
          <button className={styles.back} onClick={() => { setPanel('home'); setJoinError('') }}>← Back</button>
          <h2 className={styles.formTitle}>Join a Group</h2>
          <p className={styles.formSub}>Enter the 6-character code from the group creator.</p>

          <input
            className={`${styles.input} ${styles.codeInput}`}
            placeholder="ABCD12"
            value={joinCode}
            onChange={e => setJoinCode(e.target.value.toUpperCase())}
            onKeyDown={e => e.key === 'Enter' && handleJoin()}
            autoFocus
            maxLength={6}
          />

          {joinError && <p className={styles.error}>{joinError}</p>}

          <button className={styles.primaryBtn} onClick={handleJoin} disabled={joinLoading}>
            {joinLoading ? 'Searching…' : 'Join Group →'}
          </button>
        </div>
      )}

      {/* ── Joined: confirmation ── */}
      {panel === 'joined' && joinedGroup && (
        <div className={styles.formPanel}>
          <div className={styles.successBadge}>✓ Joined!</div>
          <h2 className={styles.formTitle}>{joinedGroup.name}</h2>
          <p className={styles.formSub}>
            You're now part of this group. All recipes are shared with every member.
          </p>
          <button className={styles.primaryBtn} onClick={() => onSelect(joinedGroup.id, joinedGroup.code)}>
            Continue →
          </button>
        </div>
      )}
    </div>
  )
}
