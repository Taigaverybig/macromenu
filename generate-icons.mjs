// Generates icon-192.png and icon-512.png from icon.svg
// Run once with: node generate-icons.mjs

import sharp from 'sharp'
import { readFileSync } from 'fs'
import { join, dirname } from 'path'
import { fileURLToPath } from 'url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const svgPath   = join(__dirname, 'src/renderer/public/icon.svg')
const outDir    = join(__dirname, 'src/renderer/public')
const svg       = readFileSync(svgPath)

await sharp(svg).resize(192, 192).png().toFile(join(outDir, 'icon-192.png'))
await sharp(svg).resize(512, 512).png().toFile(join(outDir, 'icon-512.png'))

console.log('✓ Generated icon-192.png and icon-512.png')
