import React from 'react'
export const modes={
 racing:['Pet Racing','Sprint to the finish on Sunset Speedway.',100,'14968318074','14968188553','#ff7654','#ffcb63'],
 royale:['Pet Royale','Stay inside the shrinking ring. Last pet standing wins.',100,'14968243135','15260344049','#9d66ff','#f08aff'],
 tiles:['Tile Survival','Jump to safety before the floor disappears.',100,'14968178095','14968300735','#17a9cd','#75ffe1'],
 tournament:['Tournament','Go head to head in a knockout bracket.',100,'14968359346','14968223807','#e09228','#ffe773']
}
export function Art({pet,id,cls=''}) {
 return <img draggable="false" alt="" className={'pet '+cls+' '+(pet?.variant||'')} onError={e=>{if(!e.currentTarget.src.endsWith('/channel.jpg')) e.currentTarget.src='/channel.jpg'}} src={'/api/image/'+(id || (pet.useGoldenArt?pet.goldenThumbnail:pet.thumbnail))+location.search}/>
}
export function Scene({mode,small=false}){
 const [,,,a,b,c,d]=modes[mode]
 return <div className={'scene '+mode} style={{'--sky':c,'--sun':d}}>
 <svg viewBox="0 0 900 410" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
 <circle cx="672" cy="176" r="162" fill="var(--sun)" opacity=".21"/>
 <circle cx="672" cy="176" r="129" fill="var(--sun)" opacity=".36"/>
 <circle cx="672" cy="176" r="108" fill="#fff5bb"/>
 {[0,1,2,3,4,5].map(i=><path key={i} d={`M540 ${180+i*14}h264`} stroke="var(--sky)" strokeWidth={2+i}/>)}
 {Array.from({length:44},(_,i)=><path key={i} transform={`translate(${i*277%900} ${i*43%216}) scale(${.18+i%4*.16})`} d="M0 -12 Q1 0 11 0 Q1 1 0 12 Q-1 1 -11 0 Q-1 0 0 -12" fill="white"/>)}
 {[0,1].map(j=><g key={j} fill={j?'#392355':'#662d65'} opacity={j?1:.55}>
 {Array.from({length:32},(_,i)=>{const h=22+(i*53+j*15)%87+(i>26?48:0)
 return <g key={i} transform={`translate(${i*30-j*12},${275-h+j*24})`}><path d={`M0 0 h10v-8h8v8h14v${h}H0Z`}/><path d="M14 0v-24" stroke="currentColor" opacity=".25"/><path d={`M5 8v${h-16}m9 0V8`} stroke="var(--sun)" strokeWidth="4" strokeDasharray="3 7" opacity=".55"/></g>})}</g>)}
 <path d="M0 280H900V410H0Z" fill="#291a47"/>
 {Array.from({length:20},(_,i)=><path key={i} d={`M${420+i*22} 280L${-900+i*163} 410`} stroke="var(--sky)" strokeWidth={i%3?2:11} opacity=".7"/>)}
 {[282,289,301,325,370].map(y=><path key={y} d={'M0 '+y+'h900'} stroke="var(--sky)" strokeWidth="2" opacity=".6"/>)}
 <path d="M460 296L900 304M460 293L900 268M460 295L900 227" stroke="#fff4b6" strokeWidth="4" opacity=".75"/>
 </svg>
 <div className="shade"/>
 {!small&&<><Art cls="side" id={b}/><Art cls="mainPet" id={a}/><div className="spark">✦</div><div className="spark second">✦</div></>}
 </div>
}
function Token({p,style,show=true}){return <div className="token" style={style}><Art pet={p.pet}/>{show&&<span>{p.username}</span>}</div>}
export function Stage({s}){
 const g=s.game,now=s.serverNow
 if(g.done)return <div className="result"><div className="rays"/>{Array.from({length:44},(_,i)=><i className="confetti" key={i} style={{left:(i*17%100)+'%',background:['#c0fa63','#ffb43c','#ed83ff','#38deff'][i%4],animationDelay:-(i%13)*.32+'s',animationDuration:(3+i%4*.55)+'s'}}/>)}{g.winner?<><b>★ ROUND WINNER ★</b><Art pet={g.winner.pet}/><h1>{g.winner.username}</h1><strong>{g.winner.pet.name}</strong></>:<h2>Round ended</h2>}</div>
 const field=g.racers?.length>12?[...g.racers].sort((a,b)=>(a.place||101)-(b.place||101)||b.progress-a.progress):g.racers
 const page=field?.length>12?Math.max(0,Math.floor((now-g.startAt)/4000))%Math.ceil((field.length-4)/8):0
 const rows=field?.length>12?[...field.slice(0,4),...field.slice(4+page*8,12+page*8)]:field
 const matches=g.rounds?.flat().filter(m=>m.at<=now&&m.status!=='bye')
 const m=matches?.[matches.length-1]
 const count=g.alivePets??g.aliveCount
 return <div className={"arena "+g.type}>
 <div className="score"><b>{g.gameName}{field?.length>12?" · Top 4 + ranks "+(5+page*8)+"–"+Math.min(field.length,12+page*8):""}</b><span>{count!=null?count+' left':g.racers?g.finishOrder.length+' / '+g.racers.length+' finished':'Round '+(g.currentRound+1)+' / '+g.rounds.length}</span><strong>{Math.max(0,Math.floor((now-g.startAt)/1000))}s</strong></div>
 {g.racers&&<div className="track" style={{'--n':Math.min(12,g.racers.length)}}>{rows.map(r=><div key={r.pid} className="lane"><span>{r.username}</span><div><u style={{width:r.progress*100+'%',background:'linear-gradient(90deg,transparent,'+r.color+'88)'}}/><i style={{left:r.progress*100+'%'}} className={r.surgeUntil>now?'boost':''}><Art pet={r.pet}/></i></div><b>{r.place?'#'+r.place:Math.floor(r.progress*100)+'%'}</b></div>)}</div>}
 {g.tiles&&<div className="floor" style={{"--cols":g.cols,gridTemplateColumns:'repeat('+g.cols+',1fr)'}}>{g.tiles.map(t=><div className={t.alive?'tile':'gone'} key={t.i}/>)}
 {g.pets.filter(p=>p.alive).map(p=><Token key={p.pid} p={p} style={{left:(p.tile%g.cols+.5)*100/g.cols+'%',top:(Math.floor(p.tile/g.cols)+.5)*100/g.rows+'%',width:74/g.cols+'%',height:79/g.rows+'%'}}/>)}</div>}
 {g.lastEliminated&&now-g.lastEliminated.at<1800&&<b className="out">{g.lastEliminated.username} is out</b>}
 {g.tokens&&<div className={"ring "+(g.aliveCount>20?"crowd":"")}><div style={{width:g.circle.r*2.64+'%',height:g.circle.r*160/62+'%'}}/>{g.tokens.filter(t=>t.alive).map((t,i)=><Token show={g.aliveCount<=20||i%5===Math.floor(now/2200)%5} key={t.pid} p={t} style={{left:(50+(t.x-50)*1.32)+'%',top:t.y*100/62+'%',width:(g.tokenSize*.85||7)+'%'}}/>)}</div>}
 {g.rounds&&<div className="duel" key={m?.id}>{m?<>{[m.a,m.b].map((p,i)=><React.Fragment key={p.pid}>{i===1&&<em>VS</em>}<div className={m.winner?.pid===p.pid?'win':''}><Art pet={p.pet}/><h2>{p.username}</h2><b>{m.winner?(i?m.scoreB:m.scoreA):'…'}</b></div></React.Fragment>)}</>:<h2>Setting up the bracket…</h2>}</div>}
 {now<g.startAt&&<div className="count" key={Math.ceil((g.startAt-now)/1000)}>{Math.ceil((g.startAt-now)/1000)}</div>}
 </div>
}

