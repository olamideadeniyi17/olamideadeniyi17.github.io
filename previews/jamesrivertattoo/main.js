import * as THREE from 'three';
const A = window.ASSETS || {};                       // filled in by the single file build
const url = n => A[n] || 'assets/' + n;
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches || /[?&]still/.test(location.search);  // ?still shows the still version
const root = document.documentElement, $ = s => document.querySelector(s);
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const seg = (x, a, b) => clamp((x - a) / (b - a));
const smooth = (x, a, b) => { const t = seg(x, a, b); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;
const q = new URLSearchParams(location.search);

// Rider picture is 936 x 1210 logo pixels, drawn 2.6 units high
const RH = 2.6, RW = RH * 936 / 1210;
const uvp = (x, y) => [(x - .5) * RW, (.5 - y) * RH];
const PUPIL = uvp((649 - 346) / 936, (702 - 177) / 1210), EYE = uvp((690 - 346) / 936, (675 - 177) / 1210), LAMP = uvp((690 - 346) / 936, (1265 - 177) / 1210);

const SNAP = uvp(722 / 936, 579 / 1210), END = 17.7;

THREE.ColorManagement.enabled = false;
let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas: $('#gl'), antialias: true, powerPreference: 'high-performance' }); }
catch (e) { root.classList.add('nogl'); $('#still').hidden = false; $('#loader').remove(); throw e; }
renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
renderer.sortObjects = true;
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(30, 1, .1, 60), CZ = 6.2;
cam.position.z = CZ;

const load = n => new THREE.TextureLoader().loadAsync(url(n)).then(t => { t.colorSpace = THREE.NoColorSpace; t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); return t; });
const NOISE = `float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
float edgeAt(float y,float sweep,float t){return sweep+(vn(vec2(y*5.,t*.35))-.5)*.05+(vn(vec2(y*22.,t*.6))-.5)*.014;}`;
const U = { uT: { value: 0 }, uRes: { value: new THREE.Vector2() }, uSweep: { value: -.2 }, uDark: { value: 0 }, uLamp: { value: new THREE.Vector2(.5, .3) }, uYel: { value: 0 } };
const sm = (vs, fs, u, o = {}) => new THREE.ShaderMaterial({ vertexShader: vs, fragmentShader: NOISE + fs, uniforms: { ...U, ...u }, transparent: true, depthTest: false, depthWrite: false, ...o });
const full = 'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}';

// The world behind the rider: night road, paper, orange, dark with a beam
const bg = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), sm(full, `
varying vec2 v;uniform float uT,uSweep,uDark,uWorld,uRide,uAsp,uYel;uniform vec2 uRes,uLamp,uDisc,uSun;
void main(){
  vec2 p=vec2((v.x-.5)*uAsp,v.y-.5);
  // scene 1: the logo's own navy to sky disc, as a moon over a night road
  float hor=-.17; vec3 c=mix(vec3(.02,.075,.2),vec3(.008,.03,.1),smoothstep(-.1,.5,p.y));
  vec2 dp=p-uDisc; float d=length(dp);
  vec3 disc=mix(vec3(.17,.63,.87),vec3(.03,.14,.36),smoothstep(-.42,.42,dp.y));
  c=mix(c,disc,smoothstep(.462,.459,d)); c+=vec3(.05,.2,.36)*exp(-max(d-.46,0.)*5.)*.6;
  vec2 sg=(p+3.)*46.; float st=h21(floor(sg)); vec2 so=fract(sg)-.5-(vec2(h21(floor(sg)+7.),h21(floor(sg)+13.))-.5)*.7; c+=step(.965,st)*smoothstep(.075,.02,length(so))*step(.46,d)*(.55+.35*sin(uT*1.5+st*900.));
  if(p.y<hor){ float z=.12/(hor-p.y); float x=(p.x-uDisc.x*.28)*z*3.2;
    vec3 r=mix(vec3(.012,.03,.075),vec3(.03,.09,.2),exp(-z*.35)); r+=vn(vec2(x*9.,z*14.+uRide*6.))*.018;
    float w=.055; float dash=step(.5,fract(z*1.15+uRide)); float ln=smoothstep(w,w*.6,abs(x))*dash*(uAsp<1.?smoothstep(-.24,-.2,p.y):1.);
    r=mix(r,vec3(.97,.85,.2),ln*exp(-z*.09)*.95); r+=vec3(.1,.38,.6)*exp(-abs(p.y-hor)*16.)*.5; c=r; }
  // scenes 3 and 4: paper on the right of the ink, orange on the left
  float n=vn(v*uRes/2.4)*.5+vn(v*uRes/90.)*.5; vec3 paper=vec3(.945,.925,.878)-n*.035;
  float e=edgeAt(v.y,uSweep,uT); vec3 or=mix(vec3(1.,.66,.07),vec3(1.,.5,.02),length(p-vec2(-.1,.1))); or-=n*.02;
  vec3 w=mix(or,paper,step(e,v.x)); c=mix(c,w,uWorld);
  // the way out: only his headlight is left
  vec2 l=(v-uLamp)*vec2(uAsp,1.); float ang=atan(l.y,-l.x); float beam=smoothstep(.42,.0,abs(ang-.16))*exp(-length(l)*.75);
  vec3 dk=vec3(.018,.024,.028)+vec3(1.,.86,.5)*(beam*.55+exp(-length(l)*7.)*.7);
  c=mix(c,dk,uDark);
  if(uYel>0.){ vec2 sp=(v-uSun)*vec2(uAsp,1.); float sa=atan(sp.y,sp.x); float ray=smoothstep(-.06,.06,sin(sa*14.+uT*.12)); vec3 ye=mix(vec3(1.,.83,.13),vec3(1.,.765,.03),ray*smoothstep(.05,.35,length(sp))); ye-=n*.02;
    float ld=length(l); c=mix(c,ye,1.-smoothstep(uYel-.004,uYel,ld)); c+=vec3(1.,.95,.7)*exp(-abs(ld-uYel)*22.)*.7*step(uYel,2.6); }
  c+=(h21(gl_FragCoord.xy+fract(uT))-.5)*.012; gl_FragColor=vec4(c,1.);
}`, { uWorld: { value: 0 }, uRide: { value: 0 }, uAsp: { value: 1 }, uDisc: { value: new THREE.Vector2() }, uSun: { value: new THREE.Vector2(.5, .5) } }));
bg.frustumCulled = false; bg.renderOrder = 0; scene.add(bg);

