'use strict';
/* 아이 녹음을 글자로 바꾼다. 모두 기기 안에서 처리하고 밖으로 보내지 않는다. */
importScripts('ort.wasm.min.js','meta.js');
ort.env.wasm.numThreads=1;
ort.env.wasm.wasmPaths=new URL('./',self.location.href).href;
const N=512,WIN=400,HOP=160,B=80,mel=f=>1127*Math.log(1+f/700);
const win=Float32Array.from({length:WIN},(_,i)=>Math.pow(.5-.5*Math.cos(2*Math.PI*i/(WIN-1)),.85));
const banks=(()=>{const lo=mel(20),hi=mel(7600),d=(hi-lo)/(B+1);return Array.from({length:B},(_,b)=>{const l=lo+b*d,c=l+d,r=c+d,w=[];
  for(let k=0;k<N/2;k++){const m=mel(k*16000/N);if(m>l&&m<r)w.push([k,m<=c?(m-l)/d:(r-m)/d])}return w})})();
const TW=Array.from({length:N/2},(_,k)=>[Math.cos(-2*Math.PI*k/N),Math.sin(-2*Math.PI*k/N)]);
function fft(re,im){for(let i=1,j=0;i<N;i++){let b=N>>1;for(;j&b;b>>=1)j^=b;j^=b;if(i<j){const t=re[i];re[i]=re[j];re[j]=t}}
  for(let l=2;l<=N;l<<=1){const h=l>>1,s=N/l;for(let i=0;i<N;i+=l)for(let k=0;k<h;k++){const[wr,wi]=TW[k*s],a=i+k,b=a+h,xr=re[b]*wr-im[b]*wi,xi=re[b]*wi+im[b]*wr;re[b]=re[a]-xr;im[b]=im[a]-xi;re[a]+=xr;im[a]+=xi}}}
function fbank(p){const T=Math.floor((p.length+HOP/2)/HOP),out=new Float32Array(T*B),re=new Float64Array(N),im=new Float64Array(N),x=new Float64Array(WIN);
  for(let t=0;t<T;t++){const s=t*HOP+HOP/2-WIN/2;let m=0;
    for(let i=0;i<WIN;i++){let j=s+i;if(j<0)j=-j-1;if(j>=p.length)j=2*p.length-1-j;x[i]=p[j]||0;m+=x[i]}
    m/=WIN;for(let i=0;i<WIN;i++)x[i]-=m;for(let i=WIN-1;i>0;i--)x[i]-=.97*x[i-1];x[0]-=.97*x[0];
    re.fill(0);im.fill(0);for(let i=0;i<WIN;i++)re[i]=x[i]*win[i];fft(re,im);
    for(let b=0;b<B;b++){let e=0;for(const[k,w]of banks[b])e+=w*(re[k]*re[k]+im[k]*im[k]);out[t*B+b]=Math.log(Math.max(e,1.1920929e-7))}}
  return{T,out}}
async function get(f,gz){const r=await fetch(new URL(f+(gz?'.gz':''),self.location.href));if(!r.ok)throw Error(f+' '+r.status);const b=await r.arrayBuffer(),h=new Uint8Array(b,0,2);
  return h[0]===31&&h[1]===139?new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer():b}
let S;const ready=(async()=>{const[w,e,d,j]=await Promise.all([get('ort-wasm-simd-threaded.wasm',1),get('enc.onnx',1),get('dec.onnx'),get('join.onnx')]);
  ort.env.wasm.wasmBinary=w;const mk=b=>ort.InferenceSession.create(new Uint8Array(b),{executionProviders:['wasm']});
  S={};S.enc=await mk(e);S.dec=await mk(d);S.join=await mk(j);postMessage({ready:true})})().catch(e=>{S=null;postMessage({fail:String(e)})});
async function text(i16){
  let mx=1;for(const v of i16)mx=Math.max(mx,Math.abs(v));const g=Math.min(12,16000/mx)/32768;   // 작은 목소리는 키워서 듣는다
  const p=new Float32Array(i16.length+16000);for(let i=0;i<i16.length;i++)p[4800+i]=i16[i]*g;
  const{T,out}=fbank(p),st={};for(const[n,t,d]of META.states){const l=d.reduce((a,b)=>a*b,1);st[n]=t===7?new ort.Tensor('int64',new BigInt64Array(l),d):new ort.Tensor('float32',new Float32Array(l),d)}
  const hyp=[-1,0],at=[];const dec=async()=>(await S.dec.run({y:new ort.Tensor('int64',BigInt64Array.from(hyp.slice(-2).map(BigInt)),[1,2])}))[S.dec.outputNames[0]];
  let d=await dec();
  for(let o=0;o+45<=T;o+=32){const r=await S.enc.run({x:new ort.Tensor('float32',out.slice(o*B,(o+45)*B),[1,45,B]),...st});
    for(const[n]of META.states)st[n]=r['new_'+n];
    const e=r.encoder_out,F=e.dims[1],D=e.dims[2];
    for(let t=0;t<F;t++){const l=(await S.join.run({encoder_out:new ort.Tensor('float32',e.data.slice(t*D,(t+1)*D),[1,D]),decoder_out:d}))[S.join.outputNames[0]].data;
      let k=0;for(let i=1;i<l.length;i++)if(l[i]>l[k])k=i;
      if(k>0&&k!==2){hyp.push(k);at.push(Math.max(0,(o+t*4)*.01-.3));d=await dec()}}}
  const toks=hyp.slice(2).map((k,i)=>[META.tokens[k].replace(/▁/g,' '),at[i]]);
  return{text:toks.map(x=>x[0]).join('').trim(),toks}}
let q=Promise.resolve();
onmessage=e=>{q=q.then(async()=>{await ready;if(!S||!S.join)return postMessage({id:e.data.id,error:'모델 없음'});
  try{postMessage({id:e.data.id,...await text(e.data.pcm)})}catch(x){postMessage({id:e.data.id,error:String(x)})}})};
