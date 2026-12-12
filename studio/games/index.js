import {asSeries} from './series.js'
import {festival} from './festival.js'
import racing from './racing.js'
import royale from './royale.js'
import tiles from './tiles.js'
import tournament from './tournament.js'
const modes = { racing, royale, tiles, tournament, ...festival }
export const engines = Object.fromEntries(Object.entries(modes).map(([k,v])=>[k,asSeries(v)]))
export const GAME_ORDER = Object.keys(engines)
