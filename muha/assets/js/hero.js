// SPDX-License-Identifier: GPL-3.0-or-later
// Rheinigung – die eingeseifte Fensterscheibe.
// Ein Shader zeichnet Schaum und Raum, eine 2D-Maske merkt sich, was schon abgezogen ist,
// darüber fährt ein 3D-Abzieher (three.js) in den Schlangenlinien, mit denen Fenster geputzt werden.
import * as THREE from './three.module.js';

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

const FRAG = /* glsl */ `
precision highp float;
uniform sampler2D uPhoto, uMask;
uniform vec2 uRes, uImg, uPar;
uniform vec4 uRegion;          // x, y (oben), w, h in CSS-Pixeln
uniform vec4 uTool;            // x, y, Winkel, Klingenlänge
uniform float uLift, uTime;
varying vec2 vUv;

vec2 hash(vec2 p){ p = vec2(dot(p, vec2(127.1,311.7)), dot(p, vec2(269.5,183.3))); return fract(sin(p)*43758.5453); }
float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i).x,hash(i+vec2(1,0)).x,f.x),mix(hash(i+vec2(0,1)).x,hash(i+vec2(1,1)).x,f.x),f.y); }
// Seifenblasen: runde Zellen mit Rand, Glanzpunkt und Gegenlicht. Ergebnis: rgb = Licht, a = Deckung
vec4 bubbles(vec2 p, float dens){ vec2 i=floor(p), f=fract(p); float best=9.; vec2 v=vec2(0.); float k=0.;
  for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 g=vec2(x,y), h=hash(i+g), h2=hash(i+g+71.3);
    if(h2.x>dens) continue; float r=.16+.46*h2.y*h2.y+.1*h.x; vec2 o=g+.15+.7*h-f; float d=length(o)/r; if(d<best){ best=d; v=-o/r; k=h2.y; } }
  if(best>1.) return vec4(0.);
  float rim=smoothstep(.62,.98,best), aa=1.-smoothstep(.94,1.,best);
  float lit=dot(v, normalize(vec2(-.55,-.83)));
  float dot1=1.-smoothstep(.10,.24,length(v-vec2(-.40,-.46)));
  float arc=smoothstep(.55,.8,best)*(1.-smoothstep(.86,.97,best))*smoothstep(.45,.95,-lit);
  vec3 c=mix(vec3(.93,.985,1.), vec3(.50,.76,.85), rim*(.55-.45*lit));
  c+=vec3(1.)*(dot1*.9+arc*.75);
  return vec4(c, aa*(.42+.5*rim+dot1*.5+arc*.4)); }
float seg(vec2 p, vec2 a, vec2 b){ vec2 q=p-a, e=b-a; return length(q-e*clamp(dot(q,e)/dot(e,e),0.,1.)); }
float mask(vec2 px){ return texture2D(uMask, vec2(px.x/uRes.x, 1.-px.y/uRes.y)).r; }

void main(){
  vec2 px = vec2(vUv.x, 1.-vUv.y)*uRes;
  vec2 wob = vec2(noise(px*.035), noise(px*.035+40.))-.5;
  vec2 q = px + wob*2.6;
  float m = mask(q);

  // Raum hinter der Scheibe
  vec2 r = (px - uRegion.xy)/uRegion.zw + uPar;
  float ar = (uRegion.z/uRegion.w)/(uImg.x/uImg.y);
  vec2 s = ar > 1. ? vec2(1., 1./ar) : vec2(ar, 1.);
  vec2 uv = (r-.5)*s*.96 + vec2(mix(.5-(.5-s.x*.5)*.35, .5, step(1., ar)), .5);
  uv.y = 1.-uv.y;
  vec3 room = texture2D(uPhoto, uv).rgb;
  vec3 col = room;

  if (m < .995) {
    float inR = smoothstep(uRegion.x-60., uRegion.x+uRegion.z*.24, px.x) * smoothstep(uRegion.y-60., uRegion.y+40., px.y);
    // Seifenfilm: der Raum schimmert milchig durch, Schlieren laufen nach unten
    vec3 blur = (texture2D(uPhoto, uv+vec2(.012,.004), 5.).rgb + texture2D(uPhoto, uv-vec2(.010,-.012), 5.).rgb + texture2D(uPhoto, uv+vec2(-.004,.016), 5.).rgb + texture2D(uPhoto, uv-vec2(-.006,.014), 5.).rgb)*.25;
    float run = noise(vec2(px.x*.022+noise(px*.008)*3., px.y*.0045));
    float cloud = noise(px*.0075+3.)*.6 + noise(px*.021)*.4;
    float milk = .56 + .26*run + .16*cloud;
    vec3 foam = mix(mix(blur, vec3(.72,.92,.97), .5), vec3(1.), clamp(milk,0.,1.));
    // Blasen in Nestern, drei Grössen
    vec2 bp = px + wob*10.;
    float nest = smoothstep(.36,.72,cloud);
    vec4 b1 = bubbles(bp*.11, .35+.6*nest), b2 = bubbles(bp*.047+17., .10+.72*nest), b3 = bubbles(bp*.021+5., .30*nest);
    foam = mix(foam, b1.rgb, b1.a*.75); foam = mix(foam, b2.rgb, b2.a*.85); foam = mix(foam, b3.rgb, b3.a*.8);
    // Wasserwulst entlang der abgezogenen Kante
    float e = 9.;
    vec2 g = vec2(mask(q+vec2(e,0.))-mask(q-vec2(e,0.)), mask(q+vec2(0.,e))-mask(q-vec2(0.,e)));
    float near = clamp(length(g),0.,1.)*(1.-m);
    foam = mix(foam, vec3(.97,1.,1.), near*.75);
    foam += near*dot(g, vec2(.18,.32));
    foam = mix(vec3(1.), clamp(foam,0.,1.), inR);
    float a = 1.-smoothstep(.3,.7,m), rim = 4.*a*(1.-a);
    col = mix(room, foam, a);
    col = mix(col, vec3(.45,.70,.78), rim*.35*inR);
  }
  // feiner, weicher Schatten der Schaumkante auf dem Raum
  float sh = ((1.-mask(q-vec2(1.,2.)))+(1.-mask(q-vec2(2.,4.)))+(1.-mask(q-vec2(3.,7.)))+(1.-mask(q-vec2(4.,10.))))*.25*step(.5,m);
  col *= 1.-.2*sh*sh;

  // Schatten des Werkzeugs
  vec2 dir = vec2(cos(uTool.z), -sin(uTool.z)), nor = vec2(-dir.y, dir.x);
  vec2 c = uTool.xy + vec2(10.,16.)*(1.+uLift*2.);
  float d1 = seg(px, c-nor*uTool.w*.48, c+nor*uTool.w*.48)-6.;
  float d2 = seg(px, c, c+dir*uTool.w*.78+vec2(14.,30.))-12.;
  float so = 14.+uLift*22.;
  float shd = max(1.-smoothstep(0.,so,d1), .75*(1.-smoothstep(0.,so*1.5,d2)));
  col = mix(col, col*vec3(.38,.50,.56), shd*.6*(1.-uLift*.4));

  gl_FragColor = vec4(col, 1.);
}`;
const VERT = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`;

function studio(renderer) {
  // kleine Lichtkammer für die Spiegelungen im Metall
  const s = new THREE.Scene();
  s.add(new THREE.Mesh(new THREE.SphereGeometry(20, 24, 16), new THREE.MeshBasicMaterial({ color: 0x8fa9b3, side: THREE.BackSide })));
  const panel = (x, y, z, w, h, v) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(v, v, v), side: THREE.DoubleSide }));
    m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m);
  };
  panel(-8, 9, 8, 9, 5, 1.9); panel(10, 3, 6, 3, 10, 1.3); panel(0, -10, 5, 12, 3, 1.4); panel(-10, -4, 4, 2, 8, 1.2); panel(2, 2, 14, 4, 4, .9);
  const p = new THREE.PMREMGenerator(renderer);
  const t = p.fromScene(s, 0.02).texture;
  p.dispose();
  return t;
}

function rounded(w, h, d, r) {
  const s = new THREE.Shape(), x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r); s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  const g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 3, curveSegments: 8 });
  g.translate(0, 0, -d / 2);
  return g;
}

// Abzieher in Einheiten der Klingenlänge: Klinge entlang y, Griff zeigt nach +x und zum Betrachter
function squeegee() {
  const g = new THREE.Group();
  const M = (o) => new THREE.MeshStandardMaterial(o);
  const rubber = M({ color: 0x0a2833, roughness: 0.55 });
  const metal = M({ color: 0xffffff, roughness: 0.16, metalness: 1 });
  const lemon = M({ color: 0xffc800, roughness: 0.38 });
  const dark = M({ color: 0x04303f, roughness: 0.42 });
  const add = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); g.add(m); return m; };
  // Gummilippe, Metallschiene, Endkappen
  add(new THREE.BoxGeometry(0.05, 1, 0.016), rubber, -0.03, 0, 0.03);
  add(rounded(0.066, 0.965, 0.05, 0.02), metal, 0.016, 0, 0.066);
  add(rounded(0.08, 0.045, 0.062, 0.018), lemon, 0.014, 0.482, 0.066);
  add(rounded(0.08, 0.045, 0.062, 0.018), lemon, 0.014, -0.482, 0.066);
  // Halterung: breit an der Schiene, schmal am Griff
  const y = new THREE.Shape(); y.moveTo(-0.012, -0.17); y.lineTo(0.05, -0.17); y.quadraticCurveTo(0.075, -0.17, 0.09, -0.145); y.lineTo(0.17, -0.045); y.lineTo(0.17, 0.045); y.lineTo(0.09, 0.145); y.quadraticCurveTo(0.075, 0.17, 0.05, 0.17); y.lineTo(-0.012, 0.17); y.closePath();
  const yg = new THREE.ExtrudeGeometry(y, { depth: 0.05, bevelEnabled: true, bevelThickness: 0.014, bevelSize: 0.012, bevelSegments: 4 });
  add(yg, dark, 0.012, 0, 0.088);
  const arm = new THREE.Group();
  arm.position.set(0.13, 0, 0.125);
  arm.rotation.y = -0.42;
  const pts = [[0, 0], [0.04, 0], [0.046, 0.06], [0.044, 0.12], [0.056, 0.2], [0.061, 0.33], [0.053, 0.5], [0.056, 0.6], [0.062, 0.67], [0.05, 0.725], [0, 0.735]];
  const lathe = new THREE.LatheGeometry(new THREE.SplineCurve(pts.map((p) => new THREE.Vector2(...p))).getPoints(60).map((p) => new THREE.Vector2(Math.max(0, p.x), p.y)), 32);
  const handle = new THREE.Mesh(lathe, lemon); handle.rotation.z = -Math.PI / 2; arm.add(handle);
  for (const [d, r] of [[0.26, 0.0595], [0.305, 0.0612], [0.35, 0.0608], [0.395, 0.0592]]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.0062, 10, 40), dark); ring.rotation.y = Math.PI / 2; ring.position.x = d; arm.add(ring);
  }
  g.add(arm);
  return g;
}

export async function start(hero, { onReady, onDone, onIdle } = {}) {
  const canvas = hero.querySelector('.hero__glass');
  const copy = hero.querySelector('.hero__copy');
  const h1 = hero.querySelector('h1');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setClearColor(0xffffff, 1);
  renderer.toneMapping = THREE.NoToneMapping;

  const photo = await new THREE.TextureLoader().loadAsync('assets/img/wipe.jpg');
  photo.generateMipmaps = true; photo.minFilter = THREE.LinearMipmapLinearFilter; photo.anisotropy = 4;

  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(26, 1, 10, 6000);
  scene.environment = studio(renderer);
  const key = new THREE.DirectionalLight(0xffffff, 1.5); key.position.set(-300, 500, 600); scene.add(key);

  const mc = document.createElement('canvas'), mx = mc.getContext('2d');
  let maskTex = null;
  const U = {
    uPhoto: { value: photo }, uMask: { value: null }, uRes: { value: new THREE.Vector2() }, uImg: { value: new THREE.Vector2(photo.image.width, photo.image.height) },
    uPar: { value: new THREE.Vector2() }, uRegion: { value: new THREE.Vector4() }, uTool: { value: new THREE.Vector4(-999, -999, 0, 1) }, uLift: { value: 0 }, uTime: { value: 0 },
  };
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({ uniforms: U, vertexShader: VERT, fragmentShader: FRAG }));
  scene.add(glass);
  const tool = squeegee(); scene.add(tool);

  let W = 0, H = 0, K = 0.5, L = 200, region = { x: 0, y: 0, w: 1, h: 1 }, path = [], total = 0;
  const pos = { x: 0, y: 0, a: Math.PI }, last = { ax: 0, ay: 0, bx: 0, by: 0, on: false };
  let drips = [];

  // Schlangenlinie: Bahnen über die Fläche, links wenden, rechts ausserhalb des Bildes
  function plan() {
    const r = hero.getBoundingClientRect(), wide = innerWidth >= 900;
    const c = copy.getBoundingClientRect(), t = document.createRange(); t.selectNodeContents(h1);
    const hr = Math.max(...[...t.getClientRects()].map((q) => q.right)) - r.left;
    const kids = [...copy.querySelectorAll('.hero__lead,.btn')].map((q) => { const z = document.createRange(); z.selectNodeContents(q); return Math.max(...[...z.getClientRects()].map((k) => k.right)); });
    const br = Math.max(...kids) - r.left + 24;
    const top = wide ? 0 : c.bottom - r.top + 26;
    const n = wide ? 4 : 3, h = H - top, s = h / n;
    L = s * 1.1;
    const gap = wide ? Math.max(28, W * 0.025) : 0;
    const ext = wide ? [Math.max(hr + gap, W * 0.4), Math.max(br + gap, W * 0.4)] : [20, 20];
    const xMin = Math.min(...ext);
    region = { x: xMin, y: top, w: W - xMin, h };
    // Wendepunkte so, dass der äusserste Rand der Bahn genau bei ext liegt
    const turn = ext.map((e) => e + s / 2 + L / 2), out = W + L * 0.8;
    const y = (i) => top + s * (i + 0.5);
    path = []; total = 0;
    const P = (x, yy) => { const p = path[path.length - 1]; const d = p ? Math.hypot(x - p.x, yy - p.y) : 0; if (p && d < 0.01) return; total += d; path.push({ x, y: yy, d: total }); };
    const line = (x0, x1, yy) => { const k = Math.max(2, Math.ceil(Math.abs(x1 - x0) / 10)); for (let i = 0; i <= k; i++) P(x0 + (x1 - x0) * i / k, yy); };
    const arc = (cx, i, sgn) => { for (let j = 1; j < 28; j++) { const a = -Math.PI / 2 + Math.PI * j / 28; P(cx + sgn * Math.cos(a) * s / 2, y(i) + s / 2 + Math.sin(a) * s / 2); } };
    for (let i = 0; i < n; i++) {
      const left = i % 2 === 0, t0 = turn[Math.min(1, i >> 1)], lastLane = i === n - 1;
      if (left) line(out, lastLane ? W * 0.47 : t0, y(i)); else line(t0, lastLane ? W * (wide ? 0.8 : 0.62) : out, y(i));
      if (!lastLane) arc(left ? t0 : out, i, left ? -1 : 1);
    }
  }
  function at(d) {
    let lo = 0, hi = path.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (path[m].d < d) lo = m; else hi = m; }
    const a = path[lo], b = path[hi], t = clamp((d - a.d) / Math.max(1e-6, b.d - a.d));
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, a: Math.atan2(-(b.y - a.y), b.x - a.x) };
  }

  // ein Stück Bahn in die Maske schneiden: Viereck zwischen alter und neuer Klingenlage
  function cut(x, y, a, wipe = true) {
    const nx = Math.sin(a) * L / 2, ny = Math.cos(a) * L / 2;
    const A = { ax: x + nx, ay: y + ny, bx: x - nx, by: y - ny };
    if (last.on && wipe) {
      mx.fillStyle = mx.strokeStyle = '#fff'; mx.lineWidth = 2; mx.lineJoin = 'round';
      mx.beginPath(); mx.moveTo(last.ax * K, last.ay * K); mx.lineTo(last.bx * K, last.by * K); mx.lineTo(A.bx * K, A.by * K); mx.lineTo(A.ax * K, A.ay * K); mx.closePath(); mx.fill(); mx.stroke();
      maskTex.needsUpdate = true;
      const moved = Math.hypot(A.ax - last.ax, A.ay - last.ay) + Math.hypot(A.bx - last.bx, A.by - last.by);
      if (Math.random() < moved * 0.0011 && drips.length < 7) {
        const lowA = A.ay > A.by, X = lowA ? A.ax : A.bx, Y = lowA ? A.ay : A.by;
        if (X > region.x + L * 0.5 && X < W - 20 && Y < H - 30) drips.push({ x: X, y: Y, v: 0, r: 2.2 + Math.random() * 2.4, stop: Y + 40 + Math.random() * L * 0.7, w: Math.random() * 1.5 });
      }
    }
    Object.assign(last, A, { on: true });
  }

  function size() {
    W = hero.clientWidth; H = hero.clientHeight;
    const cap = W * H > 9e5 ? 1.5 : 2;
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, cap));
    renderer.setSize(W, H, false);
    cam.aspect = W / H; cam.position.set(0, 0, H / 2 / Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)));
    cam.updateProjectionMatrix(); glass.scale.set(W, H, 1);
    K = Math.min(0.75, 1100 / Math.max(W, H));
    mc.width = Math.round(W * K); mc.height = Math.round(H * K); mx.fillStyle = '#000'; mx.fillRect(0, 0, mc.width, mc.height);
    if (maskTex) maskTex.dispose();
    maskTex = new THREE.CanvasTexture(mc); maskTex.generateMipmaps = false; maskTex.minFilter = THREE.LinearFilter; U.uMask.value = maskTex;
    plan(); last.on = false; drips = [];
    U.uRes.value.set(W, H); U.uRegion.value.set(region.x, region.y, region.w, region.h);
    tool.scale.setScalar(L);
  }

  let mode = 'intro', dist = 0, t0 = 0, raf = 0, prev = 0, visible = true, lift = 0, liftTo = 0, quietAt = 0, soapT = 0;
  const ptr = { x: 0, y: 0, in: false, moved: 0 }, vel = { x: 0, y: 0 }, par = { x: 0, y: 0 };

  function replay() { // nach Grössenänderung: fertigen Zustand ohne Animation herstellen
    for (let d = 0; d < total; d += 6) { const p = at(d); cut(p.x, p.y, p.a); }
    Object.assign(pos, at(total - 0.01)); drips = [];
  }
  function turnTo(a, k) { let d = a - pos.a; d = Math.atan2(Math.sin(d), Math.cos(d)); pos.a += d * k; }

  function step(now) {
    raf = 0;
    const dt = Math.min(0.05, (now - prev) / 1000 || 0.016); prev = now;
    let busy = false;
    if (mode === 'intro') {
      const dur = clamp(total / 1150, 2.6, 4.6);
      t0 += dt;
      const target = total * ease(clamp((t0 - 0.25) / dur));
      for (; dist < target; dist = Math.min(target, dist + 9)) { const p = at(dist); cut(p.x, p.y, p.a); if (dist + 9 >= target) { dist = target; break; } }
      Object.assign(pos, at(Math.min(dist, total - 0.01)));
      busy = true;
      if (t0 > dur + 0.3) { mode = 'free'; quietAt = now + 600; onDone && onDone(); }
    } else if (mode === 'soap') {
      soapT += dt / 0.9; lift = 1;
      mx.fillStyle = '#000';
      const front = region.x + region.w * (1.15 - soapT * 1.35);
      for (let i = 0; i < 46; i++) { mx.beginPath(); mx.arc((front + Math.random() * region.w * 0.3) * K, (region.y + Math.random() * region.h) * K, (14 + Math.random() * 46) * K, 0, 7); mx.fill(); }
      maskTex.needsUpdate = true; busy = true; drips = [];
      if (soapT >= 1.05) { mx.fillRect(0, 0, mc.width, mc.height); mode = 'free'; last.on = false; ptr.in = false; quietAt = now + 5200; }
    } else if (ptr.in) {
      const px = pos.x, py = pos.y, k = 1 - Math.exp(-dt * 13);
      pos.x += (ptr.x - pos.x) * k; pos.y += (ptr.y - pos.y) * k;
      vel.x += (pos.x - px - vel.x) * 0.35; vel.y += (pos.y - py - vel.y) * 0.35;
      const sp = Math.hypot(vel.x, vel.y);
      if (sp > 0.7) turnTo(Math.atan2(-vel.y, vel.x), clamp(sp * 0.045, 0, 0.3));
      // Klinge bleibt im Bildbereich, damit der Text nie über dem Foto steht
      pos.x = Math.max(region.x + Math.abs(Math.sin(pos.a)) * L / 2 + 8, pos.x);
      if (region.y > 0) pos.y = Math.max(region.y + Math.abs(Math.cos(pos.a)) * L / 2 + 6, pos.y);
      cut(pos.x, pos.y, pos.a, lift < 0.35);
      if (Math.hypot(ptr.x - pos.x, ptr.y - pos.y) > 0.6 || sp > 0.2) busy = true;
      liftTo = 0; quietAt = now + 6000;
    }
    lift += (liftTo - lift) * (1 - Math.exp(-dt * 9));
    if (Math.abs(liftTo - lift) > 0.01) busy = true;

    for (const d of drips) {
      d.v = Math.min(150, d.v + (60 + Math.random() * 160) * dt); if (Math.random() < 0.03) d.v *= 0.2;
      d.y += d.v * dt; const x = d.x + Math.sin(d.y * 0.05 + d.w) * 1.6;
      mx.fillStyle = '#fff'; mx.beginPath(); mx.arc(x * K, d.y * K, d.r * K, 0, 7); mx.fill(); d.r *= 0.998;
    }
    if (drips.length) { maskTex.needsUpdate = true; drips = drips.filter((d) => d.y < d.stop && d.y < H); busy = true; }

    const tx = ptr.moved ? (ptr.x / W - 0.5) * 0.014 : 0, ty = ptr.moved ? (ptr.y / H - 0.5) * 0.012 : 0;
    par.x += (tx - par.x) * 0.08; par.y += (ty - par.y) * 0.08;
    if (Math.abs(tx - par.x) + Math.abs(ty - par.y) > 2e-4) busy = true;
    U.uPar.value.set(par.x, par.y);
    draw();
    if (busy && visible) kick();
    else if (onIdle) onIdle();
  }
  function draw() {
    U.uTool.value.set(pos.x, pos.y, pos.a, L); U.uLift.value = lift;
    tool.position.set(pos.x - W / 2, H / 2 - pos.y, lift * 60);
    tool.rotation.set(0, 0, pos.a);
    renderer.render(scene, cam);
  }
  function kick() { if (!raf && visible) raf = requestAnimationFrame(step); }

  size();
  Object.assign(pos, at(0));
  draw();
  hero.classList.add('is-live');
  onReady && onReady();

  new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) { prev = performance.now(); kick(); } }).observe(hero);
  let rw = W, rh = H, rt = 0;
  new ResizeObserver(() => {
    if (hero.clientWidth === rw && Math.abs(hero.clientHeight - rh) < 2) return;
    clearTimeout(rt);
    rt = setTimeout(() => { rw = hero.clientWidth; rh = hero.clientHeight; const done = mode !== 'intro'; size(); if (done) replay(); else { dist = 0; t0 = 0; } draw(); kick(); }, 120);
  }).observe(hero);

  const move = (e) => {
    const r = canvas.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    ptr.x = x; ptr.y = y; ptr.moved = 1;
    if (mode === 'free') {
      const inside = x > region.x - 20 && y > region.y - 10 && y < H;
      if (inside && !ptr.in) { last.on = false; if (Math.hypot(x - pos.x, y - pos.y) > L * 0.8) lift = 0.9; }
      ptr.in = inside;
    }
    kick();
  };
  hero.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' || e.buttons) move(e); });
  canvas.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse') { ptr.in = false; move(e); } });
  hero.addEventListener('pointerleave', () => { ptr.in = false; });

  return {
    soap() {
      if (mode !== 'free') return false;
      mode = 'soap'; soapT = 0; prev = performance.now(); last.on = false; kick();
      return true;
    },
    // falls niemand wischt: noch einmal selbst abziehen
    auto() { if (mode === 'free' && !ptr.in) { mode = 'intro'; t0 = 0; dist = 0; last.on = false; liftTo = 0; lift = 0; Object.assign(pos, at(0)); prev = performance.now(); kick(); } },
    clean() {
      const d = mx.getImageData(0, 0, mc.width, mc.height).data; let n = 0, c = 0;
      for (let y = Math.floor(region.y * K); y < mc.height; y += 6) for (let x = Math.floor((region.x + L * 0.5) * K); x < mc.width; x += 6) { n++; if (d[(y * mc.width + x) * 4] > 127) c++; }
      return c / Math.max(1, n);
    },
  };
}
