// SPDX-License-Identifier: GPL-3.0-or-later
// Swiss Clean – Hero: schillernde Seifenblasen (three.js, eigener Dünnfilm-Shader).
import * as THREE from './three.module.js';

const BUBBLE_VERT = /* glsl */`
uniform float uTime;
uniform float uSeed;
uniform float uWobble;
varying vec3 vN;
varying vec3 vV;
varying vec3 vL;
varying float vNoise;

float wob(vec3 p, float t, float s) {
  float a = sin(p.x * 2.1 + t * 0.9 + s) * sin(p.y * 1.7 - t * 0.7 + s * 1.3) * sin(p.z * 2.3 + t * 0.55 + s * 0.7);
  float b = sin(dot(p, vec3(3.1, -2.7, 1.9)) + t * 1.3 + s * 2.1);
  float c = sin(dot(p, vec3(-1.3, 4.1, 2.2)) - t * 0.8 + s * 0.4);
  return a * 0.6 + b * 0.25 + c * 0.15;
}

void main() {
  float n = wob(position, uTime, uSeed);
  vNoise = n;
  vL = position;
  vec3 pos = position + normal * n * uWobble;
  vec4 mv = modelViewMatrix * vec4(pos, 1.0);
  vN = normalize(normalMatrix * normal);
  vV = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
}`;

const BUBBLE_FRAG = /* glsl */`
uniform float uTime;
uniform float uSeed;
uniform float uOpacity;
uniform float uSoft;
uniform float uPop;
uniform vec3 uHit;
varying vec3 vN;
varying vec3 vV;
varying vec3 vL;
varying float vNoise;

vec3 film(float d) {
  // Interferenz einer Seifenhaut (n = 1.33) für drei Wellenlängen
  vec3 lambda = vec3(640.0, 535.0, 455.0);
  return 0.5 + 0.5 * cos(6.2831853 * 2.0 * 1.33 * d / lambda);
}

void main() {
  vec3 N = normalize(vN);
  vec3 V = normalize(vV);
  float back = gl_FrontFacing ? 1.0 : 0.45;
  if (!gl_FrontFacing) N = -N;

  // Platzen: Haut zieht sich vom Einstichpunkt zurück
  if (uPop > 0.0) {
    float tear = dot(normalize(vL), uHit);
    if (tear > 1.0 - uPop * 2.4 + vNoise * 0.12) discard;
  }

  float c = clamp(dot(N, V), 0.0, 1.0);
  float fres = pow(1.0 - c, uSoft);

  // Schichtdicke: oben dünner (Ablauf), Wirbel über die Zeit
  float swirl = sin(vL.x * 3.0 + uTime * 0.35 + uSeed) * cos(vL.z * 2.6 - uTime * 0.27);
  float d = 420.0 + 230.0 * vNoise + 180.0 * (-vL.y) + 120.0 * swirl + 60.0 * sin(uTime * 0.21 + uSeed * 3.0);
  float cosT = sqrt(max(0.0, 1.0 - (1.0 - c * c) / 1.769));
  vec3 irid = film(d * cosT);

  // warme Farbgebung: Orange, Rot, Gold – Hauch Cyan nur am Rand
  vec3 orange = vec3(1.0, 0.35, 0.10);
  vec3 red    = vec3(0.90, 0.16, 0.05);
  vec3 gold   = vec3(1.0, 0.74, 0.38);
  vec3 cyan   = vec3(0.30, 0.82, 1.0);
  vec3 warm = irid.r * orange + irid.g * gold * 0.75 + irid.b * red * 0.65;
  float rim = smoothstep(0.7, 0.98, 1.0 - c);
  vec3 col = mix(warm, warm * 0.55 + cyan * (0.35 + 0.65 * irid.b), rim * 0.32);

  // Glanzpunkte (Fenster-Reflex + Gegenlicht)
  vec3 L1 = normalize(vec3(-0.55, 0.72, 0.62));
  vec3 L2 = normalize(vec3(0.7, -0.45, 0.35));
  float s1 = pow(max(dot(N, normalize(L1 + V)), 0.0), 220.0) * 1.8;
  float s1b = pow(max(dot(N, normalize(L1 + V)), 0.0), 28.0) * 0.10;
  float s2 = pow(max(dot(N, normalize(L2 + V)), 0.0), 70.0) * 0.22;

  vec3 outc = col * (fres * 1.15 + 0.018) + vec3(1.0, 0.94, 0.86) * (s1 + s1b) + gold * s2;
  float fade = uOpacity * back * (1.0 - uPop * 0.6);
  gl_FragColor = vec4(outc * fade, 1.0);
}`;

