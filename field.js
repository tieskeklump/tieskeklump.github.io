// Flowveld achter de hero: honderden lijntjes volgen een wiskundig vectorveld; een paar zijn "pakketjes".
// Elk lijntje heeft steeds zijn volle lengte: het vervaagt in beeld en vervaagt weer uit. Geen libraries.
(() => {
  const cv = document.getElementById("field");
  if (!cv) return;
  const ctx = cv.getContext("2d");
  const root = document.documentElement;
  // Maximale resolutie van de canvas: op een scherm met schaal 2 kost volle resolutie 4× zoveel pixels,
  // en dat gaat ten koste van de cursoranimatie. Dunne, halfdoorzichtige lijntjes hebben er weinig last van.
  const DPR_MAX = 1;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  // Staartlengte in pixels (niet in frames: dan zou hij op een 60Hz-scherm langer zijn dan op 144Hz).
  const TAIL = 16, TAIL_PK = 26, STEPS = 12, FADE = 90; // FADE: frames (bij 60 fps) om in/uit te vervagen
  const smooth = (v) => v * v * (3 - 2 * v); // zacht beginnen en zacht eindigen
  const m = { x: -1e4, y: -1e4 }; // muis in canvas-px; buiten beeld = ver weg
  // Het veld volgt een afgevlakte muispositie (sm); w is hoe sterk de muis meedoet (0..1).
  const sm = { x: 0, y: 0, w: 0 };
  const PULL = 150, SWIRL = 2.4; // straal en kracht van de kolk rond de muis
  // Zonder muisbeweging loopt het veld na IDLE ms in SLOW ms uit tot stilstand; bewegen wekt het in WAKE ms.
  const IDLE = 20000, SLOW = 4000, WAKE = 900;
  // Rond de tekst van de hero: tot CLEAR px onzichtbaar (ruimer dan de langste staart), daarna in SOFT px zacht op.
  const CLEAR = 30, SOFT = 130;
  let lines = []; // tekstregels van de hero, in canvas-px
  let W = 0, H = 0, ps = [], t = performance.now() / 1000;
  let pace = 1, active = 0; // pace: 1 = volle snelheid, 0 = stil; active: tijd van de laatste activiteit

  function layout() {
    const r = cv.getBoundingClientRect();
    const dpr = Math.min(devicePixelRatio || 1, DPR_MAX);
    W = r.width; H = r.height;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const range = document.createRange();
    lines = [...cv.parentElement.querySelectorAll("h1, .lead")].flatMap((el) => {
      range.selectNodeContents(el);
      return [...range.getClientRects()].map((q) => ({ l: q.left - r.left, r: q.right - r.left, t: q.top - r.top, b: q.bottom - r.top }));
    });
  }

  // Hoe zichtbaar een lijntje op deze plek mag zijn: 0 bij de tekst, vloeiend naar 1 verderop.
  function room(x, y) {
    let d = CLEAR + SOFT;
    for (const q of lines) d = Math.min(d, Math.hypot(Math.max(q.l - x, 0, x - q.r), Math.max(q.t - y, 0, y - q.b)));
    return smooth(Math.max(0, d - CLEAR) / SOFT);
  }

  // Het veld verandert zichtbaar: de stromen schuiven en draaien, de wervels worden langzaam
  // groter en kleiner, en de hoofdrichting kantelt af en toe.
  const angle = (x, y) => {
    const s = 0.0045 * (1 + 0.25 * Math.sin(t * 0.05));
    const a = 1.6 + 0.6 * Math.sin(t * 0.11), b = 1.6 + 0.6 * Math.cos(t * 0.083);
    return Math.sin(x * s + t * 0.35) * a + Math.cos(y * s * 1.4 - t * 0.27) * b
      + Math.sin((x - y) * s * 0.5 + t * 0.2) * 1.2 + 0.8 * Math.sin(t * 0.06);
  };

  // Eén stap langs het veld. Rond de muis wijken de lijntjes uit in een kolk. De kracht loopt
  // vloeiend op vanaf de rand (geen harde grens) en de snelheid mag hooguit 1,6× worden.
  function step(p, k) {
    const a = angle(p.x, p.y);
    let vx = Math.cos(a), vy = Math.sin(a);
    if (sm.w > 0.01) {
      const dx = p.x - sm.x, dy = p.y - sm.y, d = Math.hypot(dx, dy);
      if (d < PULL && d > 1) {
        const u = 1 - d / PULL;
        const f = u * u * (3 - 2 * u) * SWIRL * sm.w;
        vx += (-dy / d) * f; vy += (dx / d) * f;
        const l = Math.hypot(vx, vy) || 1, cap = Math.min(l, 1.6) / l;
        vx *= cap; vy *= cap;
      }
    }
    const sp = (p.pk ? 1.8 : 1.1) * k;
    p.x += vx * sp; p.y += vy * sp;
    const [lx, ly] = p.h[p.h.length - 1] || [p.x, p.y];
    p.h.push([p.x, p.y]);
    p.len += Math.hypot(p.x - lx, p.y - ly);
    const max = p.pk ? TAIL_PK : TAIL;
    while (p.h.length > 2 && p.len - Math.hypot(p.h[1][0] - p.h[0][0], p.h[1][1] - p.h[0][1]) >= max) {
      p.len -= Math.hypot(p.h[1][0] - p.h[0][0], p.h[1][1] - p.h[0][1]);
      p.h.shift();
    }
  }

  // Nieuw lijntje: de staart wordt vooraf uitgerekend, zodat het meteen op volle lengte staat.
  function spawn(p) {
    Object.assign(p, {
      x: Math.random() * W, y: Math.random() * H, life: 200 + Math.random() * 280,
      pk: Math.random() < 0.05, age: 0, out: 1, dying: false, h: [], len: 0,
    });
    const max = p.pk ? TAIL_PK : TAIL;
    for (let i = 0; i < 100 && p.len < max; i++) step(p, 1);
    return p;
  }

  function frame(k) {
    // Muis rustig volgen, en zijn invloed laten op- en afbouwen bij binnenkomen en weggaan.
    const inside = m.x > -1e3;
    if (inside && sm.w < 0.01) { sm.x = m.x; sm.y = m.y; }
    const f = 1 - Math.pow(0.86, k);
    if (inside) { sm.x += (m.x - sm.x) * f; sm.y += (m.y - sm.y) * f; }
    sm.w += ((inside ? 1 : 0) - sm.w) * (1 - Math.pow(0.95, k));
    ctx.clearRect(0, 0, W, H);
    const thin = Array.from({ length: STEPS }, () => new Path2D());
    const bold = Array.from({ length: STEPS }, () => new Path2D());
    for (const p of ps) {
      step(p, k);
      p.age += k;
      if (!p.dying && ((p.life -= k) < 0 || p.x < -10 || p.y < -10 || p.x > W + 10 || p.y > H + 10)) p.dying = true;
      if (p.dying && (p.out -= k / FADE) <= 0) { spawn(p); continue; }
      const fade = smooth(Math.min(1, p.age / FADE)) * smooth(Math.max(0, p.out)) * room(p.x, p.y);
      const level = Math.round(fade * STEPS);
      if (!level) continue; // nog (of weer) onzichtbaar
      const path = (p.pk ? bold : thin)[level - 1];
      path.moveTo(p.h[0][0], p.h[0][1]);
      for (let i = 1; i < p.h.length; i++) path.lineTo(p.h[i][0], p.h[i][1]);
    }
    // Per helderheidsstap één keer tekenen, zodat het snel blijft.
    ctx.lineCap = "round";
    for (let i = 0; i < STEPS; i++) {
      const f = (i + 1) / STEPS;
      ctx.lineWidth = 1; ctx.strokeStyle = `rgba(61,134,191,${0.3 * f})`; ctx.stroke(thin[i]);
      ctx.lineWidth = 2.2; ctx.strokeStyle = `rgba(31,95,139,${0.8 * f})`; ctx.stroke(bold[i]);
    }
  }

  function init() { ps = Array.from({ length: Math.min(900, Math.round((W * H) / 1400)) }, () => spawn({})); }

  let visible = true, raf = 0, last = 0, lastW = 0;
  function loop(now) {
    raf = 0;
    // Tijdens de intro is het veld onzichtbaar: dan rust het, zodat de cursors alle ruimte krijgen.
    if (!visible || document.hidden || root.dataset.intro) return;
    const k = Math.min((now - last) / 16.67, 3);
    last = now;
    const ms = k * 16.67, idle = now - active > IDLE;
    pace = idle ? Math.max(0, pace - ms / SLOW) : Math.min(1, pace + ms / WAKE);
    if (!pace) return; // staat stil: het laatste beeld blijft staan tot wake()
    const v = smooth(pace);
    t += (ms / 1000) * v; // eigen klok, zodat het veld na een pauze niet verspringt
    frame(k * v);
    raf = requestAnimationFrame(loop);
  }
  function start() {
    if (raf || reduce || root.dataset.intro) return;
    last = performance.now();
    raf = requestAnimationFrame(loop);
  }
  function wake() { active = performance.now(); start(); }

  function refresh() {
    layout();
    if (W !== lastW) { lastW = W; init(); }
    if (reduce) { for (const p of ps) p.age = FADE; frame(0); } // stilstaand beeld
    wake(); // een nieuwe maat wist het canvas: opnieuw tekenen
  }
  refresh();
  new ResizeObserver(refresh).observe(cv);
  document.fonts.ready.then(refresh); // met het echte lettertype zijn de tekstregels anders van breedte
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; wake(); }).observe(cv);
  document.addEventListener("visibilitychange", wake);
  document.addEventListener("swarm:done", wake);
  addEventListener("pointermove", (e) => {
    const r = cv.getBoundingClientRect();
    m.x = e.clientX - r.left; m.y = e.clientY - r.top;
    wake();
  }, { passive: true });
  document.addEventListener("pointerleave", () => { m.x = m.y = -1e4; });
  wake();
})();
