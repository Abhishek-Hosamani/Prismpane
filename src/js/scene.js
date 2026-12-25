/**
 * Hero scene — "Wipe the view clean". Owner: hero-scene agent.
 *   initHeroScene(canvas) -> { destroy() }
 *
 * Pipeline (one WebGL canvas):
 *   1. World pass  -> half-float render target (sky dome, glass skyscraper made of
 *      instanced curtain-wall panes, distant towers, rope-access gondola).
 *   2. Post pass   -> full-screen "fogged window": blurred/milky/grimy view masked by a
 *      2D-canvas wipe texture, wet refraction rim, droplets that run and leave trails.
 *   3. Overlay     -> 3D squeegee (primitives) that performs the intro S-pattern wipe.
 * No external assets. Sky reflections come from a procedural environment via PMREM.
 */
import {
  WebGLRenderer, Scene, PerspectiveCamera, Group, Mesh, MeshStandardMaterial, MeshBasicMaterial,
  ShaderMaterial, BoxGeometry, PlaneGeometry, CylinderGeometry, SphereGeometry, CapsuleGeometry,
  InstancedMesh, InstancedBufferAttribute, Object3D, Color, Fog, PMREMGenerator, WebGLRenderTarget,
  CanvasTexture, Texture, Vector2, Vector3, Vector4, Quaternion, Euler, DirectionalLight,
  HemisphereLight, BackSide, DoubleSide, HalfFloatType, LinearMipmapLinearFilter, LinearFilter,
  RepeatWrapping, SRGBColorSpace, NoToneMapping, MathUtils,
} from 'three';

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, v) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const rand = (a, b) => a + Math.random() * (b - a);
const flags = () => window.__PP || { isTouch: false, reducedMotion: false };

/* ------------------------------------------------------------------ */
/* Shaders                                                             */
/* ------------------------------------------------------------------ */
const NOISE_GLSL = /* glsl */`
float hash11(float p){ p = fract(p * .1031); p *= p + 33.33; p *= p + p; return fract(p); }
float hash21(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float vnoise(vec2 p){
  vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(hash21(i), hash21(i + vec2(1,0)), f.x), mix(hash21(i + vec2(0,1)), hash21(i + vec2(1,1)), f.x), f.y);
}
float fbm(vec2 p){ float a = .5, s = 0.; for(int i = 0; i < OCT; i++){ s += a * vnoise(p); p = p * 2.03 + 17.1; a *= .5; } return s; }
`;

const SKY_VERT = /* glsl */`
varying vec3 vDir;
void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }
`;
const SKY_FRAG = /* glsl */`
precision highp float;
varying vec3 vDir;
uniform float uTime;
uniform vec3 uTop, uHorizon, uLow;
${NOISE_GLSL}
void main(){
  vec3 d = normalize(vDir);
  float y = d.y;
  vec3 col = mix(uHorizon, uTop, pow(smoothstep(-.02, .8, y), .75));
  col = mix(col, uLow, smoothstep(0., -.35, y));
  vec2 c = vec2(atan(d.x, -d.z) * 2.6 + uTime * .012, y * 5.5);
  float n = fbm(c * vec2(1., 1.7));
  float band = smoothstep(-.06, .22, y) * (1. - smoothstep(.55, .95, y));
  float cl = smoothstep(.46, .82, n) * band;
  vec3 shade = mix(vec3(.62,.72,.86), vec3(1.), smoothstep(.45, .9, n));
  col = mix(col, shade * 1.08, cl * .9);
  gl_FragColor = vec4(col, 1.);
}
`;

