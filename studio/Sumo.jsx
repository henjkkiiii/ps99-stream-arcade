import React from 'react'

export function Sumo({g,Art}){
 const active=g.tokens.filter(p=>p.alive)
 const zoom=Math.min(1.55,1/Math.max(.5,g.radius))
 const scale=42*zoom
 const xy=p=>({left:50+p.x*scale+'%',top:50+p.y*scale+'%'})
 const big=g.aliveCount<=10
 const size=Math.min(17,g.size*scale*1.82)
 const center=scale*g.radius*2+'%'
 const leaders=[...g.tokens].sort((a,b)=>b.outs-a.outs||b.hits-a.hits).slice(0,3)
 return <div className="sumoArena">
 <div className="sumoBoard">
 <div className={'dohyo '+(g.time>(g.suddenAt||12)?'sudden':'')} style={{width:center,height:center}}>
 <div className="straw"/><div className="startLines"/>
 </div>
 {(g.orbs||[]).map(o=><div className="sumoOrb" key={o.id} style={xy(o)}>⚡</div>)}
 {active.map((p,i)=>{
 const visible=big||i%Math.ceil(active.length/10)===Math.floor(g.time/1.5)%Math.ceil(active.length/10)
 return <div className={'sumoPet '+(g.time<p.dash?'charging ':g.time<p.stun?'struck ':'')+(p.powerUntil>g.time?'power ':'')+(visible?'named':'')} key={p.pid} style={{...xy(p),width:size+'%','--angle':Math.atan2(p.vy,p.vx)+'rad','--petColor':p.color}}>
 <Art pet={p.pet}/>{visible&&<span>{p.username}</span>}</div>})}
 {g.impacts.map(h=><div className="impact" key={h.id} style={xy(h)}>✹</div>)}
 {g.exits.filter(e=>g.time-e.t<.55).map(e=><div key={e.pid} className="fly" style={{...xy(e),width:size+'%','--x':e.x*14+'cqw','--y':e.y*7+'cqw'}}><Art pet={g.tokens.find(p=>p.pid===e.pid).pet}/></div>)}
 </div>
 <div className="sumoStats"><b>{g.winner?'CHAMPION':g.aliveCount===2?'FINAL DUEL':g.time>(g.suddenAt||12)?'SUDDEN DEATH':g.time>(g.shrinkAt||14)?'RING SHRINKING':'RING OUTS'}</b>
 {leaders.map(p=><div key={p.pid}><Art pet={p.pet}/><span>{p.username}</span><strong>{p.outs}</strong></div>)}</div>
 <div className="exitLog">{g.exits.slice(0,3).map(e=><div key={e.pid}>{e.by&&<b>{e.by} › </b>}{e.name} <strong>OUT</strong></div>)}</div>
 </div>
}
