import {baseState,makeWinner,rand,shuffle,snapshotParticipant} from './util.js'
const length=p=>Math.hypot(p.x,p.y)

function create({participants,startAt}){
 const n=participants.length,angle=rand(0,Math.PI*2)
 const tokens=shuffle(participants).map((p,i)=>{
  const a=angle+(n<10?2*Math.PI*i/n:2.39996323*i)
  const r=n<10?.5:.7*Math.sqrt((i+.5)/n)
  return {...snapshotParticipant(p),x:r*Math.cos(a),y:r*Math.sin(a),vx:0,vy:0,
   alive:true,hits:0,outs:0,next:rand(.36,1.05),dash:0,stun:0,by:null,hitAt:-3,powerUntil:0}
 })
 return baseState('royale',participants,startAt,{tokens,radius:1,size:Math.min(.15,.64/Math.sqrt(n)),time:0,
  aliveCount:n,rankings:[],impacts:[],exits:[],orbs:[],nextOrbAt:5,suddenAt:45,shrinkAt:18,serial:0})
}
function step(g,dt){
 g.time+=dt
 const t=g.time
 // Constrict gradually, then force a decisive finish without a random timeout pick.
 g.radius=Math.max(.004,1-Math.max(0,t-18)*.008-Math.max(0,t-48)*.026)
 const alive=g.tokens.filter(p=>p.alive)
 g.size=Math.min(.155,g.size+.009*dt,.68/Math.sqrt(alive.length))
  if(t>=g.nextOrbAt&&g.orbs.length<3){
   let spot=null
   for(let i=0;i<10&&!spot;i++){
    const orbAngle=rand(0,Math.PI*2),orbR=rand(0,g.radius*.62)
    const x=orbR*Math.cos(orbAngle),y=orbR*Math.sin(orbAngle)
    if(alive.every(p=>Math.hypot(p.x-x,p.y-y)>g.size+.09))spot={x,y}
   }
   if(spot)g.orbs.push({id:++g.serial,x:spot.x,y:spot.y,at:t})
   g.nextOrbAt=t+rand(6,10)
  }
  for(const o of g.orbs){
   const taker=alive.find(p=>p.alive&&Math.hypot(p.x-o.x,p.y-o.y)<g.size*.9)
   if(taker){taker.powerUntil=t+2.6;o.at=-1}
  }
  g.orbs=g.orbs.filter(o=>o.at>=0&&t-o.at<10&&Math.hypot(o.x,o.y)<g.radius+.02)
 for(const p of alive){
  const edge=length(p)
  if(t>p.stun&&t>=p.next){
   let target=null,best=Infinity
   for(const q of alive)if(q!==p){
    const d=Math.hypot(q.x-p.x,q.y-p.y)
    if(d<best){best=d;target=q}
   }
   const orb=g.orbs.find(o=>o.at>=0&&Math.hypot(o.x-p.x,o.y-p.y)<.34)
    if(orb)target=orb
    if(!target)continue
   const a=Math.atan2(target.y-p.y,target.x-p.x)+rand(-.14,.14)
   p.power=rand(.6,1.0)*(t>20?1.12:1)
   p.vx=Math.cos(a)*p.power;p.vy=Math.sin(a)*p.power
   p.dash=t+.29;p.next=t+rand(.83,1.62)
  }
  if(t>p.stun&&t>p.dash){
   const force=edge>g.radius*.5?3.4:.5
   p.vx-=p.x*force*dt;p.vy-=p.y*force*dt
  }
  p.x+=p.vx*dt;p.y+=p.vy*dt
  const drag=Math.exp(-dt*(t<p.stun?.94:t<p.dash?.44:2.35))
  p.vx*=drag;p.vy*=drag
 }
 for(let i=0;i<alive.length;i++)for(let j=i+1;j<alive.length;j++){
  const a=alive[i],b=alive[j],dx=b.x-a.x,dy=b.y-a.y
  const d=Math.hypot(dx,dy)||.00001
  if(d>=2*g.size)continue
  const x=dx/d,y=dy/d,push=(2*g.size-d)*.5
  a.x-=x*push;a.y-=y*push;b.x+=x*push;b.y+=y*push
  const va=a.vx*x+a.vy*y,vb=-b.vx*x-b.vy*y,closing=va+vb
  if(closing<=0)continue
  const impulse=closing*.35
  a.vx-=impulse*x;a.vy-=impulse*y;b.vx+=impulse*x;b.vy+=impulse*y
  if(closing<.34)continue
  const striker=va>vb?a:b,other=striker===a?b:a,sign=striker===a?1:-1
  const power=striker.powerUntil>t?1.85:1
 const kick=(striker.dash>t?.28:.07)*(t>9?1.25:1)*power
  other.vx+=x*sign*kick;other.vy+=y*sign*kick
  other.by=striker.pid;other.hitAt=t;other.stun=t+.29
  striker.hits++;striker.dash=0;other.dash=0
  g.impacts.push({id:++g.serial,x:(a.x+b.x)/2,y:(a.y+b.y)/2,t})
 }
 // If two pets cross together, the one farther outside leaves first.
 for(const p of alive.filter(p=>length(p)>g.radius).sort((a,b)=>length(b)-length(a))){
  if(g.aliveCount===1)break
  p.alive=false;p.placement=g.aliveCount--
  const source=t-p.hitAt<1.6&&g.tokens.find(q=>q.pid===p.by)
  if(source)source.outs++
  g.exits.unshift({pid:p.pid,name:p.username,by:source?.username,x:p.x,y:p.y,t})
  g.rankings.unshift({pid:p.pid,username:p.username,pet:p.pet,color:p.color,placement:p.placement})
 }
 g.impacts=g.impacts.filter(h=>t-h.t<.32).slice(-16)
 g.exits=g.exits.slice(0,5)
 if(g.aliveCount===1){
  const winner=alive.find(p=>p.alive)
  winner.placement=1
  g.winner=makeWinner(winner);g.winnerPid=winner.pid
  g.rankings.unshift({...g.winner,placement:1})
 }
}
function tick(g,now,dt){
 if(now<g.startAt)return
 g.phase='running'
 if(g.winner){
  if(now>=g.finishAt){g.done=true;g.phase='finished';g.finishedAt=now}
  return
 }
 const steps=Math.max(1,Math.ceil(dt*100))
 for(let i=0;i<steps&&!g.winner;i++)step(g,dt/steps)
 if(g.winner)g.finishAt=now+1000
}
export default {key:'royale',name:'Pet Sumo',defaults:{},minPlayers:2,maxPlayers:100,create,tick}