const POST_VERT = /* glsl */`
varying vec2 vUv;
void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }
`;
const POST_FRAG = /* glsl */`
precision highp float;
varying vec2 vUv;
uniform sampler2D tScene, tMask;
uniform vec2 uMaskTexel;
uniform float uAspect, uTime, uFog, uFloor, uClearAll, uHazeTop;
uniform vec4 uDrops[NDROPS];
${NOISE_GLSL}

vec3 sceneBlur(vec2 uv){
  vec3 s = textureLod(tScene, uv, 4.4).rgb * .4;
  s += textureLod(tScene, uv + vec2( .004, .003), 3.6).rgb * .15;
  s += textureLod(tScene, uv + vec2(-.004, .003), 3.6).rgb * .15;
  s += textureLod(tScene, uv + vec2( .004,-.003), 3.6).rgb * .15;
  s += textureLod(tScene, uv + vec2(-.004,-.003), 3.6).rgb * .15;
  return s;
}

void main(){
  vec2 uv = vUv;
  vec2 asp = vec2(uAspect, 1.);

  // wipe mask: 1 = clear, 0 = fogged
  float m = texture2D(tMask, uv).r;
  float mR = texture2D(tMask, uv + vec2(uMaskTexel.x * 2., 0.)).r;
  float mL = texture2D(tMask, uv - vec2(uMaskTexel.x * 2., 0.)).r;
  float mU = texture2D(tMask, uv + vec2(0., uMaskTexel.y * 2.)).r;
  float mD = texture2D(tMask, uv - vec2(0., uMaskTexel.y * 2.)).r;
  vec2 g = vec2(mR - mL, mU - mD);

  float floorC = uFloor * .64 * (1. - smoothstep(.12, .62, length((uv - vec2(.56, .52)) * asp)));
  float clear = max(max(m, floorC), uClearAll);
  clear = mix(1., clear, uFog);
  float clearS = smoothstep(.12, .88, clear);

  // wet refraction + rim at the wiped edge
  float edge = pow(1. - abs(2. * clear - 1.), 2.) * uFog;
  vec2 suv = uv + g * .012 * uFog;

  // droplets (lens)
  vec3 dropCol = vec3(0.); float dropA = 0.; vec2 dropUv = suv; float dropHi = 0.; float dropRim = 0.;
  for (int i = 0; i < NDROPS; i++){
    vec4 d = uDrops[i];
    if (d.z <= 0. || d.w <= 0.) continue;
    vec2 p = (uv - d.xy) * asp;
    float r = d.z;
    float dist = length(p * vec2(1., .86)) / r;
    if (dist < 1.){
      float a = smoothstep(1., .9, dist) * d.w;
      if (a > dropA){
        dropA = a;
        dropUv = d.xy - (uv - d.xy) * (1.9 + .8 * dist);
        dropHi = smoothstep(.42, 0., length(p / r - vec2(-.38, .42)));
        dropRim = smoothstep(.62, 1., dist);
      }
    }
  }

  vec3 sharp = textureLod(tScene, suv, 0.).rgb;

  // fogged look
  vec3 bl = sceneBlur(uv);
  float lum = dot(bl, vec3(.299, .587, .114));
  bl = mix(vec3(lum), bl, .5);
  vec3 milk = mix(bl, vec3(.74, .81, .89), .6);
  float streak = vnoise(vec2(uv.x * uAspect * 42., uv.y * 2.4 + uTime * .0));
  float blot = fbm(uv * asp * 3.2 + 4.);
  float grime = clamp((blot - .38) * 1.6, 0., 1.) * .5 + streak * .16;
  milk = mix(milk, milk * vec3(.9, .86, .78), grime);
  // dried water spots
  vec2 sp = uv * asp * 64.;
  vec2 sid = floor(sp), sf = fract(sp) - .5;
  float sh = hash21(sid);
  vec2 jit = vec2(hash21(sid + 7.3), hash21(sid + 3.1)) * .5 - .25;
  float sd = length(sf - jit);
  float spot = step(.86, sh) * (smoothstep(.2 + sh * .12, .13, sd) - smoothstep(.12, 0., sd) * .6);
  milk += spot * .06 - spot * spot * 0.0;
  milk = mix(milk, vec3(.8, .86, .92), .0);

  vec3 col = mix(milk, sharp, clearS);

  // wet rim light
  float rimDir = dot(normalize(g + 1e-4), vec2(-.5, .85));
  col += edge * (.1 + .16 * max(rimDir, 0.)) * vec3(.92, .98, 1.);
  col -= edge * max(-rimDir, 0.) * .05;

  // droplets on top
  if (dropA > 0.){
    vec3 dc = textureLod(tScene, dropUv, 0.).rgb;
    dc = dc * (1. - dropRim * .35) + vec3(.9, .97, 1.) * dropRim * .08;
    dc += dropHi * .85;
    col = mix(col, dc, dropA);
  }

  // airy haze: bottom + lower-left keeps text legible
  float hz = smoothstep(uHazeTop, 0., uv.y) * .78;
  hz = max(hz, (1. - smoothstep(.0, .75, length((uv - vec2(.06, .1)) * asp * vec2(.62, 1.)))) * .62);
  hz *= (1. - uClearAll * .55);
  col = mix(col, vec3(.85, .91, .96), clamp(hz, 0., .85));

  // soft shoulder instead of tonemapping
  vec3 hi = max(col - .82, 0.);
  col = min(col, .82) + .18 * tanh(hi / .18);
  gl_FragColor = vec4(col, 1.);
  gl_FragColor = linearToOutputTexel(gl_FragColor);
}
`;

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */
function buildEnvironment(renderer) {
  const env = new Scene();
  const sky = new Mesh(
    new SphereGeometry(50, 32, 16),
    new ShaderMaterial({
      side: BackSide,
      uniforms: {
        uTop: { value: new Color(0x4d9be6) },
        uHorizon: { value: new Color(0xeaf6ff) },
        uLow: { value: new Color(0xb4c9dc) },
      },
      vertexShader: SKY_VERT.replace('vDir = position;', 'vDir = position;'),
      fragmentShader: /* glsl */`
        varying vec3 vDir; uniform vec3 uTop, uHorizon, uLow;
        void main(){ vec3 d = normalize(vDir); float y = d.y;
          vec3 c = mix(uHorizon, uTop, pow(smoothstep(-.02, .8, y), .7));
          c = mix(c, uLow, smoothstep(0., -.4, y));
          gl_FragColor = vec4(c, 1.); }`,
    }),
  );
  env.add(sky);
  const white = new MeshBasicMaterial({ color: new Color(1, 1, 1).multiplyScalar(2.2), side: DoubleSide });
  // cloud puffs + sun
  for (let i = 0; i < 18; i++) {
    const az = (i / 18) * Math.PI * 2 + rand(-.2, .2);
    const el = rand(-.12, .55);
    const r = 36;
    const puff = new Mesh(new SphereGeometry(rand(3, 7), 24, 16), white);
    puff.position.set(Math.sin(az) * Math.cos(el) * r, Math.sin(el) * r, -Math.cos(az) * Math.cos(el) * r);
    puff.scale.set(1.8, .55, 1);
    puff.lookAt(0, 0, 0);
    env.add(puff);
  }
  const sun = new Mesh(new SphereGeometry(4, 16, 12), new MeshBasicMaterial({ color: new Color(9, 8.4, 7.2) }));
  sun.position.set(18, 26, 26);
  env.add(sun);
  const pmrem = new PMREMGenerator(renderer);
  const rt = pmrem.fromScene(env, 0.025);
  pmrem.dispose();
  env.traverse((o) => { o.geometry?.dispose?.(); o.material?.dispose?.(); });
  return rt;
}

function gridTexture() {
  const c = document.createElement('canvas');
  c.width = 32; c.height = 32;
  const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, 32);
  g.addColorStop(0, '#d7e8f6'); g.addColorStop(1, '#b8d0e6');
  x.fillStyle = g; x.fillRect(0, 0, 32, 32);
  x.fillStyle = 'rgba(40,70,100,.45)';
  x.fillRect(0, 0, 32, 2); x.fillRect(0, 0, 2, 32);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.wrapS = t.wrapT = RepeatWrapping;
  return t;
}

