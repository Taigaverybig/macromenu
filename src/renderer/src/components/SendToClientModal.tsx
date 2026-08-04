/**
 * SendToClientModal — a coach picks which linked client should receive a
 * snapshot of the recipe currently being viewed/edited.
 */
import React, { useState } from 'react'
import { X, Check } from 'lucide-react'
import { Recipe } from '../types'
import { ClientSummary, sendRecipeToClient } from '../store/coachStore'
import styles from './SendToClientModal.module.css'

interface Props {
  recipe: Recipe
  clients: ClientSummary[]
  coachId: string
  coachName: string
  coachAvatar: string | null
  onClose: () => void
}

export default function SendToClientModal({ recipe, clients, coachId, coachName, coachAvatar, onClose }: Props) {
  const [sentTo, setSentTo] = useState<Set<string>>(new Set())
  const [errorFor, setErrorFor] = useState<string | null>(null)

  async function handleSend(clientId: string) {
    setErrorFor(null)
    const err = await sendRecipeToClient(coachId, clientId, recipe, coachName, coachAvatar)
    if (err) { setErrorFor(clientId); return }
    setSentTo(prev => new Set(prev).add(clientId))
  }

  return (
    <div className={styles.overlay} onClick={onClose}>
      <div className={styles.modal} onClick={e => e.stopPropagation()}>
        <div className={styles.header}>
          <div>
            <h2 className={styles.title}>Send "{recipe.name}"</h2>
            <p className={styles.sub}>Choose a client to send this recipe to</p>
          </div>
          <button className={styles.closeBtn} onClick={onClose}><X size={18} /></button>
        </div>

        <div className={styles.list}>
          {clients.length === 0 && <p className={styles.empty}>No linked clients yet.</p>}
          {clients.map(c => {
            const sent = sentTo.has(c.id)
            return (
              <button
                key={c.id}
                type="button"
                className={styles.clientRow}
                disabled={sent}
                onClick={() => handleSend(c.id)}
              >
                <div className={styles.avatar}>
                  {c.avatar
                    ? <img src={c.avatar} alt={c.name} className={styles.avatarImg} />
                    : <span className={styles.avatarInitial}>{c.name[0]?.toUpperCase() ?? '?'}</span>
                  }
                </div>
                <span className={styles.name}>{c.name}</span>
                {sent && <span className={styles.status}><Check size={13} style={{ verticalAlign: -2 }} /> Sent</span>}
                {errorFor === c.id && <span className={styles.statusError}>Failed — try again</span>}
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}
