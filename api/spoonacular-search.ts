/**
 * Vercel serverless function — mirrors src/main/index.ts's
 * /api/spoonacular-search proxy for the static web build, so the web
 * deployment no longer needs to ship VITE_SPOONACULAR_KEY in the client
 * bundle. Set SPOONACULAR_KEY as a server-side env var in the Vercel
 * project settings — it is never sent to the browser.
 */
export default async function handler(req: any, res: any) {
  const apiKey = process.env.SPOONACULAR_KEY || ''
  if (!apiKey) return res.status(200).json({ results: [] })

  const qs = new URLSearchParams(req.query as Record<string, string>)
  qs.set('apiKey', apiKey)

  try {
    const response = await fetch(`https://api.spoonacular.com/recipes/complexSearch?${qs}`)
    const json = await response.json()
    res.status(200).json(json)
  } catch {
    res.status(200).json({ results: [] })
  }
}
