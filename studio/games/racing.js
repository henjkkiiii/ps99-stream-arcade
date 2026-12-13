import { baseState, clamp, makeWinner, rand, randInt, snapshotParticipant } from './util.js'

const THEMES = {
  meadow: { name: 'Sunny Meadow Speedway', sky: '#8fe3ff', grass: '#59c76f' },
  sunset: { name: 'Sunset Ranch Rally', sky: '#ffb36b', grass: '#e0a35c' },
  candy: { name: 'Candy Cloud Circuit', sky: '#ffc4e1', grass: '#ff8fc7' },
}

const defaults = {
  pace: 'normal',
  chaos: 1,
  theme: 'meadow',
}

const PACE_SECONDS = { sprint: 45, normal: 75, marathon: 120 }

function create(ctx) {
  const { participants, settings, startAt } = ctx
  const duration = PACE_SECONDS[settings.pace] || 25
  const theme = THEMES[settings.theme] ? settings.theme : 'meadow'
  const racers = participants.map((p, i) => {
    const base = (100 / duration) * rand(0.96, 1.04)
    return {
      ...snapshotParticipant(p),
      lane: i,
      progress: 0,
      speed: base,
      base,
      place: null,
      finishedAt: null,
      effect: null,
      effectAt: 0,
      nextEventAt: startAt + rand(600, 1800),
      surgeUntil: 0,
      stumbleUntil: 0,
      dust: Math.random(),
    }
  })
  return baseState('racing', participants, startAt, {
    duration,
    chaos: clamp(Number(settings.chaos) || 0, 0, 2),
    theme,
    themeName: THEMES[theme].name,
    racers,
    finishOrder: [],
    lastPlaceAt: 0,
  })
}

function tick(state, now, dt) {
  const seconds = dt
  if (now < state.startAt) {
    state.phase = 'countdown'
    return
  }
  if (state.phase === 'countdown') {
    state.phase = 'running'
    state.startedAt = now
  }
  if (state.phase !== 'running') return

  const chaos = state.chaos
  const elapsed = (now - state.startAt) / 1000
  let leader = 0
  for (const r of state.racers) if (r.progress > leader) leader = r.progress
  const crossed = []
  for (const r of state.racers) {
    if (r.place) continue

    if (now >= r.nextEventAt) {
      const roll = Math.random()
      if (roll < 0.48) {
        r.surgeUntil = now + rand(450, 950)
        r.effect = 'surge'
      } else if (roll < 0.78) {
        r.stumbleUntil = now + rand(260, 560)
        r.effect = 'stumble'
      } else {
        r.effect = 'hop'
      }
      r.effectAt = now
      r.nextEventAt = now + rand(900, 2100) / (0.75 + chaos * 0.25)
    }

    let target = r.base
    if (now < r.surgeUntil) target *= 1.52
    if (now < r.stumbleUntil) target *= 0.3
    // Gentle catch-up keeps the pack together for a photo finish without rigging it.
    const gap = leader - r.progress
    if (gap > 0.04) target *= 1 + Math.min(0.22, gap * 0.6)

    // Gentle wobble keeps a pack together without feeling rubber-banded.
    const wobble = Math.sin(now / 560 + r.lane * 1.7) * r.base * 0.11
    const noise = (Math.random() - 0.5) * r.base * 0.55 * chaos
    r.speed += (target + wobble - r.speed) * Math.min(1, seconds * 3.4) + noise * seconds
    r.speed = clamp(r.speed, r.base * 0.15, r.base * 2.1)
    r.progress += (r.speed * seconds) / 100

    if (r.progress >= 1) {
      r.finishedAt = now - (r.progress - 1) * 100000 / r.speed
      r.progress = 1
      r.speed = 0
      crossed.push(r)
    }
  }
  // Resolve same-tick finishes by the crossing time, independent of lane order.
  for (const r of crossed.sort((a,b)=>a.finishedAt-b.finishedAt)) {
    r.place = state.finishOrder.push(r.pid)
    state.lastPlaceAt = now
  }

  const allPlaced = state.racers.every((r) => r.place)
  const timeUp = elapsed > state.duration * 1.25
  if (allPlaced || timeUp) {
    const left = state.racers.filter((r) => !r.place).sort((a, b) => b.progress - a.progress)
    for (const r of left) {
      r.place = state.finishOrder.length + 1
      r.finishedAt = now
      state.finishOrder.push(r.pid)
    }
    const winner = state.racers.find((r) => r.place === 1)
    state.winnerPid = winner?.pid || null
    state.winner = makeWinner(winner)
    state.phase = 'finished'
    state.done = true
    state.finishedAt = now
  }
}

export default {
  key: 'racing',
  name: 'Pet Racing',
  minPlayers: 2,
  maxPlayers: 100,
  defaults,
  create,
  tick,
  themes: THEMES,
}
