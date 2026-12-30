'use strict';
/* 인식된 글자 안에 목표 문장이 얼마나 들어 있는지 0~1로 계산한다. 발음이 조금 달라도 되도록 글자 단위로 비교한다. */
(function(g){
const norm=t=>t.toLowerCase().replace(/\b1940\b/g,'nineteen forty').replace(/\b2004\b/g,'two thousand four').replace(/\bu\.s\./g,'us').replace(/hundred(?: and)? forty/g,'forty')
  .replace(/[^a-z]/g,'').replace(/ph/g,'f').replace(/ck|c|q/g,'k').replace(/z/g,'s').replace(/v/g,'b').replace(/r/g,'l').replace(/(.)\1+/g,'$1');
function inside(target,heard){const a=norm(target),b=norm(heard);if(!b)return 0;
  let P=new Array(b.length+1).fill(0);
  for(let i=1;i<=a.length;i++){const Q=[i];for(let j=1;j<=b.length;j++){const v=/[aeiouy]/;
      const sub=a[i-1]===b[j-1]?0:v.test(a[i-1])&&v.test(b[j-1])?.5:1;
      Q[j]=Math.min(P[j-1]+sub,P[j]+1,Q[j-1]+1)}P=Q}
  return Math.max(0,1-Math.min(...P)/a.length)}
/* 문장 판정: 문장 전체가 닮았는지 보고, 앞이나 뒤 절반만 말한 것도 걸러 낸다.
   앞뒤에 붙은 말이 문장보다 훨씬 길면 우연히 닮을 수 있으니 기준을 조금 높인다(점수를 조금 깎는다) */
function sentence(target,heard){const w=target.split(' '),m=Math.ceil(w.length/2),full=inside(target,heard);
  const half=Math.min(inside(w.slice(0,m).join(' '),heard),inside(w.slice(m).join(' '),heard));
  const extra=norm(heard).length/norm(target).length;
  return Math.max(0,Math.min(full-(extra>2.5?.07:0),half<HALF?PASS-.01:1))}
const PASS=.55,HALF=.4,LOW=.45;   // LOW보다 낮으면 아무 말로 본다(엉뚱한 말의 약 95%가 이보다 낮고, 제대로 말한 합성 음성은 가장 낮아도 .67)
g.Judge={inside,sentence,PASS,LOW,WORD:.4};
})(typeof window==='undefined'?globalThis:window);
