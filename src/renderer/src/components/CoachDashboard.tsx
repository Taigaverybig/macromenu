/**
 * CoachDashboard — a coach's shareable code, pending client requests, and a
 * grid of linked clients (target vs. actual-today at a glance). Clicking a
 * client opens ClientDetail for their full daily log + messaging.
 */
import React, { useState } from 'react'
import { X, Copy, Check, Ban } from 'lucide-react'
import { useCoachClients, ClientSummary } from '../store/coachStore'
import { useFoodLog, todayLocalDate } from '../store/foodLog'
import { calcMacroTargets } from '../lib/macroTargets'
import { Recipe } from '../types'
import ClientDetail from './ClientDetail'
import styles from './CoachDashboard.module.css'

interface Props {
  coachId: string
  coachName: string
  coachAvatar: string | null
  coachCode: string | null
  myRecipes?: Recipe[]
  onClose: () => void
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

function formatLastActive(iso: string | null): string {
  if (!iso) return 'No activity logged yet'
  const mins = Math.floor((Date.now() - new Date(iso).getTime()) / 60_000)
  if (mins < 1) return 'Active just now'
  if (mins < 60) return `Active ${mins}m ago`
  const hours = Math.floor(mins / 60)
  if (hours < 24) return `Active ${hours}h ago`
  return `Active ${Math.floor(hours / 24)}d ago`
}

export default function CoachDashboard({ coachId, coachName, coachAvatar, coachCode, myRecipes, onClose }: Props) {
  const { loading, clients, pendingRequests, acceptRequest, declineRequest } = useCoachClients(coachId)
  const [selected, setSelected] = useState<ClientSummary | null>(null)

  if (selected) {
    return (
      <ClientDetail
        client={selected}
        coachId={coachId}
        coachName={coachName}
        coachAvatar={coachAvatar}
        myRecipes={myRecipes}
        onBack={() => setSelected(null)}
        onClose={onClose}
      />
    )
  }

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <h1 className={styles.title}>Coach Dashboard</h1>
        <button className={styles.closeBtn} onClick={onClose}><X size={22} /></button>
      </div>

      <div className={styles.body}>

        {coachCode && (
          <div className={styles.card}>
            <p className={styles.sectionTitle}>Your coach code</p>
            <div className={styles.codeCard}>
              <div>
                <span className={styles.codeValue}>{coachCode}</span>
                <p className={styles.codeHint}>Share this with clients so they can request to link with you.</p>
              </div>
              <button className={styles.copyBtn} onClick={() => navigator.clipboard.writeText(coachCode)}>
                <Copy size={13} style={{ marginRight: 4, verticalAlign: -2 }} /> Copy
              </button>
            </div>
          </div>
        )}

        {pendingRequests.length > 0 && (
          <div className={styles.card}>
            <p className={styles.sectionTitle}>Requests</p>
            {pendingRequests.map(r => (
              <div key={r.id} className={styles.requestRow}>
                <Avatar name={r.name} avatar={r.avatar} />
                <span className={styles.name}>{r.name}</span>
                <div className={styles.requestActions}>
                  <button className={styles.acceptBtn} onClick={() => acceptRequest(r.id)}>
                    <Check size={13} style={{ verticalAlign: -2 }} /> Accept
                  </button>
                  <button className={styles.declineBtn} onClick={() => declineRequest(r.id)}>
                    <Ban size={13} style={{ verticalAlign: -2 }} /> Decline
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        <div className={styles.card}>
          <p className={styles.sectionTitle}>Clients</p>
          {loading && <p className={styles.empty}>Loading…</p>}
          {!loading && clients.length === 0 && <p className={styles.empty}>No clients linked yet. Share your code to get started.</p>}
          {!loading && clients.length > 0 && (
            <div className={styles.clientGrid}>
              {clients.map(c => <ClientCard key={c.id} client={c} onClick={() => setSelected(c)} />)}
            </div>
          )}
        </div>

      </div>
    </div>
  )
}

function ClientCard({ client, onClick }: { client: ClientSummary; onClick: () => void }) {
  const log = useFoodLog(client.id, todayLocalDate())
  const targets = client.profileData ? calcMacroTargets(client.profileData) : null
  const pct = targets ? Math.min(100, Math.round((log.totals.calories / targets.dailyCalories) * 100)) : 0

  return (
    <button className={styles.clientCard} onClick={onClick}>
      <div className={styles.clientCardTop}>
        <Avatar name={client.name} avatar={client.avatar} />
        <div>
          <span className={styles.clientName}>{client.name}</span>
          <span className={styles.clientActivity}>{formatLastActive(client.lastActiveAt)}</span>
        </div>
      </div>
      <div className={styles.clientCalRow}>
        {Math.round(log.totals.calories)}{targets ? ` / ${targets.dailyCalories}` : ''} kcal today
      </div>
      {targets && <div className={styles.clientBarTrack}><div className={styles.clientBarFill} style={{ width: `${pct}%` }} /></div>}
    </button>
  )
}
