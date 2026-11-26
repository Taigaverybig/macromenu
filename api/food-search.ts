/**
 * Vercel serverless function — mirrors src/main/index.ts's /api/food-search
 * proxy for the static web build, so the web deployment no longer needs to
 * ship VITE_USDA_KEY in the client bundle (anyone could previously extract
 * it from the network tab or the built JS and burn the free-tier quota
 * outside the app). Set USDA_KEY as a server-side env var in the Vercel
 * project settings — it is never sent to the browser.
 */
export default async function handler(req: any, res: any) {
  const query = req.query?.query
  if (!query || typeof query !== 'string') return res.status(200).json(null)

  const apiKey = process.env.USDA_KEY || 'DEMO_KEY'
  const url = `https://api.nal.usda.gov/fdc/v1/foods/search`
            + `?query=${encodeURIComponent(query)}&pageSize=5&api_key=${apiKey}`
  try {
    const response = await fetch(url)
    const json = await response.json()
    res.status(200).json(json)
  } catch {
    res.status(200).json(null)
  }
}
