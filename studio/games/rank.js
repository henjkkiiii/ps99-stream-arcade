// One ordered, tie-free ranking for a finished round. Every entry gets a unique
// placement, so a round always has exactly one winner.

function fromRacers(game) {
  return [...game.racers]
    .map((r, i) => ({ ...r, _order: i }))
    .sort((a, b) =>
      (a.place || 999) - (b.place || 999) ||
      (a.finishedAt || 0) - (b.finishedAt || 0) ||
      a._order - b._order)
}

function fromFestival(game) {
  const roster = game.participants || []
  return [...(game.units || [])]
    .sort((a, b) =>
      (b.score || 0) - (a.score || 0) ||
      (b.tie || 0) - (a.tie || 0) ||
      a.i - b.i)
    .map((u) => roster[u.i] || { pid: 'unit-' + u.i, username: 'Player ' + (u.i + 1) })
}

function fromBracket(game) {
  const losses = new Map()
  for (const round of game.rounds || []) {
    for (const m of round || []) {
      if (!m?.a || !m?.b || !m.winner) continue
      const loser = m.winner.pid === m.a.pid ? m.b : m.a
      if (!loser?.pid) continue
      const diff = Math.abs((m.scoreA || 0) - (m.scoreB || 0))
      const prev = losses.get(loser.pid)
      if (!prev || m.round < prev.round) losses.set(loser.pid, { round: m.round, diff })
      else if (m.round === prev.round && diff < prev.diff) prev.diff = diff
    }
  }
  const champion = game.winner?.pid || game.champion?.pid || null
  return (game.participants || [])
    .map((p, i) => ({ ...p, _loss: losses.get(p.pid) || null, _order: i }))
    .sort((a, b) => {
      if (a.pid === champion) return -1
      if (b.pid === champion) return 1
      const ar = a._loss ? a._loss.round : -1
      const br = b._loss ? b._loss.round : -1
      return br - ar ||
        (a._loss?.diff ?? 999) - (b._loss?.diff ?? 999) ||
        a._order - b._order
    })
}

export function rankGame(game, limit = 10) {
  if (!game) return []
  let order = []
  if (game.racers?.length) order = fromRacers(game)
  else if (game.units?.length) order = fromFestival(game)
  else if (game.rounds?.length) order = fromBracket(game)
  else if (game.rankings?.length) order = [...game.rankings].sort((a, b) => (a.placement || 999) - (b.placement || 999))
  else if (game.placements?.length) order = [...game.placements].sort((a, b) => (a.placement || 999) - (b.placement || 999))
  else if (game.pets?.length) order = [...game.pets].sort((a, b) => (a.placement || 999) - (b.placement || 999))
  else if (game.tokens?.length) order = [...game.tokens].sort((a, b) => (a.placement || 999) - (b.placement || 999))
  else if (game.champion) order = [game.champion]
  else if (game.winner) order = [game.winner]

  return order.slice(0, limit).map((p, i) => ({
    pid: p.pid,
    username: p.username || 'Player',
    pet: p.pet,
    color: p.color,
    placement: i + 1,
  }))
}
