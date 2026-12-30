'use strict';
const $app=document.getElementById('app'),$=id=>document.getElementById(id);
const esc=s=>s.replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const STEPS=[['word','단어','듣고 따라 말하고 뜻 고르기'],['mean','해석','우리말로 해석 녹음하기'],['line','문장별 쉐도잉',()=>`한 문장씩 ${L.reps}번`],
  ['full','전체 쉐도잉',()=>`자막 보면서 ${L.whole}번`],['blind','전체 쉐도잉',()=>`자막 없이 ${L.whole}번`],['memo','암기','빈칸 채우기']];
const isDone=(p,k)=>!!state(p,k).done,stepsDone=p=>STEPS.filter(x=>isDone(p,x[0])).length;
const MSG={silent:'목소리가 안 들렸어요. 다시 해 볼까요?',short:'끝까지 말해 주세요.',long:'조금 조용한 곳에서 다시 해 볼까요?',mic:'마이크가 잠깐 멈췄어요. 다시 눌러 주세요.',leak:'이어폰을 꼭 껴 주세요. 소리가 밖으로 들려요.'};
/* 반복 횟수는 lesson 파일의 reps(문장별)와 whole(전체)에서 바꾼다 */
const MAXTRY=1;  // 이만큼 다시 해도 걸리면 갇히지 않게 넘기고, 통과가 아니라 "원장님 확인"으로 남긴다. 아무 말(점수가 Judge.LOW보다 낮음)은 여기에 들지 않고 계속 다시 한다

const tree=(on,grow)=>on?`<svg viewBox="0 0 40 56" class="${grow?'grow':''}" aria-hidden="true"><path d="M18 34h4v22h-4z" fill="#7a5230"/><circle cx="20" cy="17" r="15" fill="#2f8a57"/><circle cx="11" cy="28" r="10" fill="#3b9c66"/><circle cx="29" cy="28" r="10" fill="#267649"/></svg>`
  :`<svg viewBox="0 0 40 56" aria-hidden="true"><path d="M20 56V46" stroke="#4f9464" stroke-width="3"/><path d="M20 48c-7 0-9-4-9-7 6 0 9 3 9 7zm0-1c7 0 9-4 9-7-6 0-9 3-9 7z" fill="#4f9464"/></svg>`;
const forest=(a,grow=-1,cls='')=>`<div class="forest ${cls}">${a.map((x,i)=>tree(x,i===grow)).join('')}</div>`;

let run=0,clock=null;
function leave(off){run++;sink=null;stopPlay();if(off)micOff();if(clock){const{p,k,t}=clock;clock=null;if(!isDone(p,k))setState(p,k,{secs:(state(p,k).secs||0)+Math.min(1800,(Date.now()-t)/1000)})}}

function askName(){leave(true);$app.innerHTML=`<div class="say"><h1 class="kr">이름을 알려 주세요</h1><form id="f"><input id="nm" autocomplete="name" maxlength="20" aria-label="이름" placeholder="예: 김하늘" value="${esc(mem.get('name')||'')}"><button class="wide">시작하기</button></form></div>${forest([1,0,1,0,1])}`;
  $('f').onsubmit=e=>{e.preventDefault();const v=$('nm').value.trim();if(v){put('name',v);home()}}}
function home(){leave(true);if(!mem.get('name'))return askName();
  $app.innerHTML=`<div class="top"><p class="where">${L.book}</p><button id="who">${esc(mem.get('name'))}</button></div><div class="grow1">`+
  LESSONS.map((l,j)=>withL(l,()=>`<h2>${esc(l.unit)}<span>${esc(l.title)}</span></h2>`+L.parts.map((p,i)=>{const d=stepsDone(i),n=STEPS.length;return `<button class="part ${d===n?'done':''}" data-l="${j}" data-p="${i}"><b>${l.unit} · ${p.name}</b><span>${n}단계 중 ${d}단계 했어요</span><span class="st">${d===n?'완료':d?'이어서':'시작'}</span></button>`}).join(''))).join('')+
  (badCode?`<p class="note">${NOTE_CODE}</p>`:window.SEND_URL&&unsent()?`<p class="note">선생님께 아직 못 보낸 숙제가 있어요. <button class="link" id="re">다시 보내기</button></p>`:window.SEND_URL&&LESSONS.some(l=>withL(l,()=>L.parts.some((_,i)=>stepsDone(i))))?'<p class="note">마친 숙제는 모두 선생님께 보냈어요.</p>':'')+
  saveNote()+
  `</div>${forest(LESSONS.flatMap(l=>withL(l,()=>L.parts.flatMap((_,i)=>STEPS.map(x=>isDone(i,x[0]))))),-1,'home')}`;
  $('who').onclick=askName;if($('re'))$('re').onclick=async()=>{await flush();home()};
  $app.querySelectorAll('.part').forEach(b=>b.onclick=()=>{L=LESSONS[+b.dataset.l];part(+b.dataset.p)})}
