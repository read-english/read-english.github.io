'use strict';
/* 마이크, 재생, 듣고 판단하기 */
const wait=ms=>new Promise(r=>setTimeout(r,ms));
let ctx,mic,node,linked=null,src=null,sink=null;const bufs={};
function ctxOn(){ctx=ctx||new (window.AudioContext||window.webkitAudioContext)();if(ctx.state==='running')return Promise.resolve();
  const c=ctx;return Promise.race([c.resume(),wait(3000)]).then(()=>{if(c.state==='running'||ctx!==c)return;ctx=node=linked=null;c.close().catch(()=>{});throw Error('audio')})}   // 소리 장치가 깨어나지 않으면 버리고, 다시 누를 때 새로 만든다
async function micOn(){
  if(!navigator.mediaDevices||!window.AudioWorkletNode)throw Object.assign(Error('no mic'),{name:'NoMic'});
  try{if(navigator.audioSession)navigator.audioSession.type='play-and-record'}catch(e){}   // 아이패드: 마이크를 켜도 원음이 작아지지 않게
  awake();
  await ctxOn();
  const live=mic&&mic.getAudioTracks()[0].readyState==='live';if(live&&node&&linked===mic)return;   // 마이크만 켜지고 녹음 준비가 안 끝났으면 이어서 준비한다
  if(!live)mic=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:false,noiseSuppression:false,autoGainControl:false}});
  if(!node){
    try{await ctx.audioWorklet.addModule('cap-worklet.js')}catch(e){const c=ctx;ctx=null;c.close().catch(()=>{});throw e}   // 브라우저가 실패를 기억하므로 다음에는 새로 시작한다
    node=new AudioWorkletNode(ctx,'cap');node.port.onmessage=e=>sink&&sink(e.data);
    const mute=ctx.createGain();mute.gain.value=0;node.connect(mute).connect(ctx.destination);
  }
  unlink();src=ctx.createMediaStreamSource(mic);src.connect(node);linked=mic;
}
/* 이전 마이크 연결을 끊는다. 마이크가 고장 났을 때(all)는 녹음 장치도 새로 만든다 */
function unlink(all){if(src){src.disconnect();src=null}linked=null;if(all&&node){node.port.onmessage=null;node.disconnect();node=null}}
/* 말하기만 하고 화면을 만지지 않아도 화면이 꺼지지 않게 한다 */
let lock=null;
async function awake(){if(lock||!navigator.wakeLock)return;try{lock=await navigator.wakeLock.request('screen');lock.addEventListener('release',()=>lock=null)}catch(e){lock=null}}
function micOff(){if(lock){lock.release().catch(()=>{});lock=null}sink=null;unlink();if(mic){mic.getTracks().forEach(t=>t.stop());mic=null}}
async function buffer(url){if(bufs[url])return bufs[url];const r=await fetch(url);if(!r.ok)throw Error(url);return bufs[url]=await ctx.decodeAudioData(await r.arrayBuffer())}
let playing=null;
function playBuf(b){return new Promise(r=>{stopPlay();const s=ctx.createBufferSource();s.buffer=b;s.connect(ctx.destination);
  const t=setTimeout(()=>s.onended(),b.duration*1000+3000);   // 재생이 끝났다는 신호가 안 와도 멈춰 있지 않게
  s.onended=()=>{clearTimeout(t);if(playing===s)playing=null;r()};playing=s;s.start()})}
function stopPlay(){if(playing){const p=playing;playing=null;try{p.stop()}catch(e){}}}
const orig16=b=>b.o16=b.o16||to16k([b.getChannelData(0)],b.sampleRate);

/* 한 번 녹음한다. buf가 있으면 원음을 틀면서 동시에 녹음한다(쉐도잉).
   silent(소리 없음) / mic(마이크에서 아무것도 안 들어옴) / short(너무 짧음) / long(멈추지 않음) / leak(원음이 마이크로 들어옴) / ok */
