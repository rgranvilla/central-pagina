'use strict';
/* Cérebro 3D em pontos: cinco regiões (frontal, parietal, temporal, occipital, cerebelo) com as cores --f1..--f5.
   Atividade contínua e aleatória: disparos espontâneos, cascatas pelos vizinhos (casca e interior), período refratário, brilho suave.
   Eventos raros sorteados a cada 6–12 s: relâmpago, varredura, florescer, eco entre hemisférios. Canvas puro. */
(()=>{
function Brain3D(c,{n=900,big=false}={}){
 const x=c.getContext('2d');let sd=7;const r=()=>(sd=sd*16807%2147483647)/2147483647;
 const E=(p,cx,cy,cz,a,b,d)=>((p[0]-cx)/a)**2+((p[1]-cy)/b)**2+((p[2]-cz)/d)**2;
 const gy=p=>.07*Math.sin(13*p[0]+1)*Math.sin(11*p[1]+2)*Math.sin(12*p[2]);
 function region(p){const[X,Y,Z]=p;
  for(const h of[-1,1])if(E(p,h*.21,-.43,-.56,.25,.16,.24)<1)return 4;
  if(E(p,0,-.58,-.2,.09,.26,.09)<1)return 4;
  const cc=E(p,0,.02,-.05,.34,.1,.5)<1;if(Math.abs(X)<.035&&!cc)return -1;
  for(const h of[-1,1]){const e=Math.min(E(p,h*.33,.08,0,.37,.55,.84),E(p,h*.38,-.2,.12,.2,.2,.46));
   if(e<1+gy(p)&&(e>.74||r()<.55)){if(Y<-.33&&Z<-.2)return -1;return Z>.32?0:(Y<-.06&&Z>-.32)?2:Z<-.42?3:1}}
  return -1}
 /* Grade espacial: cada ponto só é comparado com os das células vizinhas (antes, com todos). */
 const G=new Map(),CS=.18,ck=(u,v,w)=>u+','+v+','+w,d2=(a,b)=>(a[0]-b[0])**2+(a[1]-b[1])**2+(a[2]-b[2])**2;
 const por=(i,p)=>{const k=ck(...p.map(z=>Math.floor(z/CS)));(G.get(k)||G.set(k,[]).get(k)).push(i)};
 const perto=p=>{const[u,v,w]=p.map(z=>Math.floor(z/CS)),o=[];for(let a=-1;a<2;a++)for(let b=-1;b<2;b++)for(let c=-1;c<2;c++){const l=G.get(ck(u+a,v+b,w+c));if(l)o.push(...l)}return o};
 n=Math.round(n*1.5);const N=[];for(let t=0;t<90000&&N.length<n;t++){const p=[r()*1.6-.8,r()*1.6-.9,r()*2-1],k=region(p);if(k<0)continue;
  if(perto(p).some(i=>d2(N[i].p,p)<.0021))continue;por(N.length,p);N.push({p,k,g:0,a:r()*6})}
 const A=N.map(()=>[]),L=[];N.forEach((a,i)=>{perto(a.p).sort((u,v)=>u-v).map(j=>[d2(a.p,N[j].p),j]).filter(([d,j])=>j!=i&&d<.03).sort((u,v)=>u[0]-v[0]).slice(0,3).forEach(([,j])=>{if(!A[i].includes(j)){A[i].push(j);A[j].push(i);L.push([i,j])}})});
 const deep=N.map((v,i)=>[v,i]).filter(([v])=>E(v.p,Math.sign(v.p[0])*.33,.08,0,.37,.55,.84)<.6||E(v.p,0,.02,-.05,.34,.1,.5)<1).map(([,i])=>i);for(let t=0;t<deep.length*.35;t++){const i=deep[Math.floor(r()*deep.length)],j=deep[Math.floor(r()*deep.length)],q=(N[i].p[0]-N[j].p[0])**2+(N[i].p[1]-N[j].p[1])**2+(N[i].p[2]-N[j].p[2])**2;if(i!=j&&q>.04&&q<.25&&!A[i].includes(j)){A[i].push(j);A[j].push(i);L.push([i,j])}}
 const hub=[0,1,2,3,4].map(k=>{const m=N.filter(v=>v.k==k),cx=m.reduce((s,v)=>s+v.p[0],0)/m.length,cy=m.reduce((s,v)=>s+v.p[1],0)/m.length,cz=m.reduce((s,v)=>s+v.p[2],0)/m.length;
  let b=-1,bd=9;N.forEach((v,i)=>{if(v.k!=k||v.p[0]<0)return;const d=(v.p[0]-cx-.3)**2+(v.p[1]-cy)**2+(v.p[2]-cz)**2;if(d<bd){bd=d;b=i}});N[b].hub=1;return b});
 let col=[],mute='',dark=false,ry=1.15,rx=-.42,drag=null,vy=.3,W=[],last=0,next=600,on=true;
 const theme=()=>{const s=getComputedStyle(c);col=[1,2,3,4,5].map(i=>s.getPropertyValue('--f'+i).trim());mute=s.getPropertyValue('--muted').trim();dark=s.getPropertyValue('color-scheme').trim()=='dark'};
 const still=matchMedia('(prefers-reduced-motion:reduce)');
 const MAXW=Math.round(N.length*.4),dist=(i,j)=>Math.sqrt((N[i].p[0]-N[j].p[0])**2+(N[i].p[1]-N[j].p[1])**2+(N[i].p[2]-N[j].p[2])**2),M=Math.random;
 N.forEach(v=>{v.h=0;v.ref=0;v.ex=.75+M()*.5});
 /* Cada neurônio: excitabilidade que deriva devagar, período refratário depois de disparar, brilho que sobe e desce suave.
    Ao disparar, manda pulsos a alguns vizinhos (em média ~1 por disparo: cascatas de todos os tamanhos, sem explodir nem morrer). */
 function spike(i,t,amp){const v=N[i];if(t<v.ref){v.h=Math.max(v.h,.1);return}v.h=Math.max(v.h,amp);v.ref=t+450+M()*700;
  const sig=Math.max(0,1.1*v.ex*(1-W.length/MAXW)),deg=A[i].length;
  for(const j of A[i]){if(M()>sig/deg*(N[j].k==v.k?1.1:.6))continue;W.push({i:j,f:i,t0:t,t1:t+80+dist(i,j)*750*(.6+M()*.8),a:.45+M()*.5})}}
 function fire(k,now){const m=N.map((v,i)=>i).filter(i=>N[i].k==k);m.forEach(i=>N[i].ex=Math.min(1.5,N[i].ex+.35));for(let q=0;q<7;q++)spike(m[Math.floor(M()*m.length)],now+q*40,1)}
 function paint(now){const d=devicePixelRatio||1,w=c.clientWidth,h=c.clientHeight;if(!w)return;if(c.width!=Math.round(w*d)){c.width=Math.round(w*d);c.height=Math.round(h*d)}
  x.setTransform(d,0,0,d,0,0);x.clearRect(0,0,w,h);const cy=Math.cos(ry),sy=Math.sin(ry),cx=Math.cos(rx),sx=Math.sin(rx),S=Math.min(w,h*1.3)*.47;
  const P=N.map(v=>{const b=Math.sin(now/1900+v.a)*.006;let[X,Y,Z]=[v.p[0]+b,v.p[1]+.1,v.p[2]];[X,Z]=[X*cy-Z*sy,X*sy+Z*cy];[Y,Z]=[Y*cx-Z*sx,Y*sx+Z*cx];const f=2.6/(2.6+Z);return[w/2+X*f*S,h/2-Y*f*S,f,(1-Z)/2]});
  x.globalCompositeOperation='source-over';x.lineCap='round';if(dark){const gr=x.createRadialGradient(w/2,h/2,0,w/2,h/2,S*.95);gr.addColorStop(0,col[1]+'2e');gr.addColorStop(.6,col[0]+'12');gr.addColorStop(1,col[0]+'00');x.globalAlpha=1;x.fillStyle=gr;x.fillRect(0,0,w,h)}
  for(const[a,b]of L){const g=Math.min(N[a].g,N[b].g),dp=(P[a][3]+P[b][3])/2;x.globalAlpha=(dark?.15:.16)*dp+g*.95*dp;x.strokeStyle=col[N[a].k];x.lineWidth=(.4+g*1.4)*(big?1.4:1);x.beginPath();x.moveTo(P[a][0],P[a][1]);x.lineTo(P[b][0],P[b][1]);x.stroke()}
  const o=N.map((_,i)=>i).sort((a,b)=>P[a][3]-P[b][3]),z=big?1.6:1;
  if(dark)x.globalCompositeOperation='lighter';
  for(const i of o){const v=N[i],[u,w2,f,dp]=P[i],g=v.g,cl=col[v.k];if(g>.05){x.globalAlpha=g*(dark?.5:.35)*dp;x.fillStyle=cl;x.beginPath();x.arc(u,w2,(2.5+g*6)*f*z*(v.hub?1.6:1),0,7);x.fill()}
   x.globalAlpha=Math.min(1,.28+.6*dp*dp+g*.8);x.fillStyle=cl;x.beginPath();x.arc(u,w2,((v.hub?1.6:.75)+g*1.5)*f*z,0,7);x.fill()}
  for(const s of W){if(s.f<0||now<s.t0||now>=s.t1)continue;const p=(now-s.t0)/(s.t1-s.t0),a=P[s.f],b=P[s.i];const px=a[0]+(b[0]-a[0])*p,py=a[1]+(b[1]-a[1])*p,dq=(a[3]+b[3])/2;x.fillStyle=col[N[s.f].k];if(s.b){x.globalAlpha=.5*dq;x.beginPath();x.arc(px,py,6*z,0,7);x.fill();x.fillStyle=dark?'#fff':col[N[s.f].k];x.globalAlpha=dq;x.beginPath();x.arc(px,py,2*z,0,7);x.fill();x.strokeStyle=x.fillStyle;x.lineWidth=2.2*z;x.beginPath();x.moveTo(a[0],a[1]);x.lineTo(px,py);x.stroke();continue}x.globalAlpha=.35*dq;x.beginPath();x.arc(px,py,3.2*z,0,7);x.fill();x.globalAlpha=dq;x.beginPath();x.arc(px,py,1.3*z,0,7);x.fill();x.strokeStyle=x.fillStyle;x.globalAlpha=.6*dq;x.lineWidth=1.1*z;x.beginPath();x.moveTo(a[0]+(b[0]-a[0])*Math.max(0,p-.35),a[1]+(b[1]-a[1])*Math.max(0,p-.35));x.lineTo(px,py);x.stroke()}
  x.globalCompositeOperation='source-over';x.globalAlpha=1}

 /* Eventos raros, por cima da atividade normal. */
 const FX=[];let nextFx=5000+M()*4000;
 function path(a,b){const prev=new Map([[a,-1]]),Q=[a];while(Q.length){const i=Q.shift();if(i==b)break;for(const j of A[i])if(!prev.has(j)){prev.set(j,i);Q.push(j)}}if(!prev.has(b))return null;const p=[];for(let i=b;i>=0;i=prev.get(i))p.unshift(i);return p}
 function bolt(t,a,b){if(a==null){a=Math.floor(M()*N.length);const far=N.map((v,i)=>i).filter(i=>dist(a,i)>1);if(!far.length)return;b=far[Math.floor(M()*far.length)]}
  const p=path(a,b);if(!p)return;let t0=t;for(let q=1;q<p.length;q++){const t1=t0+28+dist(p[q-1],p[q])*160;W.push({i:p[q],f:p[q-1],t0,t1,a:1,b:1});t0=t1}spike(a,t,1)}
 function mirror(i){let b=-1,bd=9;N.forEach((v,j)=>{const q=(v.p[0]+N[i].p[0])**2+(v.p[1]-N[i].p[1])**2+(v.p[2]-N[i].p[2])**2;if(q<bd){bd=q;b=j}});return b}
 const FXK={
  bolt:t=>bolt(t),
  sweep:t=>FX.push({k:'sweep',t0:t,dur:1700}),
  bloom:t=>FX.push({k:'bloom',t0:t,dur:1300,c:Math.floor(M()*N.length)}),
  twin:t=>{let a;do a=Math.floor(M()*N.length);while(Math.abs(N[a].p[0])<.2);const b=mirror(a);[a,b].forEach(i=>{spike(i,t,1);A[i].forEach(j=>spike(j,t+60,.9))});bolt(t+120,a,b)}};
 function fx(t,prev){for(const e of FX){const p0=Math.max(0,(prev-e.t0)/e.dur),p1=Math.min(1,(t-e.t0)/e.dur);if(p1<=0)continue;
   if(e.k=='sweep'){const f0=.95-p0*2.1,f1=.95-p1*2.1;N.forEach(v=>{if(v.p[2]<=f0&&v.p[2]>f1){v.h=Math.max(v.h,.6+M()*.3);if(M()<.05)spike(N.indexOf(v),t,.8)}})}
   else{const r0=p0*1.2,r1=p1*1.2;N.forEach((v,i)=>{const q=dist(e.c,i);if(q>=r0&&q<r1){v.h=Math.max(v.h,1-p1*.5);if(M()<.04)spike(i,t,.9)}})}}
  for(let q=FX.length-1;q>=0;q--)if(t>FX[q].t0+FX[q].dur)FX.splice(q,1);
  if(t>nextFx){const ks=Object.keys(FXK);FXK[ks[Math.floor(M()*ks.length)]](t);nextFx=t+6000+M()*6000}}
 function tick(t){requestAnimationFrame(tick);if(!on||document.hidden||t-last<30)return;const dt=Math.min((t-last)/1000,.1);last=t;
  if(still.matches){paint(0);return}
  if(!drag)ry+=dt*vy;if(t>next){next=t+2000;theme()}
  let s=N.length*.016*dt;while(M()<s){spike(Math.floor(M()*N.length),t,.3+M()*.5);s--}
  fx(t,t-dt*1000);W=W.filter(p=>{if(t>=p.t1){spike(p.i,t,p.a);return false}return true});
  const k=Math.exp(-dt*2.1),u=Math.min(1,dt*14);N.forEach(v=>{v.h*=k;v.g+=(v.h-v.g)*u;v.ex+=((1-v.ex)*.15+(M()-.5)*.25)*dt});paint(t)}
 c.addEventListener('pointerdown',e=>{drag=[e.clientX,e.clientY,ry,rx];c.setPointerCapture(e.pointerId)});
 c.addEventListener('pointermove',e=>{if(!drag)return;ry=drag[2]+(e.clientX-drag[0])*.01;rx=Math.max(-1.2,Math.min(.8,drag[3]+(e.clientY-drag[1])*.01))});
 c.addEventListener('pointerup',()=>drag=null);
 N.forEach(v=>v.h=M()*.25);new IntersectionObserver(e=>on=e[0].isIntersecting).observe(c);theme();requestAnimationFrame(tick);
 c.addEventListener('tema',theme);   /* a entrada pede as cores de novo ao ficar cinza */
 return{fx:k=>FXK[k](performance.now()),fire:k=>fire(k,performance.now()),nodes:N.length,links:L.length}}
Brain3D(document.getElementById('brain'),{n:1400})})();