function part(p,grow,note=''){leave();asrOn();   // 단어를 시작하기 전에 미리 받아 둔다
  const nx=STEPS.findIndex(x=>!isDone(p,x[0]));
  $app.innerHTML=`<div class="top"><button id="back">← 처음으로</button></div><h1>${L.unit} · ${L.parts[p].name}</h1><div class="grow1">`+
  STEPS.map((x,i)=>`<button class="step ${isDone(p,x[0])?'done':i===nx?'now':''}" data-i="${i}" ${nx>=0&&i>nx?'disabled':''}><b>${x[1]}</b><span>${typeof x[2]==='string'?x[2]:x[2]()}</span><span class="st">${isDone(p,x[0])?'했어요':i===nx?'시작':''}</span></button>`).join('')+
  `${nx<0?'<p class="note">이 파트 숙제를 모두 마쳤어요!</p>':note?`<p class="note">${note}</p>`:''}${saveNote()}</div>${forest(STEPS.map(x=>isDone(p,x[0])),grow)}`;
  $('back').onclick=home;
  $app.querySelectorAll('.step').forEach(b=>b.onclick=()=>begin(p,+b.dataset.i))}
const saveNote=()=>saveFail?'<p class="note">이 기기에 숙제를 저장하지 못하고 있어요. 저장 공간을 확인하고, 숙제를 마칠 때까지 이 화면을 닫지 마세요.</p>':'';
const NOTE_CODE='선생님이 보내 주신 링크로 다시 열어 주세요. 마친 숙제는 이 기기에 그대로 있어요.';
function begin(p,i){const k=STEPS[i][0];leave();clock={p,k,t:Date.now()};asrOn();
  ({word:words,mean:meaning,line:lines,full:q=>whole(q,'full'),blind:q=>whole(q,'blind'),memo:memo})[k](p)}
function complete(p,k,summary,pcm){
  const again=isDone(p,k),secs=Math.round((state(p,k).secs||0)+(clock?Math.min(1800,(Date.now()-clock.t)/1000):0));clock=null;
  const id=Date.now()+'-'+Math.random().toString(36).slice(2,8)+'-'+k;
  const saved=finishStep(p,k,{v:1,id,student:mem.get('name'),lesson:`${L.book} ${L.unit}`,part:L.parts[p].name,step:STEPS.findIndex(x=>x[0]===k)+1,again,secs,summary,at:new Date().toISOString(),wav:pcm?wavB64(pcm):''},{done:Date.now(),tries:0,gap:null,lineTries:{}});
  part(p,STEPS.findIndex(x=>x[0]===k));const my=run;saved.then(good=>{if(!good&&run===my)part(p);flush()})}

/* 계속 걸리는 아이를 원장님이 알 수 있게, 단계를 마치지 않은 채로 한 번 알린다 */
const STUCK=4,TIP=' 문장을 그대로 따라 말하면 다음으로 넘어가요.';
function notice(p,k,summary,pcm){const id=Date.now()+'-'+Math.random().toString(36).slice(2,8)+'-'+k+'-stuck';
  put('out/'+id,{v:1,id,student:mem.get('name'),lesson:`${L.book} ${L.unit}`,part:L.parts[p].name,step:STEPS.findIndex(x=>x[0]===k)+1,secs:Math.round((state(p,k).secs||0)+(clock?(Date.now()-clock.t)/1000:0)),summary:'아직 못 마침, 원장님 확인 필요: '+summary,at:new Date().toISOString(),wav:pcm?wavB64(pcm):''});flush()}

/* 연습 화면 공통 */
function screen(p,head,body,trees,grow){
  $app.innerHTML=`<div class="top"><button id="back">← 그만하기</button><span>${head}</span></div><div class="say">${body}</div><div class="ctl"><p class="msg" id="msg" aria-live="polite"></p><button class="big" id="big"></button></div>${forest(trees,grow)}`;
  $('back').onclick=()=>part(p)}