// Giant words, real 3D planes behind him
function words(lines, align) {
  const c = document.createElement('canvas'), W = 2400, fs = 560, lh = 520; c.width = W; c.height = lh * lines.length + 120;
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.textBaseline = 'alphabetic';
  lines.forEach((l, i) => { g.font = `${fs}px Rye, serif`; const w = g.measureText(l).width; const f = Math.min(1.12, (W - 40) / w); g.font = `${fs * f}px Rye, serif`; const ww = g.measureText(l).width; g.fillText(l, align === 'split' && i % 2 ? W - ww - 20 : 20, lh * (i + 1) - 40); });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; t.anisotropy = 8; return [t, c.height / c.width];
}
const typeFs = `varying vec2 v;uniform sampler2D tA;uniform vec3 uC,uC2;uniform float uO,uUseSweep,uSweep,uT,uDark,uFlip;uniform vec2 uRes;
void main(){float a=texture2D(tA,v).a;vec2 s=gl_FragCoord.xy/uRes;float left=1.-step(edgeAt(s.y,uSweep,uT),s.x);
 if(uUseSweep>.5)a*=uFlip>.5?left:1.-left; gl_FragColor=vec4(uC,a*uO);}`;
const typeVs = 'varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}';
const addType = (lines, col, sweep, flip) => { const [t, r] = words(lines, 'left'); const m = new THREE.Mesh(new THREE.PlaneGeometry(1, r), sm(typeVs, typeFs, { tA: { value: t }, uC: { value: new THREE.Color(col) }, uO: { value: 1 }, uUseSweep: { value: sweep }, uFlip: { value: flip } })); m.userData.r = r; m.renderOrder = 1; scene.add(m); return m; };

const L = {};
function layout() {
  const w = innerWidth, h = innerHeight, asp = w / h; L.tall = w <= 760 || asp <= 1; L.asp = asp;
  renderer.setPixelRatio(Math.min(devicePixelRatio, L.tall ? 2 : 1.75)); renderer.setSize(w, h, false);
  renderer.getDrawingBufferSize(U.uRes.value); cam.aspect = asp; cam.updateProjectionMatrix();
  L.vh = 2 * CZ * Math.tan(THREE.MathUtils.degToRad(15)); L.vw = L.vh * asp;
  bg.material.uniforms.uAsp.value = asp;
}

// opening window, like a shutter growing into the page
function openLoader(done) {
  if (reduce || q.has('p')) { $('#loader').remove(); done(); return; }
  root.classList.add('open'); const el = $('#loader'), t0 = performance.now();
  (function f(n) { const t = (n - t0) / 1000; const a = 1 - Math.pow(1 - seg(t, 0, .55), 3), b = smooth(t, .5, 1.35);
    const x = mix(0, 15, a) + b * 36, y = mix(0, 11, a) + b * 40;
    el.style.setProperty('--l', 50 - x + '%'); el.style.setProperty('--r', 50 + x + '%'); el.style.setProperty('--t', 50 - y + '%'); el.style.setProperty('--b', 50 + y + '%');
    if (t < 1.4) requestAnimationFrame(f); else el.remove(); })(t0);
  done();
}

