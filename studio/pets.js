import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const dataDir = path.join(here, 'data')
const raw = JSON.parse(fs.readFileSync(path.join(dataDir, 'pets.json'), 'utf8'))
const curatedIds = new Set(JSON.parse(fs.readFileSync(path.join(dataDir, 'curated.json'), 'utf8')))

export const CATEGORIES = ['Regular', 'Huge', 'Titanic', 'Gargantuan']
export const RARITY_ORDER = ['Basic', 'Rare', 'Epic', 'Legendary', 'Mythical', 'Exotic', 'Divine', 'Exclusive']

const byId = new Map(raw.pets.map((p) => [p.id, p]))
const curated = raw.pets.filter((p) => curatedIds.has(p.id))
const byCategory = {}
for (const cat of CATEGORIES) byCategory[cat] = raw.pets.filter((p) => p.category === cat)

export const petCount = raw.pets.length
export const curatedCount = curated.length
export const allPets = raw.pets

export const categoryLabel = (p) => (p.category === 'Regular' ? 'Regular' : p.category)

export function petSummary(pet, variant = 'regular') {
  if (!pet) return null
  return {
    id: pet.id,
    name: pet.name,
    category: pet.category,
    rarity: pet.rarity,
    rarityNumber: pet.rarityNumber,
    thumbnail: pet.thumbnail,
    goldenThumbnail: pet.goldenThumbnail,
    description: pet.description,
    variant,
    useGoldenArt: variant === 'golden' && Boolean(pet.goldenThumbnail),
  }
}

export function searchPets({ q = '', category = '', rarity = '', limit = 60, offset = 0 } = {}) {
  const needle = String(q).trim().toLowerCase()
  let list = raw.pets
  if (category) list = list.filter((p) => p.category.toLowerCase() === String(category).toLowerCase())
  if (rarity) list = list.filter((p) => p.rarity.toLowerCase() === String(rarity).toLowerCase())
  if (needle) {
    list = list.filter(
      (p) =>
        p.name.toLowerCase().includes(needle) ||
        p.id.toLowerCase().includes(needle) ||
        p.description.toLowerCase().includes(needle),
    )
  }
  const sorted = [...list].sort((a, b) => {
    const ac = curatedIds.has(a.id) ? 0 : 1
    const bc = curatedIds.has(b.id) ? 0 : 1
    if (ac !== bc) return ac - bc
    return a.name.localeCompare(b.name)
  })
  const total = sorted.length
  const slice = sorted.slice(Number(offset) || 0, (Number(offset) || 0) + Math.min(Number(limit) || 60, 200))
  return {
    total,
    pets: slice.map((p) => ({
      ...petSummary(p),
      cached: curatedIds.has(p.id),
      variantAvailability: p.variantAvailability,
    })),
  }
}

export function getPet(id) {
  return byId.get(id) || null
}

export function getFeatured() {
  return curated.slice(0, 16).map((p) => ({ ...petSummary(p), cached: true }))
}

const VARIANT_KEYS = ['regular', 'golden', 'rainbow', 'shiny']

export function rollVariant(weights = {}, rng = Math.random) {
  const safe = {}
  let total = 0
  for (const k of VARIANT_KEYS) {
    const v = Math.max(0, Number(weights[k]) || 0)
    safe[k] = v
    total += v
  }
  if (total <= 0) return 'regular'
  let roll = rng() * total
  for (const k of VARIANT_KEYS) {
    roll -= safe[k]
    if (roll <= 0) return k
  }
  return 'regular'
}

const MODE_TABLE = {
  mixed: [
    ['Regular', 54],
    ['Huge', 30],
    ['Titanic', 13],
    ['Gargantuan', 3],
  ],
  classic: [['Regular', 100]],
  huge: [
    ['Huge', 72],
    ['Titanic', 25],
    ['Gargantuan', 3],
  ],
  titanic: [
    ['Titanic', 72],
    ['Gargantuan', 28],
  ],
  any: CATEGORIES.map((c) => [c, 25]),
}

function weightedCategoryPool(mode, rng) {
  const table = MODE_TABLE[mode] || MODE_TABLE.mixed
  const total = table.reduce((n, [, w]) => n + w, 0)
  let roll = rng() * total
  for (const [cat, w] of table) {
    roll -= w
    if (roll <= 0) return byCategory[cat].length ? byCategory[cat] : byCategory.Regular
  }
  return byCategory.Regular
}

export function randomPet({ mode = 'mixed', variantWeights = {}, usedIds = new Set(), rng = Math.random } = {}) {
  const variant = rollVariant(variantWeights, rng)
  let pool = weightedCategoryPool(mode, rng)
  const curatedPool = pool.filter((p) => curatedIds.has(p.id))
  if (curatedPool.length) pool = curatedPool
  if (!pool.length) pool = raw.pets

  let available = pool.filter((p) => !usedIds.has(p.id))
  if (!available.length) available = curated.filter(p => !usedIds.has(p.id))
  if (!available.length) available = pool
  const pet = available[Math.floor(rng() * available.length)]
  return { pet, variant }
}

export function makeAssignment(opts = {}) {
  const { pet, variant } = randomPet(opts)
  return petSummary(pet, variant)
}

export function assignSpecific(id, variant) {
  const pet = getPet(id)
  if (!pet) return null
  return petSummary(pet, VARIANT_KEYS.includes(variant) ? variant : 'regular')
}

const CATEGORY_BONUS = { Regular: 0, Huge: 34, Titanic: 120, Gargantuan: 260 }
const VARIANT_BONUS = { regular: 0, golden: 2, rainbow: 3.5, shiny: 5 }

export function petScore(pet) {
  if (!pet) return 1
  const rarity = pet.rarity === 'Exclusive' ? 9 : Number(pet.rarityNumber) || 1
  return (
    4 +
    rarity * 2 +
    (CATEGORY_BONUS[pet.category] || 0) +
    (VARIANT_BONUS[pet.variant] || 0) +
    (pet.category === 'Titanic' ? 12 : 0)
  )
}

export { curated, curatedIds, byCategory }
