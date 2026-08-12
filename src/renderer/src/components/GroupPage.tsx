/**
 * GroupPage — full-screen group ("clan") management.
 *
 * Two top-level states:
 *  - No active group (`groupId === 'solo'`): create a group, or request to
 *    join one by code and wait for a leader/co-leader to approve it.
 *  - In a group: Overview (group info + member list combined) / Requests /
 *    Chat / Settings tabs, with actions gated by the caller's role
 *    (leader > co_leader > member).
 */
import React, { useState } from 'react'
import { X, Copy, Crown, Shield, Check, Ban, MessageCircle } from 'lucide-react'
import { GroupRole, Recipe } from '../types'
import { useGroupMembership, getGroupCode } from '../store/groupAdmin'
import GroupChat from './GroupChat'
import styles from './GroupPage.module.css'

type Membership = ReturnType<typeof useGroupMembership>

interface Props {
  groupId: string
  myProfileId: string | null
  membership: Membership
  pickableRecipes?: Recipe[]
  onViewRecipe?: (recipe: Recipe) => void
  onEnterGroup: (groupId: string, code: string) => void
  onLeftGroup: () => void
  onClose: () => void
}

type Tab = 'overview' | 'requests' | 'chat' | 'settings'

const ROLE_LABEL: Record<GroupRole, string> = { leader: 'Leader', co_leader: 'Co-Leader', member: 'Member' }

function RoleBadge({ role }: { role: GroupRole }) {
  const cls = role === 'leader' ? styles.roleLeader : role === 'co_leader' ? styles.roleCoLeader : styles.roleMember
  return <span className={`${styles.roleBadge} ${cls}`}>{ROLE_LABEL[role]}</span>
}

function Avatar({ name, avatar }: { name: string; avatar: string | null }) {
  return (
    <div className={styles.avatar}>
      {avatar
        ? <img src={avatar} alt={name} className={styles.avatarImg} />
        : <span className={styles.avatarInitial}>{name[0]?.toUpperCase() ?? '?'}</span>
      }
    </div>
  )
}