let finishNow=null;
function take({buf=null,need=.5,endQuiet=.7,giveUp=1.5,silentAfter=1.5,max=30,alive,onLevel=()=>{},onTime=()=>{},segs=null}){return new Promise(res=>{
  const rate=ctx.sampleRate,chunks=[],recent=[];let t=0,voiced=0,quiet=0,acc=0,n=0,open=buf?null:0,forced=false;
  if(buf)playBuf(buf).then(()=>open=t);
  finishNow=()=>forced=true;
  let last=performance.now();const dog=setInterval(()=>{if(!alive())return end('stop');if(performance.now()-last>3000){stopPlay();micOff();unlink(true);end('mic')}},500);
  const end=kind=>{clearInterval(dog);sink=null;finishNow=null;if(kind==='stop'||kind==='mic')return res({kind});
    const pcm=to16k(chunks,rate);
    // 전체 쉐도잉은 문장마다 따로 본다. 아이가 한 문장을 쉬는 사이 이어폰에서 조금 샌 소리로 전부 다시 시키지 않기 위해서다
    const w=segs||[[0,buf?buf.duration:0]],out=buf?w.map(([a,b])=>leak(pcm.subarray(a*16000|0,(b+.8)*16000|0),orig16(buf).subarray(a*16000|0,b*16000|0))>LEAK):[];
    if(buf&&kind!=='silent'&&out.filter(Boolean).length*2>=w.length)kind='leak';
    res({kind,pcm:kind==='ok'?pcm:null,out})};
  sink=d=>{last=performance.now();
    if(!alive())return end('stop');
    chunks.push(d);for(const x of d)acc+=x*x;n+=d.length;
    if(n<rate*.03)return;
    const step=n/rate,rms=Math.sqrt(acc/n);acc=n=0;t+=step;onTime(t);
    recent.push(rms);if(recent.length>400)recent.shift();
    const floor=[...recent].sort((x,y)=>x-y)[Math.floor(recent.length*.1)];
    const voice=rms>Math.max(.004,Math.min(floor*3,.03));
    onLevel(Math.min(1,Math.sqrt(rms)*2.2));
    if(voice){voiced+=step;quiet=0}else quiet+=step;
    if(forced)return end(voiced<.3?'silent':'ok');
    if(open===null)return;
    if(voiced>=need&&quiet>endQuiet)end('ok');
    else if(voiced<.15){if(t-open>silentAfter&&quiet>1)end('silent')}
    else if(quiet>giveUp)end('short');
    else if(t-open>max)end('long');
  }})}
/* 원음이 스피커로 새어 마이크에 들어왔는지: 원음 파형과 녹음 파형의 일치 정도(0~1). 사람 목소리는 거의 0 */
const LEAK=.15;
function leak(pcm,orig){
  const down=x=>{const o=new Float32Array(Math.min(16000,x.length>>2));let q=0;for(let i=0;i<o.length;i++){const v=x[i*4]+x[i*4+1]+x[i*4+2]+x[i*4+3];o[i]=v-q;q=v}return o};
  const o=down(orig),m=down(pcm),lags=Math.min(2400,m.length-3999);let best=0;if(o.length<4000||lags<1)return 0;
  // 시간 차이 2400가지를 하나씩 곱하는 대신 FFT로 한 번에 구한다(결과는 같고 훨씬 빠르다)
  let N=1;while(N<o.length+m.length)N*=2;const r=new Float64Array(N),q=new Float64Array(N);r.set(m);q.set(o);fft(r,q);
  const R=new Float64Array(N),Q=new Float64Array(N);   // M=(Z[k]+Z*[-k])/2, O=(Z[k]-Z*[-k])/2i, 곱은 M·O*
  for(let k=0;k<N;k++){const j=(N-k)&(N-1),a=(r[k]+r[j])/2,b=(q[k]-q[j])/2,c=(q[k]+q[j])/2,d=(r[j]-r[k])/2;R[k]=a*c+b*d;Q[k]=-(b*c-a*d)}   // 켤레를 넣어 같은 fft로 되돌린다
  fft(R,Q);
  const sum=x=>{const s=new Float64Array(x.length+1);for(let i=0;i<x.length;i++)s[i+1]=s[i]+x[i]*x[i];return s},so=sum(o),sm=sum(m);
  for(let lag=0;lag<lags;lag++){const n=Math.min(o.length,m.length-lag),c=Math.abs(R[lag]/N)/Math.sqrt(so[n]*(sm[lag+n]-sm[lag])+1);if(c>best)best=c}
  return best}
