(()=>{
const bc=new BroadcastChannel('mockdb');const subs=[];
const rd=()=>JSON.parse(localStorage.getItem('mockdb')||'{}');const wr=o=>{localStorage.setItem('mockdb',JSON.stringify(o));fire();bc.postMessage(1)};
const fire=()=>setTimeout(()=>subs.forEach(f=>f()),150);bc.onmessage=fire;
const snap=(p,o)=>({id:p.split('/').pop(),exists:o!==undefined,data:()=>o,metadata:{fromCache:false,hasPendingWrites:false}});
const doc=p=>({id:p.split('/').pop(),path:p,get:async()=>snap(p,rd()[p]),set:async d=>{const o=rd();o[p]=JSON.parse(JSON.stringify(d));wr(o)},
 update:async d=>{const o=rd();if(!o[p])throw{code:'invalid_argument'};const mg=(t,s)=>{for(const k in s){if(s[k]&&typeof s[k]==='object'&&!Array.isArray(s[k])&&t[k]&&typeof t[k]==='object')mg(t[k],s[k]);else t[k]=s[k]}};mg(o[p],JSON.parse(JSON.stringify(d)));wr(o)},
 delete:async()=>{const o=rd();delete o[p];wr(o)},
 onSnapshot:(cb)=>{const f=()=>cb(snap(p,rd()[p]));subs.push(f);setTimeout(f,5);return()=>{subs.splice(subs.indexOf(f),1)}}});
const col=p=>({path:p,doc:id=>doc(p+'/'+id),get:async()=>{const o=rd();const docs=Object.keys(o).filter(k=>k.startsWith(p+'/')&&k.split('/').length===p.split('/').length+1).map(k=>snap(k,o[k]));return{docs,size:docs.length,empty:!docs.length,metadata:{fromCache:false}}},onSnapshot:cb=>{const f=()=>{const o=rd();const docs=Object.keys(o).filter(k=>k.startsWith(p+'/')&&k.split('/').length===p.split('/').length+1).map(k=>snap(k,o[k]));cb({docs,size:docs.length,empty:!docs.length,docChanges:()=>[],metadata:{fromCache:false}})};subs.push(f);setTimeout(f,5);return()=>{}}});
const db={doc,collection:col};
const uid='u'+Math.random().toString(36).slice(2,7);
window.claude={use:async n=>n==='db'?db:n==='user'?{id:async()=>uid}:null};
})();
(()=>{const old=window.claude.use;const rb=new BroadcastChannel('mockroom');const hs=[];
rb.onmessage=e=>hs.forEach(h=>h.t===e.data.topic&&h.n===e.data.room&&h.f({topic:e.data.topic,data:e.data.data,by:e.data.by,isMe:false,sameTab:false}));
window.claude={use:async n=>{if(n!=='room')return old(n);const me=(await (await old('user')).id());
 return {join:async name=>({name,on:(t,f)=>{const h={t,f,n:name};hs.push(h);return()=>hs.splice(hs.indexOf(h),1)},emit:async(t,d)=>{rb.postMessage({room:name,topic:t,data:d,by:me})},leave:async()=>{},onConnection:(f)=>{setTimeout(()=>f(true),10);return()=>{}},onPeers:()=>()=>{},presence:async()=>{}})}}};})();
