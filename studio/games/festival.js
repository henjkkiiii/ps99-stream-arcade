import {baseState, makeWinner, rand, pick, shuffle, clamp} from './util.js'

// A 100 x 50 playfield keeps speed, collisions and scoring independent of screen size.
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y)
const point=()=>({x:rand(6,94),y:rand(6,44)})
const aim=(p,target,speed,dt)=>{
 const k=Math.min(1,speed*dt/Math.max(.001,distance(p,target)))
 p.x=clamp(p.x+(target.x-p.x)*k,4,96)
 p.y=clamp(p.y+(target.y-p.y)*k,4,46)
}
function burst(g,p,text){
 g.effects.push({x:p.x,y:p.y,text,at:g.time,id:++g.seq})
}
function wander(p,t,dt){
 if(t>=p.turn){p.target=point();p.turn=t+rand(.7,2.2)}
 aim(p,p.target,p.speed,dt)
}
const games={
 meteor:{
  name:'Meteor Dodge',duration:75,
  step(g,t,dt){
   const alive=g.units.filter(p=>p.alive)
   if(t>=g.next){
    const targets=shuffle(alive).slice(0,Math.ceil(alive.length*(.22+t/g.duration*.1)))
    for(const p of targets)g.items.push({id:++g.seq,x:p.x,y:p.y,r:rand(4,6)+t*.09,at:t+1.15})
    g.next=t+Math.max(.75,2.2-t*.012)
   }
   for(const p of alive){
    wander(p,t,dt)
    p.score=t
   }
   for(const m of g.items.filter(m=>m.at<=t)){
    burst(g,m,'✷')
    for(const p of alive.filter(p=>p.alive))p.tie+=Math.max(0,distance(p,m)-m.r)
    const hits=alive.filter(p=>p.alive&&distance(p,m)<m.r).sort((a,b)=>distance(a,m)-distance(b,m))
    for(const p of hits){
     if(g.left<=1)break
     if(t<p.inv)continue
     p.inv=t+1.5;p.lives--
     if(p.lives>0){burst(g,p,'-1 ♥');continue}
     p.alive=false;g.left--;p.score=t+distance(p,m)*.0001
    }
   }
   g.items=g.items.filter(m=>m.at>t)
   if(g.left===1){alive.find(p=>p.alive).score=t+1;return true}
   // In a timeout the survivor furthest from the next impact wins.
   if(t>=g.duration)for(const p of alive)p.score=t+1+Math.min(100,...g.items.map(m=>distance(p,m)))/100
  }
 },
 honey:{
  name:'Honey Hunt',duration:70,
  step(g,t,dt){
   while(g.items.length<Math.max(8,Math.ceil(g.units.length*.5))){
    g.items.push({...point(),id:++g.seq,value:t>=g.duration*.72||Math.random()<.14?3:1})
   }
   for(const p of shuffle(g.units)){
    if(!g.items.length)break
    const flower=g.items.reduce((a,b)=>distance(p,a)/a.value<distance(p,b)/b.value?a:b)
    aim(p,flower,p.speed*1.35,dt)
    if(distance(p,flower)<1.9){
     g.items.splice(g.items.indexOf(flower),1)
     p.score+=flower.value;p.tie+=1;burst(g,p,'+'+flower.value)
     p.speed=rand(11,17)
    }
   }
  }
 },
 climb:{
  name:'Cloud Hop',duration:75,
  step(g,t){
   for(const p of g.units){
    if(t>=p.land){
     p.score=p.to
     p.launch=t;p.land=t+rand(.8,1.36)
     p.to=p.score+pick(t>=g.duration*.72?[2,3,3,4]:[1,1,1,2,2,3])
     if(p.to-p.score>=3)burst(g,p,'BOOST')
    }
    const u=(t-p.launch)/(p.land-p.launch)
    p.height=p.score+(p.to-p.score)*u+Math.sin(u*Math.PI)*1.75
    p.tie=Math.max(p.tie||0,p.height)
   }
   g.camera=Math.max(0,Math.max(...g.units.map(p=>p.height))-9)
   for(const p of g.units){
    p.x=p.lane+Math.sin(t*2+p.lane)*2
    p.y=Math.min(46,45-(p.height-g.camera)*4.3)
   }
   if(t>=g.duration)for(const p of g.units){p.score=p.height;p.tie=Math.max(p.tie||0,p.height)}
  }
 },
 crown:{
  name:'Crown Chase',duration:75,
  step(g,t,dt){
   const king=g.units[g.king]
   king.score+=dt*(t>=g.duration*.76?2:1)
   king.tie+=dt
   if(t>=king.turn){king.target=point();king.turn=t+1.2}
   aim(king,king.target,16,dt)
   for(const p of g.units)if(p!==king){
    if(t<p.rest)wander(p,t,dt)
    else aim(p,king,p.speed*1.4,dt)
   }
   if(t>=g.next){
    const challenger=g.units.filter(p=>p!==king&&t>=p.rest).sort((a,b)=>distance(a,king)-distance(b,king))[0]
    if(challenger&&distance(challenger,king)<5){
     king.rest=t+2;king.turn=0
     g.king=challenger.i;challenger.turn=0
     g.next=t+1.5;burst(g,challenger,'STEAL')
     for(const p of g.units)if(p!==challenger){
      const angle=rand(0,Math.PI*2)
      p.target={x:p.x+24*Math.cos(angle),y:p.y+24*Math.sin(angle)}
      p.turn=t+1;p.rest=Math.max(p.rest,t+.85)
     }
    }
   }
  }
 },
 orbit:{
  name:'Orbit Dash',duration:90,
  step(g,t,dt){
   for(const p of g.units){
    if(t>=p.turn){
     p.speed=rand(.14,.20);p.turn=t+rand(.6,1.7)
     p.radius=rand(.58,1)
    }
    const last=p.score
    p.score+=dt*p.speed*(p.boost>t?1.6:1)
    const angle=p.score*Math.PI*2-Math.PI/2
    p.ring+=(p.radius-p.ring)*Math.min(1,dt*4)
    p.x=50+43*p.ring*Math.cos(angle);p.y=25+21*p.ring*Math.sin(angle)
    if(Math.floor(last*4)!==Math.floor(p.score*4)&&Math.abs(p.ring-.82)<.055){
     p.boost=t+1.15;p.tie+=1;burst(g,p,'»')
    }
   }
   return g.units.some(p=>p.score>=g.laps)
  }
 },
 colors:{
  name:'Color Rush',duration:75,
  step(g,t,dt){
   if(t>=g.next){
    g.round++;g.color=pick([0,1,2,3].filter(c=>c!==g.color))
    g.next=t+(t>=g.duration*.6?2.2:3);g.check=t+(t>=g.duration*.6?1.75:2.35);g.scored=false
    for(const p of g.units){
     const choice=Math.random()<.76?g.color:pick([0,1,2,3])
     p.target={x:rand(6,44)+choice%2*50,y:rand(5,20)+Math.floor(choice/2)*25}
     p.delay=t+rand(.05,.7);p.speed=t>=g.duration*.6?rand(48,78):rand(30,58)
    }
   }
   for(const p of g.units)if(t>p.delay&&!g.scored)aim(p,p.target,p.speed,dt)
   if(t>=g.check&&!g.scored){
    g.scored=true
    for(const p of g.units){
     const hit=Number(p.x>=50)+2*Number(p.y>=25)===g.color
     p.combo=hit?p.combo+1:0
     if(hit){const pts=Math.min(3,p.combo);p.score+=pts;p.tie+=1;burst(g,p,'+'+pts)}
    }
   }
  }
 }
}
function create(type,{participants,startAt}){
 const g=baseState(type,participants,startAt,{festival:true,time:0,duration:games[type].duration,seq:0,round:0,items:[],effects:[],next:type==='crown'?2:0,king:Math.floor(Math.random()*participants.length),left:participants.length,laps:type==='orbit'?14:0})
 g.units=g.participants.map((_,i)=>({
  ...point(),i,score:0,tie:0,lives:participants.length<=4?10:participants.length>10?14:8,inv:0,alive:true,speed:rand(11,17),turn:0,land:0,to:0,rest:0,combo:0,
  ring:rand(.62,1),lane:6+88*(i+.5)/participants.length
 }))
 // Units are indexed by the participant roster order, so it must not be shuffled.
 return g
}
function tick(g,now,dt){
 if(now<g.startAt||g.done)return
 g.phase='running'
 if(g.endAt){
  if(now>=g.endAt){g.done=true;g.phase='finished';g.finishedAt=now}
  return
 }
 g.time=Math.min(g.duration,g.time+dt)
 g.effects=g.effects.filter(e=>g.time-e.at<.65).slice(-20)
 const ended=games[g.type].step(g,g.time,dt)
 if(ended||g.time>=g.duration){
  g.rankings=[...g.units]
   .sort((a,b)=>b.score-a.score||(b.tie||0)-(a.tie||0)||a.i-b.i)
   .slice(0,10)
   .map((p,i)=>({...g.participants[p.i],placement:i+1}))
  g.winner=makeWinner(g.rankings[0]);g.winnerPid=g.winner.pid
  g.endAt=now+1200
 }
}
export const festival=Object.fromEntries(Object.entries(games).map(([key,{name}])=>[key,{key,name,minPlayers:2,maxPlayers:100,defaults:{},create:ctx=>create(key,ctx),tick}]))

