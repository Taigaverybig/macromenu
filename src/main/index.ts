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

// ── Express server setup ──────────────────────────────────────────────────────
const server = express()
server.use(cors())
server.use(express.json({ limit: '50mb' })) // 50 MB limit to allow base64 images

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
      webSecurity: false,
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

  // Expose the local network address so the renderer can show a QR/link for tablets
  ipcMain.handle('get-network-info', () => ({
    ip: getLocalIP(),
    port: PORT,
  }))
}

// ── App lifecycle ─────────────────────────────────────────────────────────────

app.whenReady().then(() => {
  // Start Express first, create the window only after the server is ready
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`MacroMenu server  →  http://localhost:${PORT}`)
    console.log(`Network access    →  http://${getLocalIP()}:${PORT}`)
    createWindow()
  })

  // macOS: re-create window when dock icon is clicked and no windows are open
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      server.listen(PORT, '0.0.0.0', () => createWindow())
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
