import {festival} from './festival.js'
import racing from './racing.js'
import royale from './royale.js'
import tiles from './tiles.js'
import tournament from './tournament.js'
export const engines = { racing, royale, tiles, tournament, ...festival }
export const GAME_ORDER = Object.keys(engines)
