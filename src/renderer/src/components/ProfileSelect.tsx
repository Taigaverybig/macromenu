import React, { useState, useRef } from 'react'
import { UserProfile } from '../types'
import styles from './ProfileSelect.module.css'

interface Props {
  profiles: UserProfile[]
  onSelect: (id: string) => void
  onAdd: (name: string, avatar: string | null) => void
  onDelete: (id: string) => void
  onEditName: (id: string, name: string) => void
}

export default function ProfileSelect({ profiles, onSelect, onAdd, onDelete, onEditName }: Props) {
  const [adding, setAdding] = useState(false)
  const [newName, setNewName] = useState('')
  const [newAvatar, setNewAvatar] = useState<string | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editName, setEditName] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)
  const editFileRef = useRef<HTMLInputElement>(null)

  function pickAvatar(e: React.ChangeEvent<HTMLInputElement>, cb: (data: string) => void) {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = ev => cb(ev.target?.result as string)
    reader.readAsDataURL(file)
  }

  function handleAdd() {
    if (!newName.trim()) return
    onAdd(newName.trim(), newAvatar)
    setNewName('')
    setNewAvatar(null)
    setAdding(false)
  }

  function handleEditSave(p: UserProfile) {
    onEditName(p.id, editName.trim() || p.name)
    setEditingId(null)
  }

  return (
    <div className={styles.overlay}>
      <div className={styles.logo}>
        <span className={styles.logoIcon}>🍴</span>
        <span className={styles.logoText}>MACROMENU</span>
      </div>

      <h1 className={styles.heading}>Who's eating?</h1>

      <div className={styles.grid}>
        {profiles.map(p => (
          <div key={p.id} className={styles.profileCard} onClick={() => editingId === p.id ? undefined : onSelect(p.id)}>
            <div className={styles.avatarWrap}>
              {p.avatar
                ? <img src={p.avatar} alt={p.name} className={styles.avatarImg} />
                : <div className={styles.avatarPlaceholder}>{p.name[0]?.toUpperCase()}</div>
              }
              <button
                className={styles.editBtn}
                onClick={e => { e.stopPropagation(); setEditingId(p.id); setEditName(p.name) }}
                title="Edit"
              >✎</button>
            </div>

            {editingId === p.id ? (
              <div className={styles.editForm} onClick={e => e.stopPropagation()}>
                <input
                  className={styles.nameInput}
                  value={editName}
                  onChange={e => setEditName(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && handleEditSave(p)}
                  autoFocus
                />
                <div className={styles.editActions}>
                  <button className={styles.saveBtn} onClick={() => handleEditSave(p)}>Save</button>
                  <button className={styles.deleteBtn} onClick={() => { onDelete(p.id); setEditingId(null) }}>Delete</button>
                  <button className={styles.cancelBtn} onClick={() => setEditingId(null)}>✕</button>
                </div>
                <label className={styles.changeAvatarBtn}>
                  Change photo
                  <input ref={editFileRef} type="file" accept="image/*" style={{ display: 'none' }}
                    onChange={e => pickAvatar(e, data => onEditName(p.id, data))} />
                </label>
              </div>
            ) : (
              <p className={styles.profileName}>{p.name}</p>
            )}
          </div>
        ))}

        {adding ? (
          <div className={styles.profileCard}>
            <div
              className={styles.avatarPlaceholder}
              style={{ cursor: 'pointer' }}
              onClick={() => fileRef.current?.click()}
            >
              {newAvatar
                ? <img src={newAvatar} alt="avatar" className={styles.avatarImg} />
                : <span style={{ fontSize: 32 }}>+</span>
              }
            </div>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              style={{ display: 'none' }}
              onChange={e => pickAvatar(e, setNewAvatar)}
            />
            <input
              className={styles.nameInput}
              placeholder="Name"
              value={newName}
              onChange={e => setNewName(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && handleAdd()}
              autoFocus
            />
            <div className={styles.editActions}>
              <button className={styles.saveBtn} onClick={handleAdd}>Add</button>
              <button className={styles.cancelBtn} onClick={() => { setAdding(false); setNewName(''); setNewAvatar(null) }}>✕</button>
            </div>
          </div>
        ) : (
          <div className={styles.profileCard} onClick={() => setAdding(true)}>
            <div className={styles.addCard}>
              <span className={styles.addIcon}>+</span>
            </div>
            <p className={styles.profileName}>Add Profile</p>
          </div>
        )}
      </div>
    </div>
  )
}
