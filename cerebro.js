'use strict';
/* Cérebro em grafo: cada região é um grupo de pontos em volta de um centro, com a cor de uma frente. */
(()=>{const c=document.getElementById('brain'),x=c.getContext('2d'),W=150,H=118;let sd=11;const rnd=()=>(sd=sd*16807%2147483647)/2147483647;
const B=[[60,50,48,36],[96,54,42,36],[38,60,29,23],[109,86,22,14],[88,97,8,16]],ins=(a,b,k)=>B.some(([u,v,r,s])=>((a-u)/(r*k))**2+((b-v)/(s*k))**2<1);
const K=[[35,48],[71,34],[112,47],[68,72],[106,87]].map(([a,b],i)=>({x:a,y:b,k:i,g:.5,hub:1,a:rnd()*6})),N=[...K];
for(let i=0;i<9000;i++){const a=rnd()*W,b=rnd()*H;if(!ins(a,b,.98))continue;const d=K.map((h,k)=>[Math.hypot(h.x-a,h.y-b),k]).sort((p,q)=>p[0]-q[0]);if(d[1][0]-d[0][0]<3.2||d[0][0]<5||!N.every(n=>Math.hypot(n.x-a,n.y-b)>3.7))continue;N.push({x:a,y:b,k:d[0][1],g:0,a:rnd()*6,r:.55+rnd()*.55})}
const X=[[0,1],[1,2],[0,3],[1,3],[3,4],[2,4]],Y=[];for(let i=0;i<34;i++){const a=5+Math.floor(rnd()*(N.length-5)),b=5+Math.floor(rnd()*(N.length-5));if(N[a].k!=N[b].k&&Math.hypot(N[a].x-N[b].x,N[a].y-N[b].y)<48)Y.push([a,b])}
let S=[],col=[],last=0,next=0,on=true;const theme=()=>{const s=getComputedStyle(document.documentElement);col=[1,2,3,4,5].map(i=>s.getPropertyValue('--f'+i).trim())},still=matchMedia('(prefers-reduced-motion:reduce)');
const pos=(n,t)=>[n.x+Math.sin(t/1700+n.a)*.8,n.y+Math.cos(t/2100+n.a*2)*.8];
function paint(t){const d=devicePixelRatio||1,w=c.clientWidth||W;if(c.width!=Math.round(w*d)){c.width=Math.round(w*d);c.height=Math.round(w*d*H/W)}const k=c.width/W,q=N.map(n=>pos(n,t));x.setTransform(k,0,0,k,0,0);x.clearRect(0,0,W,H);
 const ln=(a,b,al,wd)=>{x.globalAlpha=al;x.lineWidth=wd;x.strokeStyle=col[N[a].k];x.beginPath();x.moveTo(...q[a]);x.lineTo(...q[b]);x.stroke()};
 N.forEach((n,i)=>{if(!n.hub)ln(n.k,i,.1+n.g*.45,.3+n.g*.3)});Y.forEach(([a,b])=>ln(a,b,.16+Math.min(N[a].g,N[b].g)*.5,.35));X.forEach(([a,b])=>ln(a,b,.3,.5));
 const dot=(u,v,r,al,cl)=>{x.globalAlpha=al;x.fillStyle=cl;x.beginPath();x.arc(u,v,r,0,7);x.fill()};
 N.forEach((n,i)=>{const [u,v]=q[i],cl=col[n.k];if(n.hub){dot(u,v,4.5+n.g*3.5,.12+n.g*.18,cl);dot(u,v,2.5+n.g*.6,1,cl)}else{if(n.g>.2)dot(u,v,n.r+1.5,n.g*.28,cl);dot(u,v,n.r+n.g*.5,.38+n.g*.62,cl)}});
 S.forEach(s=>{const a=q[s.a],b=q[s.b];dot(a[0]+(b[0]-a[0])*s.p,a[1]+(b[1]-a[1])*s.p,.9,1,col[N[s.a].k])})}
function fire(h,hop){N[h].g=1;N.forEach((n,i)=>{if(!n.hub&&n.k==h&&Math.random()<.45)S.push({a:h,b:i,p:0,v:1.6+Math.random()*1.6})});if(hop>0){const o=X.filter(e=>e.includes(h)),e=o[Math.floor(Math.random()*o.length)];S.push({a:h,b:e[0]==h?e[1]:e[0],p:0,v:1.3,hop})}}
function tick(t){requestAnimationFrame(tick);if(!on||still.matches||document.hidden||t-last<33||!c.clientWidth)return;const dt=Math.min((t-last)/1000,.1);last=t;if(t>next){fire(Math.floor(Math.random()*5),2);next=t+1500+Math.random()*1300;theme()}N.forEach(n=>n.g*=Math.exp(-dt*(n.hub?.9:1.3)));S=S.filter(s=>{s.p+=dt*s.v;if(s.p<1)return true;if(s.hop)fire(s.b,s.hop-1);else N[s.b].g=1;return false});paint(t)}
new IntersectionObserver(e=>on=e[0].isIntersecting).observe(c);theme();N.forEach((n,i)=>{if(!n.hub)n.g=[.7,.1,.45,.2,.6][n.k]*(i%3?1:.2)});paint(0);still.addEventListener('change',()=>paint(0));requestAnimationFrame(tick)})();