export default function GroupPage({ groupId, myProfileId, membership: m, pickableRecipes, onViewRecipe, onEnterGroup, onLeftGroup, onClose }: Props) {
  const inGroup = groupId !== 'solo'
  // Chat is the default landing tab — it's what you almost always want to
  // check first when opening a group you're already in.
  const [tab, setTab] = useState<Tab>('chat')

  // ── Landing view: no active group ──────────────────────────────────────────
  const [landingTab, setLandingTab]     = useState<'join' | 'create'>('join')
  const [joinCode,   setJoinCode]       = useState('')
  const [joinError,  setJoinError]      = useState('')
  const [joinBusy,   setJoinBusy]       = useState(false)
  const [dismissed,  setDismissed]      = useState<Set<string>>(new Set())

  const [createName,  setCreateName]  = useState('')
  const [createDesc,  setCreateDesc]  = useState('')
  const [createSlots, setCreateSlots] = useState('')
  const [createError, setCreateError] = useState('')
  const [createBusy,  setCreateBusy]  = useState(false)

  async function handleJoinSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (joinCode.trim().length < 6) { setJoinError('Enter the full 6-character code.'); return }
    setJoinBusy(true); setJoinError('')
    const err = await m.requestToJoin(joinCode.trim())
    setJoinBusy(false)
    if (err) { setJoinError(err); return }
    setJoinCode('')
  }

  async function handleCreateSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!createName.trim()) { setCreateError('Give your group a name.'); return }
    setCreateBusy(true); setCreateError('')
    const maxMembers = createSlots.trim() ? parseInt(createSlots, 10) : null
    const result = await m.createGroup(createName.trim(), createDesc.trim(), maxMembers)
    setCreateBusy(false)
    if ('error' in result) { setCreateError(result.error); return }
    onEnterGroup(result.id, result.code)
  }

  function renderLanding() {
    // myRequests includes historical rows (e.g. from a group you already left) —
    // only ever surface the single most recent one so old status cards don't pile up.
    const latest = m.myRequests.find(r => !dismissed.has(r.id) && r.status !== 'cancelled')
    const visibleRequests = latest ? [latest] : []

    return (
      <>
        {visibleRequests.map(r => (
          <div key={r.id} className={styles.card}>
            <div className={styles.statusCard}>
              <span className={styles.statusText}>
                {r.status === 'pending'  && <>Waiting for approval to join your group… <span className={styles.statusPending}>Pending</span></>}
                {r.status === 'accepted' && <>You're in! <span className={styles.statusAccepted}>Accepted</span></>}
                {r.status === 'declined' && <>Your request was <span className={styles.statusDeclined}>declined</span>.</>}
              </span>
              {r.status === 'accepted' ? (
                <button className={styles.smallBtn} onClick={async () => {
                  const code = await getGroupCode(r.groupId)
                  onEnterGroup(r.groupId, code ?? '')
                }}>Enter →</button>
              ) : r.status === 'pending' ? (
                <button className={styles.smallBtn} onClick={() => m.cancelMyRequest(r.id)}>Cancel</button>
              ) : (
                <button className={styles.smallBtn} onClick={() => setDismissed(prev => new Set(prev).add(r.id))}>Dismiss</button>
              )}
            </div>
          </div>
        ))}

        <div className={styles.landingTabs}>
          <button
            className={`${styles.landingTab} ${landingTab === 'join' ? styles.landingTabActive : ''}`}
            onClick={() => setLandingTab('join')}
          >
            Join a Group
          </button>
          <button
            className={`${styles.landingTab} ${landingTab === 'create' ? styles.landingTabActive : ''}`}
            onClick={() => setLandingTab('create')}
          >
            Create a Group
          </button>
        </div>

        {landingTab === 'join' ? (
          <form className={styles.card} onSubmit={handleJoinSubmit}>
            <p className={styles.sectionTitle}>Enter invite code</p>
            <div className={styles.field}>
              <input
                className={`${styles.input} ${styles.codeInput}`}
                placeholder="ABCD12"
                value={joinCode}
                onChange={e => { setJoinCode(e.target.value.toUpperCase()); setJoinError('') }}
                maxLength={6}
              />
            </div>
            {joinError && <p className={styles.errorMsg}>{joinError}</p>}
            <p className={styles.hintMsg}>The group's leader or a co-leader will need to approve your request.</p>
            <button type="submit" className={styles.primaryBtn} disabled={joinBusy}>
              {joinBusy ? 'Sending…' : 'Request to Join'}
            </button>
          </form>
        ) : (
          <form className={styles.card} onSubmit={handleCreateSubmit}>
            <div className={styles.field}>
              <label className={styles.label}>Group name</label>
              <input className={styles.input} placeholder="The Kitchen Crew" value={createName}
                onChange={e => setCreateName(e.target.value)} maxLength={40} />
            </div>
            <div className={styles.field}>
              <label className={styles.label}>Description (optional)</label>
              <textarea className={styles.textarea} placeholder="What's this group about?" value={createDesc}
                onChange={e => setCreateDesc(e.target.value)} maxLength={200} />
            </div>
            <div className={styles.field}>
              <label className={styles.label}>Member slots (optional)</label>
              <input className={styles.input} type="number" min={2} max={200} placeholder="Unlimited" value={createSlots}
                onChange={e => setCreateSlots(e.target.value)} />
            </div>
            {createError && <p className={styles.errorMsg}>{createError}</p>}
            <button type="submit" className={styles.primaryBtn} disabled={createBusy}>
              {createBusy ? 'Creating…' : 'Create Group'}
            </button>
          </form>
        )}
      </>
    )
  }

  // ── In-group view ────────────────────────────────────────────────────────

  function handleQuickLeave() {
    if (!m.group) return
    if (m.myRole === 'leader') {
      alert(`You're the leader of "${m.group.name}" — promote another member first (Settings tab), then you can leave.`)
      return
    }
    if (confirm(`Leave "${m.group.name}"?`)) m.leaveGroup().then(onLeftGroup)
  }

  function renderOverview() {
    if (!m.group) return null
    const count = m.members.length
    const full = m.group.maxMembers !== null && count >= m.group.maxMembers
    return (
      <div className={styles.card}>
        <div className={styles.overviewHeader}>
          <h2 className={styles.groupName}>{m.group.name}</h2>
          <button
            className={styles.leaveIconBtn}
            title={m.myRole === 'leader' ? 'Transfer leadership before leaving' : 'Leave group'}
            onClick={handleQuickLeave}
          >
            <X size={16} />
          </button>
        </div>
        {m.group.description && <p className={styles.groupDesc}>{m.group.description}</p>}

        <div className={styles.codeRow}>
          <span className={styles.codeValue}>{m.group.code}</span>
          <button className={styles.copyBtn} onClick={() => navigator.clipboard.writeText(m.group!.code)}>
            <Copy size={13} style={{ marginRight: 4, verticalAlign: -2 }} /> Copy
          </button>
        </div>

        <p className={`${styles.slotsRow} ${full ? styles.slotsFull : ''}`}>
          {count}{m.group.maxMembers !== null ? ` / ${m.group.maxMembers}` : ''} members
          {full ? ' — full' : ''}
        </p>
      </div>
    )
  }

  function renderMembers() {
    return (
      <div className={styles.card}>
        <p className={styles.sectionTitle}>Members</p>
        {m.members.length === 0 && <p className={styles.empty}>No members yet.</p>}
        {m.members.map(member => {
          const isYou = member.id === myProfileId
          const canPromoteDemote = m.myRole === 'leader' && !isYou && member.role !== 'leader'
          const canKick =
            !isYou && member.role !== 'leader' &&
            (m.myRole === 'leader' || (m.myRole === 'co_leader' && member.role === 'member'))
          const canTransfer = m.myRole === 'leader' && !isYou && member.role !== 'leader'

          return (
            <div key={member.id} className={styles.memberRow}>
              <Avatar name={member.name} avatar={member.avatar} />
              <div className={styles.memberInfo}>
                <div className={styles.memberNameRow}>
                  <span className={styles.memberName}>{member.name}</span>
                  {isYou && <span className={styles.youTag}>You</span>}
                </div>
                <RoleBadge role={member.role} />
              </div>
              <div className={styles.memberActions}>
                {canPromoteDemote && member.role === 'member' && (
                  <button className={styles.smallBtn} onClick={() => m.promote(member.id)}>Promote</button>
                )}
                {canPromoteDemote && member.role === 'co_leader' && (
                  <button className={styles.smallBtn} onClick={() => m.demote(member.id)}>Demote</button>
                )}
                {canTransfer && (
                  <button className={styles.smallBtn} onClick={() => {
                    if (confirm(`Make ${member.name} the leader? You'll become a co-leader.`)) m.transferLeadership(member.id)
                  }}>Make Leader</button>
                )}
                {canKick && (
                  <button className={`${styles.smallBtn} ${styles.smallBtnDanger}`} onClick={() => {
                    if (confirm(`Remove ${member.name} from the group?`)) m.kick(member.id)
                  }}>Kick</button>
                )}
              </div>
            </div>
          )
        })}
      </div>
    )
  }

  function renderRequests() {
    return (
      <div className={styles.card}>
        {m.pendingRequests.length === 0 && <p className={styles.empty}>No pending requests.</p>}
        {m.pendingRequests.map(r => (
          <div key={r.id} className={styles.requestRow}>
            <Avatar name={r.name} avatar={r.avatar} />
            <div className={styles.memberInfo}>
              <span className={styles.memberName}>{r.name}</span>
            </div>
            <div className={styles.requestActions}>
              <button className={styles.acceptBtn} onClick={() => m.acceptRequest(r.id)}>
                <Check size={13} style={{ verticalAlign: -2 }} /> Accept
              </button>
              <button className={styles.declineBtn} onClick={() => m.declineRequest(r.id)}>
                <Ban size={13} style={{ verticalAlign: -2 }} /> Decline
              </button>
            </div>
          </div>
        ))}
      </div>
    )
  }

  function renderSettings() {
    if (!m.group) return null
    const isLeader = m.myRole === 'leader'

    if (!isLeader) {
      return (
        <div className={styles.card}>
          <p className={styles.hintMsg}>Leave this group to join or create a different one.</p>
          <button className={styles.dangerBtn} onClick={() => {
            if (confirm('Leave this group?')) m.leaveGroup().then(onLeftGroup)
          }}>
            Leave Group
          </button>
        </div>
      )
    }

    return <LeaderSettings m={m} onLeftGroup={onLeftGroup} />
  }

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <h1 className={styles.title}>{inGroup && m.group ? m.group.name : 'Groups'}</h1>
        <button className={styles.closeBtn} onClick={onClose}><X size={22} /></button>
      </div>

      <div className={styles.body}>
        {!inGroup && renderLanding()}

        {inGroup && m.loading && <p className={styles.empty}>Loading…</p>}

        {inGroup && !m.loading && !m.group && (
          <div className={styles.card}>
            <p className={styles.statusText}>You're no longer a member of this group.</p>
            <button className={styles.primaryBtn} style={{ marginTop: '0.75rem' }} onClick={onLeftGroup}>
              Back to Groups
            </button>
          </div>
        )}

        {inGroup && !m.loading && m.group && (
          <>
            <div className={styles.tabs}>
              <button className={`${styles.tab} ${tab === 'overview' ? styles.tabActive : ''}`} onClick={() => setTab('overview')}>Overview</button>
              {m.isAdmin && (
                <button className={`${styles.tab} ${tab === 'requests' ? styles.tabActive : ''}`} onClick={() => setTab('requests')}>
                  Requests
                  {m.pendingRequests.length > 0 && <span className={styles.tabBadge}>{m.pendingRequests.length}</span>}
                </button>
              )}
              <button className={`${styles.tab} ${tab === 'chat' ? styles.tabActive : ''}`} onClick={() => setTab('chat')}>
                <MessageCircle size={13} style={{ verticalAlign: -2, marginRight: 4 }} /> Chat
              </button>
              <button className={`${styles.tab} ${tab === 'settings' ? styles.tabActive : ''}`} onClick={() => setTab('settings')}>Settings</button>
            </div>

            {tab === 'overview' && (<>{renderOverview()}{renderMembers()}</>)}
            {tab === 'requests' && m.isAdmin && renderRequests()}
            {tab === 'chat'     && myProfileId && (
              <GroupChat
                groupId={groupId}
                myUserId={myProfileId}
                members={m.members}
                pickableRecipes={pickableRecipes}
                onViewRecipe={onViewRecipe}
              />
            )}
            {tab === 'settings' && renderSettings()}
          </>
        )}
      </div>
    </div>
  )
}

