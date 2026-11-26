/**
 * MacroMenu — Electron Main Process
 *
 * Responsibilities:
 *  - Starts an Express HTTP server (port 3030) that:
 *      • Serves the built React frontend
 *      • Provides a REST API for reading/writing recipes and profiles
 *      • Proxies USDA food-search requests so the API key stays server-side
 *  - Creates the Electron browser window
 *  - Handles IPC calls from the renderer (image picker, network info)
 */

import { app, BrowserWindow, ipcMain, dialog } from 'electron'
import * as path from 'path'
import * as fs from 'fs'
import * as os from 'os'
// @ts-ignore
import express from 'express'
// @ts-ignore
import cors from 'cors'
import Store from 'electron-store'

// ── Persistent key/value store (saved to the user's AppData folder) ───────────
const store = new Store()
const PORT = 3030
const IS_DEV = process.env.NODE_ENV === 'development'

// Binds to localhost only unless the user explicitly opts into LAN access
// (e.g. to reach the app from a tablet on the same Wi-Fi). Previously this
// always bound to 0.0.0.0 with wide-open CORS, which meant ANY device on the
// network — or any ordinary website visited in a browser on that network,
// via a cross-origin fetch() — could read or overwrite the user's recipes
// and profiles with zero authentication. Opt in deliberately, and only on a
// network you trust.
const ALLOW_LAN = process.env.MACROMENU_ALLOW_LAN === '1'
const BIND_HOST = ALLOW_LAN ? '0.0.0.0' : '127.0.0.1'

// ── Express server setup ──────────────────────────────────────────────────────
const server = express()

// CORS is only ever needed in dev, where the renderer is served from the Vite
// dev server (port 5173) and talks cross-origin to this server (port 3030).
// In production — whether local-only or LAN mode — the renderer is always
// served BY this same server, so every request is same-origin and needs no
// CORS headers at all. Omitting CORS in production (rather than the previous
// bare `cors()`, which defaults to reflecting any origin) means no other
// website can read these endpoints' responses cross-origin.
if (IS_DEV) {
  server.use(cors({ origin: 'http://localhost:5173' }))
}

server.use(express.json({ limit: '50mb' })) // 50 MB limit to allow base64 images

// Baseline security headers on every response.
server.use((_req: any, res: any, next: any) => {
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('X-Frame-Options', 'DENY')
  res.setHeader('Referrer-Policy', 'no-referrer')
  next()
})

// Simple per-IP rate limit on the API routes — bounds both storage-spam
// (POST /api/recipes et al. with no auth) and free-riding on the proxied
// USDA/Spoonacular quota. A single household app doesn't need anything
// fancier than an in-memory sliding window.
const RATE_LIMIT_WINDOW_MS = 60_000
const RATE_LIMIT_MAX = 60
const requestLog = new Map<string, number[]>()

function rateLimit(req: any, res: any, next: any) {
  const ip = req.ip || req.socket?.remoteAddress || 'unknown'
  const now = Date.now()
  const recent = (requestLog.get(ip) ?? []).filter((t: number) => now - t < RATE_LIMIT_WINDOW_MS)
  if (recent.length >= RATE_LIMIT_MAX) {
    res.status(429).json({ error: 'Too many requests — slow down.' })
    return
  }
  recent.push(now)
  requestLog.set(ip, recent)
  next()
}

server.use('/api', rateLimit)

// Serve the compiled React app as static files (production only)
const rendererPath = path.join(__dirname, '../../../dist/renderer')
server.use(express.static(rendererPath))

// ── Recipes API ───────────────────────────────────────────────────────────────

// GET /api/recipes — returns the full recipe list
server.get('/api/recipes', (_req: any, res: any) => {
  res.json(store.get('recipes', []))
})

// POST /api/recipes — replaces the full recipe list
server.post('/api/recipes', (req: any, res: any) => {
  store.set('recipes', req.body)
  res.json({ ok: true })
})

// ── User Profiles API ─────────────────────────────────────────────────────────

// GET /api/profiles — returns all user profiles
server.get('/api/profiles', (_req: any, res: any) => {
  res.json(store.get('profiles', []))
})

// POST /api/profiles — replaces the full profiles list
server.post('/api/profiles', (req: any, res: any) => {
  store.set('profiles', req.body)
  res.json({ ok: true })
})

