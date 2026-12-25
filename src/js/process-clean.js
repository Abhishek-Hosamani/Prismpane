/**
 * "Watch a window get cleaned" — scroll-scrubbed Canvas2D story.
 * Fully deterministic from progress P (0..1). motion.js dispatches `pp:process`
 * ({ detail: { progress, stage } }) and stores window.__PP_PROCESS.
 */
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const seg = (p, a, b) => clamp((p - a) / (b - a));
const lerp = (a, b, t) => a + (b - a) * t;
const eOut = (t) => 1 - Math.pow(1 - t, 3);
const eIO = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const sIO = (t) => 0.5 - Math.cos(Math.PI * clamp(t)) / 2;
const eBack = (t) => { const c = 1.9; const x = t - 1; return 1 + (c + 1) * x * x * x + c * x * x; };

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const LABELS = ['Dirty glass', 'Inspecting & measuring', 'Squeegee clean', 'Spotless guaranteed'];
const stageOf = (P) => (P < 0.25 ? 0 : P < 0.5 ? 1 : P < 0.8 ? 2 : 3);

// Dirty hot-spots in pane-normalised coordinates (shared by dirt art + inspection circles).
const SPOTS = [
  { x: 0.13, y: 0.14, r: 0.12, label: 'Cobweb', tx: 0.2, ty: 0.34 },
  { x: 0.7, y: 0.27, r: 0.085, label: 'Bird droppings', tx: 0.46, ty: 0.12 },
  { x: 0.3, y: 0.66, r: 0.12, label: 'Hard-water spots', tx: 0.1, ty: 0.9 },
  { x: 0.76, y: 0.76, r: 0.1, label: 'Heavy grime', tx: 0.58, ty: 0.93 },
];

const mk = (w, h) => {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
};

