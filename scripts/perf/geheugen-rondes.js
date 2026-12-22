// Disasters-server: N versnelde rondes met komende en gaande nep-spelers, geheugen na GC. Moet vlak blijven na ±10 rondes.
//   N=60 node --expose-gc scripts/perf/geheugen-rondes.js
const R=require('path').join(__dirname,'..','..'),N=+(process.env.N||50);
const {laadMaps}=require(R+'/modules/disasters/server');const {Lobby,POS}=require(R+'/modules/disasters/lobby');
const w=ms=>new Promise(r=>setTimeout(r,ms));const f=x=>(x/1048576).toFixed(2);
async function meet(n){for(let i=0;i<4;i++){global.gc();await w(20)}const m=process.memoryUsage();console.log(n.padEnd(22),'rss',f(m.rss),'heap',f(m.heapUsed),'ext',f(m.external),'ab',f(m.arrayBuffers));return m}
(async()=>{let fouten={};const lobby=new Lobby({maps:laadMaps(R+'/web/disasters/maps',()=>{}),isAdmin:()=>false,log:s=>{if(/mislukt|tick:|faalde|Error/.test(s)){const k=s.slice(0,90);fouten[k]=(fouten[k]||0)+1}},instellingen:{gastInactief:0}});
await meet('lobby leeg');let t=Date.now(),id=0,actief=[];let bytes=0;
const erbij=()=>{const s={id:'g'+(++id)};const o=lobby.join({id:s.id,username:'n'+id,gast:id%2},m=>{bytes++;if(m.t==='toestand')s.st=m},t);if(!o)return;o.sendBin=o.sendBlok=b=>{bytes+=b.length};actief.push(s)};
const weg=()=>{const s=actief.shift();lobby.leave(s.id,t)};
const gezien=new Set();
for(let r=1;r<=N;r++){while(actief.length<12)erbij();const ronde=lobby.ronde;let ticks=0;
 while(lobby.ronde===ronde||lobby.fase!=='stemmen'){t+=50;ticks++;
  for(const s of actief){const o=lobby.spelers.get(s.id);if(!o)continue;
   if(lobby.fase==='laden'&&!o.geladen)lobby.bericht(s.id,{t:'geladen',map:lobby.map.id},t);
   if(o.levend&&lobby.map&&lobby.fase!=='laden'){const m=lobby.map.midden;const b=Buffer.alloc(POS.compact);b[0]=1;b[1]=4;const a=Number(s.id.slice(1))+ticks/80;b.writeInt16LE((m[0]+Math.cos(a)*8)*64|0,2);b.writeInt16LE((m[1]+1)*64|0,4);b.writeInt16LE((m[2]+Math.sin(a)*8)*64|0,6);lobby.positie(s.id,b,t)}}
  if(ticks%600===300){weg();erbij()}
  lobby.tick(t);for(const k of lobby.rampen.active.keys())gezien.add(k)}
 if(r%5===0||r===1)await meet('na ronde '+r);if(r%5===0)await 0}
while(actief.length)weg();lobby.tick(t+=50);await meet('iedereen weg ('+lobby.fase+')');
console.log('rampen gezien',gezien.size,'spelers totaal',id,'fouten',JSON.stringify(fouten).slice(0,600));process.exit()})();
