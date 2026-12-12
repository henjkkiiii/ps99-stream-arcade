import path from 'node:path'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
export const DATA_DIR = path.join(here, 'data')
export const PET_CACHE_DIR = path.join(DATA_DIR, 'pet-cache')
export const PETS_FILE = path.join(DATA_DIR, 'pets.json')
export const CURATED_FILE = path.join(DATA_DIR, 'curated.json')

export const RUNTIME_DIR = process.env.DATA_DIR
  ? path.resolve(process.env.DATA_DIR)
  : path.join(DATA_DIR, 'runtime')
export const RUNTIME_CACHE_DIR = path.join(RUNTIME_DIR, 'pet-cache')
export const SETTINGS_FILE = path.join(RUNTIME_DIR, 'settings.json')
export const SESSION_FILE = path.join(RUNTIME_DIR, 'session.json')
export const HISTORY_FILE = path.join(RUNTIME_DIR, 'history.json')

fs.mkdirSync(RUNTIME_DIR, { recursive: true })
fs.mkdirSync(RUNTIME_CACHE_DIR, { recursive: true })