// ── USDA Food Search Proxy ────────────────────────────────────────────────────
// The API key lives in .env on the server — it is never sent to the browser.
// GET /api/food-search?query=chicken
server.get('/api/food-search', async (req: any, res: any) => {
  const { query } = req.query
  if (!query || typeof query !== 'string') return res.json(null)

  const apiKey = process.env.USDA_KEY || 'DEMO_KEY'
  const url = `https://api.nal.usda.gov/fdc/v1/foods/search`
             + `?query=${encodeURIComponent(query)}&pageSize=5&api_key=${apiKey}`
  try {
    const response = await fetch(url)
    const json = await response.json()
    res.json(json)
  } catch {
    res.json(null)
  }
})

// ── Spoonacular Recipe Search Proxy ──────────────────────────────────────────
// Keeps the Spoonacular API key server-side.
// GET /api/spoonacular-search?type=breakfast&number=10&...
server.get('/api/spoonacular-search', async (req: any, res: any) => {
  const apiKey = process.env.SPOONACULAR_KEY || ''
  if (!apiKey) return res.json({ results: [] })

  const qs = new URLSearchParams(req.query as Record<string, string>)
  qs.set('apiKey', apiKey)

  try {
    const response = await fetch(
      `https://api.spoonacular.com/recipes/complexSearch?${qs}`
    )
    const json = await response.json()
    res.json(json)
  } catch {
    res.json({ results: [] })
  }
})

// SPA fallback — any unknown route serves index.html (needed for browser clients)
server.use((_req: any, res: any) => {
  res.sendFile(path.join(rendererPath, 'index.html'))
})

// ── Helpers ───────────────────────────────────────────────────────────────────

/** Returns the machine's local IPv4 address (e.g. 192.168.1.10). */
function getLocalIP(): string {
  const interfaces = os.networkInterfaces()
  for (const name of Object.values(interfaces)) {
    for (const iface of (name || [])) {
      if (iface.family === 'IPv4' && !iface.internal) return iface.address
    }
  }
  return 'localhost'
}

// ── Electron window ───────────────────────────────────────────────────────────

function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 360,
    minHeight: 600,
    backgroundColor: '#1a1a1a',
    titleBarStyle: 'hidden',
    titleBarOverlay: {
      color: '#1a1a1a',
      symbolColor: '#ffffff',
      height: 36,
    },
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,  // security: renderer can't access Node APIs directly
      nodeIntegration: false,  // security: no require() in renderer
      // webSecurity intentionally left at its default (true) — disabling it
      // drops the renderer's same-origin policy and mixed-content checks
      // entirely, which Electron's own docs warn against doing in a shipped
      // app. Nothing in this renderer needs cross-origin fetch/XHR access;
      // images/iframes load fine with the default on.
    },
  })

  if (process.env.NODE_ENV === 'development') {
    // Dev: load from Vite dev server for hot-reload
    win.loadURL('http://localhost:5173')
    win.webContents.openDevTools()
  } else {
    // Production: load from our own Express server
    win.loadURL(`http://localhost:${PORT}`)
  }

  // Expose the local network address so the renderer can show a QR/link for
  // tablets — only meaningful (and only reachable) when LAN mode is enabled.
  ipcMain.handle('get-network-info', () => ({
    ip: ALLOW_LAN ? getLocalIP() : null,
    port: PORT,
    lanEnabled: ALLOW_LAN,
  }))
}

// ── App lifecycle ─────────────────────────────────────────────────────────────

app.whenReady().then(() => {
  // Start Express first, create the window only after the server is ready
  server.listen(PORT, BIND_HOST, () => {
    console.log(`MacroMenu server  →  http://localhost:${PORT}`)
    if (ALLOW_LAN) {
      console.log(`Network access    →  http://${getLocalIP()}:${PORT}  (MACROMENU_ALLOW_LAN=1 — only use this on a trusted network)`)
    } else {
      console.log('Network access    →  disabled (set MACROMENU_ALLOW_LAN=1 to allow other devices on your network to reach this app)')
    }
    createWindow()
  })

  // macOS: re-create window when dock icon is clicked and no windows are open
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      server.listen(PORT, BIND_HOST, () => createWindow())
    }
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

// ── IPC: Image picker ─────────────────────────────────────────────────────────
// Opens a native file dialog and returns the chosen image as a base64 data URL.
ipcMain.handle('pick-image', async () => {
  const result = await dialog.showOpenDialog({
    properties: ['openFile'],
    filters: [{ name: 'Images', extensions: ['jpg', 'jpeg', 'png', 'webp', 'gif'] }],
  })

  if (result.canceled || result.filePaths.length === 0) return null

  const filePath = result.filePaths[0]
  const data = fs.readFileSync(filePath)
  const ext  = path.extname(filePath).slice(1).toLowerCase()
  const mime = ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : `image/${ext}`
  return `data:${mime};base64,${data.toString('base64')}`
})
