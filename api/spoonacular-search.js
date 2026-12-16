/**
 * Vercel serverless function — mirrors src/main/index.ts's
 * /api/spoonacular-search proxy for the static web build, so the Spoonacular
 * key stays server-side. Set SPOONACULAR_KEY as a Vercel project environment
 * variable. Plain CommonJS for the same reason as food-search.js.
 */
module.exports = async function handler(req, res) {
  const apiKey = process.env.SPOONACULAR_KEY || ''
  if (!apiKey) return res.status(200).json({ results: [] })

  const qs = new URLSearchParams(req.query || {})
  qs.set('apiKey', apiKey)

  try {
    const response = await fetch(`https://api.spoonacular.com/recipes/complexSearch?${qs}`)
    const json = await response.json()
    res.status(200).json(json)
  } catch {
    res.status(200).json({ results: [] })
  }
}