/* ------------------------------------------------------------------ */
/* Scene                                                               */
/* ------------------------------------------------------------------ */
function build(canvas) {
  const { isTouch, reducedMotion } = flags();
  const hero = canvas.parentElement || canvas;
  const hint = hero.querySelector('.hero__hint');
  const mobileNow = () => window.innerWidth < 768;
  const mobile = mobileNow();

  let renderer;
  try {
    renderer = new WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance' });
  } catch (e) {
    canvas.style.display = 'none';
    return null;
  }
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = NoToneMapping;
  renderer.autoClear = false;
  const dprCap = () => Math.min(window.devicePixelRatio || 1, mobileNow() || isTouch ? 1.5 : 2);

  const envRT = buildEnvironment(renderer);

  /* ---------- world ---------- */
  const scene = new Scene();
  scene.environment = envRT.texture;
  const horizon = new Color(0xe6f3fc);
  scene.fog = new Fog(horizon, 36, 150);
  const camera = new PerspectiveCamera(35, 1, 8, 420);

  const skyU = { uTime: { value: 0 }, uTop: { value: new Color(0x5aa6ea) }, uHorizon: { value: new Color(0xe6f3fc) }, uLow: { value: new Color(0xc7d8e8) } };
  const sky = new Mesh(
    new SphereGeometry(200, 32, 16),
    new ShaderMaterial({
      side: BackSide, depthWrite: false, depthTest: false, fog: false, uniforms: skyU,
      vertexShader: SKY_VERT, fragmentShader: SKY_FRAG, defines: { OCT: mobile ? 4 : 5 },
    }),
  );
  sky.renderOrder = -10; sky.frustumCulled = false;
  scene.add(sky);
  scene.add(new HemisphereLight(0xdcefff, 0xb8c8d8, 0.55));
  const sunLight = new DirectionalLight(0xfff4e0, 1.1);
  sunLight.position.set(12, 20, 18);
  scene.add(sunLight);

  // tower dimensions
  const COLS = mobile ? 6 : 12;
  const ROWS = mobile ? 18 : 30;
  const BAY_COLS = mobile ? 2 : 4;
  const BAYS = Math.floor(COLS / BAY_COLS);
  const W = 6.3, H = 17.6;
  const SIDE_COLS = Math.round(COLS / 2);
  const PW = W / COLS, PH = H / ROWS;
  const DEP = SIDE_COLS * PW;
  const tower = new Group();
  scene.add(tower);

  const body = new Mesh(new BoxGeometry(W, H, DEP), new MeshStandardMaterial({ color: 0x24313f, metalness: 0.6, roughness: 0.35 }));
  body.position.y = -H / 2;
  tower.add(body);
  const crown = new Mesh(new BoxGeometry(W * 0.72, 1.1, DEP * 0.72), new MeshStandardMaterial({ color: 0xcdd9e4, metalness: 0.5, roughness: 0.3 }));
  crown.position.y = 0.55;
  tower.add(crown);
  const spire = new Mesh(new CylinderGeometry(0.035, 0.09, 3.2, 8), new MeshStandardMaterial({ color: 0xe8eef4, metalness: 0.8, roughness: 0.25 }));
  spire.position.y = 1.1 + 1.6;
  tower.add(spire);
  const ledge = new Mesh(new BoxGeometry(W + 0.2, 0.14, DEP + 0.2), new MeshStandardMaterial({ color: 0xdbe5ee, metalness: 0.4, roughness: 0.4 }));
  ledge.position.y = 0.02;
  tower.add(ledge);

  // panes
  const COUNT_F = COLS * ROWS, COUNT_S = SIDE_COLS * ROWS, COUNT = COUNT_F + COUNT_S;
  const paneMat = new MeshStandardMaterial({ color: 0xffffff, metalness: 0.9, roughness: 0.08, envMapIntensity: 1.25 });
  const paneU = { uTime: { value: 0 }, uSweep: { value: -999 } };
  paneMat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = paneU.uTime; sh.uniforms.uSweep = paneU.uSweep;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        attribute float aCleanT; attribute float aBase; attribute float aRand;
        uniform float uTime; varying float vClean; varying float vGlint; varying float vWY; varying float vRand;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float age = uTime - aCleanT;
        float cl = smoothstep(0., .7, age) * (1. - smoothstep(28., 36., age));
        vClean = max(aBase, cl);
        vGlint = step(0., age) * smoothstep(0., .2, age) * exp(-max(age - .2, 0.) * 2.6) * step(aCleanT, 1e5) * (1. - aBase);
        vWY = (instanceMatrix * vec4(transformed, 1.)).y;
        vRand = aRand;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float uSweep; varying float vClean; varying float vGlint; varying float vWY; varying float vRand;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 dirty = vec3(.34, .31, .26) * (.65 + .6 * vRand);
        diffuseColor.rgb = mix(dirty, diffuseColor.rgb, vClean);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(.9, .035, vClean);`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
        metalnessFactor = mix(0., .95, vClean);`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float sw = exp(-pow((vWY - uSweep) / 1.3, 2.));
        totalEmissiveRadiance += vec3(1., .97, .86) * (vGlint * 1.5 + sw * .55 * vClean);`);
  };
  const panes = new InstancedMesh(new PlaneGeometry(PW * 0.93, PH * 0.93), paneMat, COUNT);
  panes.frustumCulled = false;
  const aCleanT = new Float32Array(COUNT).fill(-1000);
  const aBase = new Float32Array(COUNT);
  const aRand = new Float32Array(COUNT);
  const dummy = new Object3D();
  const tint = new Color();
  let idx = 0;
  const euler = new Euler();
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++, idx++) {
      euler.set(rand(-0.012, 0.012), rand(-0.012, 0.012), 0);
      dummy.position.set((c + 0.5) * PW - W / 2, -(r + 0.5) * PH, DEP / 2 + 0.03);
      dummy.rotation.copy(euler);
      dummy.updateMatrix();
      panes.setMatrixAt(idx, dummy.matrix);
      tint.setHSL(rand(0.54, 0.6), rand(0.35, 0.6), rand(0.8, 0.9));
      panes.setColorAt(idx, tint);
      aRand[idx] = Math.random();
    }
  }
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < SIDE_COLS; c++, idx++) {
      euler.set(rand(-0.012, 0.012), Math.PI / 2 + rand(-0.012, 0.012), 0);
      dummy.position.set(W / 2 + 0.03, -(r + 0.5) * PH, DEP / 2 - (c + 0.5) * PW);
      dummy.rotation.copy(euler);
      dummy.updateMatrix();
      panes.setMatrixAt(idx, dummy.matrix);
      tint.setHSL(rand(0.54, 0.6), rand(0.35, 0.6), rand(0.78, 0.88));
      panes.setColorAt(idx, tint);
      aRand[idx] = Math.random();
      aBase[idx] = Math.random() < 0.62 ? 0.92 : 0; // static mix of clean/dirty on the side
    }
  }
  const attrCleanT = new InstancedBufferAttribute(aCleanT, 1);
  panes.geometry.setAttribute('aCleanT', attrCleanT);
  panes.geometry.setAttribute('aBase', new InstancedBufferAttribute(aBase, 1));
  panes.geometry.setAttribute('aRand', new InstancedBufferAttribute(aRand, 1));
  tower.add(panes);

  // roof davit + cables + gondola
  const davit = new Mesh(new BoxGeometry(W * 0.85, 0.12, 0.12), new MeshStandardMaterial({ color: 0x3a4a5a, metalness: 0.7, roughness: 0.4 }));
  davit.position.set(0, 0.95, DEP / 2 + 0.55);
  tower.add(davit);
  const cableMat = new MeshStandardMaterial({ color: 0x2b3642, metalness: 0.8, roughness: 0.4 });
  const cableGeo = new CylinderGeometry(0.018, 0.018, 1, 6);
  const cableL = new Mesh(cableGeo, cableMat), cableR = new Mesh(cableGeo, cableMat);
  tower.add(cableL, cableR);

  const gondola = new Group();
  const GW = BAY_COLS * PW;
  const platMat = new MeshStandardMaterial({ color: 0xdfe7ee, metalness: 0.9, roughness: 0.25 });
  const frameMat = new MeshStandardMaterial({ color: 0x2ec4d6, metalness: 0.3, roughness: 0.35 });
  const floor = new Mesh(new BoxGeometry(GW, 0.09, 0.5), platMat); floor.position.y = 0.04;
  const rail = new Mesh(new BoxGeometry(GW, 0.05, 0.05), frameMat); rail.position.set(0, 0.62, 0.24);
  const railB = rail.clone(); railB.position.set(0, 0.62, -0.24);
  const railF = new Mesh(new BoxGeometry(GW, 0.4, 0.03), new MeshStandardMaterial({ color: 0xf2f6fa, metalness: 0.5, roughness: 0.3 }));
  railF.position.set(0, 0.28, 0.25);
  const postL = new Mesh(new BoxGeometry(0.05, 1.55, 0.05), frameMat); postL.position.set(-GW / 2 + 0.03, 0.78, 0);
  const postR = postL.clone(); postR.position.x = GW / 2 - 0.03;
  const topBar = new Mesh(new BoxGeometry(GW, 0.05, 0.05), frameMat); topBar.position.set(0, 1.55, 0);
  const person = new Group();
  const suit = new Mesh(new CapsuleGeometry(0.17, 0.5, 4, 10), new MeshStandardMaterial({ color: 0xff8a3d, roughness: 0.6 }));
  suit.position.y = 0.62;
  const head = new Mesh(new SphereGeometry(0.12, 12, 10), new MeshStandardMaterial({ color: 0xe8b894, roughness: 0.7 }));
  head.position.y = 1.2;
  const helmet = new Mesh(new SphereGeometry(0.14, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), new MeshStandardMaterial({ color: 0xffffff, roughness: 0.35 }));
  helmet.position.y = 1.23;
  const arm = new Mesh(new CapsuleGeometry(0.045, 0.45, 3, 8), suit.material);
  arm.position.set(0.14, 0.82, 0.2); arm.rotation.set(-0.9, 0, -0.5);
  const tool = new Mesh(new BoxGeometry(0.34, 0.035, 0.05), new MeshStandardMaterial({ color: 0x15181c, roughness: 0.5 }));
  tool.position.set(0.28, 0.98, 0.42);
  person.add(suit, head, helmet, arm, tool);
  person.position.x = -GW * 0.12;
  gondola.add(floor, rail, railB, railF, postL, postR, topBar, person);
  tower.add(gondola);
  const GZ = DEP / 2 + 0.5;
  const yTop = -1.4, yBot = -(H * 0.78);

  // distant towers
  const gridTex = gridTexture();
  const farMat = new MeshStandardMaterial({ map: gridTex, metalness: 0.55, roughness: 0.22, envMapIntensity: 0.9 });
  const far = [];
  const farDefs = mobile
    ? [[-0.95, -42, 0.3, 5, 11], [0.95, -52, 0.22, 6, 12], [0.1, -78, 0.3, 8, 14], [-0.45, -64, 0.18, 6, 15]]
    : [[-1.05, -40, 0.28, 5, 11], [-0.62, -58, 0.22, 7, 13], [-0.25, -86, 0.34, 9, 16], [0.15, -70, 0.12, 6, 14], [0.78, -46, 0.3, 5, 10], [1.05, -76, 0.26, 8, 15], [-0.85, -110, 0.4, 10, 16]];
  farDefs.forEach(([fx, z, topFrac, wd, hd]) => {
    const geo = new BoxGeometry(wd, 90, wd * 0.9);
    const uvA = geo.attributes.uv;
    const cols = Math.round(wd * 1.3), rows = 90 / 1.1;
    for (let i = 0; i < uvA.count; i++) uvA.setXY(i, uvA.getX(i) * cols, uvA.getY(i) * rows);
    const m = new Mesh(geo, farMat);
    scene.add(m);
    far.push({ m, fx, z, topFrac });
  });

  /* ---------- post pass ---------- */
  const NDROPS = mobile ? 9 : 14;
  const sceneRT = new WebGLRenderTarget(4, 4, {
    type: HalfFloatType, samples: 4, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, depthBuffer: true,
  });
  const maskCanvas = document.createElement('canvas');
  const mctx = maskCanvas.getContext('2d');
  let mw = 0, mh = 0;
  const maskTex = new CanvasTexture(maskCanvas);
  maskTex.minFilter = LinearFilter; maskTex.magFilter = LinearFilter; maskTex.generateMipmaps = false;
  const drops = Array.from({ length: NDROPS }, () => new Vector4(0, 0, 0, 0));
  const postU = {
    tScene: { value: sceneRT.texture }, tMask: { value: maskTex }, uMaskTexel: { value: new Vector2(1 / 512, 1 / 288) },
    uAspect: { value: 1.6 }, uTime: { value: 0 }, uFog: { value: 1 }, uFloor: { value: 0 }, uClearAll: { value: 0 }, uHazeTop: { value: 0.62 },
    uDrops: { value: drops },
  };
  const postMat = new ShaderMaterial({
    uniforms: postU, vertexShader: POST_VERT, fragmentShader: POST_FRAG, depthTest: false, depthWrite: false,
    defines: { NDROPS, OCT: 4 },
  });
  const postScene = new Scene();
  const postQuad = new Mesh(new PlaneGeometry(2, 2), postMat);
  postQuad.frustumCulled = false;
  postScene.add(postQuad);
  const postCam = new PerspectiveCamera();

  /* ---------- squeegee overlay ---------- */
  const sqScene = new Scene();
  sqScene.environment = envRT.texture;
  const sqCam = new PerspectiveCamera(30, 1, 1, 6000);
  const sqLight = new DirectionalLight(0xffffff, 1.4);
  sqLight.position.set(-.5, .8, 1);
  sqScene.add(sqLight, new HemisphereLight(0xffffff, 0x8899aa, 0.5));
  const squeegee = new Group();           // unit blade length = 1
  const lean = new Group();
  squeegee.add(lean);
  const rubber = new Mesh(new BoxGeometry(0.02, 1, 0.04), new MeshStandardMaterial({ color: 0x16191d, roughness: 0.55 }));
  rubber.position.z = 0.015;
  const channel = new Mesh(new BoxGeometry(0.07, 1.02, 0.08), new MeshStandardMaterial({ color: 0xe3eaf1, metalness: 1, roughness: 0.22 }));
  channel.position.z = 0.07;
  channel.position.x = 0.03;
  const hold = new Mesh(new BoxGeometry(0.06, 0.1, 0.07), new MeshStandardMaterial({ color: 0x2ec4d6, roughness: 0.35 }));
  hold.position.z = 0.1;
  lean.add(rubber, channel, hold);
  const handleGroup = new Group();
  handleGroup.position.z = 0.1;
  const gripLen = 0.7;
  const grip = new Mesh(new CylinderGeometry(0.03, 0.026, gripLen, 16), new MeshStandardMaterial({ color: 0x2ec4d6, roughness: 0.3 }));
  grip.rotation.z = -Math.PI / 2; grip.position.x = gripLen / 2;
  const neck = new Mesh(new CylinderGeometry(0.014, 0.014, 0.18, 10), new MeshStandardMaterial({ color: 0xcfd8e0, metalness: 1, roughness: 0.25 }));
  neck.rotation.z = -Math.PI / 2; neck.position.x = 0.09;
  const cap = new Mesh(new SphereGeometry(0.03, 12, 8), grip.material);
  cap.position.x = gripLen;
  handleGroup.add(grip, neck, cap);
  lean.add(handleGroup);
  squeegee.visible = false;
  sqScene.add(squeegee);

  /* ---------- state ---------- */
  let w = 1, h = 1, aspect = 1.6, time = 0, destroyed = false, running = false, raf = 0, last = 0;
  let inView = true, loaded = false, loadedAt = 0, introDone = false, introClock = 0;
  let scrollP = 0, hintShown = false, hintHidden = false, activity = 0, refogTick = 0, lastRender = 0;
  let D = 30, topY = 6.4, aimY = 0, shiftX = 0, shiftY = 0;
  const ptr = { x: 0, y: 0, fresh: false, px: null, py: null };
  const camBase = { az: -0.0, y: 1.2 };

  /* mask */
  const fillMask = (v) => { mctx.fillStyle = v; mctx.fillRect(0, 0, mw, mh); };
  function sizeMask() {
    const long = mobile ? 384 : 512;
    const nw = aspect >= 1 ? long : Math.round(long * aspect);
    const nh = aspect >= 1 ? Math.round(long / aspect) : long;
    if (mw && Math.abs(nw / nh / (mw / mh) - 1) < 0.04) return;
    let tmp = null;
    if (mw) { tmp = document.createElement('canvas'); tmp.width = mw; tmp.height = mh; tmp.getContext('2d').drawImage(maskCanvas, 0, 0); }
    mw = maskCanvas.width = nw; mh = maskCanvas.height = nh;
    fillMask(reducedMotion ? '#fff' : '#000');
    if (tmp) mctx.drawImage(tmp, 0, 0, mw, mh);
    postU.uMaskTexel.value.set(1 / mw, 1 / mh);
    maskTex.dispose(); maskTex.needsUpdate = true;
  }
  const brushU = () => 0.12 * Math.min(mw, mh);
  function stamp(x, y, r, a = 0.95) {
    const g = mctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(255,255,255,${a})`);
    g.addColorStop(0.55, `rgba(255,255,255,${a * 0.7})`);
    g.addColorStop(1, 'rgba(255,255,255,0)');
    mctx.fillStyle = g;
    mctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  function brushLine(x0, y0, x1, y1, r) {
    const dx = x1 - x0, dy = y1 - y0;
    const dist = Math.hypot(dx, dy);
    const n = Math.max(1, Math.ceil(dist / (r * 0.35)));
    for (let i = 1; i <= n; i++) stamp(x0 + (dx * i) / n, y0 + (dy * i) / n, r);
    activity = 9;
  }
  function paintSweep(x0, y0, x1, y1, bl) {
    const a0x = x0 * mw, a0y = y0 * mh, a1x = x1 * mw, a1y = y1 * mh, hl = bl * mh * 0.5;
    const pad = Math.max(2, mw * 0.004);
    mctx.save();
    mctx.shadowColor = '#fff'; mctx.shadowBlur = Math.max(4, mw * 0.012);
    mctx.fillStyle = '#fff';
    mctx.beginPath();
    mctx.moveTo(a0x - pad, a0y - hl); mctx.lineTo(a0x - pad, a0y + hl);
    mctx.lineTo(a1x + pad, a1y + hl); mctx.lineTo(a1x + pad, a1y - hl);
    mctx.closePath(); mctx.fill();
    mctx.restore();
    activity = 9;
  }

  /* squeegee controller */
  const sq = { active: false, path: [], seg: 0, t: 0, x: 0, y: 0, px: 0, py: 0, dirS: 1, blade: 0.33, paint: true, done: null };
  function startSqueegee(path, blade, done) {
    sq.path = path; sq.seg = 1; sq.t = 0; sq.x = sq.px = path[0].x; sq.y = sq.py = path[0].y;
    sq.blade = blade; sq.active = true; sq.done = done || null; squeegee.visible = true;
  }
  function updateSqueegee(dt) {
    if (!sq.active) return;
    sq.px = sq.x; sq.py = sq.y;
    sq.t += dt;
    const a = sq.path[sq.seg - 1], b = sq.path[sq.seg];
    let u = clamp01(sq.t / Math.max(b.d, 0.001));
    const e = lerp(u, u * u * (3 - 2 * u), 0.45);
    sq.x = lerp(a.x, b.x, e); sq.y = lerp(a.y, b.y, e);
    sq.paint = b.paint !== false;
    const dx = sq.x - sq.px;
    sq.dirS = lerp(sq.dirS, MathUtils.clamp(dx / Math.max(dt, 1e-3) * 0.9, -1, 1), 0.2);
    if (sq.paint) paintSweep(sq.px, sq.py, sq.x, sq.y, sq.blade);
    if (u >= 1) {
      sq.seg++; sq.t = 0;
      if (sq.seg >= sq.path.length) { sq.active = false; squeegee.visible = false; sq.done?.(); }
    }
  }
  const qA = new Quaternion(), qX = new Vector3(1, 0, 0), qV = new Vector3();
  function poseSqueegee() {
    if (!sq.active) return;
    const L = sq.blade * h;
    squeegee.scale.setScalar(L);
    squeegee.position.set((sq.x - 0.5) * w, (0.5 - sq.y) * h, 0);
    lean.rotation.z = -sq.dirS * 0.12;
    const phi = 0.72;
    qV.set(-Math.sign(sq.dirS || 1) * Math.cos(phi) * Math.min(1, Math.abs(sq.dirS) * 2 + 0.25), 0.12, Math.sin(phi)).normalize();
    handleGroup.quaternion.copy(qA.setFromUnitVectors(qX, qV));
  }

  /* droplets */
  const dd = drops.map(() => ({ x: 0, y: 0, r: 0, state: 'wait', wait: 0, speed: 0, dist: 0, maxDist: 0, a: 0, ph: 0 }));
  function spawnDrop(d, initial) {
    d.x = rand(0.04, 0.96); d.y = rand(0.04, initial ? 0.85 : 0.5);
    d.r = rand(0.007, 0.019); d.state = 'wait'; d.wait = rand(0.5, 6) + (initial ? rand(0, 4) : 0);
    d.speed = 0; d.dist = 0; d.maxDist = rand(0.12, 0.5); d.a = 0; d.ph = rand(0, 6);
  }
  dd.forEach((d) => spawnDrop(d, true));
  function updateDrops(dt) {
    for (let i = 0; i < dd.length; i++) {
      const d = dd[i], u = drops[i];
      if (d.state === 'wait') {
        d.a = Math.min(1, d.a + dt * 1.2);
        d.wait -= dt;
        if (d.wait <= 0) d.state = 'run';
      } else if (d.state === 'run') {
        d.ph += dt * rand(3, 9);
        const stutter = 0.35 + 0.65 * Math.max(0, Math.sin(d.ph));
        d.speed = Math.min(0.2, d.speed + dt * 0.12);
        const step = d.speed * stutter * dt;
        const ny = d.y + step;
        mctx.save();
        mctx.strokeStyle = 'rgba(255,255,255,.85)'; mctx.lineCap = 'round';
        mctx.lineWidth = Math.max(2, d.r * mh * 1.5);
        mctx.beginPath(); mctx.moveTo(d.x * mw, d.y * mh); mctx.lineTo(d.x * mw, ny * mh); mctx.stroke();
        mctx.restore();
        activity = 9;
        d.y = ny; d.dist += step; d.r = Math.max(0.005, d.r - step * 0.012);
        if (d.dist > d.maxDist || d.y > 1.05) d.state = 'fade';
      } else {
        d.a -= dt * 1.4;
        if (d.a <= 0) spawnDrop(d, false);
      }
      u.set(d.x, 1 - d.y, d.r, d.a);
    }
  }

  /* ---------- layout ---------- */
  function layout() {
    const m = w < 768;
    D = m ? 50 : 30;
    const visH = 2 * Math.tan(MathUtils.degToRad(17.5)) * D;
    topY = m ? visH * 0.385 : visH * 0.34;
    aimY = 0;
    tower.position.set(0, topY, 0);
    tower.rotation.y = -0.52;
    shiftX = m ? 0.1 * w : -0.2 * Math.min(1, aspect / 1.5) * w;
    shiftY = 0;
    scene.fog.near = D + 6; scene.fog.far = D + 130;
    far.forEach((f) => {
      const dist = D - f.z;
      const halfH = Math.tan(MathUtils.degToRad(17.5)) * dist;
      const halfW = halfH * aspect;
      f.m.position.set(f.fx * halfW * 0.95 + (m ? 0 : -shiftX / w * halfW * 2), -45 + halfH * (1 - 2 * (0.5 - f.topFrac)) * 0.0 + (f.topFrac * halfH * 2 - halfH * 0.5), f.z);
    });
  }

  const gondolaState = { x: 0, y: yTop };
  const STEP = 8.6, TRAVEL = 7.0;
  function gondolaAt(t) {
    const s = Math.floor(t / STEP);
    const u = t - s * STEP;
    const seqLen = Math.max(1, 2 * (BAYS - 1));
    const bayOf = (k) => { const q = ((k % seqLen) + seqLen) % seqLen; return q < BAYS ? q : seqLen - q; };
    const desc = ((s % 2) + 2) % 2 === 0;
    const b0 = bayOf(s), b1 = bayOf(s + 1);
    const cx = (b) => (b * BAY_COLS + BAY_COLS / 2) * PW - W / 2;
    const e = smooth(0, 1, Math.min(u / TRAVEL, 1));
    const y = desc ? lerp(yTop, yBot, e) : lerp(yBot, yTop, e);
    const sx = smooth(0, 1, clamp01((u - TRAVEL) / (STEP - TRAVEL)));
    return { x: lerp(cx(b0), cx(b1), sx), y, bay: b0 };
  }
  let lastClean = -1000;
  function cleanPanes(g, t) {
    const c0 = Math.round(g.bay * BAY_COLS);
    const rLo = Math.max(0, Math.floor(-(g.y + 1.0) / PH)), rHi = Math.min(ROWS - 1, Math.floor(-(g.y - 0.05) / PH));
    let changed = false;
    for (let r = rLo; r <= rHi; r++) {
      for (let c = c0; c < c0 + BAY_COLS; c++) {
        const i = r * COLS + c;
        if (t - aCleanT[i] > 3) { aCleanT[i] = t; changed = true; }
      }
    }
    if (changed) attrCleanT.needsUpdate = true;
  }
  function placeGondola(t, doClean) {
    const g = gondolaAt(t);
    if (doClean) cleanPanes(g, t);
    gondola.position.set(g.x + Math.sin(t * 1.3) * 0.03, g.y, GZ);
    gondola.rotation.z = Math.sin(t * 0.9) * 0.012;
    const topC = 0.95, cz = DEP / 2 + 0.55;
    [[cableL, -GW / 2 + 0.03], [cableR, GW / 2 - 0.03]].forEach(([cb, ox]) => {
      const len = topC - (g.y + 1.55);
      cb.scale.y = Math.max(0.01, len);
      cb.position.set(g.x + ox, (topC + g.y + 1.55) / 2, lerp(GZ, cz, 0.0) );
    });
  }
  // warm-up so half the facade is already clean at first paint
  const WARM = reducedMotion ? 0 : -22;
  for (let t = WARM; t <= 0; t += 0.15) { const g = gondolaAt(t); cleanPanes(g, t); }
  if (reducedMotion) { const g = gondolaAt(3); for (let t = -30; t < 60; t += 0.2) cleanPanes(gondolaAt(t), 0); aCleanT.fill(-1, 0, COUNT_F); attrCleanT.needsUpdate = true; placeGondola(3.4, false); }

  /* ---------- resize / events ---------- */
  function resize() {
    const r = hero.getBoundingClientRect();
    w = Math.max(1, Math.round(r.width)); h = Math.max(1, Math.round(r.height));
    aspect = w / h;
    const dpr = dprCap();
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    sceneRT.setSize(Math.round(w * dpr), Math.round(h * dpr));
    camera.aspect = aspect;
    camera.setViewOffset(w, h, shiftX, shiftY, w, h);
    sqCam.aspect = aspect;
    sqCam.position.set(0, 0, (h / 2) / Math.tan(MathUtils.degToRad(15)));
    sqCam.updateProjectionMatrix();
    postU.uAspect.value = aspect;
    postU.uHazeTop.value = aspect < 1 ? 0.8 : 0.62;
    sizeMask();
    layout();
    camera.setViewOffset(w, h, shiftX, shiftY, w, h);
    updateCamera(0);
    if (reducedMotion) drawStatic(); else if (!running) renderFrame();
  }
  const ro = new ResizeObserver(resize);

  const onMove = (e) => {
    if (e.pointerType === 'touch') return;
    ptr.x = e.clientX; ptr.y = e.clientY; ptr.fresh = true;
  };
  const onTouch = (e) => {
    const t = e.touches[0];
    if (t) { ptr.x = t.clientX; ptr.y = t.clientY; ptr.fresh = true; }
  };
  const onTouchEnd = () => { ptr.px = null; };
  const onLoaded = () => { if (!loaded) { loaded = true; loadedAt = time; } };
  if (!reducedMotion) {
    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('touchmove', onTouch, { passive: true });
    window.addEventListener('touchstart', onTouch, { passive: true });
    window.addEventListener('touchend', onTouchEnd, { passive: true });
    window.addEventListener('pp:loaded', onLoaded);
  }
  const loadFallback = setTimeout(onLoaded, 9000);

  const io = new IntersectionObserver(([e]) => { inView = e.isIntersecting; sync(); }, { rootMargin: '80px' });
  const onVis = () => sync();
  document.addEventListener('visibilitychange', onVis);

  if (hint) hint.textContent = isTouch ? 'Swipe to wipe the glass' : 'Move to wipe the glass';

  /* ---------- camera ---------- */
  const look = new Vector3();
  function updateCamera(p) {
    const pe = smooth(0, 1, p);
    const az = MathUtils.degToRad(25) * pe + ptr.nx * 0.03 || 0;
    const dist = D + 9 * pe;
    camera.position.set(Math.sin(az) * dist, aimY + 1.2 + pe * 1.5, Math.cos(az) * dist);
    look.set(0, aimY, 0);
    camera.lookAt(look);
    camera.updateMatrixWorld();
    sky.position.copy(camera.position);
  }
  ptr.nx = 0; ptr.ny = 0;

  /* ---------- frame ---------- */
  function drawStatic() {
    postU.uFog.value = 0; postU.uClearAll.value = 1;
    skyU.uTime.value = 0;
    placeGondola(3.4, false);
    paneU.uTime.value = 40;
    renderFrame();
  }
  function renderFrame() {
    renderer.setRenderTarget(sceneRT);
    renderer.clear();
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    renderer.clear();
    renderer.render(postScene, postCam);
    if (sq.active) { renderer.clearDepth(); renderer.render(sqScene, sqCam); }
  }

  function startIntro() {
    const R1 = 0.17, R2 = 0.5, R3 = 0.83, X0 = 0.07, X1 = 0.93;
    const blade = mobile ? 0.3 : 0.33;
    startSqueegee([
      { x: X0, y: -0.3 },
      { x: X0, y: R1, d: 0.3, paint: false },
      { x: X1, y: R1, d: 0.52 },
      { x: X1, y: R2, d: 0.22, paint: false },
      { x: X0, y: R2, d: 0.52 },
      { x: X0, y: R3, d: 0.22, paint: false },
      { x: X1, y: R3, d: 0.52 },
      { x: 1.25, y: R3 + 0.1, d: 0.32, paint: false },
    ], blade, () => { introDone = true; introClock = time; });
  }
  let autoT = 0, autoDir = 1;
  function autoPass() {
    const y = rand(0.25, 0.72), a = autoDir > 0 ? -0.2 : 1.2, b = autoDir > 0 ? 1.2 : -0.2;
    autoDir *= -1;
    startSqueegee([{ x: a, y }, { x: b, y, d: 1.35 }], 0.27);
  }
  let introStarted = false;

  const rect = { left: 0, top: 0, width: 1, height: 1 };
  function tick(dt) {
    time += dt;
    skyU.uTime.value = time;
    paneU.uTime.value = time;
    postU.uTime.value = time;

    const r = hero.getBoundingClientRect();
    rect.left = r.left; rect.top = r.top; rect.width = r.width || 1; rect.height = r.height || 1;
    scrollP = clamp01(-rect.top / (rect.height * 0.9));

    // gondola loop
    placeGondola(time, true);

    // intro
    if (loaded && !introStarted) { introStarted = true; startIntro(); }
    if (introDone) {
      postU.uFloor.value = Math.min(1, postU.uFloor.value + dt * 1.5);
      if (!hintShown && time - introClock > 0.5 && hint && !hintHidden) { hintShown = true; hint.classList.add('is-visible'); }
    }
    updateSqueegee(dt);

    // pointer wipe
    if (ptr.fresh && loaded) {
      ptr.fresh = false;
      const fx = (ptr.x - rect.left) / rect.width, fy = (ptr.y - rect.top) / rect.height;
      ptr.nx = (fx - 0.5); ptr.ny = fy - 0.5;
      if (fx >= 0 && fx <= 1 && fy >= 0 && fy <= 1 && scrollP < 0.95) {
        const x = fx * mw, y = fy * mh;
        if (ptr.px == null) stamp(x, y, brushU());
        else brushLine(ptr.px, ptr.py, x, y, brushU());
        ptr.px = x; ptr.py = y;
        if (hintShown && !hintHidden) { hintHidden = true; hint?.classList.remove('is-visible'); }
        if (!hintShown) hintHidden = true;
        autoT = 0;
      } else ptr.px = null;
    }
    // touch auto passes
    if (isTouch && introDone && !sq.active && scrollP < 0.4) {
      autoT += dt;
      if (autoT > 7) { autoT = 0; autoPass(); }
    }

    updateDrops(dt);

    // slow re-fog (never fully; the centre floor is applied in the shader)
    if (loaded && !sq.active && activity > 0) {
      if ((refogTick++ & 1) === 0) {
        mctx.fillStyle = 'rgba(0,0,0,0.0125)';
        mctx.fillRect(0, 0, mw, mh);
      }
      activity -= dt;
    }
    if (activity > 0 || sq.active) maskTex.needsUpdate = true;

    // scroll-driven clearing + glint sweep
    postU.uClearAll.value = smooth(0.05, 0.6, scrollP);
    paneU.uSweep.value = lerp(-H, 1.5, smooth(0.2, 0.95, scrollP));
    updateCamera(scrollP);
    poseSqueegee();
  }

  function frame(now) {
    if (!running) return;
    raf = requestAnimationFrame(frame);
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    if (scrollP >= 1 && !sq.active && now - lastRender < 100) return;
    lastRender = now;
    tick(dt);
    renderFrame();
  }
  function start() {
    if (running || destroyed || reducedMotion) return;
    running = true; last = performance.now(); raf = requestAnimationFrame(frame);
  }
  function stop() { running = false; cancelAnimationFrame(raf); }
  function sync() { if (inView && !document.hidden) start(); else stop(); }

  const onLost = (e) => { e.preventDefault(); stop(); canvas.dispatchEvent(new Event('pp:ctxlost')); };
  canvas.addEventListener('webglcontextlost', onLost);

  // init
  resize();
  ro.observe(hero); io.observe(hero);
  if (reducedMotion) { postU.uFog.value = 0; postU.uClearAll.value = 1; drawStatic(); }
  else sync();

  function destroy() {
    if (destroyed) return;
    destroyed = true;
    stop();
    clearTimeout(loadFallback);
    ro.disconnect(); io.disconnect();
    document.removeEventListener('visibilitychange', onVis);
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('touchmove', onTouch);
    window.removeEventListener('touchstart', onTouch);
    window.removeEventListener('touchend', onTouchEnd);
    window.removeEventListener('pp:loaded', onLoaded);
    canvas.removeEventListener('webglcontextlost', onLost);
    [scene, sqScene, postScene].forEach((s) => s.traverse((o) => {
      o.geometry?.dispose?.();
      const mt = o.material;
      if (mt) (Array.isArray(mt) ? mt : [mt]).forEach((x) => { x.map?.dispose?.(); x.dispose(); });
    }));
    gridTex.dispose(); maskTex.dispose(); sceneRT.dispose(); envRT.dispose();
    renderer.dispose();
  }
  return { destroy };
}

export function initHeroScene(canvas) {
  if (!canvas) return { destroy() {} };
  let inst = build(canvas);
  const onRestore = () => { inst?.destroy(); inst = build(canvas); };
  canvas.addEventListener('webglcontextrestored', onRestore);
  return {
    destroy() {
      canvas.removeEventListener('webglcontextrestored', onRestore);
      inst?.destroy();
    },
  };
}
