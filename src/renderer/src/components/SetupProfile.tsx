/**
 * SetupProfile — first-run screen shown when the device has no saved profile.
 * The user enters their name and optionally picks an avatar photo.
 */
import React, { useState, useRef } from 'react'
import { UtensilsCrossed, Camera } from 'lucide-react'
import styles from './SetupProfile.module.css'

interface Props {
  onCreate: (name: string, avatar: string | null) => void
}

export default function SetupProfile({ onCreate }: Props) {
  const [name,   setName]   = useState('')
  const [avatar, setAvatar] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = ev => setAvatar(ev.target?.result as string)
    reader.readAsDataURL(file)
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (name.trim()) onCreate(name.trim(), avatar)
  }

  return (
    <div className={styles.page}>

      {/* Logo */}
      <div className={styles.logoWrap}>
        <div className={styles.logoIcon}><UtensilsCrossed size={28} /></div>
        <span className={styles.logoText}>MacroMenu</span>
      </div>

      <h1 className={styles.title}>Who are you?</h1>
      <p className={styles.sub}>Create your profile — one per device</p>

      <form className={styles.form} onSubmit={handleSubmit}>

        {/* Avatar picker */}
        <button
          type="button"
          className={styles.avatarBtn}
          onClick={() => fileRef.current?.click()}
        >
          {avatar
            ? <img src={avatar} alt="avatar" className={styles.avatarImg} />
            : <span className={styles.avatarInitial}>{name[0]?.toUpperCase() || '?'}</span>
          }
          <div className={styles.avatarOverlay}><Camera size={18} /></div>
        </button>

        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          onChange={handleFile}
          style={{ display: 'none' }}
        />

        {/* Name */}
        <input
          className={styles.input}
          placeholder="Your name"
          value={name}
          onChange={e => setName(e.target.value)}
          maxLength={30}
          autoFocus
        />

        <button type="submit" className={styles.submitBtn} disabled={!name.trim()}>
          Get Started
        </button>

      </form>
    </div>
  )
}
