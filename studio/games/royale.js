import { baseState, clamp, makeWinner, rand, snapshotParticipant } from './util.js'

const defaults = {
  pace: 'normal',
  hazards: 1,
}

const START_RADIUS = 29
const END_RADIUS = 12

function create(ctx) {
  const { participants, settings, startAt } = ctx
  const count = participants.length
  const tokens = participants.map((p, i) => {
    const baseAngle = (i / Math.max(1, count)) * Math.PI * 2 + rand(-0.2, 0.2)
    const ring = rand(0.18, 0.82) * START_RADIUS
    return {
      ...snapshotParticipant(p),
      x: 50 + Math.cos(baseAngle) * ring,
      y: 31 + Math.sin(baseAngle) * ring * 0.8,
      vx: rand(-3.4, 3.4),
      vy: rand(-2.2, 2.2),
      alive: true,
      placement: null,
      eliminatedAt: null,
      pulse: 0,
    }
  })
  const pace = settings.pace === 'fast' ? 2800 : settings.pace === 'slow' ? 5000 : 3800
  return baseState('royale', participants, startAt, {
    tokens,
    arena: { width: 100, height: 62 },
    circle: { x: 50, y: 31, r: START_RADIUS },
    aliveCount: count,
    startCount: count,
    eliminationInterval: pace * Math.min(1, 32 / count),
    nextEliminationAt: startAt + 900,
    lastEliminated: null,
    rankings: [],
    hazardPulse: 0,
    shrinkFrom: START_RADIUS,
    shrinkTo: END_RADIUS,
    hazards: settings.hazards ?? 1,
  })
}

function tick(state, now, dt) {
  if (now < state.startAt) {
    state.phase = 'countdown'
    return
  }
  if (state.phase === 'countdown') {
    state.phase = 'running'
    state.startedAt = now
    state.nextEliminationAt = now + 2000
  }
  if (state.phase !== 'running') return

  const elapsed = now - state.startAt
  const total = Math.max(12000, state.startCount * state.eliminationInterval + 2500)
  const shrink = clamp(elapsed / total, 0, 1)
  state.circle.r = state.shrinkFrom + (state.shrinkTo - state.shrinkFrom) * shrink
  state.hazardPulse = Math.max(0, state.hazardPulse - dt)

  for (const t of state.tokens) {
    if (!t.alive) continue
    t.x += t.vx * dt
    t.y += t.vy * dt
    const dx = t.x - state.circle.x
    const dy = (t.y - state.circle.y) * 1.25
    const dist = Math.hypot(dx, dy)
    if (dist > state.circle.r) {
      if (dist > 0.001) {
        const pull = (dist - state.circle.r) / dist
        t.x -= dx * pull
        t.y -= (dy * pull) / 1.25
        const dot = t.vx * dx + t.vy * dy
        if (dot > 0) {
          t.vx -= (2 * dot * dx) / (dist * dist)
          t.vy -= (2 * dot * dy) / (dist * dist)
        }
      }
    }
    t.vx = clamp(t.vx + rand(-1.5, 1.5) * dt, -5.5, 5.5)
    t.vy = clamp(t.vy + rand(-1.2, 1.2) * dt, -4.2, 4.2)
    t.pulse = Math.max(0, t.pulse - dt)
  }

  // Resolve overlaps in arena coordinates, accounting for the oval playing field.
  const active = state.tokens.filter(t => t.alive)
  const gap = Math.min(10, state.circle.r * 1.65 / Math.sqrt(active.length))
  state.tokenSize = gap
  for (let pass = 0; pass < 3; pass++) {
    for (let i = 0; i < active.length; i++) {
      const a = active[i]
      for (const b of active.slice(i + 1)) {
        const dx = a.x - b.x || 0.001
        const dy = (a.y - b.y) * 1.25
        const d = Math.hypot(dx, dy)
        if (d >= gap) continue
        const push = (gap - d) / (2 * d)
        a.x += dx * push
        a.y += dy * push / 1.25
        b.x -= dx * push
        b.y -= dy * push / 1.25
      }
      const dx = a.x - state.circle.x
      const dy = (a.y - state.circle.y) * 1.25
      const f = Math.max(1, Math.hypot(dx, dy) / state.circle.r)
      a.x = state.circle.x + dx / f
      a.y = state.circle.y + dy / f / 1.25
    }
  }

  if (now >= state.nextEliminationAt && state.aliveCount > 1) {
    const alive = state.tokens.filter((t) => t.alive)
    const target = alive[Math.floor(Math.random() * alive.length)]
    const placement = state.aliveCount
    target.alive = false
    target.placement = placement
    target.eliminatedAt = now
    target.pulse = 1
    state.lastEliminated = { ...target, placement, at: now }
    state.rankings.unshift({
      pid: target.pid,
      username: target.username,
      pet: target.pet,
      color: target.color,
      placement,
    })
    state.aliveCount -= 1
    const pressure = 1 + (state.startCount - state.aliveCount) / Math.max(1, state.startCount) * 0.9
    state.nextEliminationAt = now + state.eliminationInterval / pressure
    state.hazardPulse = 0.7

    if (state.aliveCount <= 1) {
      const winner = state.tokens.find((t) => t.alive)
      if (winner) {
        state.rankings.unshift({
          pid: winner.pid,
          username: winner.username,
          pet: winner.pet,
          color: winner.color,
          placement: 1,
        })
        state.winnerPid = winner.pid
        state.winner = makeWinner(winner)
      }
      state.phase = 'finished'
      state.done = true
      state.finishedAt = now
    }
  }
}

export default {
  key: 'royale',
  name: 'Pet Royale',
  minPlayers: 2,
  maxPlayers: 100,
  defaults,
  create,
  tick,
}
