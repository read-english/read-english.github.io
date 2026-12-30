'use strict';
/* 기기 안 저장: 녹음(rec), 진행 상황(state), 아직 못 보낸 결과(out) */
/* L은 지금 하는 교재. 저장 이름에 L.id가 들어가서 교재마다 기록이 따로 남는다 */
const LESSONS=window.LESSONS;let L=LESSONS[0];const withL=(l,f)=>{const o=L;L=l;try{return f()}finally{L=o}};
const mem=new Map();let db=null;
const openDB=()=>new Promise(r=>{try{const q=indexedDB.open('shadowing-app',1);q.onupgradeneeded=()=>q.result.createObjectStore('kv');q.onsuccess=()=>r(q.result);q.onerror=()=>r(null)}catch(e){r(null)}});
async function load(){db=await openDB();if(!db)return;await new Promise(r=>{const c=db.transaction('kv').objectStore('kv').openCursor();
  c.onsuccess=()=>{const v=c.result;if(!v)return r();mem.set(v.key,v.value);v.continue()};c.onerror=()=>r()})}
/* 저장이 정말 끝났는지 true/false로 알려 준다 */
const tx=f=>new Promise(r=>{const no=()=>{saveFail=true;r(false)};if(!db)return no();
  try{const t=db.transaction('kv','readwrite');t.oncomplete=()=>r(true);t.onabort=t.onerror=no;f(t.objectStore('kv'))}catch(e){no()}});
let saveFail=false;   // 저장 공간이 모자라 기기에 못 남겼는지
const put=(k,v)=>{mem.set(k,v);tx(s=>s.put(v,k))},del=k=>{mem.delete(k);tx(s=>s.delete(k))};
const rk=(p,step,s,n)=>`rec/${L.id}/${p}/${step}/${s}/${n}`;
const recs=(p,step,s,max=5)=>Array.from({length:max},(_,n)=>[rk(p,step,s,n),mem.get(rk(p,step,s,n))]).filter(x=>x[1]);
function addRec(p,step,s,v,max=5){for(let n=0;n<max;n++){const k=rk(p,step,s,n);if(!mem.has(k)){put(k,v);return k}}return null}
const sk=(p,step)=>`state/${L.id}/${p}/${step}`,state=(p,step)=>mem.get(sk(p,step))||{},setState=(p,step,v)=>put(sk(p,step),{...state(p,step),...v});
/* 결과를 보낼 상자에 넣고, 진행 표시를 바꾸고, 녹음을 지우는 일을 한꺼번에 한다.
   저장이 끝난 것을 확인한 뒤에만 메모리의 녹음을 지운다. 실패하면 한 번 더 해 보고, 그래도 안 되면 녹음을 남겨 두고 다음에 다시 시도한다 */
const pending=new Map();
async function commit(id){const x=pending.get(id);if(!x)return true;
  for(let i=0;i<2;i++)if(await tx(s=>{s.put(x.out,x.ok);s.put(x.v,x.k2);x.ks.forEach(k=>s.delete(k))})){x.ks.forEach(k=>mem.delete(k));pending.delete(id);if(!pending.size)saveFail=false;return true}
  return false}
function finishStep(p,step,out,st){const x={out,ok:'out/'+out.id,k2:sk(p,step),v:{...state(p,step),...st},ks:[...mem.keys()].filter(k=>k.startsWith(`rec/${L.id}/${p}/${step}/`))};
  mem.set(x.ok,out);mem.set(x.k2,x.v);pending.set(out.id,x);return commit(out.id)}
let sending=false,more=false,badCode=false;   // badCode: 선생님이 보낸 링크로 열지 않아 받아 주지 않음
async function flush(){for(const id of [...pending.keys()])await commit(id);
  if(!window.SEND_URL)return;if(sending){more=true;return}   // 보내는 중에 마친 숙제는 이번 전송이 끝나면 이어서 보낸다
  sending=true;badCode=false;
  for(const k of [...mem.keys()].filter(k=>k.startsWith('out/')).sort())try{   // 하나가 실패해도 나머지는 계속 보낸다
    const c=new AbortController(),t=setTimeout(()=>c.abort(),90000);
    const r=await fetch(window.SEND_URL,{method:'POST',body:JSON.stringify({...mem.get(k),code:mem.get('code')||''}),signal:c.signal});   // 본문이 text/plain이라 사전 요청이 없다
    const j=await r.json();clearTimeout(t);if(j.ok){pending.delete(k.slice(4));del(k)}else if(j.error==='code')badCode=true}catch(e){}
  sending=false;if(more){more=false;return flush()}}
const unsent=()=>[...mem.keys()].filter(k=>k.startsWith('out/')).length;