function ui(cls,label,msg,tap){const b=$('big');if(!b)return;b.className='big '+cls;b.style.removeProperty('--lv');b.textContent=label;if(msg!=null)$('msg').textContent=msg;b.onclick=tap||null}
const level=v=>{const b=$('big');b&&b.style.setProperty('--lv',v.toFixed(2))};
const micErr=e=>e.name==='NoMic'?'이 화면에서는 녹음할 수 없어요. 인터넷 앱에서 열어 주세요.':e.name==='NotAllowedError'?'마이크를 허용해야 연습할 수 있어요.':'마이크나 인터넷이 연결됐는지 확인해 주세요.';
const press=(label,msg,cls='')=>new Promise(r=>ui(cls,label,msg,()=>r()));
/* 검사가 끝나기를 기다린다. 검사 기능을 못 받았으면 통과시키지 않고 다시 시도하게 한다 */
async function judge(ok,list,fails=0){  // list: [녹음 키, 목표 문장]
  while(ok()){ui('listen','확인 중','맞게 말했는지 확인하고 있어요');
    let bad=false;for(const[key,target]of list){const r=mem.get(key);if(!r||r.sim!=null)continue;const h=await hear(r.pcm);if(!ok())return false;if(h===null){bad=true;break}put(key,{...r,text:h.text,sim:Judge.sentence(target,h.text)})}
    if(!bad)return ok();
    if(++fails>=2){for(const[key]of list){const r=mem.get(key);if(r&&r.sim==null)put(key,{...r,sim:-1})}return ok()}   // 두 번 안 되면 아이를 세우지 않고 원장님 확인으로 남긴다
    await press('다시','확인하는 기능을 받지 못했어요. 인터넷을 확인하고 눌러 주세요.')}
  return false}
const check=(key,target)=>hear(mem.get(key).pcm).then(h=>{const r=mem.get(key);if(h!==null&&r&&r.sim==null)put(key,{...r,text:h.text,sim:Judge.sentence(target,h.text)})});
const passed=r=>r.sim>=Judge.PASS;
const pct=x=>x<0?'앱이 확인 못 함':'일치 '+Math.round(x*100)+'%';
/* 다시 할 문장을 보여 준다. 왜 걸렸는지 아이가 자기 소리를 들어 볼 수 있다 */
async function again(p,title,items,label,trees,more=''){   // items: [영어 문장, 녹음, 오른쪽 글]
  $app.innerHTML=`<div class="top"><button id="back">← 그만하기</button></div><h1 class="kr">${title}</h1><div class="grow1"><ul class="rec">${items.map(([en,,r])=>`<li><span lang="en">${esc(en)}</span><em>${r}</em><button>내 소리</button></li>`).join('')}</ul><p class="note">소리가 잘 안 들렸거나 문장과 달랐어요. 내 소리를 들어 보고 또박또박 다시 말해요.${more}</p></div><button class="wide" id="go">${label}</button>${forest(trees)}`;
  $('back').onclick=()=>part(p);$app.querySelectorAll('.rec button').forEach((b,i)=>b.onclick=async()=>{await ctxOn();const x=items[i][1],g=Math.min(6,20000/x.reduce((m,v)=>Math.max(m,Math.abs(v)),1)),a=ctx.createBuffer(1,x.length,16000),d=a.getChannelData(0);for(let j=0;j<x.length;j++)d[j]=x[j]*g/32768;playBuf(a)});
  await new Promise(r=>$('go').onclick=r);stopPlay()}

