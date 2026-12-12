import {makeWinner} from './util.js'

// Finish the heat in progress. Never cut a running race or duel off at the buzzer.
const BREAK_MS = 2400
const TARGET_MS = 90000

function placements(g) {
  if (g.racers) return [...g.racers].sort((a,b)=>a.place-b.place)
  if (g.rankings) return g.rankings
  if (g.placements) return g.placements
  if (g.rounds) {
    const final = g.rounds.at(-1)[0]
    const results = [g.winner, final.a.pid === g.winner.pid ? final.b : final.a]
    // Third place goes to the closest semifinal loss.
    const semi = g.rounds.at(-2)?.filter(m=>m.a&&m.b)
      .sort((a,b)=>Math.abs(a.scoreA-a.scoreB)-Math.abs(b.scoreA-b.scoreB))[0]
    if(semi)results.push(semi.a.pid===semi.winner.pid?semi.b:semi.a)
    return results
  }
  return [g.winner]
}

function record(g) {
  const order = placements(g)
  const scores = g.series.scores
  for (const [i,p] of order.slice(0,3).entries()) {
    const row = scores.find(s=>s.pid===p.pid)
    row.points += 3-i
    row.last = i+1
    if (i===0) row.wins++
  }
  // Stable sorting preserves previous heat order when all three comparisons tie.
  scores.sort((a,b)=>b.points-a.points || b.wins-a.wins || a.last-b.last)
  g.series.lastWinner = g.winner.username
}

export function asSeries(engine) {
  return {...engine,
    create(ctx) {
      const g = engine.create(ctx)
      g.series = {startAt:ctx.startAt,heat:1,scores:g.participants.map(p=>({
        pid:p.pid,username:p.username,points:0,wins:0,last:Infinity
      }))}
      return g
    },
    tick(g,now,dt) {
      if(g.done)return
      const series=g.series
      if(series.resumeAt){
        if(now<series.resumeAt)return
        const participants=g.participants.map(p=>({id:p.pid,displayName:p.username,color:p.color,pet:p.pet}))
        const fresh=engine.create({participants,settings:g.settingsUsed||engine.defaults,startAt:now})
        const {gameName,prize,settingsUsed}=g
        series.heat++
        series.resumeAt=0
        for(const row of series.scores)row.last=Infinity
        for(const key of Object.keys(g))delete g[key]
        Object.assign(g,fresh,{gameName,prize,settingsUsed,series})
      }
      engine.tick(g,now,dt)
      if(!g.done||!g.winner)return
      record(g)
      const elapsed=now-series.startAt
      const average=(elapsed+BREAK_MS)/series.heat
      if(elapsed<74000 || (elapsed<85000 && elapsed+average/2<TARGET_MS)){
        series.resumeAt=now+BREAK_MS
        g.phase='intermission'
        g.done=false
        g.winner=null
        g.winnerPid=null
        return
      }
      const first=series.scores[0]
      g.winnerPid=first.pid
      g.winner=makeWinner(g.participants.find(p=>p.pid===first.pid))
      g.finishedAt=now
    }
  }
}