// ── Leader-only settings sub-view (rename/description/slots, transfer, delete) ─

function LeaderSettings({ m, onLeftGroup }: { m: Membership; onLeftGroup: () => void }) {
  const g = m.group!
  const [name,  setName]  = useState(g.name)
  const [desc,  setDesc]  = useState(g.description)
  const [slots, setSlots] = useState(g.maxMembers !== null ? String(g.maxMembers) : '')
  const [saving, setSaving] = useState(false)
  const [saved,  setSaved]  = useState(false)

  async function handleSave(e: React.FormEvent) {
    e.preventDefault()
    setSaving(true)
    const maxMembers = slots.trim() ? parseInt(slots, 10) : null
    await m.updateSettings(name.trim(), desc.trim(), maxMembers)
    setSaving(false)
    setSaved(true)
    setTimeout(() => setSaved(false), 2000)
  }

  const otherMembers = m.members.filter(x => x.role !== 'leader')

  return (
    <>
      <form className={styles.card} onSubmit={handleSave}>
        <p className={styles.sectionTitle}><Crown size={12} style={{ verticalAlign: -1, marginRight: 4 }} /> Group settings</p>
        <div className={styles.field}>
          <label className={styles.label}>Name</label>
          <input className={styles.input} value={name} onChange={e => setName(e.target.value)} maxLength={40} />
        </div>
        <div className={styles.field}>
          <label className={styles.label}>Description</label>
          <textarea className={styles.textarea} value={desc} onChange={e => setDesc(e.target.value)} maxLength={200} />
        </div>
        <div className={styles.field}>
          <label className={styles.label}>Member slots</label>
          <input className={styles.input} type="number" min={m.members.length} max={200} placeholder="Unlimited"
            value={slots} onChange={e => setSlots(e.target.value)} />
        </div>
        <button type="submit" className={styles.primaryBtn} disabled={saving}>
          {saving ? 'Saving…' : saved ? 'Saved ✓' : 'Save Changes'}
        </button>
      </form>

      {otherMembers.length > 0 && (
        <div className={styles.card}>
          <p className={styles.sectionTitle}><Shield size={12} style={{ verticalAlign: -1, marginRight: 4 }} /> Transfer leadership</p>
          {otherMembers.map(x => (
            <div key={x.id} className={styles.memberRow}>
              <Avatar name={x.name} avatar={x.avatar} />
              <div className={styles.memberInfo}>
                <span className={styles.memberName}>{x.name}</span>
                <RoleBadge role={x.role} />
              </div>
              <button className={styles.smallBtn} onClick={() => {
                if (confirm(`Make ${x.name} the leader? You'll become a co-leader.`)) m.transferLeadership(x.id)
              }}>Make Leader</button>
            </div>
          ))}
        </div>
      )}

      <div className={styles.card}>
        <p className={styles.sectionTitle}>Danger zone</p>
        <button className={styles.dangerBtn} onClick={() => {
          if (confirm(`Delete "${g.name}" permanently? This removes it for everyone and can't be undone.`)) {
            m.deleteGroup().then(onLeftGroup)
          }
        }}>
          Delete Group
        </button>
      </div>
    </>
  )
}
