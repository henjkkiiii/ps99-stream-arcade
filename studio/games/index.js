import {festival} from './festival.js'
import racing from './racing.js'
import royale from './royale.js'
import tiles from './tiles.js'
import tournament from './tournament.js'
const modes = { racing, royale, tiles, tournament, ...festival }
// One round per game: every round ends with exactly one winner, no points.
export const engines = modes
export const GAME_ORDER = Object.keys(engines)