/* 1. 단어 */
async function words(p){const my=++run,ok=()=>my===run,W=L.parts[p].words,all=[...new Set(L.parts.flatMap(x=>x.words.map(w=>w.ko)))];
  let queue=W.map((_,i)=>i),got=new Set(),wrong=new Set(),unheard=new Map(),late=[],unsure=[],voice=new Map(),said=null;const judgeWord=(w,h)=>h?(w.loose?/^[a-z' ]{2,9}$/i.test(h.text):Judge.inside(w.en,h.text)>=Judge.WORD):null;
  const draw=(w,opts='')=>screen(p,`단어 · ${got.size}/${W.length}`,`<p class="en word" lang="en">${esc(w.en)}</p>${opts}`,W.map((_,i)=>got.has(i)));
  draw(W[queue[0]]);await press('시작','이어폰을 끼고 시작을 눌러요');if(!ok())return;
  while(queue.length){const i=queue.shift(),w=W[i];draw(w);
    for(;;){try{ui('listen','듣기','잘 듣고 따라 말해요');await micOn();const b=await buffer(w.audio);if(!ok())return;await playBuf(b)}catch(e){if(!ok())return;await press('다시',micErr(e));if(!ok())return;continue}
      if(!ok())return;ui('speak','말하기','따라 말해요');
      const r=await take({need:.2,endQuiet:.6,giveUp:1.2,silentAfter:4,max:6,alive:ok,onLevel:level});if(!ok())return;
      if(r.kind==='ok'){voice.set(w.en,r.pcm);said=hear(r.pcm);break}   // 뜻을 고르는 동안 뒤에서 검사한다
      await press('다시',MSG[r.kind]);if(!ok())return}
    const o=[w.ko,...all.filter(x=>x!==w.ko).sort(()=>Math.random()-.5).slice(0,3)].sort(()=>Math.random()-.5);
    draw(w,`<div class="opts">${o.map(x=>`<button>${esc(x)}</button>`).join('')}</div>`);$('big').hidden=true;$('msg').textContent='알맞은 뜻을 골라요';
    const bs=[...$app.querySelectorAll('.opts button')];
    const pick=await new Promise(r=>bs.forEach(b=>b.onclick=()=>r(b)));if(!ok())return;
    bs.forEach(b=>{b.disabled=true;if(b.textContent===w.ko)b.className='yes'});
    if(pick.textContent===w.ko){$('msg').textContent='맞았어요!';const[h]=await Promise.all([Promise.race([said,wait(2000).then(()=>null)]),wait(700)]);if(!ok())return;
      const heard=judgeWord(w,h);
      if(heard===false&&!unheard.has(w.en)){unheard.set(w.en,1);queue.push(i);$('msg').textContent='뜻은 맞았어요! 단어 소리가 잘 안 들려서 조금 뒤에 한 번만 더 말해요.';await wait(2200)}
      else{if(heard)unheard.delete(w.en);else if(heard===null)late.push([w,said]);got.add(i)}}   // 검사 기능을 받는 중이면 나중에 본다
    else{pick.className='no';wrong.add(w.en);queue.push(i);$('msg').textContent=`뜻은 “${w.ko}”예요. 조금 뒤에 다시 나와요.`;await wait(2200)}
    if(!ok())return}
  if(late.length){draw(W[0]);ui('listen','확인 중','단어 소리를 확인하고 있어요');const limit=wait(5000).then(()=>null);   // 모두 합쳐 5초까지만 기다린다. 남은 단어는 녹음을 원장님께 보낸다
    for(const[w,x]of late){const h=judgeWord(w,await Promise.race([x,limit]));if(!ok())return;if(h)unheard.delete(w.en);else if(h===null){unheard.delete(w.en);unsure.push(w.en)}else unheard.set(w.en,1)}}
  const loose=W.filter(w=>w.loose&&!unheard.has(w.en)&&!unsure.includes(w.en)).map(w=>w.en),ask=[...unheard.keys()];   // 못 알아들은 단어는 통과로 적지 않고 녹음을 함께 보낸다
  const send=[...ask,...unsure,...loose].map(k=>voice.get(k)).filter(Boolean);
  complete(p,'word',(unsure.length?`원장님 확인 필요: 앱이 확인 못 한 단어 ${unsure.join(', ')} / `:'')+(ask.length?`원장님 확인 필요: 말소리를 못 알아들은 단어 ${ask.join(', ')} / `:'')+(loose.length?`소리만 확인한 단어 ${loose.join(', ')} / `:'')+(wrong.size?`뜻을 틀렸다가 맞힌 단어 ${[...wrong].join(', ')}`:'뜻은 모두 한 번에 맞힘'),send.length?join16(send):null)}

/* 2. 해석 */
async function meaning(p){const my=++run,ok=()=>my===run,S=L.parts[p].sentences,has=i=>recs(p,'mean',i,1).length>0;
  const draw=(i,ko='')=>screen(p,`해석 · ${i+1}/${S.length}`,`<p class="en" lang="en">${esc(S[i].en)}</p>${ko}`,S.map((_,j)=>has(j)));
  let first=true;
  for(let i=S.findIndex((_,j)=>!has(j));i>=0&&i<S.length;i++){
    for(let again=false;;){draw(i);if(first||again){await press('녹음','우리말로 해석해서 말해 보세요');if(!ok())return}first=false;
      try{await micOn()}catch(e){if(!ok())return;await press('다시',micErr(e));if(!ok())return;again=false;continue}
      ui('speak','다 말했어요','우리말로 해석해 보세요',()=>finishNow&&finishNow());
      const r=await take({need:1,endQuiet:2,giveUp:4,silentAfter:10,max:40,alive:ok,onLevel:level});if(!ok())return;
      if(r.kind!=='ok'){await press('다시',MSG[r.kind]);if(!ok())return;again=false;continue}
      draw(i,`<p class="ko">${esc(S[i].ko)}</p>`);$('msg').textContent='제시된 해석과 비교해 보세요. 해석 녹음은 원장님께 전송돼요.';
      const go=await new Promise(res=>{$('big').outerHTML='<div class="two"><button class="wide alt" id="no">다시 녹음</button><button class="wide" id="yes">다음</button></div>';$('no').onclick=()=>res(false);$('yes').onclick=()=>res(true)});
      if(!ok())return;if(go){addRec(p,'mean',i,{pcm:r.pcm},1);break}again=true}}
  complete(p,'mean','해석 녹음 '+S.length+'문장',join16(S.map((_,i)=>recs(p,'mean',i,1)[0][1].pcm)))}

/* 3. 문장별 쉐도잉 */
async function lines(p){const my=++run,ok=()=>my===run,S=L.parts[p].sentences,N=L.reps,cnt=i=>recs(p,'line',i,N).length,full=i=>cnt(i)>=N;
  let paused=false,s=0;const heard=new Set();
  const live=()=>ok()&&!paused;
  const draw=(grow)=>{const c=cnt(s);screen(p,`문장별 · ${s+1}/${S.length}`,`<p class="en" lang="en">${esc(S[s].en)}</p><p class="ko">${esc(S[s].ko)}</p><div class="dots" role="img" aria-label="${N}번 중 ${c}번">${Array.from({length:N},(_,i)=>`<i class="${i<c?'on':''}"></i>`).join('')}</div>`,S.map((_,i)=>full(i)),grow)};
  const pause=()=>{paused=true;sink=null;stopPlay();if(unblock)unblock()};let unblock=null;
  const race=x=>Promise.race([x,new Promise(r=>unblock=()=>r({kind:'stop'}))]);
  const rest=async m=>{await press('시작',m);paused=false};
  for(;;){
    s=S.findIndex((_,i)=>!full(i));
    if(s>=0){draw();await rest('이어폰을 끼고 시작을 눌러요');if(!ok())return}
    while(s>=0){
      if(paused){draw();await rest('잠깐 멈췄어요. 준비되면 시작을 눌러요.');if(!ok())return}
      let b;ui('listen','준비 중','',pause);
      try{await micOn();b=await buffer(S[s].audio)}catch(e){if(!ok())return;await rest(micErr(e));if(!ok())return;continue}
      if(!live()){if(!ok())return;continue}
      if(!heard.has(s)&&!cnt(s)){
        ui('listen','듣기','먼저 조용히 들어 보세요',pause);const ch=[];sink=d=>ch.push(d);await race(playBuf(b));if(live())await race(wait(300));sink=null;
        if(!live()){if(!ok())return;continue}
        const q=to16k(ch,ctx.sampleRate);if(loud(q)>.012&&leak(q,orig16(b))>LEAK){await rest(MSG.leak);if(!ok())return;continue}
        heard.add(s);ui('listen','준비','이제 들으면서 바로 따라 말해요',pause);await race(wait(1400));if(!live()){if(!ok())return;continue}}
      ui('speak','따라 말하기','들리는 대로 바로 따라 말해요',pause);
      const r=await race(take({buf:b,need:S[s].dur*.35,max:S[s].dur+5,alive:live,onLevel:level}));if(!live()){if(!ok())return;continue}
      if(r.kind!=='ok'){await rest(MSG[r.kind]);if(!ok())return;continue}
      const key=addRec(p,'line',s,{pcm:r.pcm,t:Date.now()},N);check(key,S[s].en);
      if(full(s)){draw(s);ui('listen','좋아요!','');await wait(1100)}else{draw();ui('listen','좋아요!','');await wait(700)}
      if(!ok())return;
      if(full(s)){const nx=S.findIndex((_,i)=>!full(i));s=nx;if(s>=0)draw()}
    }
    s=S.length-1;draw();
    if(!await judge(ok,S.flatMap((x,i)=>recs(p,'line',i,N).map(([k])=>[k,x.en]))))return;
    const tries=state(p,'line').lineTries||{},redo=[],ask=[],items=[],stuck=[];
    S.forEach((x,i)=>{const f=recs(p,'line',i,N).filter(([,r])=>!passed(r));if(!f.length)return;const low=f.reduce((a,b)=>b[1].sim<a[1].sim?b:a)[1],n=tries[i]||0;
      // 아무 말은 몇 번째든 다시 한다. 조금 모자란 것은 한 번만 다시 하고 원장님께 넘긴다
      const back=f.filter(([,r])=>r.sim>=0&&(n<MAXTRY||r.sim<Judge.LOW));
      if(!back.length){ask.push(`${i+1}번(${pct(low.sim)})`);return}
      tries[i]=n+1;if(n+1===STUCK)stuck.push([`${i+1}번(${pct(low.sim)})`,low.pcm]);
      back.forEach(([k])=>del(k));redo.push(i);items.push([x.en,low.pcm,`${back.length}번`])});
    if(stuck.length)notice(p,'line',`${STUCK-1}번 다시 했지만 계속 다르게 들리는 문장 ${stuck.map(x=>x[0]).join(', ')}`,join16(stuck.map(x=>x[1])));
    setState(p,'line',{lineTries:tries});
    if(!redo.length){const re=Object.keys(tries).length;const pcm=join16(S.map((_,i)=>recs(p,'line',i,N).map(x=>x[1]).reduce((a,b)=>(b.t||0)>=(a.t||0)?b:a).pcm));
      return complete(p,'line',ask.length?`원장님 확인 필요: ${ask.join(', ')}`:re?`통과 (다시 한 문장 ${re}개)`:'통과',pcm)}
await again(p,`${redo.length}문장만 다시 해요`,items,'다시 하기',S.map((_,i)=>full(i)),redo.some(i=>tries[i]>1)?TIP:'');if(!ok())return;redo.forEach(i=>heard.delete(i))}}

/* 4·5. 전체 쉐도잉 */
async function whole(p,k){const my=++run,ok=()=>my===run,P=L.parts[p],S=P.sentences,sub=k==='full',N=L.whole,LIMIT=S.length-2;   // 두 문장까지는 놓쳐도 된다. 한 파트를 통째로 다시 하는 것은 아이에게 부담이 크다
  const all=()=>recs(p,k,0,N),cnt=()=>all().length,bar=()=>Array.from({length:N},(_,i)=>i<cnt());
  const draw=()=>{screen(p,`${sub?'전체 · 자막 보면서':'전체 · 자막 없이'} · ${Math.min(cnt()+1,N)}/${N}`,sub?`<ol class="lyr">${S.map(x=>`<li lang="en">${esc(x.en)}</li>`).join('')}</ol>`:`<p class="en word">귀로만 듣고<br>따라 말해요</p><div class="dots">${S.map(()=>'<i></i>').join('')}</div>`,bar())};
  // 그 문장이 나오던 시간에 들린 말만 그 문장과 비교한다. 아이는 원음보다 조금 늦게 말하므로 뒤쪽을 넉넉히 본다
  const near=(h,x)=>h.toks.filter(([,t])=>t>=x.at[0]-.4&&t<=x.at[1]+2.2).map(t=>t[0]).join('');
  const hits=r=>r.sims.filter(v=>v>=Judge.PASS).length,good=r=>!!r.sims&&hits(r)>=LIMIT,junk=r=>r.sims.filter(v=>v<Judge.LOW).length*2>S.length;   // 절반 넘는 문장이 아무 말이면 아무 말로 본다
  // 통과한 녹음은 가장 나중 것만 남겨 저장 공간을 아낀다
  const trim=()=>{const a=all(),last=Math.max(...a.map(([,r])=>r.t));a.forEach(([key,r])=>{if(r.pcm&&r.t<last&&good(r))put(key,{...r,pcm:null})})};
  const grade=async(key,limit)=>{const r=mem.get(key),h=await hear(r.pcm,limit);if(!h)return false;const q=mem.get(key);if(q===r){put(key,{...r,sims:S.map((x,i)=>r.out[i]?0:Judge.sentence(x.en,near(h,x)))});if(ok())trim()}return true};
  const jobs=new Map();
  for(;;){
    if(cnt()<N){draw();await press('시작','이어폰을 끼고 시작을 눌러요')}
    while(ok()&&cnt()<N){draw();let b;ui('listen','준비 중','');
      try{await micOn();b=await buffer(P.audio)}catch(e){if(!ok())return;await press('다시',micErr(e));continue}
      if(!ok())return;const el=[...$app.querySelectorAll(sub?'.lyr li':'.dots i')];let cur=-1;
      ui('speak','따라 말하기','멈추지 말고 끝까지 따라 말해요');
      const r=await take({buf:b,need:S.reduce((a,x)=>a+x.dur,0)*.35,endQuiet:1,giveUp:2,silentAfter:2,max:10,alive:ok,onLevel:level,segs:S.map(x=>x.at),
        onTime:t=>{let i=S.findIndex(x=>t<x.at[1]+.5);if(i<0)i=S.length-1;if(i!==cur){cur=i;el.forEach((e,j)=>e.className=j===i?'cur':j<i?'on':'');if(sub)el[i].scrollIntoView({block:'center'})}}});
      if(!ok())return;
      if(r.kind!=='ok'){await press('다시',MSG[r.kind]);continue}
      const key=addRec(p,k,0,{pcm:r.pcm,out:r.out,t:Date.now()},N);trim();jobs.set(key,grade(key,180000));   // 다음 번을 하는 동안 뒤에서 검사한다
      if(cnt()<N){draw();ui('listen','좋아요!',`${cnt()}번 했어요`);await wait(1000)}}
    if(!ok())return;draw();ui('listen','확인 중','맞게 말했는지 확인하고 있어요');
    for(let fails=0,i=0;i<N;){const[key,r]=all()[i];if(r.sims||r.unk){i++;continue}
      const done=await(jobs.get(key)||grade(key,90000));jobs.delete(key);if(!ok())return;if(done||mem.get(key).sims)continue;
      if(++fails>=2){all().forEach(([key,r])=>{if(!r.sims)put(key,{...r,unk:true})});break}   // 두 번 안 되면 아이를 세우지 않고 원장님 확인으로 남긴다
      await press('다시','확인하는 기능을 받지 못했어요. 인터넷을 확인하고 눌러 주세요.');if(!ok())return;ui('listen','확인 중','')}
    const n=state(p,k).tries||0,bad=all().filter(([,r])=>!good(r)),back=bad.filter(([,r])=>r.sims&&(n<MAXTRY||junk(r)));
    if(!back.length){const a=all().map(x=>x[1]),miss=S.map((_,i)=>i).filter(i=>a.filter(r=>r.sims&&r.sims[i]<Judge.PASS).length*2>=N).map(i=>i+1+'번'),unk=bad.filter(([,r])=>r.unk).length,off=bad.length-unk;
      const pcm=(bad.length?bad.at(-1)[1]:a.reduce((x,y)=>y.t>=x.t?y:x)).pcm;
      return complete(p,k,(bad.length?`원장님 확인 필요: ${N}번 중 ${[off&&`${off}번은 문장이 덜 맞음`,unk&&`${unk}번은 앱이 확인하지 못함`].filter(Boolean).join(', ')}`:`통과 (${N}번)`)+(miss.length?` / 자주 놓친 문장: ${miss.join(', ')}`:''),pcm)}
    setState(p,k,{tries:n+1});const worst=back.reduce((a,b)=>hits(b[1])<hits(a[1])?b:a)[1];
    if(n+1===STUCK)notice(p,k,`전체 쉐도잉을 ${n}번 다시 했지만 계속 다르게 들림(${S.length}문장 중 ${hits(worst)}문장 일치)`,worst.pcm);
    const items=back.map(([,r],i)=>[`다시 할 ${i+1}번째`,r.pcm,`${S.length}문장 중 ${hits(r)}문장`]);back.forEach(([key])=>del(key));
    await again(p,`${N}번 중 ${back.length}번만 다시 해요`,items,'다시 하기',bar(),n?TIP:'');if(!ok())return}}

/* 6. 암기: 우리말을 보고 단어 카드를 눌러 빈칸을 채운다. 틀린 칸만 다시 한다 */
async function memo(p){const my=++run,ok=()=>my===run,S=L.parts[p].sentences,g={at:0,miss:{},...state(p,'memo').gap},mix=a=>a.map(x=>[Math.random(),x]).sort((a,b)=>a[0]-b[0]).map(x=>x[1]);
  const low=w=>w.toLowerCase();
  for(let i=g.at;i<S.length;i++){const x=S[i];let bad=0,busy=false;
    // 문장을 빈칸 앞, 뒤 글자로 나눈다
    const text=[],slots=[];let rest=x.en;for(const w of x.gaps){const at=rest.search(new RegExp(`\\b${w}\\b`));text.push(rest.slice(0,at));rest=rest.slice(at+w.length);slots.push({w,card:null,ok:false,no:false})}
    const seen=new Set(x.gaps.map(low)),extra=[];for(const w of mix(S.flatMap(s=>s.gaps)))if(extra.length<(x.gaps.length>4?1:2)&&!seen.has(low(w))&&!x.gaps.some(y=>low(y).slice(0,4)===low(w).slice(0,4))&&!low(x.en).includes(low(w))){seen.add(low(w));extra.push(w)}
    const cards=mix([...x.gaps,...extra]);
    screen(p,`암기 · ${i+1}/${S.length}`,`<p class="ko big-ko ${x.en.length>70?'long':''}">${esc(x.ko)}</p><p class="en gaps" lang="en" id="gap"></p><div class="cards" lang="en" id="cards"></div>`,S.map((_,j)=>j<i));$('big').hidden=true;
    await new Promise(next=>{
      const draw=()=>{$('gap').innerHTML=slots.map((s,n)=>`${esc(text[n])}<button class="gap ${s.ok?'ok':s.no?'no':''}" data-n="${n}" ${s.ok?'disabled':''} aria-label="${s.card===null?`빈칸 ${n+1}`:esc(cards[s.card])}">${s.card===null?(bad>1?`${esc(s.w[0])}…`:'&nbsp;'):esc(cards[s.card])}</button>`).join('')+esc(rest);
        $('cards').innerHTML=cards.map((w,n)=>`<button data-n="${n}" ${slots.some(s=>s.card===n)?'disabled':''}>${esc(w)}</button>`).join('');
        $('gap').querySelectorAll('button').forEach(b=>b.onclick=()=>{if(busy)return;slots[+b.dataset.n].card=null;draw()});
        $('cards').querySelectorAll('button').forEach(b=>b.onclick=()=>put1(+b.dataset.n))};
      const put1=n=>{const s=slots.find(s=>s.card===null);if(busy||!s)return;s.card=n;draw();if(slots.every(s=>s.card!==null))mark()};
      const mark=async()=>{busy=true;slots.forEach(s=>{s.ok=cards[s.card]===s.w;s.no=!s.ok});const no=slots.filter(s=>s.no);
        if(no.length){bad++;g.miss[i]=[...new Set([...(g.miss[i]||[]),...no.map(s=>s.w)])];setState(p,'memo',{gap:g});draw();$('msg').textContent='빨간 칸만 다시 채워 봐요.';await wait(1100);if(!ok())return;
          no.forEach(s=>{s.card=null;s.no=false});busy=false;return draw()}
        g.at=i+1;setState(p,'memo',{gap:g});draw();$('msg').textContent='맞았어요!';
        $('cards').innerHTML=`<button class="wide" id="nx">${i+1<S.length?'다음':'마치기'}</button>`;$('nx').onclick=()=>{stopPlay();next()};
        try{await ctxOn();const b=await buffer(x.audio);if(ok()&&g.at===i+1&&$('nx'))playBuf(b)}catch(e){}};   // 완성한 문장을 들려준다. 못 들려줘도 넘어갈 수 있다
      draw();$('msg').textContent='단어를 눌러 빈칸을 채워요'});
    if(!ok())return}
  const m=Object.keys(g.miss).map(Number).sort((a,b)=>a-b);
  complete(p,'memo',m.length?`빈칸 채우기 완료 (한 번에 맞힘 ${S.length-m.length}/${S.length}문장) / 틀렸다가 맞힌 단어: ${m.map(i=>`${i+1}번 ${g.miss[i].join(', ')}`).join(' / ')}`:'빈칸 채우기 완료 (모두 한 번에 맞힘)')}

document.addEventListener('visibilitychange',()=>{if(document.hidden&&(mic||playing)){const m=clock;if(m){part(m.p,-1,'다른 화면에 다녀와서 잠깐 멈췄어요. 하던 곳부터 이어서 할 수 있어요.')}micOff()}});
window.addEventListener('online',flush);
/* 학원 코드는 선생님이 보낸 링크 끝에만 있고 공개된 소스에는 없다 */
function readCode(){const c=((location.search+location.hash).match(/[?#&]k=([\w-]{4,40})/)||[])[1]   // 카톡에서 다른 앱으로 넘어갈 때 # 뒤가 잘릴 수 있어 ?k= 를 쓰고, #k= 도 읽는다
  ;if(c&&c!==mem.get('code')){put('code',c);badCode=false}}
window.addEventListener('hashchange',()=>{readCode();flush()});
/* 카톡 안의 화면에서는 녹음이 안 될 수 있어 기본 인터넷 앱으로 넘긴다 */
if(/KAKAOTALK/i.test(navigator.userAgent)){const u='kakaotalk://web/openExternal?url='+encodeURIComponent(location.href);
  $app.innerHTML=`<div class="say"><h1 class="kr">인터넷 앱에서 열어 주세요</h1><p class="ko">카톡 안에서는 녹음이 안 될 수 있어요.</p><a class="wide" style="text-align:center;margin-top:20px;text-decoration:none" href="${u}">인터넷 앱으로 열기</a></div>${forest([1,0,1,0,1])}`;setTimeout(()=>location.href=u,400)}
else load().then(()=>{readCode();home();flush()});
