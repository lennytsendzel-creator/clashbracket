// Serveur : vote en direct + recherche auto des vidéos (YOUTUBE_API_KEY). Lancer : YOUTUBE_API_KEY=xxx node server.js
// // Serveur : vote en direct + recherche auto des vidéos (YOUTUBE_API_KEY). Lancer : YOUTUBE_API_KEY=xxx node server.js
// Serveur de vote en direct — aucune dépendance. Lancer : node server.js  (puis http://localhost:3000)
const http=require('http'),fs=require('fs'),path=require('path'),crypto=require('crypto');
const PORT=process.env.PORT||3000,MAX_S=+(process.env.MAX_CLIP_SECONDS||300),rooms=new Map();
const rid=()=>crypto.randomBytes(3).toString('hex').toUpperCase();
function pub(r){const v=[0,0];for(const c of r.votes.values())v[c]++;return{seq:r.seq,label:r.label,a:r.a,b:r.b,votes:v,total:v[0]+v[1],open:r.open}}
function push(r){const d='data: '+JSON.stringify(pub(r))+'\n\n';for(const c of r.clients)c.write(d)}
const body=q=>new Promise(ok=>{let s='';q.on('data',d=>{s+=d;if(s.length>1e5)q.destroy()});q.on('end',()=>{try{ok(JSON.parse(s||'{}'))}catch{ok({})}})});
const send=(res,o,c=200)=>{res.writeHead(c,{'Content-Type':'application/json'});res.end(JSON.stringify(o))};
http.createServer(async(q,res)=>{
  const u=new URL(q.url,'http://x'),p=u.pathname;
  if(p==='/api/find'){const k=process.env.YOUTUBE_API_KEY;if(!k)return send(res,{error:'YOUTUBE_API_KEY manquante'},501);
    try{const q=u.searchParams.get('q')||'';
      const base='https://www.googleapis.com/youtube/v3/videos?part=contentDetails&key='+k+'&id=';
      const dur=v=>{const m=/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/.exec(v||'')||[];return (+(m[1]||0))*3600+(+(m[2]||0))*60+(+(m[3]||0))};
      const srch=async extra=>{
        const r=await fetch('https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&videoEmbeddable=true&maxResults=8&q='+encodeURIComponent(q+extra)+'&key='+k);
        const j=await r.json();if(j.error)throw new Error(j.error.message);
        const ids=(j.items||[]).map(i=>i.id.videoId).filter(Boolean);if(!ids.length)return{url:'',title:''};
        const r2=await fetch(base+ids.join(','));const j2=await r2.json();
        const d={};(j2.items||[]).forEach(i=>d[i.id]=dur(i.contentDetails.duration));
        const sorted=ids.map((id,i)=>({id,i,d:d[id]})).filter(o=>o.d>0).sort((a,b)=>a.d-b.d);
        const pick=sorted.find(o=>o.d>=45&&o.d<=MAX_S)||sorted.find(o=>o.d<=MAX_S)||null;
        if(!pick)return{url:'',title:''};
        const t=(j.items||[]).find(x=>x.id.videoId===pick.id);
        return{url:'https://youtu.be/'+pick.id,dur:pick.d,title:t?t.snippet.title:''}};
      let out=await srch(' short clip');
      if(!out.url||out.dur>MAX_S/2)out=await srch('');
      return send(res,out.url?out:{url:''})}catch(e){return send(res,{error:e.message||'échec'},502)}}
  if(p==='/api/room'&&q.method==='POST'){let c;do c=rid();while(rooms.has(c));
    const r={key:crypto.randomBytes(8).toString('hex'),seq:0,label:'En attente…',a:'',b:'',open:false,votes:new Map(),clients:new Set(),t:Date.now()};
    rooms.set(c,r);return send(res,{code:c,key:r.key})}
  let m=p.match(/^\/api\/room\/(\w+)\/(\w+)$/);
  if(m){const r=rooms.get(m[1].toUpperCase());if(!r)return send(res,{error:'salon introuvable'},404);
    if(m[2]==='events'){res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache',Connection:'keep-alive'});
      r.clients.add(res);res.write('data: '+JSON.stringify(pub(r))+'\n\n');q.on('close',()=>r.clients.delete(res));return}
    const b=await body(q);
    if(m[2]==='duel'){if(b.key!==r.key)return send(res,{error:'clé invalide'},403);
      Object.assign(r,{seq:r.seq+1,label:String(b.label||'').slice(0,80),a:String(b.a||'').slice(0,80),b:String(b.b||'').slice(0,80),open:b.open!==false});r.votes.clear();push(r);return send(res,{ok:1})}
    if(m[2]==='close'){if(b.key!==r.key)return send(res,{error:'clé invalide'},403);r.open=false;push(r);return send(res,pub(r))}
    if(m[2]==='vote'){if(!r.open)return send(res,{error:'vote fermé'},409);
      const id=String(b.voter||'').slice(0,40);if(!id||(b.choice!==0&&b.choice!==1))return send(res,{error:'requête invalide'},400);
      r.votes.set(id,b.choice);push(r);return send(res,{ok:1})}
  }
  // fichiers statiques : l'appli et la page spectateur
  if(p==='/'||p==='/index.html'||p.startsWith('/v/')){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});return fs.createReadStream(path.join(__dirname,'index.html')).pipe(res)}
  res.writeHead(404);res.end('404');
}).listen(PORT,()=>console.log('ClashBracket sur http://localhost:'+PORT));
setInterval(()=>{for(const[c,r]of rooms)if(Date.now()-r.t>6*3600e3&&!r.clients.size)rooms.delete(c)},600e3);
