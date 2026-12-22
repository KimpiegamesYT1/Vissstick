// Kind-proces van scripts/disasters/simuleer.js: speelt hele potjes (echte golven, server-rampen en browser-delen) met
// nepspelers die rondlopen en rampen NIET ontwijken. Argumenten: <map> <zaad> [seconden] [spelers]. JSON naar stdout.
// Per seconde en speler één cijfer: 4 = schade, 2 = blokken weg of wezens binnen 12/10 blokken, 1 = ramp met een regel
// die je bezighoudt (REGEL), 0 = rustig. Na een dood begint de speler opnieuw; alleen de eerste dood telt.
import { createRequire } from 'node:module'; import path from 'node:path'; import zlib from 'node:zlib';
import { maakBrowser, vangMeldingen, maakRandom, TPS } from './nep.mjs';
const require=createRequire(import.meta.url); const REPO=path.resolve(import.meta.dirname,'../../..');
const {ServerRampen}=require(REPO+'/modules/disasters/rampen'); const G=require(REPO+'/modules/disasters/golven'); const {laadMaps}=require(REPO+'/modules/disasters/server');
const {extraBlokken}=await import('/disasters/js/map.js');
const [mapId,zaad0,limiet='55',N='4']=process.argv.slice(2); vangMeldingen(); const T0=Date.now(); const uitvoer=[];
const REGEL=new Set(['disco','roodlicht','vissstickzegt','heteaardappel','zuivering','wisselen','vloerlava','brekendegrond','zuurregen','zonnevlam']);
const map=laadMaps(REPO+'/web/disasters/maps').find(m=>m.id===mapId);
for(let g=0;(Date.now()-T0)/1000<+limiet;g++){
  const zaad=[...mapId].reduce((h,c)=>(h*31+c.charCodeAt(0))|0,+zaad0*7919)*100+g; Math.random=maakRandom(zaad); const R=maakRandom(zaad^77);
  const k=map.laad(); extraBlokken(k.header); const spawns=k.header.spawns?.length?k.header.spawns:[map.midden];
  const br=new Map(); let srv; const lever=(id,m)=>{const b=br.get(id);const j=JSON.parse(JSON.stringify(m));try{if(j.t==='rampen')b.manager.synchroniseer(j.actief||[]);else if(j.t==='ramp')b.manager.ontvang(j.id,j.b||{});}catch{}};
  srv=new ServerRampen({stuurAlle:m=>{for(const id of br.keys())lever(id,m)},stuurNaar:lever,
    stuurBlokken:buf=>{for(const [id,b] of br)try{b.world.pasBerichtToe(Buffer.from(buf),b.orig,zlib)}catch{}},
    spelers:()=>[...br].map(([id,{speler:p}])=>({id,naam:id,levend:true,pos:{x:p.pos.x,y:p.pos.y,z:p.pos.z,yaw:p.invoer.yaw,pitch:p.pitch,grond:p.onGround,sluip:p.sneaking}})),random:maakRandom(zaad^99),log(){}});
  srv.nieuweWereld(map.laad()); const P=[];
  for(let i=0;i<+N;i++){const id='p'+i;const b=maakBrowser({kaart:k,modus:'online',zaad:zaad+i,naarServer:(r,m)=>srv.ontvang(id,r,JSON.parse(JSON.stringify(m))),ikId:()=>id});
    const s=b.speler,r=maakRandom(zaad*7+i);let yaw=r()*6.28,plek=null;const thuis=()=>{const q=spawns[r()*spawns.length|0];s.resetHealth();s.spawn?.(q);s.vel.x=s.vel.y=s.vel.z=0;};thuis();
    const st={dood:null,oorzaak:null,dmg:new Map()};let t=0;
    // Gewone speler: loopt rond, keert om bij een afgrond, stopt soms even. Ontwijkt rampen NIET.
    b.wandelaar.tick=()=>{t++;if(s.dead){thuis();return}
      const p=s.pos,w=s.world,vx=-Math.sin(yaw),vz=-Math.cos(yaw);let diep=true;
      for(let d=0;d<=5&&diep;d++)if(w.getBlock(Math.floor(p.x+vx*1.6),Math.floor(p.y)-d,Math.floor(p.z+vz*1.6)))diep=false;
      if(diep)yaw+=1.7+r();else if(t%50===0){if(plek&&Math.hypot(p.x-plek[0],p.z-plek[1])<2)yaw+=1+r()*3;plek=[p.x,p.z];yaw+=(r()-.5)*.8}
      s.tick({forward:diep&&s.onGround?0:1,right:0,yaw,jump:t%14===0&&r()<.6,sprint:t%200<90,sneak:false});if(t%12===0)s.kliks++;if(p.y<-20)thuis()};
    br.set(id,b);P.push({b,s,st,actie:[]});}
  let veranderd=[];const orig=srv.world.applyChanges.bind(srv.world);srv.world.applyChanges=(l,o)=>{for(const c of l)veranderd.push(c);return orig(l,o)};
  const plan=G.planGolven(R);const soorten=G.leesSoorten(srv.ids());const golven=[];
  const gv=new G.Golven({rampen:srv,soorten,speltijd:plan.speltijd,plan,random:R,pvp:()=>+N,opGolf:(n,v,ids)=>golven.push(ids)});gv.start(0);
  const b0=srv.world.blocks.slice();const n0=b0.reduce((a,b)=>a+(b?1:0),0);const sec=[];
  for(let t=0;t<plan.speltijd*TPS;t++){gv.tick(t*50);srv.tick();
    for(const p of P){try{p.b.tik()}catch{};for(const e of p.s.takeEvents()){if(e.type==='schade'){const c=e.cause||'?';p.st.dmg.set(c,(p.st.dmg.get(c)||0)+e.amount/2);p.h=(p.h||0)+1;}if(e.type==='dood'&&p.st.dood==null){p.st.dood=t/TPS;p.st.oorzaak=e.cause}}}
    if(t%TPS===TPS-1){const a=[...srv.active.keys()];const regel=a.some(x=>REGEL.has(x));for(const p of P){const q=p.s.pos;const wezen=[...srv.active.values()].some(e=>{const z=e.state;const l=z.x&&z.z&&z.n?Array.from({length:z.n},(_,i)=>[z.x[i],z.z[i]]):[];return l.some(c=>Math.hypot(c[0]-q.x,c[1]-q.z)<10)});const near=wezen||veranderd.some(c=>Math.abs(c[0]-q.x)<12&&Math.abs(c[1]-q.y)<12&&Math.abs(c[2]-q.z)<12);p.actie.push((p.h?4:0)|(near?2:0)|(regel?1:0));p.h=0}sec.push(a.length);veranderd=[]}}
  const n1=b0.reduce((a,b,i)=>a+(b&&srv.world.blocks[i]?1:0),0);
  uitvoer.push({map:mapId,zaad,speltijd:plan.speltijd,momenten:plan.momenten,golven,sec,over:n1/n0,spelers:P.map(p=>({dood:p.st.dood,oorzaak:p.st.oorzaak,dmg:Object.fromEntries(p.st.dmg),actie:p.actie.join('')}))});
}
console.log(JSON.stringify(uitvoer));process.exit(0);
