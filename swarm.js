// Zwerm-intro: een groep cursors bouwt de zichtbare pagina op. Ze typen teksten
// en tekenen knoppen. Daarna typen ze per blok alleen de koppen zodra het in beeld scrolt;
// de rest van het blok vervaagt dan meteen in beeld. Contact blijft altijd zichtbaar.
// Geen libraries. Aan/uit-logica staat in de <head> van index.html.
(() => {
  const root = document.documentElement;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  const BOX = ".btn, nav a.pill, .flows button, .flow-text, .lab-git, .lab-node";
  const TEXT = ".brand, nav a:not(.pill), h1, h2, h3, p, .mail, footer .wrap > span";
  const COLORS = ["#1F5F8B", "#16181D", "#3D86BF", "#174A6E", "#5B6676"];
  const HEAD = "h2, h3";
  const ALWAYS = "#contact"; // nooit verbergen: het mailadres moet er altijd staan
  // Tempo: factor op alle tijden van de cursors (lager = sneller).
  const SPEED_INTRO = 0.65, SPEED_BLOCK = 0.5;
  let running = false;
  let agentNo = 0;
  let dropBlocks = () => {}; // toont blokken die nog op hun beurt wachten

  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const ease = (p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);
  const tagOf = (el) => el.tagName.toLowerCase() + (el.classList[0] ? "." + el.classList[0]
    : el.getAttribute("href") ? `[href="${el.getAttribute("href")}"]` : "");
  const px = (v) => Math.round(v);
  const within = (scope, sel) => [scope, ...scope.querySelectorAll(sel)].filter((el) => el.matches && el.matches(sel));

  // Tekstregels van een element, samengevoegd per regel, ten opzichte van (ox, oy).
  function linesOf(el, ox, oy) {
    const r = document.createRange();
    r.selectNodeContents(el);
    const out = [];
    for (const q of r.getClientRects()) {
      if (!q.width) continue;
      const mid = (q.top + q.bottom) / 2 - oy;
      const l = out.find((o) => mid > o.top && mid < o.bottom);
      if (l) {
        l.left = Math.min(l.left, q.left - ox); l.right = Math.max(l.right, q.right - ox);
        l.top = Math.min(l.top, q.top - oy); l.bottom = Math.max(l.bottom, q.bottom - oy);
      } else out.push({ left: q.left - ox, right: q.right - ox, top: q.top - oy, bottom: q.bottom - oy });
    }
    return out.sort((a, b) => a.top - b.top);
  }

  // Alles binnen scope dat opgebouwd moet worden, in coördinaten ten opzichte van (ox, oy).
  // keep(box) beslist per onderdeel of het meedoet (de intro neemt alleen wat in beeld staat).
  function collect(scope, ox, oy, keep) {
    const units = [];
    const rel = (b) => ({ left: b.left - ox, top: b.top - oy, width: b.width, height: b.height, bottom: b.bottom - oy, right: b.right - ox });
    for (const el of within(scope, BOX)) {
      if (el.closest(ALWAYS)) continue;
      const b = el.getBoundingClientRect();
      if (b.width > 0 && keep(b)) units.push({ el, box: rel(b), kind: "box", verb: "draw", tag: tagOf(el) });
    }
    for (const el of within(scope, TEXT)) {
      if (el.closest(BOX) || el.closest(ALWAYS) || el.parentElement.closest(TEXT)) continue;
      const b = el.getBoundingClientRect();
      const lines = linesOf(el, ox, oy);
      if (b.width > 0 && keep(b) && lines.length) units.push({ el, box: rel(b), lines, kind: "text", verb: "type", tag: tagOf(el) });
    }
    return units;
  }

  function hide(units) {
    for (const u of units) {
      if (u.kind === "box") { u.el.style.opacity = "0"; u.el.style.transform = "scale(0.96)"; }
      else if (u.kind === "fade") u.el.style.opacity = "0";
      else u.el.style.clipPath = "polygon(0 0, 0 0, 0 0)";
    }
  }
  function reveal(units) {
    for (const u of units) {
      const s = u.el.style;
      s.clipPath = s.opacity = s.transform = s.transition = "";
    }
  }
  // Wat nog niet gebouwd is (bij afbreken), vervaagt in beeld in plaats van ineens te verschijnen.
  function revealSoft(units) {
    const open = units.filter((u) => u.el.style.opacity === "0" || u.el.style.clipPath);
    for (const u of open) { u.el.style.clipPath = ""; u.el.style.opacity = "0"; }
    reveal(units.filter((u) => !open.includes(u)));
    requestAnimationFrame(() => requestAnimationFrame(() => {
      for (const u of open) {
        u.el.style.transition = "opacity 0.45s ease, transform 0.45s ease";
        u.el.style.opacity = "1";
        u.el.style.transform = "";
      }
      setTimeout(() => reveal(open), 500);
    }));
  }
  // Een laag met cursors, kaders en log vervaagt eerst en wordt dan pas verwijderd.
  function fadeOut(layer) {
    layer.style.transition = "opacity 0.45s ease";
    layer.style.opacity = "0";
    setTimeout(() => layer.remove(), 500);
  }

  // Eén bouwronde: cursors bouwen `units` op in `layer`. Alle coördinaten zijn layer-coördinaten.
  // cfg: { layer, units, W, n, speed, start(i, n) -> [x, y], log?, abortOn?, safety }
  // Geeft terug of de ronde is afgebroken.
  function build(cfg) {
    const { layer, W, speed } = cfg;
    const units = cfg.units.slice();
    const all = cfg.units;
    let aborted = false;

    const tween = (ms, f) => new Promise((done) => {
      const t0 = performance.now();
      const tick = (now) => {
        if (aborted) return done();
        const p = clamp((now - t0) / (ms * speed), 0, 1);
        f(p);
        if (p < 1) requestAnimationFrame(tick); else done();
      };
      requestAnimationFrame(tick);
    });
    const wait = (ms) => tween(ms, () => {});

    // Build-log rechtsonder (alleen bij de intro; op smalle schermen verborgen via CSS).
    const t0 = performance.now();
    let log = () => {};
    if (cfg.log) {
      const logEl = document.createElement("div");
      logEl.className = "log";
      layer.appendChild(logEl);
      const logLines = [];
      log = (line) => {
        logLines.push(line);
        if (logLines.length > 7) logLines.shift();
        logEl.innerHTML = logLines.join("\n");
      };
    }

    // Inspector-kader met tag en afmetingen, zoals in DevTools.
    function inspect(c, box, text) {
      const el = document.createElement("div");
      el.className = "insp";
      el.style.cssText = `left:${box.left - 3}px;top:${box.top - 3}px;width:${box.width + 6}px;height:${box.height + 6}px;border-color:${c.color}`;
      el.innerHTML = `<i class="badge" style="background:${c.color}">${text}</i>`;
      layer.appendChild(el);
      return () => { el.style.opacity = "0"; setTimeout(() => el.remove(), 350); };
    }

    const n = cfg.n;
    log(`<b>$</b> swarm build --agents ${n} --viewport ${W}x${innerHeight}`);
    log(`  ${units.length} elements queued`);
    const cursors = Array.from({ length: n }, (_, i) => {
      const k = agentNo++;
      const color = COLORS[k % COLORS.length];
      const el = document.createElement("div");
      el.className = "c";
      el.innerHTML = `<svg viewBox="0 0 16 20" width="18" height="22" aria-hidden="true"><path d="M1.5 1.5v14.2l3.9-3.7 2.6 6.1 2.6-1.1-2.6-6h5.5z" fill="${color}" stroke="#fff" stroke-width="1.4" stroke-linejoin="round"/></svg><span style="background:${color}"></span>`;
      layer.appendChild(el);
      const [x, y] = cfg.start(i, n);
      const c = { el, color, id: `agent-${(k % 5) + 1}`, label: el.querySelector("span"), x, y };
      setPos(c, x, y);
      return c;
    });

    function setPos(c, x, y) {
      c.x = x; c.y = y;
      c.el.style.transform = `translate(${x}px, ${y}px)`;
      c.el.classList.toggle("flip", x > W - 130);
    }

    // Beweeg langs een licht gebogen baan.
    function move(c, x, y, ms) {
      const x0 = c.x, y0 = c.y;
      const dist = Math.hypot(x - x0, y - y0);
      const bend = (Math.random() - 0.5) * 0.35 * dist;
      const mx = (x0 + x) / 2 - ((y - y0) / (dist || 1)) * bend;
      const my = (y0 + y) / 2 + ((x - x0) / (dist || 1)) * bend;
      return tween(ms || clamp(220 + dist * 0.45, 220, 700), (p) => {
        const e = ease(p), k = 1 - e;
        setPos(c, k * k * x0 + 2 * k * e * mx + e * e * x, k * k * y0 + 2 * k * e * my + e * e * y);
      });
    }

    function click(c) {
      const r = document.createElement("div");
      r.className = "ripple";
      r.style.borderColor = c.color;
      r.style.left = c.x + "px";
      r.style.top = c.y + "px";
      layer.appendChild(r);
      setTimeout(() => r.remove(), 500);
    }

    async function type(c, u) {
      const { el, box } = u;
      const w = box.width;
      const L = u.lines.map((l, i, all) => ({
        x0: l.left - box.left,
        x1: l.right - box.left,
        top: i ? (all[i - 1].bottom + l.top) / 2 - box.top : Math.min(0, l.top - box.top) - 4,
        bot: i < all.length - 1 ? (l.bottom + all[i + 1].top) / 2 - box.top : Math.max(box.height, l.bottom - box.top) + 4,
        y: l.bottom - box.top - (l.bottom - l.top) * 0.2,
      }));
      const total = L.reduce((s, l) => s + l.x1 - l.x0, 0);
      const dur = clamp(total / 1.6, 350, 1300);
      await move(c, box.left + L[0].x0, box.top + L[0].y);
      click(c);
      const done = inspect(c, box, `${u.tag} · ${px(box.width)}×${px(box.height)}`);
      const caret = document.createElement("div");
      caret.className = "caret";
      caret.style.background = c.color;
      layer.appendChild(caret);
      for (let i = 0; i < L.length; i++) {
        const l = L[i];
        const line = u.lines[i];
        caret.style.top = line.top + "px";
        caret.style.height = line.bottom - line.top + "px";
        caret.style.left = box.left + l.x0 + "px";
        if (i) await move(c, box.left + l.x0, box.top + l.y, 90);
        await tween((dur * (l.x1 - l.x0)) / total, (p) => {
          const x = l.x0 + (l.x1 - l.x0) * p;
          el.style.clipPath = `polygon(0 0, ${w}px 0, ${w}px ${l.top}px, ${x}px ${l.top}px, ${x}px ${l.bot}px, 0 ${l.bot}px)`;
          caret.style.left = box.left + x + "px";
          setPos(c, box.left + x + 4, box.top + l.y);
        });
      }
      el.style.clipPath = "";
      caret.remove();
      done();
    }

    async function draw(c, u) {
      const { el, box } = u;
      await move(c, box.left, box.top);
      click(c);
      c.el.classList.add("down");
      const sel = document.createElement("div");
      sel.className = "sel";
      const radius = Math.min(parseFloat(getComputedStyle(el).borderTopLeftRadius) || 4, box.height / 2);
      sel.style.cssText = `left:${box.left}px;top:${box.top}px;border-color:${c.color};background:${c.color}1f;border-radius:${radius}px`;
      sel.innerHTML = `<i class="badge" style="background:${c.color}"></i>`;
      const dims = sel.firstChild;
      layer.appendChild(sel);
      await tween(clamp(250 + Math.sqrt(box.width * box.height) * 1.2, 300, 800), (p) => {
        const e = ease(p);
        sel.style.width = box.width * e + "px";
        sel.style.height = box.height * e + "px";
        dims.textContent = `${u.tag} · ${px(box.width * e)}×${px(box.height * e)}`;
        setPos(c, box.left + box.width * e, box.top + box.height * e);
      });
      c.el.classList.remove("down");
      el.style.transition = "opacity 0.3s ease, transform 0.3s ease";
      el.style.opacity = "1";
      el.style.transform = "";
      sel.style.opacity = "0";
      setTimeout(() => sel.remove(), 350);
    }

    // Eerste ronde: koppen eerst (h1, dan de introtekst, dan h2/h3), daarna de langste teksten.
    // Vervolgens pakt elke cursor steeds het dichtstbijzijnde onderdeel dat nog niet gebouwd is.
    const rank = (el) => (el.matches("h1") ? 0 : el.matches(".lead") ? 1 : el.matches(HEAD) ? 2 : 3);
    const work = (u) => (u.kind === "text" ? u.lines.reduce((s, l) => s + l.right - l.left, 0) : 0) - rank(u.el) * 1e5;
    async function worker(c, i) {
      await wait(i * 140);
      let first = true;
      while (units.length && !aborted) {
        let best = 0, bestD = Infinity;
        units.forEach((u, j) => {
          const d = first ? -work(u) : Math.hypot(u.box.left - c.x, u.box.top - c.y);
          if (d < bestD) { bestD = d; best = j; }
        });
        first = false;
        const u = units.splice(best, 1)[0];
        c.label.textContent = `${c.id} · ${u.verb} ${u.tag}`;
        const start = performance.now();
        await (u.kind === "box" ? draw(c, u) : type(c, u));
        if (!aborted) log(`<b>✓</b> ${c.id}  ${u.verb}  ${u.tag.padEnd(22)} ${px(performance.now() - start)}ms`);
      }
      c.label.textContent = "";
      const ex = c.x < W / 2 ? -40 : W + 40;
      c.el.style.opacity = "0";
      await move(c, ex, c.y + (Math.random() - 0.5) * 200, 500);
      c.el.remove();
    }

    const skip = () => { aborted = true; };
    const events = cfg.abortOn || [];
    events.forEach((e) => addEventListener(e, skip, { passive: true }));
    const safety = setTimeout(skip, cfg.safety);

    return Promise.all(cursors.map(worker)).catch(skip).then(async () => {
      log(`<b>✓</b> build complete in ${((performance.now() - t0) / 1000).toFixed(2)}s`);
      if (cfg.log) await wait(700);
      clearTimeout(safety);
      events.forEach((e) => removeEventListener(e, skip));
      revealSoft(all);
      return aborted;
    });
  }

  // Laat andere scripts weten wanneer de intro klaar is (hero-visual).
  function finish() {
    running = false;
    delete root.dataset.intro;
    document.dispatchEvent(new Event("swarm:done"));
  }

  // De intro: alles wat bij binnenkomst in beeld staat.
  function intro() {
    dropBlocks();
    const W = innerWidth;
    const H = innerHeight;
    const units = collect(document, 0, 0, (b) => b.bottom > 0 && b.top < H);
    if (!units.length) { root.classList.remove("swarm-hide"); finish(); return; }

    // Startstand: alles in beeld verborgen, de lege opmaak (vlakken, achtergronden) zichtbaar.
    hide(units);
    root.classList.remove("swarm-hide");

    const layer = document.createElement("div");
    layer.id = "swarm";
    document.body.appendChild(layer);

    build({
      layer, units, W, n: Math.min(units.length, W < 700 ? 3 : 5), speed: SPEED_INTRO, log: true, safety: 9000,
      // Klikken onderbreekt niet; scrollen wel, want deze laag staat vast in beeld.
      abortOn: ["keydown", "wheel", "scroll"],
      start: (i, n) => {
        const a = (i / n) * Math.PI * 2 + Math.random() * 0.8;
        return [W / 2 + Math.cos(a) * W * 0.75, H / 2 + Math.sin(a) * H * 0.75];
      },
    }).then((aborted) => {
      fadeOut(layer);
      finish();
      // Wie de intro overslaat, wil lezen: dan staat ook de rest van de pagina meteen klaar.
      if (!aborted) blocks();
    });
  }

  // Na de intro: elk blok onder de vouw wacht tot het in beeld scrolt. Dan typt de zwerm de koppen,
  // terwijl de rest van het blok vervaagt in beeld.
  // De laag hangt in de sectie zelf, zodat de bouw gewoon meescrolt.
  function blocks() {
    const pending = new Map();
    for (const el of document.querySelectorAll("main section .wrap > *")) {
      if (el.getBoundingClientRect().top < innerHeight) continue;
      const host = el.closest("section");
      const s = host.getBoundingClientRect();
      const units = collect(el, s.left, s.top, () => true);
      if (!units.length) continue;
      for (const u of units) if (!u.el.matches(HEAD)) u.kind = "fade";
      hide(units);
      pending.set(el, { host, units });
    }
    if (!pending.size) return;

    const io = new IntersectionObserver((entries) => {
      // Blokken die tegelijk in beeld komen, bouwt één zwerm per sectie samen op.
      const groups = new Map();
      for (const e of entries) {
        if (!e.isIntersecting || !pending.has(e.target)) continue;
        const p = pending.get(e.target);
        pending.delete(e.target);
        io.unobserve(e.target);
        if (!groups.has(p.host)) groups.set(p.host, []);
        groups.get(p.host).push(...p.units);
      }
      for (const [host, found] of groups) {
        revealSoft(found.filter((u) => u.kind === "fade"));
        const units = found.filter((u) => u.kind !== "fade");
        if (!units.length) continue;
        const layer = document.createElement("div");
        layer.className = "swarm-block";
        host.appendChild(layer);
        const W = host.clientWidth;
        const top = Math.min(...units.map((u) => u.box.top));
        const bottom = Math.max(...units.map((u) => u.box.bottom));
        build({
          layer, units, W, n: Math.min(units.length, W < 700 ? 3 : 5), speed: SPEED_BLOCK, safety: 4000,
          start: (i) => [i % 2 ? W + 30 : -30, top + Math.random() * (bottom - top + 120) - 60],
        }).then(() => fadeOut(layer), () => { revealSoft(units); fadeOut(layer); });
      }
    }, { rootMargin: "0px 0px -12% 0px" });
    for (const el of pending.keys()) io.observe(el);

    // Verandert de opmaak (ander venster), dan kloppen de posities niet meer: laat alles meteen zien.
    // Alleen bij een andere breedte: op mobiel verandert de hoogte al bij het scrollen (adresbalk).
    const w0 = innerWidth;
    const onResize = () => { if (innerWidth !== w0) dropBlocks(); };
    dropBlocks = () => {
      dropBlocks = () => {};
      removeEventListener("resize", onResize);
      io.disconnect();
      for (const p of pending.values()) reveal(p.units);
      pending.clear();
    };
    addEventListener("resize", onResize);
  }

  function play() {
    if (running) return;
    running = true;
    root.dataset.intro = "1";
    root.classList.add("swarm-hide");
    document.fonts.ready.then(() => requestAnimationFrame(() => {
      try { intro(); } catch (err) { root.classList.remove("swarm-hide"); finish(); }
    }));
  }

  if (root.classList.contains("swarm-hide")) {
    try { sessionStorage.setItem("swarm", "1"); } catch (e) {}
    play();
  }

  // Opnieuw afspelen: klik op het blauwe puntje achter de naam.
  const dot = document.querySelector(".brand span");
  if (dot) {
    dot.addEventListener("click", (e) => {
      if (reduce.matches) return;
      e.preventDefault();
      play();
    });
  }
})();