const FOAM_VERT = /* glsl */`
uniform float uTime;
uniform float uPx;
attribute float aSize;
attribute float aSeed;
varying float vA;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  float tw = 0.65 + 0.35 * sin(uTime * (0.8 + aSeed * 1.7) + aSeed * 40.0);
  vA = tw * smoothstep(-22.0, -6.0, mv.z) * (1.0 - smoothstep(-3.0, -1.0, mv.z) * 0.6);
  gl_PointSize = aSize * uPx * (10.0 / -mv.z);
}`;

const FOAM_FRAG = /* glsl */`
uniform vec3 uColor;
uniform float uAlpha;
varying float vA;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float r = dot(p, p);
  if (r > 1.0) discard;
  float disc = smoothstep(1.0, 0.0, r);
  float ring = smoothstep(0.55, 0.85, r) * smoothstep(1.0, 0.85, r);
  float a = (disc * 0.35 + ring * 0.9) * vA * uAlpha;
  gl_FragColor = vec4(uColor * a, 1.0);
}`;

const DROP_VERT = /* glsl */`
uniform float uPx;
attribute float aAlpha;
attribute float aSize;
varying float vA;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  vA = aAlpha;
  gl_PointSize = aSize * uPx * (10.0 / -mv.z);
}`;

const DROP_FRAG = /* glsl */`
varying float vA;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float r = dot(p, p);
  if (r > 1.0 || vA <= 0.0) discard;
  float a = smoothstep(1.0, 0.1, r) * vA;
  vec3 c = mix(vec3(1.0, 0.45, 0.16), vec3(1.0, 0.93, 0.84), smoothstep(0.6, 0.0, r));
  gl_FragColor = vec4(c * a, 1.0);
}`;

const RING_FRAG = /* glsl */`
uniform float uA;
varying vec2 vUv;
void main() {
  float r = length(vUv - 0.5) * 2.0;
  float band = smoothstep(0.80, 0.93, r) * smoothstep(1.0, 0.94, r);
  vec3 c = mix(vec3(1.0, 0.42, 0.14), vec3(1.0, 0.9, 0.78), band);
  gl_FragColor = vec4(c * band * uA, 1.0);
}`;

const GLOW_FRAG = /* glsl */`
varying vec2 vUv;
void main() {
  vec2 p = vUv - vec2(0.72, 0.30);
  float g = exp(-dot(p, p) * 5.0) * 0.07;
  vec2 q = vUv - vec2(0.15, 0.95);
  float h = exp(-dot(q, q) * 7.0) * 0.025;
  gl_FragColor = vec4(vec3(1.0, 0.32, 0.10) * g + vec3(0.9, 0.2, 0.06) * h, 1.0);
}`;