function fft(r,q){const N=r.length;for(let i=1,j=0;i<N;i++){let b=N>>1;for(;j&b;b>>=1)j^=b;j^=b;if(i<j){let t=r[i];r[i]=r[j];r[j]=t;t=q[i];q[i]=q[j];q[j]=t}}
  for(let L=2;L<=N;L*=2){const h=L/2,c=new Float64Array(h),s=new Float64Array(h);for(let k=0;k<h;k++){c[k]=Math.cos(2*Math.PI*k/L);s[k]=-Math.sin(2*Math.PI*k/L)}
    for(let i=0;i<N;i+=L)for(let k=0;k<h;k++){const a=i+k,b=a+h,x=r[b]*c[k]-q[b]*s[k],y=r[b]*s[k]+q[b]*c[k];r[b]=r[a]-x;q[b]=q[a]-y;r[a]+=x;q[a]+=y}}}
function to16k(chunks,rate){const len=chunks.reduce((a,c)=>a+c.length,0),all=new Float32Array(len);let o=0;for(const c of chunks){all.set(c,o);o+=c.length}
  const k=rate/16000,out=new Int16Array(Math.floor(len/k));
  for(let i=0;i<out.length;i++){let a=Math.floor(i*k),b=Math.max(a+1,Math.floor((i+1)*k)),s=0;for(let j=a;j<b&&j<len;j++)s+=all[j];out[i]=Math.max(-1,Math.min(1,s/(b-a)))*32767}
  return out}
function pcmBuf(p){const b=ctx.createBuffer(1,p.length,16000),d=b.getChannelData(0);for(let i=0;i<p.length;i++)d[i]=p[i]/32768;return b}

function join16(list){const gap=6400,o=new Int16Array(list.reduce((a,p)=>a+p.length+gap,0));let i=0;for(const p of list){o.set(p,i);i+=p.length+gap}return o}
function wavB64(p){const h=new DataView(new ArrayBuffer(44)),w=(o,s)=>[...s].forEach((c,i)=>h.setUint8(o+i,c.charCodeAt(0)));
  w(0,'RIFF');h.setUint32(4,36+p.length*2,true);w(8,'WAVEfmt ');h.setUint32(16,16,true);h.setUint16(20,1,true);h.setUint16(22,1,true);h.setUint32(24,16000,true);h.setUint32(28,32000,true);h.setUint16(32,2,true);h.setUint16(34,16,true);w(36,'data');h.setUint32(40,p.length*2,true);
  const u=new Uint8Array(44+p.length*2);u.set(new Uint8Array(h.buffer));u.set(new Uint8Array(p.buffer,p.byteOffset,p.length*2),44);
  let s='';for(let i=0;i<u.length;i+=32766)s+=btoa(String.fromCharCode.apply(null,u.subarray(i,i+32766)));return s}

const loud=p=>{let m=0;for(let i=0;i+1600<=p.length;i+=1600){let e=0;for(let j=i;j<i+1600;j++)e+=p[j]*p[j];m=Math.max(m,e/1600)}return Math.sqrt(m)/32768};

/* 맞게 말했는지: 뒤에서 조용히 검사한다 */
let asr=null,asrId=0;const asrWait=new Map();
function asrOn(){if(asr)return;try{asr=new Worker('asr/worker.js')}catch(e){asr=null;return}   // 못 켜도 연습은 할 수 있다
  const me=asr,fail=()=>{if(asr!==me)return;me.terminate();asr=null;for(const w of asrWait.values())w(null);asrWait.clear()};
  asr.onerror=fail;asr.onmessage=e=>{const m=e.data;if(m.fail)return fail();if(m.id){const w=asrWait.get(m.id);asrWait.delete(m.id);w&&w(m.error?null:{text:m.text,toks:m.toks})}}}
// 결과: {text, toks:[[글자, 초]...]} 또는 null(준비 실패나 너무 오래 걸림)
function hear(pcm,limit=60000){asrOn();if(!asr)return Promise.resolve(null);return new Promise(r=>{const id=++asrId,t=setTimeout(()=>{if(asrWait.has(id)){for(const w of asrWait.values())w(null);asrWait.clear();if(asr){asr.terminate();asr=null}}},limit);
  asrWait.set(id,v=>{clearTimeout(t);r(v)});asr.postMessage({id,pcm})})}