export function initProcessClean() {
  const root = document.getElementById('process-visual');
  if (!root) return;
  const canvas = root.querySelector('canvas');
  const stamp = root.querySelector('.process__stamp');
  const caption = root.querySelector('.process__caption');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const reduced = !!window.__PP?.reducedMotion;

  let W = 0, H = 0, dpr = 1;
  let L = null; // layout
  let dirt, view, foamSprite, work, wctx;
  let foam = [];
  let P = reduced ? 1 : clamp(window.__PP_PROCESS ?? 0);
  let raf = 0;
  let visible = true;
  let lastDrawn = -1;

  /* ------------------------------------------------------------ layout */
  function layout() {
    const m = Math.min(W, H);
    const t = m * 0.034; // frame thickness
    const x0 = W * 0.07 + t;
    const x1 = W * 0.87 - t;
    const y0 = H * 0.125 + t;
    const y1 = H * 0.785 - t;
    L = {
      x0, y0, x1, y1, pw: x1 - x0, ph: y1 - y0, t,
      sill: m * 0.032,
      fs: clamp(m * 0.036, 9.5, 15),
    };
  }

  /* ------------------------------------------------------------ pre-render */
  function buildView() {
    const { pw, ph } = L;
    view = mk(pw * dpr, ph * dpr);
    const c = view.getContext('2d');
    c.scale(dpr, dpr);
    const sky = c.createLinearGradient(0, 0, 0, ph);
    sky.addColorStop(0, '#79c6f5');
    sky.addColorStop(0.55, '#b9e4fb');
    sky.addColorStop(1, '#f2fbff');
    c.fillStyle = sky; c.fillRect(0, 0, pw, ph);
    // sun glow
    const sg = c.createRadialGradient(pw * 0.78, ph * 0.3, 0, pw * 0.78, ph * 0.3, pw * 0.4);
    sg.addColorStop(0, 'rgba(255,255,240,.95)');
    sg.addColorStop(0.25, 'rgba(255,250,225,.45)');
    sg.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = sg; c.fillRect(0, 0, pw, ph);
    // clouds
    const r = rng(7);
    c.fillStyle = 'rgba(255,255,255,.85)';
    for (let k = 0; k < 4; k++) {
      const cx = pw * (0.12 + 0.24 * k + r() * 0.1), cy = ph * (0.14 + r() * 0.3);
      for (let j = 0; j < 6; j++) {
        c.beginPath();
        c.ellipse(cx + (j - 3) * pw * 0.026, cy + Math.sin(j * 1.7) * ph * 0.012, pw * (0.045 + r() * 0.03), ph * (0.03 + r() * 0.02), 0, 0, 7);
        c.fill();
      }
    }
    // skyline: far, mid, near layers
    const layers = [
      { base: 0.7, hMin: 0.08, hMax: 0.26, col: '#a9cbe6', win: 'rgba(255,255,255,.35)', seed: 11 },
      { base: 0.78, hMin: 0.1, hMax: 0.36, col: '#7fa9cc', win: 'rgba(255,255,255,.3)', seed: 12 },
      { base: 0.9, hMin: 0.06, hMax: 0.22, col: '#4f7ba3', win: 'rgba(255,236,170,.55)', seed: 13 },
    ];
    layers.forEach((ly, li) => {
      const rr = rng(ly.seed);
      let x = -pw * 0.02;
      while (x < pw) {
        const bw = pw * (0.055 + rr() * 0.07);
        const bh = ph * lerp(ly.hMin, ly.hMax, rr());
        const by = ph * 1.02 - bh - (1 - ly.base) * ph * 0.0;
        const top = ph * ly.base + ph * 0.3 - bh - ph * 0.3 + ph * (li === 2 ? 0.1 : 0);
        c.fillStyle = ly.col;
        c.fillRect(x, top, bw, ph - top);
        if (rr() > 0.7) { c.fillRect(x + bw * 0.4, top - ph * 0.04, bw * 0.12, ph * 0.04); }
        c.fillStyle = ly.win;
        const ws = Math.max(2, pw * 0.007);
        for (let wy = top + ws * 2; wy < ph - ph * 0.12; wy += ws * 2.6) {
          for (let wx = x + ws; wx < x + bw - ws * 1.5; wx += ws * 2.2) {
            if (rr() > 0.45) c.fillRect(wx, wy, ws, ws * 1.2);
          }
        }
        void by;
        x += bw + pw * 0.004;
      }
    });
    // horizon haze
    const hz = c.createLinearGradient(0, ph * 0.55, 0, ph);
    hz.addColorStop(0, 'rgba(255,255,255,0)');
    hz.addColorStop(1, 'rgba(230,245,255,.35)');
    c.fillStyle = hz; c.fillRect(0, ph * 0.55, pw, ph * 0.45);
  }

  function buildDirt() {
    const { pw, ph } = L;
    dirt = mk(pw * dpr, ph * dpr);
    const c = dirt.getContext('2d');
    c.scale(dpr, dpr);
    const r = rng(42);
    const u = pw / 600; // unit scale
    // haze / grime base
    c.fillStyle = 'rgba(138,128,106,.30)';
    c.fillRect(0, 0, pw, ph);
    // grime accumulates at edges and bottom
    const eg = c.createRadialGradient(pw / 2, ph * 0.45, Math.min(pw, ph) * 0.25, pw / 2, ph * 0.5, Math.max(pw, ph) * 0.68);
    eg.addColorStop(0, 'rgba(90,80,58,0)');
    eg.addColorStop(1, 'rgba(90,80,58,.42)');
    c.fillStyle = eg; c.fillRect(0, 0, pw, ph);
    const bg = c.createLinearGradient(0, ph * 0.55, 0, ph);
    bg.addColorStop(0, 'rgba(80,70,50,0)');
    bg.addColorStop(1, 'rgba(80,70,50,.3)');
    c.fillStyle = bg; c.fillRect(0, ph * 0.55, pw, ph * 0.45);
    // blotchy patches
    for (let i = 0; i < 26; i++) {
      const x = r() * pw, y = r() * ph, rad = (30 + r() * 80) * u;
      const g = c.createRadialGradient(x, y, 0, x, y, rad);
      g.addColorStop(0, `rgba(110,98,74,${0.1 + r() * 0.12})`);
      g.addColorStop(1, 'rgba(110,98,74,0)');
      c.fillStyle = g; c.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
    // dust noise
    const n = Math.round(2600 * u * u * (pw * ph) / (600 * 450));
    for (let i = 0; i < n; i++) {
      c.fillStyle = `rgba(${70 + r() * 40 | 0},${62 + r() * 36 | 0},${44 + r() * 30 | 0},${0.1 + r() * 0.3})`;
      const s = (0.5 + r() * 1.6) * Math.max(0.8, u);
      c.fillRect(r() * pw, r() * ph, s, s);
    }
    // streaks (dried runs)
    for (let i = 0; i < 16; i++) {
      const x = (0.04 + r() * 0.92) * pw, w = (1.5 + r() * 5) * u, y = r() * ph * 0.3, h = (0.25 + r() * 0.6) * ph;
      const g = c.createLinearGradient(0, y, 0, y + h);
      g.addColorStop(0, 'rgba(100,88,64,0)');
      g.addColorStop(0.2, `rgba(100,88,64,${0.16 + r() * 0.16})`);
      g.addColorStop(1, 'rgba(100,88,64,0)');
      c.fillStyle = g;
      c.beginPath();
      c.moveTo(x, y);
      c.bezierCurveTo(x + (r() - 0.5) * 8 * u, y + h * 0.3, x + (r() - 0.5) * 10 * u, y + h * 0.7, x + (r() - 0.5) * 6 * u, y + h);
      c.lineTo(x + w, y + h);
      c.lineTo(x + w, y);
      c.fill();
    }
    // water spots (dried droplets: dark rim + bright centre)
    const spot = (x, y, rad) => {
      c.fillStyle = 'rgba(255,255,255,.28)';
      c.beginPath(); c.arc(x, y, rad, 0, 7); c.fill();
      c.strokeStyle = 'rgba(92,80,58,.55)'; c.lineWidth = Math.max(0.8, rad * 0.22);
      c.beginPath(); c.arc(x, y, rad, 0, 7); c.stroke();
      c.fillStyle = 'rgba(92,80,58,.18)';
      c.beginPath(); c.arc(x + rad * 0.2, y + rad * 0.2, rad * 0.45, 0, 7); c.fill();
    };
    for (let i = 0; i < 70; i++) spot(r() * pw, r() * ph, (1.5 + r() * 4.5) * u);
    const hs = SPOTS[2];
    for (let i = 0; i < 70; i++) {
      const a = r() * 6.283, d = Math.sqrt(r()) * hs.r * 1.5 * pw;
      spot(hs.x * pw + Math.cos(a) * d, hs.y * ph + Math.sin(a) * d * 0.9, (2 + r() * 6) * u);
    }
    // heavy grime smear
    const gs = SPOTS[3];
    for (let i = 0; i < 14; i++) {
      const x = gs.x * pw + (r() - 0.5) * gs.r * 2.4 * pw, y = gs.y * ph + (r() - 0.5) * gs.r * 1.8 * pw, rad = (14 + r() * 26) * u;
      const g = c.createRadialGradient(x, y, 0, x, y, rad);
      g.addColorStop(0, 'rgba(78,68,48,.38)'); g.addColorStop(1, 'rgba(78,68,48,0)');
      c.fillStyle = g; c.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
    // bird dropping
    const bx = SPOTS[1].x * pw, by = SPOTS[1].y * ph;
    const bu = u * 1.5;
    const blob = (x, y, rad, col) => { c.fillStyle = col; c.beginPath(); c.arc(x, y, rad, 0, 7); c.fill(); };
    for (let i = 0; i < 22; i++) {
      const a = r() * 6.283, d = (10 + r() * 28) * bu;
      blob(bx + Math.cos(a) * d, by + Math.sin(a) * d * 0.8, (0.8 + r() * 2.4) * bu, 'rgba(245,242,230,.85)');
    }
    c.fillStyle = 'rgba(244,241,228,.95)';
    c.beginPath();
    c.moveTo(bx - 14 * bu, by - 4 * bu);
    c.bezierCurveTo(bx - 10 * bu, by - 18 * bu, bx + 12 * bu, by - 20 * bu, bx + 16 * bu, by - 3 * bu);
    c.bezierCurveTo(bx + 20 * bu, by + 10 * bu, bx + 4 * bu, by + 16 * bu, bx - 6 * bu, by + 12 * bu);
    c.bezierCurveTo(bx - 18 * bu, by + 10 * bu, bx - 18 * bu, by + 2 * bu, bx - 14 * bu, by - 4 * bu);
    c.fill();
    blob(bx - 2 * bu, by, 6 * bu, 'rgba(96,84,52,.75)');
    blob(bx + 5 * bu, by + 3 * bu, 3.5 * bu, 'rgba(64,56,40,.7)');
    const drip = c.createLinearGradient(0, by, 0, by + 70 * bu);
    drip.addColorStop(0, 'rgba(240,236,220,.85)'); drip.addColorStop(1, 'rgba(240,236,220,0)');
    c.fillStyle = drip; c.fillRect(bx + 2 * bu, by + 8 * bu, 3.5 * bu, 70 * bu);
    // cobweb in the top-left corner
    const cw = SPOTS[0].r * pw * 1.9;
    const web = (col, lw) => {
      c.strokeStyle = col; c.lineWidth = lw;
      const rays = 7;
      for (let i = 0; i <= rays; i++) {
        const a = (i / rays) * Math.PI / 2;
        c.beginPath(); c.moveTo(0, 0); c.lineTo(Math.cos(a) * cw, Math.sin(a) * cw); c.stroke();
      }
      for (let k = 1; k <= 6; k++) {
        const rad = (k / 6) * cw;
        c.beginPath();
        for (let i = 0; i <= rays; i++) {
          const a = (i / rays) * Math.PI / 2;
          const sag = i === 0 || i === rays ? 0 : 0.88 + ((i * 7 + k * 3) % 5) * 0.015;
          const px = Math.cos(a) * rad * (sag || 1), py = Math.sin(a) * rad * (sag || 1);
          if (i === 0) c.moveTo(px, py);
          else {
            const pa = ((i - 0.5) / rays) * Math.PI / 2;
            c.quadraticCurveTo(Math.cos(pa) * rad * 0.8, Math.sin(pa) * rad * 0.8, px, py);
          }
        }
        c.stroke();
      }
    };
    web('rgba(255,255,255,.7)', Math.max(1.6, 2.2 * u));
    web('rgba(70,64,56,.5)', Math.max(0.7, 0.8 * u));
    // tiny dust balls caught in the web
    for (let i = 0; i < 5; i++) blob(r() * cw * 0.6, r() * cw * 0.6, (1 + r() * 1.5) * u, 'rgba(70,64,56,.5)');
  }

  function buildFoam() {
    const { pw, ph } = L;
    const u = pw / 600;
    foamSprite = mk(64, 64);
    const c = foamSprite.getContext('2d');
    const g = c.createRadialGradient(26, 24, 2, 32, 32, 30);
    g.addColorStop(0, 'rgba(255,255,255,.98)');
    g.addColorStop(0.7, 'rgba(244,250,255,.92)');
    g.addColorStop(1, 'rgba(190,220,240,.85)');
    c.fillStyle = g; c.beginPath(); c.arc(32, 32, 30, 0, 7); c.fill();
    c.strokeStyle = 'rgba(120,170,205,.55)'; c.lineWidth = 2;
    c.beginPath(); c.arc(32, 32, 29, 0, 7); c.stroke();
    c.fillStyle = 'rgba(255,255,255,1)';
    c.beginPath(); c.ellipse(22, 20, 7, 4, -0.7, 0, 7); c.fill();
    const r = rng(99);
    foam = [];
    const count = Math.round(520 * (pw * ph) / (600 * 450));
    for (let i = 0; i < count; i++) {
      const x = r() * pw, y = r() * ph;
      foam.push({ x, y, s: (7 + r() * r() * 34) * u, t: clamp((x / pw) * 0.55 + (y / ph) * 0.15 + r() * 0.3) });
    }
    foam.sort((a, b) => a.s - b.s);
  }

  function build() {
    layout();
    buildView();
    buildDirt();
    buildFoam();
    work = mk(L.pw * dpr, L.ph * dpr);
    wctx = work.getContext('2d');
  }

  /* ------------------------------------------------------------ squeegee timeline */
  const WIPE_A = 0.585, WIPE_B = 0.78, TURN = 0.14;
  function wipeState(p) {
    // returns cleared fraction per band, blade pose
    const q = seg(p, WIPE_A, WIPE_B) * 3;
    const cleared = [0, 0, 0];
    const k = Math.min(2, Math.floor(q));
    const sLoc = q - k;
    for (let i = 0; i < 3; i++) cleared[i] = i < k ? 1 : i === k ? 1 : 0;
    const hoz = k < 2 ? 1 - TURN : 1;
    const h = sIO(clamp(sLoc / hoz));
    cleared[k] = p >= WIPE_B ? 1 : h;
    for (let i = k + 1; i < 3; i++) cleared[i] = 0;
    if (p <= WIPE_A) cleared[0] = 0;
    // blade pose
    const dirOf = (i) => (i % 2 === 0 ? 1 : -1);
    let dir = dirOf(k), bandF = k, h2 = h;
    if (k < 2 && sLoc > hoz) {
      const tt = sIO((sLoc - hoz) / TURN);
      bandF = k + tt;
      dir = lerp(dirOf(k), dirOf(k + 1), tt);
      h2 = 1;
    }
    return { cleared, h: h2, dir, bandF, k, active: p > WIPE_A - 0.03 && p < WIPE_B + 0.025, q };
  }

  /* ------------------------------------------------------------ drawing */
  function draw() {
    raf = 0;
    if (!L) return;
    lastDrawn = P;
    const { x0, y0, x1, y1, pw, ph, t } = L;
    const u = pw / 600;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);

    // wall
    const wg = ctx.createLinearGradient(0, 0, W, H);
    wg.addColorStop(0, '#e6edf4'); wg.addColorStop(1, '#f5f8fb');
    ctx.fillStyle = wg; ctx.fillRect(0, 0, W, H);

    const ws = wipeState(P);
    const bandH = ph / 3;
    const dirtA = lerp(0.0, 1, eOut(seg(P, 0, 0.2)));
    const foamT = seg(P, 0.5, 0.585);

    const drawInspect = () => {
    // inspection circles + tags
    const ins = seg(P, 0.4, 0.5);
    const insFade = 1 - seg(P, 0.52, 0.57);
    if (ins > 0 && insFade > 0) {
      const fs = L.fs;
      ctx.font = `700 ${fs}px Manrope, system-ui, sans-serif`;
      ctx.textBaseline = 'middle';
      SPOTS.forEach((sp, i) => {
        const a = clamp((ins - i * 0.15) / 0.4);
        if (a <= 0) return;
        const cx = x0 + sp.x * pw, cy = y0 + sp.y * ph, rr = sp.r * pw * (0.85 + 0.15 * eOut(a));
        ctx.globalAlpha = insFade;
        ctx.strokeStyle = '#ff5d73'; ctx.lineWidth = 2 * Math.max(0.8, u);
        ctx.setLineDash([rr * 0.9, rr * 6]);
        ctx.lineDashOffset = -(1 - eOut(a)) * rr * 6;
        ctx.setLineDash([rr * 6.3 * eOut(a), rr * 6.3]);
        ctx.lineDashOffset = 0;
        ctx.beginPath(); ctx.ellipse(cx, cy, rr, rr * 0.9, -0.3, 0, Math.PI * 2); ctx.stroke();
        ctx.setLineDash([]);
        const ta = clamp((a - 0.45) / 0.55);
        if (ta > 0) {
          const tw = ctx.measureText(sp.label).width + fs * 1.5;
          const th = fs * 1.9;
          let tx = clamp(x0 + sp.tx * pw, x0 + 4, x1 - tw - 4);
          const ty = clamp(y0 + sp.ty * ph, y0 + th / 2 + 4, y1 - th / 2 - 4);
          ctx.globalAlpha = insFade * ta;
          ctx.strokeStyle = 'rgba(255,93,115,.8)'; ctx.lineWidth = 1.2;
          const ax = tx + tw / 2, ay = ty;
          const ang = Math.atan2(cy - ay, cx - ax);
          ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(cx - Math.cos(ang) * rr, cy - Math.sin(ang) * rr); ctx.stroke();
          ctx.fillStyle = 'rgba(255,255,255,.94)';
          ctx.beginPath(); ctx.roundRect(tx, ty - th / 2, tw, th, th / 2); ctx.fill();
          ctx.strokeStyle = 'rgba(255,93,115,.85)'; ctx.stroke();
          ctx.fillStyle = '#ff5d73'; ctx.beginPath(); ctx.arc(tx + fs * 0.7, ty, fs * 0.25, 0, 7); ctx.fill();
          ctx.fillStyle = '#0B1B2B'; ctx.textAlign = 'left';
          ctx.fillText(sp.label, tx + fs * 1.1, ty + 0.5);
        }
        ctx.globalAlpha = 1;
      });
    }

    };

    /* ---- glass contents */
    ctx.save();
    ctx.beginPath(); ctx.rect(x0, y0, pw, ph); ctx.clip();
    ctx.drawImage(view, x0, y0, pw, ph);
    // glass tint + static reflection
    ctx.fillStyle = 'rgba(190,230,255,.06)'; ctx.fillRect(x0, y0, pw, ph);
    const rf = ctx.createLinearGradient(x0, y0, x0 + pw * 0.6, y0 + ph);
    rf.addColorStop(0, 'rgba(255,255,255,.16)'); rf.addColorStop(0.35, 'rgba(255,255,255,0)'); rf.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = rf; ctx.fillRect(x0, y0, pw, ph);

    // dirt + foam in the work canvas, then mask
    const needWork = dirtA > 0.001 && !(P >= WIPE_B && ws.cleared.every((c) => c >= 1));
    if (needWork) {
      wctx.setTransform(1, 0, 0, 1, 0, 0);
      wctx.clearRect(0, 0, work.width, work.height);
      wctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      wctx.globalAlpha = dirtA;
      wctx.drawImage(dirt, 0, 0, pw, ph);
      wctx.globalAlpha = 1;
      if (foamT > 0) {
        wctx.fillStyle = `rgba(247,251,255,${0.42 * eOut(foamT)})`;
        wctx.fillRect(0, 0, pw, ph);
        for (let i = 0; i < foam.length; i++) {
          const b = foam[i];
          const a = clamp((foamT - b.t * 0.7) / 0.3);
          if (a <= 0) continue;
          const s = b.s * eOut(a);
          wctx.globalAlpha = Math.min(1, a * 1.6) * 0.95;
          wctx.drawImage(foamSprite, b.x - s, b.y - s, s * 2, s * 2);
        }
        wctx.globalAlpha = 1;
      }
      // drips run down into the next band (clear dirt)
      wctx.globalCompositeOperation = 'destination-out';
      wctx.fillStyle = '#000';
      for (let k = 0; k < 3; k++) {
        const tEnd = WIPE_A + (WIPE_B - WIPE_A) * ((k + 1) / 3);
        const gr = eOut(seg(P, tEnd - 0.012, tEnd + 0.05));
        if (gr <= 0) continue;
        for (let d = 0; d < 6; d++) {
          const dx = pw * (0.08 + ((d * 0.37 + k * 0.21) % 0.86));
          const len = bandH * (0.16 + ((d * 53 + k * 17) % 11) / 55) * gr;
          wctx.fillRect(dx - 1.1 * u, (k + 1) * bandH - 1, 2.2 * u, len);
        }
      }
      // wipe bands
      const feather = 6 * u;
      for (let k = 0; k < 3; k++) {
        const f = ws.cleared[k];
        if (f <= 0) continue;
        const yy = k * bandH - 1, hh = bandH + 2;
        const reach = lerp(-0.04, 1.04, f) * pw;
        wctx.save();
        wctx.beginPath(); wctx.rect(0, yy, pw, hh); wctx.clip();
        if (f >= 1) wctx.fillRect(0, yy, pw, hh);
        else if (k % 2 === 0) wctx.fillRect(-2, yy, reach + 2, hh);
        else wctx.fillRect(pw - reach, yy, reach + 2, hh);
        void feather;
        wctx.restore();
      }
      wctx.globalCompositeOperation = 'source-over';
      ctx.drawImage(work, x0, y0, pw, ph);
    }

    // wet sheen on cleaned areas (dries out after the last stroke)
    const wet = 1 - eOut(seg(P, WIPE_B, 0.9));
    if (P > WIPE_A && wet > 0.001) {
      for (let k = 0; k < 3; k++) {
        const f = ws.cleared[k];
        if (f <= 0) continue;
        const yy = y0 + k * bandH, reach = lerp(-0.04, 1.04, f) * pw;
        const rx = k % 2 === 0 ? x0 : x1 - Math.min(pw, reach);
        ctx.fillStyle = `rgba(255,255,255,${0.12 * wet})`;
        ctx.fillRect(rx, yy, Math.min(pw, reach), bandH);
        // wet edge along bottom + rubber ridge
        const my = f >= 1 ? 1 : 1;
        ctx.fillStyle = `rgba(255,255,255,${0.7 * wet * my})`;
        ctx.fillRect(rx, yy + bandH - 1.2 * u, Math.min(pw, reach), 1.6 * u);
        ctx.fillStyle = `rgba(110,170,210,${0.35 * wet})`;
        ctx.fillRect(rx, yy + bandH + 0.4 * u, Math.min(pw, reach), 0.9 * u);
      }
      // drip beads
      for (let k = 0; k < 3; k++) {
        const tEnd = WIPE_A + (WIPE_B - WIPE_A) * ((k + 1) / 3);
        const gr = eOut(seg(P, tEnd - 0.012, tEnd + 0.05));
        if (gr <= 0) continue;
        const next = ws.cleared[k + 1] ?? 0;
        for (let d = 0; d < 6; d++) {
          const dx = pw * (0.08 + ((d * 0.37 + k * 0.21) % 0.86));
          const len = bandH * (0.16 + ((d * 53 + k * 17) % 11) / 55) * gr;
          if (k < 2) {
            // bead hidden once the next stroke passes over it
            const reach = lerp(-0.04, 1.04, next) * pw;
            const passed = (k + 1) % 2 === 0 ? dx < reach : dx > pw - reach;
            if (passed) continue;
          }
          const a = k < 2 ? 1 : wet;
          ctx.fillStyle = `rgba(255,255,255,${0.9 * a})`;
          ctx.beginPath(); ctx.arc(x0 + dx, y0 + (k + 1) * bandH + len, 2.1 * u + 0.5, 0, 7); ctx.fill();
          ctx.strokeStyle = `rgba(90,150,200,${0.5 * a})`; ctx.lineWidth = 0.8;
          ctx.stroke();
        }
      }
    }

    // scan line (stage 2)
    const sc = seg(P, 0.25, 0.4);
    if (sc > 0 && sc < 1) {
      const sy = y0 + eIO(sc) * ph;
      const fade = Math.min(1, sc * 8, (1 - sc) * 8);
      const g = ctx.createLinearGradient(0, sy - ph * 0.22, 0, sy);
      g.addColorStop(0, 'rgba(46,196,214,0)'); g.addColorStop(1, `rgba(46,196,214,${0.32 * fade})`);
      ctx.fillStyle = g; ctx.fillRect(x0, sy - ph * 0.22, pw, ph * 0.22);
      ctx.fillStyle = `rgba(220,255,255,${0.95 * fade})`;
      ctx.shadowColor = 'rgba(46,196,214,1)'; ctx.shadowBlur = 14 * u + 4;
      ctx.fillRect(x0, sy - 1, pw, 2);
      ctx.shadowBlur = 0;
    }
    // glints + sparkles (stage 4)
    const gl = seg(P, 0.8, 0.96);
    if (gl > 0 && gl < 1) {
      const slant = ph * 0.55;
      [{ w: 0.13, o: 0, a: 0.55 }, { w: 0.04, o: 0.14, a: 0.7 }].forEach((b) => {
        const gx = x0 + lerp(-0.45, 1.5, eIO(clamp(gl - b.o * 0.5 + 0.0))) * pw;
        const w = b.w * pw;
        const g = ctx.createLinearGradient(gx, 0, gx + w, 0);
        g.addColorStop(0, 'rgba(255,255,255,0)');
        g.addColorStop(0.5, `rgba(255,255,255,${b.a})`);
        g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(gx + slant, y0); ctx.lineTo(gx + slant + w, y0);
        ctx.lineTo(gx + w, y1); ctx.lineTo(gx, y1); ctx.closePath(); ctx.fill();
      });
    }
    ctx.restore();

    // sparkles
    if (P > 0.84) {
      const pts = [[0.2, 0.22, 0.85], [0.62, 0.18, 0.88], [0.84, 0.5, 0.91], [0.38, 0.62, 0.94], [0.7, 0.82, 0.96], [0.12, 0.74, 0.98]];
      pts.forEach(([sx, sy, ts], i) => {
        const a = seg(P, ts - 0.02, ts + 0.1);
        if (a <= 0) return;
        const k = Math.sin(Math.PI * a);
        const size = (13 + (i % 3) * 6) * Math.max(0.85, u) * k;
        drawStar(x0 + sx * pw, y0 + sy * ph, size, a * 1.2);
      });
    }

    /* ---- frame */
    drawFrame();
    drawInspect();

    /* ---- dimension lines (stage 2) */
    const dm = seg(P, 0.33, 0.45);
    const dmOut = 1 - seg(P, 0.52, 0.58);
    if (dm > 0 && dmOut > 0) drawDims(dm, dmOut);

    /* ---- squeegee */
    if (ws.active) drawSqueegee(ws);

    // stamp + caption
    updateStamp();
    updateCaption();
  }

  function drawStar(x, y, s, a) {
    ctx.save();
    ctx.translate(x, y);
    ctx.globalAlpha = clamp(a);
    ctx.fillStyle = '#fff';
    ctx.shadowColor = 'rgba(108,140,255,.9)'; ctx.shadowBlur = s * 0.8;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const ang = (i * Math.PI) / 4 - Math.PI / 2;
      const rr = i % 2 === 0 ? s : s * 0.16;
      ctx.lineTo(Math.cos(ang) * rr, Math.sin(ang) * rr);
    }
    ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  function drawFrame() {
    const { x0, y0, x1, y1, pw, ph, t, sill } = L;
    const fx = x0 - t, fy = y0 - t, fw = pw + 2 * t, fh = ph + 2 * t;
    // soft shadow
    ctx.save();
    ctx.shadowColor = 'rgba(11,27,43,.22)'; ctx.shadowBlur = t * 1.6; ctx.shadowOffsetY = t * 0.5;
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.rect(fx, fy, fw, fh); ctx.rect(x0, y0, pw, ph); ctx.fill('evenodd');
    ctx.restore();
    // frame ring (even-odd hole over the pane)
    const fg = ctx.createLinearGradient(fx, fy, fx + fw, fy + fh);
    fg.addColorStop(0, '#ffffff'); fg.addColorStop(1, '#d9e2ea');
    ctx.fillStyle = fg;
    ctx.beginPath(); ctx.rect(fx, fy, fw, fh); ctx.rect(x0, y0, pw, ph); ctx.fill('evenodd');
    // bevel lines
    ctx.strokeStyle = 'rgba(11,27,43,.16)'; ctx.lineWidth = 1;
    ctx.strokeRect(fx + 0.5, fy + 0.5, fw - 1, fh - 1);
    ctx.strokeRect(x0 - 0.5, y0 - 0.5, pw + 1, ph + 1);
    ctx.strokeStyle = 'rgba(255,255,255,.9)';
    ctx.strokeRect(fx + t * 0.4, fy + t * 0.4, fw - t * 0.8, fh - t * 0.8);
    // mullions
    const mw = t * 0.7;
    [1 / 3, 2 / 3].forEach((f) => {
      const mx = x0 + pw * f - mw / 2;
      const g = ctx.createLinearGradient(mx, 0, mx + mw, 0);
      g.addColorStop(0, '#fbfdff'); g.addColorStop(0.5, '#ffffff'); g.addColorStop(1, '#d3dde6');
      ctx.fillStyle = g; ctx.fillRect(mx, y0, mw, ph);
      ctx.strokeStyle = 'rgba(11,27,43,.14)'; ctx.lineWidth = 1;
      ctx.strokeRect(mx + 0.5, y0, mw - 1, ph);
    });
    // sill
    const sx = fx - t * 0.8, sw = fw + t * 1.6, sy = fy + fh;
    const sg = ctx.createLinearGradient(0, sy, 0, sy + sill);
    sg.addColorStop(0, '#ffffff'); sg.addColorStop(1, '#cdd8e2');
    ctx.save();
    ctx.shadowColor = 'rgba(11,27,43,.22)'; ctx.shadowBlur = sill; ctx.shadowOffsetY = sill * 0.5;
    ctx.fillStyle = sg;
    ctx.beginPath(); ctx.roundRect(sx, sy - 1, sw, sill, sill * 0.3); ctx.fill();
    ctx.restore();
    ctx.strokeStyle = 'rgba(11,27,43,.14)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.roundRect(sx + 0.5, sy - 0.5, sw - 1, sill, sill * 0.3); ctx.stroke();
  }

  function arrow(ax, ay, bx, by, s) {
    const ang = Math.atan2(by - ay, bx - ax);
    ctx.beginPath();
    ctx.moveTo(bx, by);
    ctx.lineTo(bx - Math.cos(ang - 0.4) * s, by - Math.sin(ang - 0.4) * s);
    ctx.lineTo(bx - Math.cos(ang + 0.4) * s, by - Math.sin(ang + 0.4) * s);
    ctx.closePath(); ctx.fill();
  }

  function drawDims(p, out) {
    const { x0, y0, x1, y1, pw, ph, t, sill, fs } = L;
    const col = '#2a7fff';
    const a = eOut(p);
    ctx.save();
    ctx.globalAlpha = out;
    ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = 1.5;
    ctx.font = `700 ${fs * 1.05}px Manrope, system-ui, sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const as = fs * 0.7;
    // width (below the sill)
    const wy = y1 + t + sill + (H - (y1 + t + sill)) * 0.45;
    const wx0 = x0 - t, wx1 = x1 + t;
    const wm = (wx0 + wx1) / 2;
    const wr = (wx1 - wx0) / 2 * a;
    ctx.beginPath(); ctx.moveTo(wm - wr, wy); ctx.lineTo(wm + wr, wy); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(wx0, wy - 6); ctx.lineTo(wx0, wy + 6); ctx.moveTo(wx1, wy - 6); ctx.lineTo(wx1, wy + 6);
    ctx.globalAlpha = out * a; ctx.stroke();
    if (a > 0.3) { arrow(wm, wy, wx0, wy, as); arrow(wm, wy, wx1, wy, as); }
    // label with backing pill
    const lab = (txt, cx, cy, rot) => {
      ctx.save(); ctx.translate(cx, cy); ctx.rotate(rot);
      const tw = ctx.measureText(txt).width + fs * 1.1, th = fs * 1.7;
      ctx.globalAlpha = out * clamp((a - 0.5) * 2);
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.roundRect(-tw / 2, -th / 2, tw, th, th / 2); ctx.fill();
      ctx.strokeStyle = col; ctx.lineWidth = 1.2; ctx.stroke();
      ctx.fillStyle = col; ctx.fillText(txt, 0, 0.5);
      ctx.restore();
    };
    lab('1.8 m', wm, wy, 0);
    // height (right of frame)
    ctx.globalAlpha = out; ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = 1.5;
    const hx = x1 + t + Math.min(W * 0.06, 34) ;
    const hy0 = y0 - t, hy1 = y1 + t;
    const hm = (hy0 + hy1) / 2, hr = (hy1 - hy0) / 2 * a;
    ctx.beginPath(); ctx.moveTo(hx, hm - hr); ctx.lineTo(hx, hm + hr); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(hx - 6, hy0); ctx.lineTo(hx + 6, hy0); ctx.moveTo(hx - 6, hy1); ctx.lineTo(hx + 6, hy1); ctx.stroke();
    if (a > 0.3) { arrow(hx, hm, hx, hy0, as); arrow(hx, hm, hx, hy1, as); }
    lab('1.2 m', hx, hm, -Math.PI / 2);
    ctx.restore();
  }

  function drawSqueegee(ws) {
    const { x0, y0, pw, ph } = L;
    const u = pw / 600;
    const bandH = ph / 3;
    const enter = seg(P, WIPE_A - 0.03, WIPE_A);
    const exit = seg(P, WIPE_B, WIPE_B + 0.025);
    const alpha = eOut(enter) * (1 - eIO(exit));
    if (alpha <= 0) return;
    const bandCenter = (ws.bandF + 0.5) * bandH;
    // x along path (dir>0 left->right; blend x on turn using stroke direction)
    const kk = Math.min(2, ws.k);
    const sdir = kk % 2 === 0 ? 1 : -1;
    const hx = sdir > 0 ? lerp(-0.04, 1.04, ws.h) : lerp(1.04, -0.04, ws.h);
    let bx = x0 + hx * pw;
    let by = y0 + bandCenter;
    if (P < WIPE_A) { bx -= (1 - eOut(enter)) * pw * 0.12; by -= (1 - eOut(enter)) * bandH * 0.4; }
    if (P > WIPE_B) { bx += (eIO(exit)) * pw * 0.08; by += eIO(exit) * bandH * 0.4; }
    const dir = ws.dir;
    const bl = bandH * 0.96;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(bx, by);
    // soft shadow on glass
    ctx.shadowColor = 'rgba(11,27,43,.28)'; ctx.shadowBlur = 8 * u + 3; ctx.shadowOffsetX = -dir * 3; ctx.shadowOffsetY = 4;
    const back = -dir; // trailing side
    // handle (tilted away from viewer, drawn toward trailing side)
    ctx.save();
    ctx.rotate(-0.32 * back);
    const hl = bl * 0.95, hw = Math.max(9, 15 * u);
    const hg = ctx.createLinearGradient(0, -hw, 0, hw);
    hg.addColorStop(0, '#6C8CFF'); hg.addColorStop(1, '#2EC4D6');
    ctx.fillStyle = hg;
    ctx.beginPath();
    const hx0 = back * 8 * u, hx1 = back * (8 * u + hl);
    ctx.roundRect(Math.min(hx0, hx1), -hw * 0.5 - bl * 0.06, Math.abs(hx1 - hx0), hw, hw * 0.5);
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.fillStyle = 'rgba(255,255,255,.35)';
    ctx.beginPath(); ctx.roundRect(Math.min(hx0, hx1) + 6 * u, -hw * 0.5 - bl * 0.06 + 2, Math.abs(hx1 - hx0) - 12 * u, hw * 0.28, 3); ctx.fill();
    ctx.restore();
    // channel (metal rail) + blade
    const cw = Math.max(6, 9 * u);
    ctx.shadowColor = 'rgba(11,27,43,.28)'; ctx.shadowBlur = 8 * u + 3;
    const cg = ctx.createLinearGradient(back * 0, -bl / 2, back * cw, -bl / 2);
    cg.addColorStop(0, '#8fa1b3'); cg.addColorStop(0.5, '#eef3f8'); cg.addColorStop(1, '#697a8b');
    ctx.fillStyle = cg;
    ctx.beginPath(); ctx.roundRect(Math.min(0, back * cw), -bl / 2 - 3, cw, bl + 6, cw * 0.4); ctx.fill();
    ctx.shadowColor = 'transparent';
    // rubber blade (on the leading side)
    const rw = Math.max(2.4, 3.4 * u);
    ctx.fillStyle = '#0B1B2B';
    ctx.fillRect(dir > 0 ? 0 : -rw, -bl / 2, rw, bl);
    // water ridge ahead of blade
    const rg = ctx.createLinearGradient(0, 0, dir * 8 * u, 0);
    rg.addColorStop(0, 'rgba(255,255,255,.85)'); rg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = rg;
    ctx.fillRect(dir > 0 ? rw : -rw - 8 * u, -bl / 2, 8 * u, bl);
    ctx.restore();
  }

  /* ------------------------------------------------------------ DOM sync */
  function updateStamp() {
    if (!stamp) return;
    const s = seg(P, 0.86, 0.95);
    if (s <= 0) { stamp.style.opacity = '0'; stamp.style.transform = 'rotate(-22deg) scale(2.2)'; return; }
    const sc = lerp(2.2, 1, eBack(s));
    const rot = lerp(-24, -9, eBack(s));
    stamp.style.opacity = String(Math.min(1, s * 5));
    stamp.style.transform = `rotate(${rot}deg) scale(${sc})`;
  }

  let capIdx = -1, capTimer = 0;
  function updateCaption() {
    if (!caption) return;
    const idx = stageOf(P);
    if (idx === capIdx) return;
    const first = capIdx < 0;
    capIdx = idx;
    clearTimeout(capTimer);
    if (first || reduced) { caption.textContent = LABELS[idx]; caption.dataset.stage = idx; return; }
    caption.classList.add('is-out');
    capTimer = setTimeout(() => {
      caption.textContent = LABELS[capIdx];
      caption.dataset.stage = capIdx;
      caption.classList.remove('is-out');
    }, 170);
  }

  /* ------------------------------------------------------------ loop */
  function schedule() {
    if (raf || !visible || P === lastDrawn) return;
    raf = requestAnimationFrame(draw);
  }

  function resize() {
    const r = canvas.getBoundingClientRect();
    const w = Math.round(r.width), h = Math.round(r.height);
    if (!w || !h) return;
    const d = Math.min(window.devicePixelRatio || 1, 2);
    if (w === W && h === H && d === dpr) return;
    W = w; H = h; dpr = d;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    build();
    lastDrawn = -1;
    if (document.fonts?.ready) document.fonts.ready.then(() => { lastDrawn = -1; schedule(); });
    schedule();
  }

  new ResizeObserver(resize).observe(canvas);
  resize();

  if (!reduced) {
    window.addEventListener('pp:process', (e) => {
      P = clamp(e.detail.progress);
      schedule();
    });
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(([en]) => { visible = en.isIntersecting; if (visible) schedule(); }, { rootMargin: '200px' }).observe(root);
    }
  }
  schedule();
}