const UV_VERT = /* glsl */`
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

const rand = (a, b) => a + Math.random() * (b - a);

export function createHero(canvas, { reduced = false, mobile = false } = {}) {
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
  } catch (e) {
    return null;
  }
  if (!renderer.getContext()) return null;

  const host = canvas.parentElement || document.body;
  const maxDpr = mobile ? 1.5 : 2;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
  renderer.setClearColor(0x0a0a0b, 1);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 60);
  camera.position.set(0, 0, 12);

  // dezentes warmes Grundlicht im Hintergrund
  const glow = new THREE.Mesh(
    new THREE.PlaneGeometry(60, 34),
    new THREE.ShaderMaterial({ vertexShader: UV_VERT, fragmentShader: GLOW_FRAG, depthWrite: false })
  );
  glow.position.z = -14;
  scene.add(glow);

  const geo = new THREE.SphereGeometry(1, mobile ? 40 : 64, mobile ? 28 : 48);
  const count = mobile ? 12 : 17;
  const bubbles = [];
  const FOCUS_Z = -1.5;

  function halfH(z) { return Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * (camera.position.z - z); }
  function halfW(z) { return halfH(z) * camera.aspect; }

  function makeBubble(i) {
    const mat = new THREE.ShaderMaterial({
      vertexShader: BUBBLE_VERT,
      fragmentShader: BUBBLE_FRAG,
      uniforms: {
        uTime: { value: 0 }, uSeed: { value: Math.random() * 100 }, uWobble: { value: 0.035 },
        uOpacity: { value: 1 }, uSoft: { value: 2.6 }, uPop: { value: 0 }, uHit: { value: new THREE.Vector3(0, 0, 1) },
      },
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    });
    const mesh = new THREE.Mesh(geo, mat);
    scene.add(mesh);
    const b = { mesh, mat, r: 1, speed: 0.2, phase: 0, vel: new THREE.Vector2(), pop: -1, born: 0, idx: i };
    placeBubble(b, true);
    bubbles.push(b);
    return b;
  }

  function placeBubble(b, initial) {
    const z = rand(-8, 2.5);
    const r = rand(0.22, 0.85) * (mobile ? 0.85 : 1) + (Math.random() < 0.15 ? 0.5 : 0);
    const hw = halfW(z), hh = halfH(z);
    b.r = r;
    b.speed = rand(0.12, 0.32) * (1.2 - r * 0.25);
    b.phase = Math.random() * Math.PI * 2;
    b.sway = rand(0.15, 0.45);
    b.vel.set(0, 0);
    b.pop = -1;
    // leicht nach rechts gewichtet, damit die Titelzeilen frei bleiben
    const x = (Math.pow(Math.random(), 0.6) * 1.75 - 0.7) * hw;
    const y = initial ? rand(-hh, hh) : -hh - r - rand(0.2, 1.5);
    b.mesh.position.set(x, y, z);
    b.baseX = x;
    b.mesh.scale.setScalar(r);
    const blur = Math.min(1, Math.abs(z - FOCUS_Z) / 7);
    b.mat.uniforms.uOpacity.value = (1 - blur * 0.7) * (r > 1.0 ? 0.7 : 0.95);
    b.mat.uniforms.uSoft.value = 2.9 - blur * 1.3; // weichere Ränder = unscharf
    b.mat.uniforms.uPop.value = 0;
    b.mesh.visible = true;
    b.grow = initial ? 1 : 0;
  }

  for (let i = 0; i < count; i++) makeBubble(i);

  // Schaumpartikel
  const foamN = mobile ? 110 : 240;
  const foamPos = new Float32Array(foamN * 3);
  const foamSize = new Float32Array(foamN);
  const foamSeed = new Float32Array(foamN);
  const foamSpd = new Float32Array(foamN);
  for (let i = 0; i < foamN; i++) {
    const z = rand(-12, 3);
    foamPos[i * 3] = rand(-1, 1) * halfW(z) * 1.1;
    foamPos[i * 3 + 1] = rand(-1, 1) * halfH(z);
    foamPos[i * 3 + 2] = z;
    foamSize[i] = rand(1.2, 4.2);
    foamSeed[i] = Math.random();
    foamSpd[i] = rand(0.15, 0.5);
  }
  const foamGeo = new THREE.BufferGeometry();
  foamGeo.setAttribute('position', new THREE.BufferAttribute(foamPos, 3));
  foamGeo.setAttribute('aSize', new THREE.BufferAttribute(foamSize, 1));
  foamGeo.setAttribute('aSeed', new THREE.BufferAttribute(foamSeed, 1));
  const foamMat = new THREE.ShaderMaterial({
    vertexShader: FOAM_VERT, fragmentShader: FOAM_FRAG,
    uniforms: { uTime: { value: 0 }, uPx: { value: renderer.getPixelRatio() }, uColor: { value: new THREE.Color(1.0, 0.86, 0.74) }, uAlpha: { value: 0.55 } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const foam = new THREE.Points(foamGeo, foamMat);
  foam.frustumCulled = false;
  scene.add(foam);

  // Tröpfchen beim Platzen
  const dropN = 260;
  const dropPos = new Float32Array(dropN * 3);
  const dropA = new Float32Array(dropN);
  const dropS = new Float32Array(dropN);
  const dropV = new Float32Array(dropN * 3);
  const dropLife = new Float32Array(dropN);
  let dropHead = 0;
  const dropGeo = new THREE.BufferGeometry();
  dropGeo.setAttribute('position', new THREE.BufferAttribute(dropPos, 3));
  dropGeo.setAttribute('aAlpha', new THREE.BufferAttribute(dropA, 1));
  dropGeo.setAttribute('aSize', new THREE.BufferAttribute(dropS, 1));
  const dropMat = new THREE.ShaderMaterial({
    vertexShader: DROP_VERT, fragmentShader: DROP_FRAG, uniforms: { uPx: { value: renderer.getPixelRatio() } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const drops = new THREE.Points(dropGeo, dropMat);
  drops.frustumCulled = false;
  scene.add(drops);

  // Ringwellen
  const ringGeo = new THREE.PlaneGeometry(2, 2);
  const rings = [];
  function spawnRing(pos, r) {
    let ring = rings.find((x) => !x.active);
    if (!ring) {
      const mat = new THREE.ShaderMaterial({
        vertexShader: UV_VERT, fragmentShader: RING_FRAG, uniforms: { uA: { value: 0 } },
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      });
      ring = { mesh: new THREE.Mesh(ringGeo, mat), mat, active: false, t: 0, r: 1 };
      scene.add(ring.mesh);
      rings.push(ring);
    }
    ring.active = true; ring.t = 0; ring.r = r;
    ring.mesh.position.copy(pos);
    ring.mesh.visible = true;
  }

  const tmpV = new THREE.Vector3();
  function pop(b, hitWorld) {
    if (b.pop >= 0) return;
    b.pop = 0;
    const local = tmpV.copy(hitWorld).sub(b.mesh.position).normalize();
    b.mat.uniforms.uHit.value.copy(local);
    spawnRing(b.mesh.position, b.r);
    const n = Math.round(18 + b.r * 22);
    for (let i = 0; i < n; i++) {
      const k = dropHead; dropHead = (dropHead + 1) % dropN;
      const dir = new THREE.Vector3(rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize();
      dropPos[k * 3] = b.mesh.position.x + dir.x * b.r;
      dropPos[k * 3 + 1] = b.mesh.position.y + dir.y * b.r;
      dropPos[k * 3 + 2] = b.mesh.position.z + dir.z * b.r;
      const sp = rand(0.6, 2.2) * (0.6 + b.r * 0.5);
      dropV[k * 3] = dir.x * sp + local.x * 0.8;
      dropV[k * 3 + 1] = dir.y * sp + 0.6;
      dropV[k * 3 + 2] = dir.z * sp;
      dropLife[k] = rand(0.5, 0.95);
      dropS[k] = rand(1.2, 3.2);
      dropA[k] = 1;
    }
  }

  // Zeiger
  const pointer = new THREE.Vector2(0, 0);
  const pointerTarget = new THREE.Vector2(0, 0);
  let pointerActive = false;
  const raycaster = new THREE.Raycaster();
  const sphere = new THREE.Sphere();
  const hitPoint = new THREE.Vector3();

  function toNdc(e) {
    const rect = canvas.getBoundingClientRect();
    return new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
  }
  function onMove(e) {
    const p = toNdc(e);
    if (Math.abs(p.x) > 1.2 || Math.abs(p.y) > 1.2) { pointerActive = false; return; }
    pointerTarget.copy(p);
    pointerActive = true;
  }
  function onDown(e) {
    if (e.target.closest && e.target.closest('a,button,input,select,textarea,label')) return;
    const p = toNdc(e);
    raycaster.setFromCamera(p, camera);
    let best = null, bestD = Infinity;
    for (const b of bubbles) {
      if (b.pop >= 0 || b.grow < 0.6) continue;
      sphere.set(b.mesh.position, b.r * 1.05);
      if (raycaster.ray.intersectSphere(sphere, hitPoint)) {
        const d = hitPoint.distanceTo(camera.position);
        if (d < bestD) { bestD = d; best = { b, p: hitPoint.clone() }; }
      }
    }
    if (best) pop(best.b, best.p);
  }
  if (!reduced) {
    window.addEventListener('pointermove', onMove, { passive: true });
    (canvas.closest('section') || host).addEventListener('pointerdown', onDown, { passive: true });
  }

  function resize() {
    const w = host.clientWidth || window.innerWidth;
    const h = host.clientHeight || window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / Math.max(1, h);
    camera.fov = camera.aspect < 0.8 ? 48 : 35;
    camera.updateProjectionMatrix();
  }
  resize();
  // Blasen nach dem ersten Resize richtig im Bild verteilen
  for (const b of bubbles) placeBubble(b, true);

  const proj = new THREE.Vector3();
  let time = 0;

  function update(dt) {
    dt = Math.min(dt, 0.05);
    time += dt;
    pointer.lerp(pointerTarget, 1 - Math.pow(0.001, dt));

    camera.position.x += (pointer.x * 0.55 - camera.position.x) * Math.min(1, dt * 2.5);
    camera.position.y += (pointer.y * 0.35 - camera.position.y) * Math.min(1, dt * 2.5);
    camera.lookAt(0, 0, -2);

    for (const b of bubbles) {
      const m = b.mesh;
      b.mat.uniforms.uTime.value = time;
      if (b.pop >= 0) {
        b.pop += dt / 0.22;
        b.mat.uniforms.uPop.value = Math.min(1, b.pop);
        m.scale.setScalar(b.r * (1 + b.pop * 0.12));
        if (b.pop >= 1) { m.visible = false; if (b.pop > 2.2) placeBubble(b, false); }
        continue;
      }
      if (b.grow < 1) b.grow = Math.min(1, b.grow + dt * 0.8);
      const s = b.r * (0.25 + 0.75 * (1 - Math.pow(1 - b.grow, 3)));
      m.scale.set(s * (1 + Math.sin(time * 1.3 + b.phase) * 0.012), s * (1 - Math.sin(time * 1.3 + b.phase) * 0.012), s);

      // Verdrängen durch Zeiger
      if (pointerActive) {
        proj.copy(m.position).project(camera);
        const dx = (proj.x - pointer.x) * camera.aspect;
        const dy = proj.y - pointer.y;
        const d = Math.hypot(dx, dy);
        const rN = (b.r / halfH(m.position.z)) * 1.25 + 0.12;
        if (d < rN) {
          const f = (1 - d / rN) * 2.2 * dt * (m.position.z > -3 ? 1 : 0.5);
          b.vel.x += (dx / (d || 1)) * f;
          b.vel.y += (dy / (d || 1)) * f;
        }
      }
      b.vel.multiplyScalar(Math.pow(0.12, dt));
      b.baseX += b.vel.x;
      m.position.x = b.baseX + Math.sin(time * b.sway + b.phase) * 0.35;
      m.position.y += b.speed * dt + b.vel.y;
      m.position.z += Math.sin(time * 0.3 + b.phase) * 0.002;

      const hh = halfH(m.position.z);
      if (m.position.y - b.r > hh + 0.4) placeBubble(b, false);
    }

    // Schaum steigt auf
    foamMat.uniforms.uTime.value = time;
    for (let i = 0; i < foamN; i++) {
      const z = foamPos[i * 3 + 2];
      foamPos[i * 3 + 1] += foamSpd[i] * dt;
      foamPos[i * 3] += Math.sin(time * 0.6 + foamSeed[i] * 30) * 0.002;
      const hh = halfH(z);
      if (foamPos[i * 3 + 1] > hh) {
        foamPos[i * 3 + 1] = -hh;
        foamPos[i * 3] = rand(-1, 1) * halfW(z) * 1.1;
      }
    }
    foamGeo.attributes.position.needsUpdate = true;

    // Tröpfchen
    let anyDrop = false;
    for (let i = 0; i < dropN; i++) {
      if (dropA[i] <= 0) continue;
      anyDrop = true;
      dropLife[i] -= dt;
      dropV[i * 3 + 1] -= 3.2 * dt;
      dropPos[i * 3] += dropV[i * 3] * dt;
      dropPos[i * 3 + 1] += dropV[i * 3 + 1] * dt;
      dropPos[i * 3 + 2] += dropV[i * 3 + 2] * dt;
      dropA[i] = Math.max(0, dropLife[i] / 0.9);
    }
    if (anyDrop) {
      dropGeo.attributes.position.needsUpdate = true;
      dropGeo.attributes.aAlpha.needsUpdate = true;
      dropGeo.attributes.aSize.needsUpdate = true;
    }

    for (const ring of rings) {
      if (!ring.active) continue;
      ring.t += dt / 0.55;
      const e = 1 - Math.pow(1 - Math.min(1, ring.t), 3);
      ring.mesh.scale.setScalar(ring.r * (1 + e * 0.9));
      ring.mesh.quaternion.copy(camera.quaternion);
      ring.mat.uniforms.uA.value = (1 - ring.t) * 0.9;
      if (ring.t >= 1) { ring.active = false; ring.mesh.visible = false; }
    }

    renderer.render(scene, camera);
  }

  function renderStatic() {
    time = 7.3;
    for (const b of bubbles) { b.mat.uniforms.uTime.value = time; }
    foamMat.uniforms.uTime.value = time;
    camera.lookAt(0, 0, -2);
    renderer.render(scene, camera);
  }

  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); canvas.style.visibility = 'hidden'; }, false);

  return {
    update,
    renderStatic,
    resize() { resize(); if (reduced) renderStatic(); },
    pointerOut() { pointerActive = false; },
  };
}
