import { baseState, makeWinner, shuffle, snapshotParticipant } from './util.js'

const defaults = { floor: 'auto', speed: 'normal' }

const FLOORS = {
  auto: null,
  cozy: { cols: 7, rows: 5 },
  grand: { cols: 10, rows: 6 },
}

function create(ctx) {
  const { participants, settings, startAt } = ctx
  const speed = settings.speed === 'fast' ? 850 : settings.speed === 'slow' ? 1700 : 1150
  let dims = FLOORS[settings.floor] || FLOORS.auto
  if (participants.length > 48) dims = { cols: 16, rows: 9 }
  if (!dims) dims = participants.length > 20 ? { cols: 11, rows: 7 } : { cols: 10, rows: 7 }
  while (dims.cols * dims.rows < participants.length) dims = { cols: dims.cols + 1, rows: dims.rows }

  const tiles = []
  for (let r = 0; r < dims.rows; r++) {
    for (let c = 0; c < dims.cols; c++) {
      tiles.push({
        i: r * dims.cols + c,
        row: r,
        col: c,
        alive: true,
        removedAt: null,
        removedRound: null,
        shade: (r + c) % 2,
      })
    }
  }
  const slots = shuffle(tiles.map((t) => t.i)).slice(0, participants.length)
  const pets = participants.map((p, i) => ({
    ...snapshotParticipant(p),
    tile: slots[i],
    alive: true,
    placement: null,
    hopAt: startAt,
    fromTile: null,
    eliminatedAt: null,
  }))
  return baseState('tiles', participants, startAt, {
    cols: dims.cols,
    rows: dims.rows,
    tiles,
    pets,
    round: 0,
    aliveTiles: tiles.length,
    alivePets: pets.length,
    startCount: pets.length,
    crunchInterval: speed,
    nextCrunchAt: startAt + 1400,
    ratio: participants.length > 48 ? 0.025 : 0.022,
    lastCrunch: null,
    collapsedAt: null,
  })
}

function neighbors(index, cols, rows) {
  const r = Math.floor(index / cols)
  const c = index % cols
  const out = []
  if (r > 0) out.push(index - cols)
  if (r < rows - 1) out.push(index + cols)
  if (c > 0) out.push(index - 1)
  if (c < cols - 1) out.push(index + 1)
  return out
}

function tick(state, now) {
  if (now < state.startAt) {
    state.phase = 'countdown'
    return
  }
  if (state.phase === 'countdown') {
    state.phase = 'running'
    state.startedAt = now
    state.nextCrunchAt = now + 1000
  }
  if (state.phase === 'finished') return

  if (!state.warning && now >= state.nextCrunchAt - 480) {
    const safe = state.tiles.filter(t => t.alive)
    const elapsed = state.startedAt ? now - state.startedAt : 0
    const pressure = 1 + Math.max(0, elapsed - 40000) / 45000
    const late = elapsed > 85000
    const surge = late ? 0.16 : (state.round + 1) % 10 === 0 ? state.ratio * 2 : state.ratio
    state.warning = shuffle(safe).slice(0,Math.max(1,Math.round(safe.length*surge*pressure))).map(t=>t.i)
  }
  if (now >= state.nextCrunchAt) {
    state.round += 1
    const doomed = state.warning
    state.warning = null
    const doomedSet = new Set(doomed)
    for (const i of doomed) {
      const tile = state.tiles[i]
      tile.alive = false
      tile.removedAt = now
      tile.removedRound = state.round
    }

    const affected = state.pets.filter((p) => p.alive && doomedSet.has(p.tile))
    const eliminatedNow = []
    for (const pet of shuffle(affected)) {
      const occupied = new Set(state.pets.filter((p) => p.alive && p !== pet).map((p) => p.tile))
      const options = neighbors(pet.tile, state.cols, state.rows).filter((i) => state.tiles[i]?.alive)
      const free = options.filter((i) => !occupied.has(i))
      const dest = free.length ? free[Math.floor(Math.random() * free.length)] : undefined
      if (dest === undefined) {
        // Early in the round a boxed-in pet gets a lucky hop instead of dropping out.
        if (!state.startedAt || now - state.startedAt < 55000) {
          const escape = state.tiles.filter((t) => t.alive && !occupied.has(t.i))
          if (escape.length) {
            pet.fromTile = pet.tile
            pet.tile = escape[Math.floor(Math.random() * escape.length)].i
            pet.hopAt = now
            continue
          }
        }
        pet.alive = false
        pet.placement = state.alivePets
        pet.eliminatedAt = now
        eliminatedNow.push(pet)
        state.alivePets -= 1
      } else {
        pet.fromTile = pet.tile
        pet.tile = dest
        pet.hopAt = now
      }
    }
    state.aliveTiles = state.tiles.filter((t) => t.alive).length
    state.lastCrunch = {
      round: state.round,
      removed: doomed,
      eliminated: eliminatedNow.map((p) => ({ pid: p.pid, username: p.username, pet: p.pet, color: p.color })),
      at: now,
    }
    state.nextCrunchAt = now + state.crunchInterval

    if (state.alivePets <= 1) {
      let winner = state.pets.find((p) => p.alive)
      if (!winner) {
        // Catastrophic round: the last pet eliminated still takes the crown.
        winner = eliminatedNow[eliminatedNow.length - 1]
        if (winner) {
          winner.alive = true
          winner.placement = 1
          state.alivePets = 1
        }
      }
      if (winner) {
        winner.placement = 1
        state.winnerPid = winner.pid
        state.winner = makeWinner(winner)
      }
      state.placements = [...state.pets]
        .sort((a, b) => (a.placement || 999) - (b.placement || 999))
        .map((p) => ({
          pid: p.pid,
          username: p.username,
          pet: p.pet,
          color: p.color,
          placement: p.placement,
        }))
      state.phase = 'finished'
      state.done = true
      state.finishedAt = now
      state.collapsedAt = now
    }
  }
}

export default {
  key: 'tiles',
  name: 'Tile Survival',
  minPlayers: 2,
  maxPlayers: 100,
  defaults,
  create,
  tick,
}
