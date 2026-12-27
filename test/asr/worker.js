/* 영어 음성 인식 (기기 안에서 실행) — 브라우저의 음성 인식 기능을 쓰지 않으므로 삼성 인터넷 등에서도 작동.
   모델: Moonshine Tiny English (MIT), 실행기: onnxruntime-web (MIT) */
importScripts('ort.wasm.min.js');
const CACHE='yg-asr-1';
const FILES={wasm:['ort-wasm-simd-threaded.wasm'],enc:['encoder.bin'],dec:['decoder.bin.0','decoder.bin.1'],tok:['tokens.txt']};
const TOTAL=59100000,LAYERS=6,HEADS=8,HDIM=36,BOS=1,EOS=2;
let enc,dec,tokens,got=0;

/* 한 번 받은 파일은 기기에 저장해 두고 다시 받지 않음 */
async function getFile(name){
  let cache=null;try{cache=await caches.open(CACHE);const hit=await cache.match(name);if(hit){const b=new Uint8Array(await hit.arrayBuffer());add(b.length);return b}}catch(e){}
  const r=await fetch(name);if(!r.ok)throw new Error('download '+name+' '+r.status);
  const chunks=[];let n=0;
  if(r.body){const rd=r.body.getReader();for(;;){const {done,value}=await rd.read();if(done)break;chunks.push(value);n+=value.length;add(value.length)}}
  else{const b=new Uint8Array(await r.arrayBuffer());chunks.push(b);n=b.length;add(n)}
  const out=new Uint8Array(n);let o=0;for(const c of chunks){out.set(c,o);o+=c.length}
  if(cache)try{await cache.put(name,new Response(out.slice()))}catch(e){}
  return out;
}
const add=n=>{got+=n;postMessage({type:'progress',p:Math.min(1,got/TOTAL)})};
async function getAll(names){const a=[];for(const n of names)a.push(await getFile(n));if(a.length===1)return a[0];
  const out=new Uint8Array(a.reduce((x,y)=>x+y.length,0));let o=0;for(const b of a){out.set(b,o);o+=b.length}return out}

async function load(){
  ort.env.wasm.numThreads=1;ort.env.wasm.wasmPaths=new URL('./',self.location.href).href;
  ort.env.wasm.wasmBinary=(await getAll(FILES.wasm)).buffer;
  const opt={executionProviders:['wasm']};
  enc=await ort.InferenceSession.create(await getAll(FILES.enc),opt);
  dec=await ort.InferenceSession.create(await getAll(FILES.dec),opt);
  tokens=[];
  for(const line of new TextDecoder().decode(await getAll(FILES.tok)).split('\n')){const i=line.lastIndexOf(' ');if(i>0)tokens[+line.slice(i+1)]=line.slice(0,i)}
}
const i64=(a,d)=>new ort.Tensor('int64',BigInt64Array.from(a,BigInt),d);
const pastInit=T=>{const p={};for(let l=0;l<LAYERS;l++)for(const w of ['decoder','encoder'])for(const k of ['key','value'])
  p[`past_key_values.${l}.${w}.${k}`]=new ort.Tensor('float32',new Float32Array(w==='encoder'?HEADS*T*HDIM:0),[1,HEADS,w==='encoder'?T:0,HDIM]);return p};
async function recognize(pcm){
  const n=pcm.length,sec=n/16000;
  const eo=await enc.run({input_values:new ort.Tensor('float32',pcm,[1,n]),attention_mask:new ort.Tensor('int64',new BigInt64Array(n).fill(1n),[1,n])});
  const h=eo.last_hidden_state,T=h.dims[1],mask=new ort.Tensor('int64',new BigInt64Array(T).fill(1n),[1,T]);
  let past=pastInit(T),ids=[],cur=BOS;const max=Math.ceil(sec*6.5)+4;
  for(let step=0;step<max;step++){
    const o=await dec.run({input_ids:i64([cur],[1,1]),encoder_hidden_states:h,encoder_attention_mask:mask,use_cache_branch:new ort.Tensor('bool',[step>0],[1]),...past});
    const d=o.logits.data;let best=0;for(let i=1;i<d.length;i++)if(d[i]>d[best])best=i;
    if(best===EOS)break;ids.push(best);cur=best;
    for(let l=0;l<LAYERS;l++)for(const k of ['key','value']){past[`past_key_values.${l}.decoder.${k}`]=o[`present.${l}.decoder.${k}`];if(!step)past[`past_key_values.${l}.encoder.${k}`]=o[`present.${l}.encoder.${k}`]}
  }
  const bytes=[];for(const t of ids){const s=atob(tokens[t]||'');if(/^<.+>$/.test(s))continue;for(let i=0;i<s.length;i++)bytes.push(s.charCodeAt(i))}
  const text=new TextDecoder().decode(new Uint8Array(bytes)).replace(/\u2581/g,' ').trim();
  return text;
}
let q=load().then(()=>postMessage({type:'ready'}),e=>{postMessage({type:'fail',err:String(e&&e.message||e)});throw e});
q.catch(()=>{});
onmessage=e=>{const {id,pcm}=e.data;q=q.then(()=>recognize(pcm)).then(text=>postMessage({type:"text",id,text}),err=>{postMessage({type:'text',id,text:null,err:String(err&&err.message||err)})})};
