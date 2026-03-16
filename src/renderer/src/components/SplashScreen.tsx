/**
 * SplashScreen — startup animation shown once on every app load.
 * The app icon pops in, then "Let's eat" waves in letter by letter.
 */
import React, { useState, useEffect } from 'react'
import { UtensilsCrossed } from 'lucide-react'
import styles from './SplashScreen.module.css'

interface Props {
  onDone: () => void
}

const PHRASE = "Let's eat"

export default function SplashScreen({ onDone }: Props) {
  const [fading, setFading] = useState(false)

  useEffect(() => {
    // Start fade-out after animation completes, then unmount
    const t1 = setTimeout(() => setFading(true), 1800)
    const t2 = setTimeout(onDone, 2150)
    return () => { clearTimeout(t1); clearTimeout(t2) }
  }, [onDone])

  return (
    <div className={[styles.splash, fading ? styles.splashFade : ''].filter(Boolean).join(' ')}>
      <div className={styles.content}>

        {/* "Let's eat" — each letter waves in individually */}
        <div className={styles.phrase}>
          {PHRASE.split('').map((char, i) =>
            char === ' '
              ? <span key={i} className={styles.space} />
              : (
                <span
                  key={i}
                  className={styles.letter}
                  style={{ animationDelay: `${0.35 + i * 0.08}s` }}
                >
                  {char}
                </span>
              )
          )}
        </div>

        {/* App icon — pops in first */}
        <div className={styles.icon}>
          <UtensilsCrossed size={38} />
        </div>

      </div>
    </div>
  )
}