Promise.all([load('rider.webp'), load('maps.webp'), load('eye.webp'), A['tip.json'] ? Promise.resolve(A['tip.json']) : fetch(url('tip.json')).then(r => r.json()),
  Promise.race([document.fonts.load('200px Rye', 'JAMES'), new Promise(r => setTimeout(r, 2500))])]).then(([tR, tM, tE, tip]) => {
  layout();
  const ru = { tR: { value: tR }, tM: { value: tM }, tE: { value: tE }, tN: { value: null }, uSnap: { value: 0 }, uRelief: { value: .5 }, uInk: { value: 1 }, uDraw: { value: 0 }, uLook: { value: new THREE.Vector2() }, uEye: { value: 0 }, uLight: { value: new THREE.Vector3(-.4, .5, .8) }, uO: { value: 1 }, uWob: { value: 0 } };
  const vs = `varying vec2 v;uniform sampler2D tM;uniform float uRelief,uWob,uT;void main(){v=uv;vec3 p=position;float d=texture2D(tM,uv).b;p.z+=(d-.35)*uRelief;
    p.x+=sin(uT*17.+uv.y*3.)*uWob*d*.02;p.y+=cos(uT*21.+uv.x*4.)*uWob*d*.02; gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}`;
  const rider = new THREE.Mesh(new THREE.PlaneGeometry(RW, RH, 150, 194), sm(vs, `
varying vec2 v;uniform sampler2D tR,tM,tE,tN;uniform float uInk,uDraw,uEye,uSnap,uSweep,uT,uDark,uO,uYel;uniform vec2 uLook,uRes,uLamp;uniform vec3 uLight;
vec2 look(vec2 uv,vec2 c,float r,vec2 o){vec2 d=(uv-c)*vec2(936.,1210.);float k=1.-smoothstep(0.,r,length(d));return uv-o*k/vec2(936.,1210.);}
void main(){
  vec2 px=vec2(v.x,1.-v.y); vec2 q=look(px,vec2(.324,.434),74.,uLook); q=look(q,vec2(.160,.520),66.,uLook); vec2 uv=vec2(q.x,1.-q.y);
  vec4 c=texture2D(tR,uv);
  // the painted eye again, sixteen times sharper, for the dive
  vec2 eu=(q*vec2(936.,1210.)-vec2(236.,390.))/216.; vec2 ed=min(eu,1.-eu); float em=smoothstep(.0,.09,min(ed.x,ed.y))*uEye;
  if(em>0.){vec3 e=texture2D(tE,vec2(eu.x,1.-eu.y)).rgb; float red=smoothstep(.25,.6,e.r-max(e.g,e.b)); e=mix(e,e*vec3(1.05,.62,.62),red*(.5+.5*sin(uT*3.2-length(eu-.4)*14.))*.55); c.rgb=mix(c.rgb,e,em);}
  vec2 su=(px*vec2(936.,1210.)-vec2(669.,525.))/104.; vec2 sd=min(su,1.-su); float smk=smoothstep(.0,.1,min(sd.x,sd.y))*uSnap; if(smk>0.)c.rgb=mix(c.rgb,texture2D(tN,vec2(su.x,1.-su.y)).rgb,smk);
  vec3 m=texture2D(tM,uv).rgb; vec2 t=vec2(3.)/vec2(936.,1210.);
  float dx=texture2D(tM,uv+vec2(t.x,0.)).b-texture2D(tM,uv-vec2(t.x,0.)).b, dy=texture2D(tM,uv+vec2(0.,t.y)).b-texture2D(tM,uv-vec2(0.,t.y)).b;
  vec3 n=normalize(vec3(-dx*16.,-dy*16.,1.)); float lit=max(dot(n,normalize(uLight)),0.); vec3 col=c.rgb*mix(1.,.62+.62*lit,1.-uEye);
  // ink front: color soaks in along the edge, dark areas first
  vec2 s=gl_FragCoord.xy/uRes; float e=edgeAt(s.y,uSweep,uT); float lum=dot(c.rgb,vec3(.3,.59,.11)); float dist=s.x-e+(lum-.5)*.03+(vn(v*vec2(60.,78.))-.5)*.03;
  float ink=max(uInk,1.-smoothstep(-.012,.004,dist));
  float drawn=1.-smoothstep(uDraw-.008,uDraw,m.g*.985); float line=m.r*drawn; float fresh=smoothstep(uDraw-.05,uDraw,m.g)*drawn;
  vec3 lc=mix(vec3(.34,.15,.6),vec3(.13,.03,.32),fresh);
  float wet=(1.-uInk)*smoothstep(-.07,-.005,dist)*ink; col=mix(col,col*1.12+vec3(.1,.07,.02),wet);
  float a=mix(line,c.a,ink); vec3 o=mix(lc,col,ink);
  // lights out, headlight on
  vec2 l=(s-uLamp)*vec2(uRes.x/uRes.y,1.); float glow=exp(-length(l)*4.2); float rim=smoothstep(.25,.9,dot(n,normalize(vec3(-.7,-.5,.35))));
  float back=smoothstep(.35,.95,1.-n.z)+smoothstep(.2,.9,dot(n,normalize(vec3(.8,.4,.2))))*.6; vec3 dk=c.rgb*(.15+glow*.95)+c.rgb*vec3(1.,.8,.45)*rim*.45+c.rgb*vec3(.35,.6,1.)*back*.45; vec2 g=(px-vec2(.37,.905))*vec2(.77,1.); float lens=smoothstep(.1,.045,length(g*vec2(1.25,1.)))*step(.4,dot(c.rgb,vec3(.5,.45,.05))); dk+=vec3(1.,.9,.6)*lens;
  o=mix(o,dk,uDark*smoothstep(uYel-.02,uYel,length(l)+.0001)); if(a<.01)discard; gl_FragColor=vec4(o,a*uO);
}`, ru, { depthTest: true, depthWrite: true }));
  const G = new THREE.Group(); G.add(rider); rider.renderOrder = 3; scene.add(G);
  // soft shadow on the words and the paper
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(RW * 1.3, RH * 1.3), sm(typeVs, `varying vec2 v;uniform sampler2D tR;uniform float uS,uSweep,uT,uUse;uniform vec2 uRes;void main(){vec2 u=(v-.5)*1.3+.5;float a=0.;for(int i=0;i<16;i++){float k=float(i);vec2 o=vec2(cos(k*2.4),sin(k*2.4))*sqrt(k/16.)*.075;vec2 w=u+o;a+=texture2D(tR,w,3.).a*step(0.,w.x)*step(w.x,1.)*step(0.,w.y)*step(w.y,1.);}
    vec2 s=gl_FragCoord.xy/uRes;float l=1.-smoothstep(-.02,.0,s.x-edgeAt(s.y,uSweep,uT));gl_FragColor=vec4(.08,.02,.0,a/16.*uS*mix(1.,l,uUse));}`, { tR: { value: tR }, uS: { value: .4 }, uUse: { value: 0 } }));
  shadow.renderOrder = 2; scene.add(shadow);
  // black that comes out of the pupil and ends as the needle point, plus the light of the needle
  const blob = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), sm(full, `varying vec2 v;uniform vec2 uC,uRes;uniform float uR,uT,uN;void main(){vec2 p=(v-uC)*vec2(uRes.x/uRes.y,1.);float an=atan(p.y,p.x);float r=uR*(1.+(vn(vec2(cos(an),sin(an))*3.+uT*.3)-.5)*.35*smoothstep(.012,.1,uR));float a=smoothstep(r,r-max(.0022,uR*.006),length(p));vec3 c=vec3(.04,.015,.07);
 vec2 dr=normalize(vec2(.5,.86));float al=dot(p,dr),pe=dot(p,vec2(dr.y,-dr.x));float w=al<.13?.0014+al*.016:.0125;w=al>.2?.019:w;float nd=smoothstep(w,w-.0018,abs(pe))*step(0.,al)*uN;
 float sh=.5+.5*pe/w;vec3 nc=mix(vec3(.93,.95,.98),vec3(.33,.36,.44),smoothstep(.15,.95,sh));if(al>.2)nc=mix(vec3(.2,.2,.24),vec3(.05,.05,.07),sh)+vec3(.3)*smoothstep(.09,.0,abs(sh-.25));
 c=mix(c,nc,nd);gl_FragColor=vec4(c,max(a,nd));}`, { uC: { value: new THREE.Vector2(.5, .5) }, uR: { value: 0 }, uN: { value: 0 } }));
  blob.frustumCulled = false; blob.renderOrder = 6; scene.add(blob);
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), sm(full, `varying vec2 v;uniform float uSweep,uT,uK;uniform vec2 uRes;void main(){float d=abs(v.x-edgeAt(v.y,uSweep,uT))*uRes.x/uRes.y;gl_FragColor=vec4(1.,.98,.9,(smoothstep(.006,.002,d)+exp(-d*34.)*.6)*uK);}`, { uK: { value: 0 } }));
  glow.frustumCulled = false; glow.renderOrder = 5; scene.add(glow);

  const T1 = addType(['JAMES', 'RIVER'], '#eef0f4', 0, 0), T3 = addType(['FIRST', 'THE LINE'], '#d6ccb5', 1, 0), T4 = addType(['THEN', 'COLOR'], '#ffffff', 1, 1);
  const T5 = addType(['MATT'], '#8fd14a', 0, 0), T6 = addType(['MELON'], '#e5261f', 0, 0), T7 = addType(['AMBER'], '#e7c8ff', 0, 0), T8 = addType(['COME', 'ON IN'], '#ffffff', 0, 0);
  T7.renderOrder = 1.6; T8.renderOrder = .8;
  const blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1); blank.needsUpdate = true;
  const later = (n, u) => load(n).then(t => { u.value = t; renderer.initTexture(t); });
  // scene 5: a pool of light that finds one tattoo after another
  const spot = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), sm(typeVs, `varying vec2 v;uniform sampler2D t0,t1,t2,t3;uniform float uI,uO,uT,uYel;uniform vec2 uRes,uLamp;
vec3 pic(float k,vec2 u){vec3 c=k<.5?texture2D(t0,u).rgb:k<1.5?texture2D(t1,u).rgb:k<2.5?texture2D(t2,u).rgb:texture2D(t3,u).rgb;vec2 d=min(u,1.-u);return c*smoothstep(-.001,.03,min(d.x,d.y));}
void main(){float x=v.x+uI*1.12;float k=floor(x/1.12);vec2 u=vec2(x-k*1.12,v.y);vec3 c=(u.x>1.||k<0.||k>3.)?vec3(0.):pic(k,u);
 vec2 q=v-.5;float wob=vn(vec2(uT*1.3,3.))*.014;float m=smoothstep(.5,.3,length(q)+wob);vec2 l=(gl_FragCoord.xy/uRes-uLamp)*vec2(uRes.x/uRes.y,1.);float gone=smoothstep(uYel-.02,uYel,length(l)+.0001);
 c*=mix(vec3(1.),vec3(1.12,1.02,.84),.7)*(.55+.55*m);gl_FragColor=vec4(c,m*uO*gone);}`, { t0: { value: blank }, t1: { value: blank }, t2: { value: blank }, t3: { value: blank }, uI: { value: 0 }, uO: { value: 0 } }));
  spot.renderOrder = 1.5; scene.add(spot); ['mt1', 'mt2', 'mt3', 'mt4'].forEach((n, i) => later(n + '.webp', spot.material.uniforms['t' + i]));
  // scene 6: Melon's drawings as cut out stickers.  x y (share of the screen), height, turn, delay
  const stickers = [['panther', -.35, .2, .33, -.16, 0, -.33, .15], ['demon', -.14, .235, .3, .08, .05, .34, .16], ['dragon', .185, .205, .36, .1, .1, -.36, -.07], ['hat', .385, .12, .36, .14, .03, .37, -.08], ['torch', -.165, -.3, .36, -.2, .08, -.1, .3], ['vase', .31, -.31, .32, -.08, .12, .16, .3]].map(([n, x, y, h, a, d, mx, my]) => {
    const u = { tA: { value: blank }, uO: { value: 1 } }, m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), sm(typeVs, 'varying vec2 v;uniform sampler2D tA;uniform float uO;void main(){vec4 c=texture2D(tA,v);gl_FragColor=vec4(c.rgb,c.a*uO);}', u));
    later('st_' + n + '.webp', u.tA).then(() => { m.userData.r = u.tA.value.image.width / u.tA.value.image.height; }); m.userData = { x, y, h, a, d, mx, my, r: 1 }; scene.add(m); return m; });
  // scene 7: violet world with a hole in it, and the ring we fly through
  const violet = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), sm(full, `varying vec2 v;uniform vec2 uC,uRes;uniform float uR,uMode,uSq,uT;void main(){vec2 p=(v-uC)*vec2(uRes.x/uRes.y,1.);p.x/=max(uSq,.02);float d=length(p),w=fwidth(d)+.0005;float a=uMode<.5?1.-smoothstep(uR-w,uR,d):smoothstep(uR-w,uR,d);
 vec2 q=(v-vec2(.62,.5))*vec2(uRes.x/uRes.y,1.);vec3 c=mix(vec3(.655,.31,.95),vec3(.2,.05,.42),smoothstep(0.,.95,length(q)));c+=(h21(gl_FragCoord.xy)-.5)*.014;c+=vec3(1.,.8,1.)*exp(-abs(d-uR)*30.)*.35*step(uMode,.5);gl_FragColor=vec4(c,a);}`, { uC: { value: new THREE.Vector2(.5, .5) }, uR: { value: 0 }, uMode: { value: 0 }, uSq: { value: 1 } }));
  violet.frustumCulled = false; scene.add(violet);
  const ring = new THREE.Group(), chrome = sm(`varying vec3 n,w;void main(){n=normalize(normalMatrix*normal);vec4 q=modelViewMatrix*vec4(position,1.);w=normalize(-q.xyz);gl_Position=projectionMatrix*q;}`, `varying vec3 n,w;uniform float uT;void main(){vec3 N=normalize(n),r=reflect(-w,N);float y=r.y+.25*r.x;
 vec3 c=mix(vec3(.13,.09,.22),vec3(.62,.6,.74),smoothstep(-.75,-.05,y));c=mix(c,vec3(.2,.15,.32),smoothstep(-.02,.05,y)*(1.-smoothstep(.1,.45,y)));c=mix(c,vec3(.98,.97,1.),smoothstep(.3,.62,y));c=mix(c,vec3(.6,.56,.75),smoothstep(.75,.98,y));
 c+=vec3(.75,.45,1.)*pow(1.-max(dot(N,w),0.),2.5)*.5;c+=pow(max(dot(r,normalize(vec3(-.45,.6,.65))),0.),60.)*1.2;gl_FragColor=vec4(c,1.);}`, {}, { depthTest: true, depthWrite: true });
  const hoop = new THREE.Mesh(new THREE.TorusGeometry(1, .07, 40, 180), chrome), bead = new THREE.Mesh(new THREE.SphereGeometry(.17, 48, 32), chrome); bead.position.set(-.72, .69, 0); hoop.renderOrder = 5.2; bead.renderOrder = 5.21; hoop.onBeforeRender = () => renderer.clearDepth();
  const lens = new THREE.Mesh(new THREE.CircleGeometry(.955, 96), sm(typeVs, `varying vec2 v;uniform sampler2D t0,t1,t2;uniform float uI,uFlip;void main(){vec2 u=v;if(uFlip>.5)u.x=1.-u.x;vec3 c=uI<.5?texture2D(t0,u).rgb:uI<1.5?texture2D(t1,u).rgb:texture2D(t2,u).rgb;float d=length(v-.5)*2.;c*=1.-.45*smoothstep(.72,1.,d);gl_FragColor=vec4(c,1.);}`, { t0: { value: blank }, t1: { value: blank }, t2: { value: blank }, uI: { value: 0 }, uFlip: { value: 0 } }, { side: THREE.DoubleSide }));
  lens.renderOrder = 5.1; ring.add(lens, hoop, bead); scene.add(ring); ['am1', 'am2', 'am3'].forEach((n, i) => later(n + '.webp', lens.material.uniforms['t' + i]));
  // scene 8: the shop, with its counter as a layer in front of him
  const picFs = 'varying vec2 v;uniform sampler2D tA;uniform float uTint;void main(){vec4 c=texture2D(tA,v);gl_FragColor=vec4(mix(c.rgb,c.rgb*vec3(.38,.5,.72),uTint),c.a);}';
  const room = new THREE.Mesh(new THREE.PlaneGeometry(1, 1354 / 2800), sm(typeVs, picFs, { tA: { value: blank }, uTint: { value: 0 } })), counter = new THREE.Mesh(new THREE.PlaneGeometry(1, 554 / 2800), sm(typeVs, picFs, { tA: { value: blank }, uTint: { value: 0 } }));
  room.renderOrder = .5; counter.renderOrder = 3.5; scene.add(room, counter); later('shop.webp', room.material.uniforms.tA); later('counter.webp', counter.material.uniforms.tA); later('snap.webp', ru.tN);
  const m5 = $('.m5'), m6 = $('.m6'), m7 = $('.m7'), num = $('#num'), foot = $('footer'); let shown = -1;
  const hold = (x, n) => { const k = Math.min(n - 1, Math.floor(x)), f = clamp(x - k); return k + smooth(f, .55, 1); };   // rest, then move

  const c1 = $('.c1'), c3 = $('.c3'), card = $('.card'), pill = $('#pill');
  const show = (el, o) => { const k = o < .004 ? 0 : +o.toFixed(3); if (el._o === k) return; el._o = k; el.style.opacity = k; el.style.visibility = k > 0 ? 'visible' : 'hidden'; };
  const vec = new THREE.Vector3(), project = (x, y, z = 0) => { vec.set(x, y, z).applyMatrix4(G.matrixWorld).project(cam); return [(vec.x + 1) / 2, (vec.y + 1) / 2]; };

  const mouse = { x: 0, y: 0, sx: 0, sy: 0 };
  addEventListener('pointermove', e => { if (e.pointerType === 'mouse') { mouse.x = e.clientX / innerWidth * 2 - 1; mouse.y = e.clientY / innerHeight * 2 - 1; } });

  let lenis = null; if (!reduce && window.Lenis) lenis = new Lenis({ lerp: .11, smoothWheel: true });
  const REST = [0, 2.72, 5.35, 7.1, 8.75, 9.36, 9.98, 12, 14.62, 15, 15.5, END], main = $('main');
  const page = () => clamp(scrollY / Math.max(1, main.offsetHeight - innerHeight)) * END;   // one unit is one screen
  let P = page(), born = performance.now(), last = born, ride = 0, frames = 0;

  function pose(p, t, dt) {
    const tall = L.tall, vh = L.vh, vw = L.vw, intro = reduce || q.has('p') ? 1 : 1 - Math.pow(1 - seg((performance.now() - born) / 1000, .25, 1.75), 4);
    const idle = reduce ? 0 : 1;
    // four beats
    const dive = smooth(p, 1.15, 2.45), deep = smooth(p, 2.95, 3.7), black = smooth(p, 3.2, 3.75), paper = p >= 3.78 ? 1 : 0;
    const shrink = smooth(p, 3.8, 4.35), draw = seg(p, 4.25, 5.55), sweep = smooth(p, 5.75, 6.75), dark = smooth(p, 7.3, 7.85);

    // where he stands in each world
    const base1 = tall ? { x: 0, y: -vh * .015, s: Math.min(vw / RW * .86, vh * .5 / RH) } : { x: vw * .235, y: -vh * .02, s: vh * .84 / RH };
    const base3 = tall ? { x: 0, y: vh * .02, s: Math.min(vw / RW * .86, vh * .5 / RH) } : { x: vw * .115, y: -vh * .02, s: Math.min(vh * .88 / RH, vw * .4 / RW) };
    const base5 = tall ? { x: vw * .24, y: -vh * .1, s: Math.min(vw / RW * .5, vh * .3 / RH) } : { x: vw * .345, y: -vh * .07, s: Math.min(vh * .64 / RH, vw * .3 / RW) };
    const base6 = tall ? { x: 0, y: vh * .015, s: Math.min(vw / RW * .58, vh * .34 / RH) } : { x: vw * .02, y: -vh * .03, s: vh * .62 / RH };
    let x, y, s, ry, rx, rz;
    const bob = Math.sin(t * 2.1) * .012 * idle, sway = Math.sin(t * .9) * .05 * idle;
    if (!paper) {
      const lean = smooth(p, 0, 1.2); let s0 = base1.s * mix(.32, 1, intro) * mix(1, 1.1, lean);
      const x0 = mix(base1.x * .2, base1.x, intro) - lean * vw * (tall ? 0 : .06), y0 = mix(vh * .02, base1.y, intro) + bob;
      const zoom = 1 + dive * dive * 0, E = tall ? 5.2 : 5.6;            // eyeball fills the screen
      const sc = s0 * Math.exp(Math.log(E * vh / 2.6 / s0) * dive) * Math.exp(Math.log(14) * deep) * zoom;
      // slide from "standing" to "the eye is in the middle", then to the pupil
      const aim = smooth(p, 1.15, 2.2), px = mix(EYE[0], PUPIL[0], smooth(p, 2.35, 3.25)), py = mix(EYE[1], PUPIL[1], smooth(p, 2.35, 3.25));
      const drift = (1 - deep) * dive * idle;
      const sx = mix(x0 + px * s0, 0, aim) + Math.sin(t * .7) * .03 * drift, sy = mix(y0 + py * s0, 0, aim) + Math.cos(t * .6) * .03 * drift;
      s = sc; x = sx - px * sc; y = sy - py * sc;
      ry = (mix(-.5, .06, intro) + sway + mouse.sx * .16 - lean * .3 * (1 - dive)) * (1 - dive); rx = (mouse.sy * .08 + bob) * (1 - dive); rz = mix(.1, 0, intro) * (1 - dive) + Math.sin(t * 1.3) * .012 * idle * (1 - dive);
    } else {
      const go = smooth(p, 7.1, 7.8), pop = Math.sin(seg(p, 6.7, 7.15) * Math.PI);
      s = mix(base3.s, base5.s, go) * (1 + pop * .05); x = mix(base3.x, base5.x, go); y = mix(base3.y, base5.y, go) + bob * .7;
      
      ry = mix(-.16, .16, smooth(p, 4.3, 7)) + sway * .7 + mouse.sx * .14 + pop * .12; rx = mouse.sy * .07; rz = pop * -.03;
    }
    const toYel = smooth(p, 10.2, 10.85), go6 = smooth(p, 10.45, 11.1), snapDive = smooth(p, 12.75, 13.72), vio = p >= 13.75, shop = p >= 16.35;
    if (p > 10.2 && !vio) { const pop = Math.sin(seg(p, 10.95, 11.45) * Math.PI); let s0 = mix(base5.s, base6.s, go6) * (1 + pop * .1); const x0 = mix(base5.x, base6.x, go6), y0 = mix(base5.y, base6.y, go6) + bob * .8;
      const sc = s0 * Math.exp(Math.log(30) * snapDive), aim = smooth(p, 12.75, 13.35), sx = mix(x0 + SNAP[0] * s0, 0, aim), sy = mix(y0 + SNAP[1] * s0, 0, aim); s = sc; x = sx - SNAP[0] * sc; y = sy - SNAP[1] * sc;
      ry = (mix(.16, -.05, go6) + sway + mouse.sx * .14 + pop * .2) * (1 - snapDive); rx = mouse.sy * .07 * (1 - snapDive); rz = (Math.sin(t * 1.3) * .02 * idle - pop * .05) * (1 - snapDive); }
    if (vio && !shop) { const up = smooth(p, 13.95, 14.5) * (1 - smooth(p, 15.75, 16.1)); s = (tall ? vh * .25 : vh * .58) / RH; x = tall ? vw * .4 : vw * .455; y = mix(-vh * .95, tall ? -vh * .07 : -vh * .3, up) + bob; ry = -.25 + sway + mouse.sx * .1; rx = mouse.sy * .06; rz = .16; }
    const park = smooth(p, 16.85, 17.35); let lift = 0;
    if (shop) { lift = clamp((scrollY - (main.offsetHeight - innerHeight)) / innerHeight, 0, 1.2) * vh * .45; s = (tall ? Math.min(vh * .5, vw / RW * RH * .92) : vh * .82) / RH; x = mix(vw * .95, tall ? vw * .06 : vw * .2, park); y = (tall ? vh * .06 : vh * .03) + Math.abs(Math.sin(p * 26)) * .03 * (1 - park) * vh + bob * .5 + lift; ry = mix(.25, -.08, park) + sway * .6 + mouse.sx * .14; rx = mouse.sy * .06; rz = mix(-.1, 0, park); }
    G.position.set(x, y, 0); G.scale.set(s, s, s); G.rotation.set(rx, ry, rz); G.updateMatrixWorld();
    ru.uRelief.value = mix(.55, .0, vio ? 0 : p > 10 ? snapDive : paper ? 0 : smooth(p, 1.15, 1.9)); ru.uSnap.value = vio ? 0 : smooth(p, 12.9, 13.2); ru.uEye.value = paper ? 0 : smooth(p, 1.6, 2.2);
    ru.uInk.value = paper ? 0 : 1; ru.uDraw.value = draw * 1.01; ru.uWob.value = paper ? 0 : (1 - dive) * .35 * idle;
    const lx = paper ? Math.sin(t * .8) * 7 * idle + mouse.sx * 9 : mix(mouse.sx * 13 + Math.sin(t * .7) * 5 * idle, Math.sin(t * .9) * 3 * idle, dive), ly = paper ? mouse.sy * 7 : mix(mouse.sy * 9, 0, dive);
    ru.uLook.value.set(lx * (1 - deep), ly * (1 - deep)); ru.uLight.value.set(-.45 + mouse.sx * .6, .5 - mouse.sy * .4, .75);

    U.uT.value = t; U.uSweep.value = mix(-.12, 1.12, sweep); U.uDark.value = p > 11 ? 0 : dark; U.uYel.value = p > 11 ? 9 : toYel * toYel * (L.asp + 1.2);
    const lp = project(LAMP[0], LAMP[1], .1); U.uLamp.value.set(lp[0], lp[1]);
    const b = bg.material.uniforms; b.uWorld.value = paper; ride += dt * (.55 + Math.min(3, Math.abs(vel) * 5)) * idle; b.uRide.value = ride;
    b.uDisc.value.set(tall ? 0 : L.asp * .22, tall ? .02 : .03);
    glow.material.uniforms.uK.value = paper * Math.sin(clamp(sweep) * Math.PI) ** .35 * (sweep > 0 && sweep < 1 ? 1 : 0);

    // needle and pupil
    const bu = blob.material.uniforms, i = clamp(draw) * 240, k = Math.min(239, Math.floor(i)), f = i - k, tp = [mix(tip[k][0], tip[k + 1][0], f), mix(tip[k][1], tip[k + 1][1], f)];
    const np = project(...uvp(tp[0], tp[1])), cover = Math.hypot(L.asp, 1) * 1.05;
    if (!paper) { bu.uR.value = black * black * cover; bu.uC.value.set(.5, .5); }
    else { bu.uR.value = mix(cover, .006, 1 - Math.pow(1 - shrink, 3)) * (1 - smooth(p, 5.55, 5.7)); const j = smooth(p, 3.8, 4.2); bu.uC.value.set(mix(.5, np[0], j), mix(.5, np[1], j)); }
    const nIn = smooth(p, 4.1, 4.35), nOut = smooth(p, 5.5, 5.72); bu.uN.value = paper ? nIn * (nOut < 1 ? 1 : 0) : 0; if (paper) { const lift = (1 - nIn) * .5 + nOut * 1.2; if (p > 4.35) { bu.uC.value.x += lift * .5 / L.asp; bu.uC.value.y += lift * .86; } }
    blob.visible = bu.uR.value > .001 || bu.uN.value > 0;

    // words
    // scene 5
    const s5 = p > 7.5 && p < 10.95; T5.visible = s5; spot.visible = s5; const out5 = 1 - smooth(p, 10.2, 10.6);
    if (s5) { const w = tall ? vw * .92 : vw * .52, inn = smooth(p, 7.62, 8.05), hh = w * T5.userData.r; T5.scale.setScalar(w); T5.position.set(tall ? 0 : -vw * .5 + w * .5 + vw * .028 - (1 - inn) * vw * .05, tall ? vh * .5 - 66 / innerHeight * vh - hh * .5 : vh * .19, -.2); T5.material.uniforms.uO.value = inn * out5;
      const d = tall ? Math.min(vw * .86, vh * .46) : Math.min(vh * .8, vw * .42); spot.scale.setScalar(d); spot.position.set(tall ? -vw * .07 : vw * .045, tall ? vh * .1 : -vh * .04, -.1); const u = spot.material.uniforms; u.uO.value = smooth(p, 7.75, 8.2) * out5; u.uI.value = hold(seg(p, 7.95, 10.45) * 3.99, 4) - (smooth(p, 7.75, 8.15) < 1 ? (1 - smooth(p, 7.75, 8.15)) * .5 : 0); u.uI.value = Math.min(u.uI.value, 3);
      const nn = Math.round(13000 * (1 - Math.pow(1 - seg(p, 7.8, 8.6), 3))); if (nn !== shown) { shown = nn; num.textContent = nn.toLocaleString('en-US') + '+'; } }
    show(m5, smooth(p, 7.8, 8.15) * (1 - smooth(p, 10.1, 10.3)));
    // scene 6
    const s6 = p > 10.4 && p < 13.75; T6.visible = s6; const past = smooth(p, 12.3, 13.15);
    if (s6) { const w = vw * (tall ? .96 : .95), inn = smooth(p, 10.6, 11.1); T6.scale.setScalar(w * mix(1.25, 1, inn)); T6.position.set(0, tall ? vh * .5 - 66 / innerHeight * vh - w * T6.userData.r * .5 : -vh * .055, -.2); T6.material.uniforms.uO.value = inn * (1 - smooth(p, 12.9, 13.3));
      const c = project(0, 0); b0.uSun.value.set(c[0], c[1]); }
    for (const m of stickers) { const o = m.userData; m.visible = s6 && past < 1; if (!m.visible) continue; const e = seg(p, 10.95 + o.d * 2.2, 11.5 + o.d * 2.2), k = e <= 0 ? 0 : 1 + 2.2 * Math.pow(e - 1, 3) + 1.2 * Math.pow(e - 1, 2), h = tall ? Math.min(o.h * vh * .5, vw * .4) : Math.min(o.h * vh, vw * .24);
      const X = (tall ? o.mx : o.x) * vw, Y = tall ? vh * .015 + (o.my - .07) * vh * .95 : o.y * vh, fl = idle * Math.sin(t * 1.1 + o.d * 60) * .014 * vh, tw = seg(p, 11.4, 12.4) - .5; const z = past * past * 4.6, out = 1 + past * .5;
      m.position.set(mix(base6.x, X * out, k), mix(base6.y, Y * out + tw * o.y * vh * .12 * (tall ? 0 : 1), k) + fl, z); m.scale.set(h * o.r * Math.max(k, .001), h * Math.max(k, .001), 1); m.rotation.set(0, (1 - k) * 2.4 + Math.sin(t * .8 + o.d * 40) * .1 * idle, o.a * k + tw * .16 + past * o.a * 2); m.renderOrder = past > .02 ? 4.6 : e < .45 ? 2.5 : 4; m.material.uniforms.uO.value = Math.min(1, e * 6) * (1 - smooth(past, .8, 1)); }
    show(m6, smooth(p, 11.45, 11.75) * (1 - smooth(p, 12.3, 12.55)));
    // scene 7
    const vu = violet.material.uniforms, grow = smooth(p, 13.1, 13.72); violet.visible = p > 13.15 && p < 16.98; T7.visible = p > 13.7 && p < 16.9;
    const drop = smooth(p, 13.45, 14.1), thru = smooth(p, 16.3, 17);
    const last = seg(p, 14.35, 16.05) >= 1 ? 1 : 0, ti = Math.min(3, last ? 2 + smooth(p, 15.85, 16.3) : Math.min(2, hold(seg(p, 14.35, 15.85) * 3, 3)));
    ring.visible = p > 13.7 && thru < 1;
    if (ring.visible) { const R0 = tall ? Math.min(vw * .36, vh * .2) : vh * .36, R = R0 * Math.exp(Math.log(7) * thru), rx0 = tall ? -vw * .04 : vw * .13, ry0 = tall ? vh * .06 : -vh * .01; ring.scale.setScalar(R); ring.position.set(mix(rx0, 0, thru), mix(mix(vh * 1.2, ry0, drop), 0, thru) + bob * .6, .12);
      const an = Math.PI * ti; ring.rotation.set(0, an + (1 - drop) * -2.2 + (mouse.sx * .12 + Math.sin(t * .8) * .07 * idle) * (1 - thru), 0); hoop.rotation.z = p * .5; const lu = lens.material.uniforms, idx = Math.round(ti); lens.visible = idx < 3; lu.uI.value = idx; lu.uFlip.value = idx % 2; bead.position.set(Math.cos(2.4 - p * .3), Math.sin(2.4 - p * .3), 0);
      cam.updateMatrixWorld(); vec.copy(ring.position).project(cam); vu.uC.value.set((vec.x + 1) / 2, (vec.y + 1) / 2); vu.uR.value = R / vh * CZ / (CZ - .12); vu.uSq.value = Math.abs(Math.cos(ring.rotation.y)); }
    if (p < 13.75) { const c = project(SNAP[0], SNAP[1]); vu.uMode.value = 0; vu.uSq.value = 1; vu.uC.value.set(c[0], c[1]); vu.uR.value = grow * grow * (L.asp + 1); violet.renderOrder = 6; } else { vu.uMode.value = 1; violet.renderOrder = 1; }
    if (T7.visible) { const w = tall ? vw * .94 : vw * .6, inn = smooth(p, 13.55, 14); T7.scale.setScalar(w); T7.position.set(tall ? 0 : -vw * .5 + w * .5 + vw * .03 - (1 - inn) * vw * .06, tall ? vh * .5 - 66 / innerHeight * vh - w * T7.userData.r * .5 : vh * .1, -.2); T7.material.uniforms.uO.value = inn * (1 - smooth(p, 16.2, 16.55)); }
    show(m7, smooth(p, 14.35, 14.65) * (1 - smooth(p, 15.9, 16.1)));
    // scene 8
    const s8 = p > 15.7; room.visible = counter.visible = s8; counter.renderOrder = p > 16.85 ? 3.5 : .6; T8.visible = p > 16.6;
    if (s8) { const W = Math.max(vw, vh * 2800 / 1354) * 1.06 * mix(1.12, 1, smooth(p, 15.9, 17.2)), sh = tall ? vw * -.1 : 0; room.scale.setScalar(W); room.position.set(sh - mouse.sx * .02, lift, 0); const cs = W * 1.03, H = W * 1354 / 2800; counter.scale.setScalar(cs); counter.position.set(sh * 1.03 - mouse.sx * .05, -H * .5 + cs * 554 / 2800 * .5 - .01 + lift * 1.02, 0); room.material.uniforms.uTint.value = smooth(p, 16.7, 17.2) * .75; }
    if (T8.visible) { const w = tall ? vw * .9 : vw * .5, inn = smooth(p, 16.75, 17.25); T8.scale.setScalar(w); T8.position.set(tall ? 0 : -vw * .5 + w * .5 + vw * .03, (tall ? vh * .5 - 66 / innerHeight * vh - w * T8.userData.r * .5 : vh * .1) - (1 - inn) * vh * .06 + lift * .9, -.05); T8.material.uniforms.uO.value = inn; }

    const part = smooth(p, .25, 1.5), tw = tall ? vw * .9 : vw * .58;
    T1.visible = !paper && p < 2.2; if (T1.visible) { const w = tw * (1 + part * .25), hh = w * T1.userData.r; T1.scale.setScalar(w); T1.position.set(tall ? 0 : -vw * .5 + w * .5 + vw * .028 + 0, (tall ? vh * .30 : vh * .115) + part * vh * .05, -.2); T1.material.uniforms.uO.value = intro * (1 - smooth(p, 1.5, 2.1)); if (tall) T1.position.y = vh * .5 - 74 / innerHeight * vh - hh * .5; }
    const inn = smooth(p, 3.95, 4.7), w3 = tall ? vw * .94 : vw * .55;
    for (const T of [T3, T4]) { T.visible = !!paper && p < 7.9; T.scale.setScalar(w3); T.material.uniforms.uO.value = (T === T3 ? inn : 1) * (1 - smooth(p, 7.25, 7.55)); T.position.set((tall ? 0 : -vw * .5 + w3 * .5 + vw * .03) + (T === T4 ? -smooth(p, 6.5, 7.3) * vw * .02 : (1 - inn) * vw * .04), tall ? vh * .5 - 74 / innerHeight * vh - w3 * T.userData.r * .5 : vh * .0, -.2); }
    shadow.visible = !((!paper && dive > .6) || (p > 7.8 && p < 10.7) || (p > 12.9 && !vio)); shadow.renderOrder = 2; shadow.position.set(x + .06 * s, y - .09 * s, -.15); shadow.scale.set(s, s, 1); shadow.rotation.set(0, ry * .6, rz);
    shadow.material.uniforms.uUse.value = paper; shadow.material.uniforms.uUse.value = p > 7 ? 0 : paper; shadow.material.uniforms.uS.value = p > 10 ? .4 : paper ? .42 * (1 - dark) : .5 * (1 - smooth(p, 1.2, 1.7)) * intro;

    // page text
    show(c1, intro * (1 - smooth(p, .5, 1))); c1.style.transform = `translateY(${-smooth(p, .3, 1) * 40}px)`;
    show(c3, smooth(p, 4.35, 4.7) * (1 - smooth(p, 5.7, 6))); 
    const po = smooth(p, 2.2, 2.45) * (1 - smooth(p, 2.85, 3.05)); show(pill, po);
    if (po > .01) { const a = project(EYE[0] + .105, EYE[1] + .07); const X = Math.min(a[0] * innerWidth + 70, innerWidth - pill.offsetWidth - 16); pill.style.transform = `translate(${X}px,${(1 - a[1]) * innerHeight - 22 + (1 - po) * 20}px)`; }
    const co = smooth(p, 6.45, 7) * (1 - smooth(p, 7.2, 7.5)); show(card, co > .002 ? 1 : 0); card.style.transform = `translateY(${tall ? 0 : -50}%) translateX(${(1 - co) * 480}px) rotate(${mix(10, 3, co)}deg)`;
    const ui = p > 13.6 || p < 3.98 || (p > 7.55 && p < 10.6) ? '#fff' : '#1c1530'; const busy = (p > 1.35 && p < 3.6) || (p > 12.95 && p < 13.7) || p > 16.1; if (busy !== L.busy) { L.busy = busy; root.classList.toggle('busy', busy); }
    const sun = p > 10.7 && p < 13.4; if (sun !== L.sun) { L.sun = sun; root.classList.toggle('sun', sun); }
    const atEnd = foot.getBoundingClientRect().top < innerHeight - 40; if (atEnd !== L.end) { L.end = atEnd; root.classList.toggle('at-end', atEnd); }
    if (ui !== L.ui) { L.ui = ui; root.style.setProperty('--ui', ui); }
  }
  const b0 = bg.material.uniforms; let vel = 0;
  function frame(n) {
    const dt = Math.min(.05, (n - last) / 1000); last = n; if (lenis) lenis.raf(n);
    let target = q.has('p') ? +q.get('p') : page();
    if (reduce && !q.has('p')) target = REST.reduce((a, b) => Math.abs(b - target) < Math.abs(a - target) ? b : a);
    const prev = P; P = reduce ? target : P + (target - P) * (1 - Math.exp(-dt * 12)); if (q.has('p')) P = target; vel = mix(vel, dt ? (P - prev) / dt : 0, .15);
    mouse.sx = reduce ? 0 : mix(mouse.sx, mouse.x, 1 - Math.exp(-dt * 5)); mouse.sy = reduce ? 0 : mix(mouse.sy, mouse.y, 1 - Math.exp(-dt * 5));
    pose(P, reduce ? 0 : n / 1000, dt); renderer.render(scene, cam); frames++; window.__t0 ??= performance.now(); window.__jr = { t0: window.__t0, P, frames, calls: renderer.info.render.calls };
    requestAnimationFrame(frame);
  }
  let wPrev = innerWidth; addEventListener('resize', () => { if (L.tall && innerWidth === wPrev && Math.abs(innerHeight - renderer.domElement.clientHeight) < 120) return; wPrev = innerWidth; layout(); });
  document.querySelectorAll('[data-go]').forEach(a => a.addEventListener('click', e => { e.preventDefault(); $('#menu').open = false; const g = a.dataset.go, y = g === 'visit' ? root.scrollHeight - innerHeight : +g / END * (main.offsetHeight - innerHeight); lenis ? lenis.scrollTo(y, { duration: 2.2 }) : scrollTo(0, y); }));
  $('.brand').addEventListener('click', e => { e.preventDefault(); lenis ? lenis.scrollTo(0, { duration: 1.6 }) : scrollTo(0, 0); });
  // draw every scene once behind the opening screen, so nothing stutters the first time it appears
  const was = []; scene.traverse(o => { if (o.isMesh || o.isGroup) { was.push([o, o.visible, o.frustumCulled]); o.visible = true; o.frustumCulled = false; } if (o.material?.uniforms?.tA?.value?.isTexture) renderer.initTexture(o.material.uniforms.tA.value); });
  renderer.render(scene, cam); was.forEach(([o, v, f]) => { o.visible = v; o.frustumCulled = f; });
  openLoader(() => { born = performance.now(); requestAnimationFrame(frame); });
}).catch(e => { console.error(e); root.classList.add('nogl'); $('#still').hidden = false; $('#loader')?.remove(); });
