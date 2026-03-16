import React, { useState } from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import SplashScreen from './components/SplashScreen'
import './index.css'

function Root() {
  const [splashDone, setSplashDone] = useState(false)
  return splashDone
    ? <App />
    : <SplashScreen onDone={() => setSplashDone(true)} />
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <Root />
  </React.StrictMode>
)

// Register service worker and watch for new versions
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').then(reg => {

      // Called when a new service worker is found (= new Vercel deployment)
      reg.addEventListener('updatefound', () => {
        const newWorker = reg.installing
        if (!newWorker) return

        newWorker.addEventListener('statechange', () => {
          // 'installed' + an existing controller = update is ready, show banner
          if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
            window.dispatchEvent(new Event('sw-update-available'))
          }
        })
      })
    })
    // NOTE: We do NOT add a global 'controllerchange' reload listener here —
    // that event also fires on the very first load (when the SW takes control
    // for the first time), which would cause an infinite reload loop.
    // Instead, the reload is triggered from handleUpdate() in App.tsx.
  })
}
