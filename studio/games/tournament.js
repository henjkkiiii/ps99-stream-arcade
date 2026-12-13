import { petScore } from '../pets.js'
import { baseState, clamp, makeWinner, shuffle, snapshotParticipant } from './util.js'

const defaults = { speed: 'normal', seeding: 'random' }

const SPEEDS = { brisk: 45000, normal: 75000, epic: 105000 }

function buildBracket(participants) {
  let size = 2
  while (size < participants.length) size *= 2
  const slots = shuffle(participants)
  const byes = size - slots.length
  for (let i = 0; i < byes; i++) slots.splice(2 * i + 1, 0, null)

  let pool = []
  for (let i = 0; i < size; i += 2) {
    const a = slots[i]
    const b = slots[i + 1]
    pool.push({
      id: `r0m${i / 2}`,
      round: 0,
      index: i / 2,
      a: a ? snapshotParticipant(a) : null,
      b: b ? snapshotParticipant(b) : null,
      winner: null,
      scoreA: 0,
      scoreB: 0,
      status: 'pending',
    })
  }
  const rounds = [pool]
  let roundNo = 0
  while (pool.length > 1) {
    const next = []
    for (let i = 0; i < pool.length; i += 2) {
      const matchA = pool[i]
      const matchB = pool[i + 1]
      next.push({
        id: `r${roundNo + 1}m${i / 2}`,
        round: roundNo + 1,
        index: i / 2,
        a: null,
        b: null,
        sourceA: matchA?.id,
        sourceB: matchB?.id,
        winner: null,
        scoreA: 0,
        scoreB: 0,
        status: 'pending',
      })
    }
    rounds.push(next)
    pool = next
    roundNo++
  }

  // Resolve byes and outcomes up front so the bracket can be rendered from any
  // point in time; the server just controls when each result is revealed.
  for (let r = 0; r < rounds.length; r++) {
    for (const match of rounds[r]) {
      if (r > 0) {
        const prev = rounds[r - 1]
        match.a = prev[match.index * 2]?.winner || null
        match.b = prev[match.index * 2 + 1]?.winner || null
      }
      if (!match.a && !match.b) continue
      if (!match.a || !match.b) {
        match.winner = match.a || match.b
        match.status = 'bye'
        match.scoreA = match.a ? 100 : 0
        match.scoreB = match.b ? 100 : 0
        continue
      }
      const strengthA = petScore(match.a.pet)
      const strengthB = petScore(match.b.pet)
      const probA = clamp(0.5 + ((strengthA - strengthB) / (strengthA + strengthB + 8)) * 0.72, 0.17, 0.83)
      const winner = Math.random() < probA ? match.a : match.b
      match.winner = winner
      match.scoreA = Math.round(clamp(50 + (probA - 0.5) * 100 + Math.random() * 70, 8, 200))
      match.scoreB = Math.round(clamp(50 + (0.5 - probA) * 100 + Math.random() * 70, 8, 200))
      if (winner === match.a) match.scoreA = Math.max(match.scoreA, match.scoreB + 1)
      else match.scoreB = Math.max(match.scoreB, match.scoreA + 1)
      match.status = 'scheduled'
    }
  }
  return rounds
}

function create(ctx) {
  const { participants, settings, startAt } = ctx
  const rounds = buildBracket(participants)

  const realCount = rounds.flat().filter((m) => m.status !== 'bye').length
  const target = SPEEDS[settings.speed] || SPEEDS.normal
  const speed = clamp((target - 2400) / Math.max(1, realCount), 720, 60000)
  let cursor = startAt + 700
  const realMatches = []
  for (const round of rounds) {
    for (const match of round) {
      if (match.status === 'bye') {
        match.at = cursor
        match.revealAt = cursor
        // Automatic advances take no screen time.
      } else {
        match.at = cursor
        match.revealAt = cursor + (round.length === 1 ? Math.max(4200, speed * .55) : speed * .56)
        cursor += round.length === 1 ? Math.max(6000, speed) : round.length <= 4 ? Math.max(1400, speed * .9) : speed
        realMatches.push(match)
      }
    }
  }
  const final = rounds[rounds.length - 1][0]
  const finishAt = Math.max(cursor, final?.revealAt || cursor) + 1200
  return baseState('tournament', participants, startAt, {
    rounds,
    bracketSize: rounds[0].length * 2,
    matchDuration: Math.round(speed),
    targetDuration: target,
    finishAt,
    champion: final?.winner || null,
    currentRound: 0,
    totalMatches: rounds.reduce((n, r) => n + r.length, 0),
    realMatchCount: realMatches.length,
  })
}

function tick(state, now) {
  if (now < state.startAt) {
    state.phase = 'countdown'
    return
  }
  if (state.phase === 'countdown') {
    state.phase = 'running'
    state.startedAt = now
  }
  if (state.phase === 'finished') return

  let currentRound = 0
  for (const round of state.rounds) {
    for (const match of round) {
      if (now >= match.revealAt && match.status === 'scheduled') match.status = 'revealed'
      if (now >= match.at) currentRound = Math.max(currentRound, match.round)
    }
  }
  state.currentRound = currentRound

  if (now >= state.finishAt) {
    const final = state.rounds[state.rounds.length - 1][0]
    const champion = final?.winner || state.champion
    state.winnerPid = champion?.pid || null
    state.winner = makeWinner(champion)
    state.phase = 'finished'
    state.done = true
    state.finishedAt = now
  }
}

export default {
  key: 'tournament',
  name: 'Pet Tournament',
  minPlayers: 2,
  maxPlayers: 100,
  defaults,
  create,
  tick,
}

