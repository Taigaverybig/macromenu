/**
 * Vercel serverless function — mirrors src/main/index.ts's /api/food-search
 * proxy for the static web build, so the USDA key stays server-side. Set
 * USDA_KEY as a Vercel project environment variable.
 *
 * Plain CommonJS on purpose: the repo's tsconfig emits ES modules while
 * package.json has no "type": "module", so a TypeScript version compiled to
 * `export default` that Node then refused to load (FUNCTION_INVOCATION_FAILED).
 */
module.exports = async function handler(req, res) {
  const query = req.query && req.query.query
  if (!query || typeof query !== 'string') return res.status(200).json(null)

  const apiKey = process.env.USDA_KEY || 'DEMO_KEY'
  const url = 'https://api.nal.usda.gov/fdc/v1/foods/search'
            + `?query=${encodeURIComponent(query)}&pageSize=5&api_key=${apiKey}`
  try {
    const response = await fetch(url)
    const json = await response.json()
    res.status(200).json(json)
  } catch {
    res.status(200).json(null)
  }
}
