// Homelab: tekent het huis, de vloeren en de datastromen rond de machines, en laat per tab één verhaal zien.
// Alles wordt gemeten aan de opmaak zelf, dus het klopt bij elke schermbreedte. Een lijn komt pas op als
// zijn machines er staan (swarm.js bouwt ze op). Geen libraries.
(() => {
  const lab = document.querySelector(".lab");
  if (!lab) return;
  const NS = "http://www.w3.org/2000/svg";
  const wide = matchMedia("(min-width: 861px)");
  const home = lab.querySelector(".lab-home");
  const git = lab.querySelector(".lab-git"), net = lab.querySelector("#lab-net"), more = net.querySelector("p");
  const buttons = [...document.querySelectorAll(".flows button")];
  const says = [...document.querySelectorAll(".flow-text div")];

  // Per tab de routes, van -> naar. Het overzicht toont alleen de lichte kabels.
  // "direct" slaat de switch over: bij de netwerklogs telt wie ze stuurt, niet over welke kabel ze gaan.
  const FLOWS = {
    alles: [],
    platform: [["net", "vloot"], ["muziek", "vloot"], ["security", "vloot", "direct"]],
    open: [["vloot", "desktop"], ["desktop", "datavloot"], ["desktop", "srdp"]],
    security: [["net", "switch"], ["switch", "security"], ["security", "vloot", "direct"]],
    auto: [["desktop", "vloot"], ["desktop", "security"]],
  };

  const make = (tag, cls, parent) => {
    const el = document.createElementNS(NS, tag);
    if (cls) el.setAttribute("class", cls);
    parent.append(el);
    return el;
  };
  const svg = make("svg", "lab-draw", lab);
  svg.setAttribute("aria-hidden", "true");
  lab.prepend(svg);
  const house = make("path", "house", svg);
  const floors = make("path", "floors", svg);

  const nodes = {};
  for (const el of lab.querySelectorAll(".lab-node"))
    nodes[el.id.slice(4)] = { el, kit: el.querySelector(".kit"), title: el.querySelector("h3"), sky: el.classList.contains("sky") };
  const cables = Object.keys(nodes).filter((id) => id !== "switch").map((id) => ({ id, path: make("path", id === "security" ? "cable mirror" : "cable", svg) }));
  const routes = make("g", "routes", svg);

  // Lijn door punten, met afgeronde hoeken.
  function line(pts, radius = 12) {
    const p = pts.filter((q, i) => !i || Math.hypot(q[0] - pts[i - 1][0], q[1] - pts[i - 1][1]) > 0.5);
    let d = `M${p[0]}`;
    for (let i = 1; i < p.length; i++) {
      if (i === p.length - 1) { d += `L${p[i]}`; break; }
      const [a, b, c] = [p[i - 1], p[i], p[i + 1]];
      const la = Math.hypot(a[0] - b[0], a[1] - b[1]), lc = Math.hypot(c[0] - b[0], c[1] - b[1]);
      const r = Math.min(radius, la / 2, lc / 2);
      d += `L${b[0] + ((a[0] - b[0]) / la) * r} ${b[1] + ((a[1] - b[1]) / la) * r}Q${b} ${b[0] + ((c[0] - b[0]) / lc) * r} ${b[1] + ((c[1] - b[1]) / lc) * r}`;
    }
    return d;
  }

  // Punt op een tekening, in coördinaten van het diagram (offset*: telt de schaal van swarm.js niet mee).
  const spot = (id, fx, fy) => {
    const { el, kit } = nodes[id];
    return [el.offsetLeft + kit.offsetLeft + kit.offsetWidth * fx, el.offsetTop + kit.offsetTop + kit.offsetHeight * fy];
  };
  const under = (id) => nodes[id].el.offsetTop + nodes[id].el.offsetHeight + 6;

  // Alle getekende machines hangen aan de switch (wifi niet). De kabel van één onderdeel, van het onderdeel tot ín de switch; de tekening
  // van de switch ligt boven de lijnen, dus een route gaat er zichtbaar in en komt er weer uit.
  function leg(id) {
    if (!wide.matches) {
      // Smal: één lijn langs de linkerkant. Boven de switch loopt het internet, eronder hangen de machines.
      const x = 9, n = nodes[id], y = spot("switch", 0, 0.5)[1];
      let at;
      if (id === "net") { const [sx, sy] = spot("net", 0, 0.5); at = [sx - 5, sy]; }
      else if (n.kit) at = [n.el.offsetLeft - 4, spot(id, 0, id === "desktop" ? 0.36 : id === "muziek" ? 0.7 : id === "security" ? 0.78 : 0.5)[1]];
      else at = [n.el.offsetLeft - 8, n.el.offsetTop + n.title.offsetTop + n.title.offsetHeight / 2];
      return [at, [x, at[1]], [x, y], [nodes.switch.el.offsetLeft + 14, y]];
    }
    const [cx, y] = spot("switch", 0.5, 0.5);
    const join = (net.offsetTop + net.offsetHeight + home.offsetTop) / 2; // hier komt alles van het internet samen
    const above = (x, from) => [[x, from], [x, join], [cx, join], [cx, y]];
    switch (id) {
      case "net": return above(net.offsetLeft + more.offsetLeft + more.offsetWidth / 2, net.offsetTop + more.offsetTop + more.offsetHeight + 6);
      case "srdp": return above(nodes.srdp.el.offsetLeft + nodes.srdp.el.offsetWidth / 2, under("srdp"));
      case "datavloot": return [[cx, under("datavloot")], [cx, y]];
      case "desktop": return [[spot("desktop", 1, 0)[0] + 3, y], [cx, y]];
      case "vloot": return [[cx, spot("vloot", 0, 0)[1] - 2], [cx, y]];
      case "muziek": {
        // Onder de werkplek langs, vanaf een eigen poort links van het midden.
        const [x, top] = spot("muziek", 0.775, 0.72), port = cx - 40, turn = spot("switch", 0, 1)[1] + 30;
        return [[x, top - 2], [x, turn], [port, turn], [port, y], [cx, y]];
      }
      // Opzij de switch uit; het bijschrift .copy staat ernaast.
      case "security": { const [x, top] = spot("security", 0.5, 0); return [[x, top - 2], [x, y], [cx, y]]; }
    }
  }

  // Een route is de kabel van de een naar de switch, en dan de kabel van de switch naar de ander.
  function points(from, to, direct) {
    if (direct) {
      const a = spot(from, 0, 0.22), b = spot(to, 0, 0.82);
      // Smal: een eigen baan rechts van de lijn langs de kant, zodat hij de gestippelde lijn niet raakt.
      if (!wide.matches) return [[a[0] - 4, a[1]], [20, a[1]], [20, b[1]], [b[0] - 4, b[1]]];
      const y = spot(to, 0, 1)[1] - 16;
      return [[a[0] - 2, y], [spot(to, 1, 0)[0] + 2, y]];
    }
    if (to === "switch") {
      const edge = wide.matches ? spot("switch", 0.5, 0) : spot("switch", 0, 0.5);
      return [...leg(from).slice(0, -1), wide.matches ? [edge[0], edge[1] - 2] : [edge[0] - 4, edge[1]]];
    }
    if (from === "switch") return leg(to).reverse();
    return [...leg(from), ...leg(to).reverse()];
  }

  function layout() {
    const W = lab.offsetWidth, H = lab.offsetHeight;
    if (!W) return;
    // Smal: het huis begint bij de switch, en het internetvak loopt om GitHub en zijn eigen tekst heen.
    const s = nodes.srdp.el;
    home.style.setProperty("--home-top", nodes.switch.el.offsetTop + "px");
    lab.style.setProperty("--git-h", s.offsetTop + s.offsetHeight + 14 + "px");
    lab.style.setProperty("--net-more", more.offsetHeight + "px");
    svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    const l = home.offsetLeft, r = l + home.offsetWidth, t = home.offsetTop, b = t + home.offsetHeight;
    const rise = wide.matches ? 120 : 56, mid = (l + r) / 2;
    house.setAttribute("d", line([[mid, b], [l, b], [l, t + rise], [mid, t], [r, t + rise], [r, b], [mid, b]], 20) + "Z");
    // Elke machine een eigen korte plank: een doorlopende vloer lijkt op een datalijn.
    const shelf = (id) => { const [x, y] = spot(id, 0, 1); return `M${x - 14} ${y}H${spot(id, 1, 1)[0] + 14}`; };
    floors.setAttribute("d", wide.matches ? ["desktop", "muziek", "vloot", "security"].map(shelf).join("") : "M0 0");
    for (const c of cables) c.path.setAttribute("d", line(leg(c.id)));
    drawRoutes();
  }

  let flow = "alles";
  function drawRoutes() {
    routes.replaceChildren();
    for (const [from, to, direct] of FLOWS[flow]) {
      const pts = points(from, to, direct);
      make("path", from === "switch" && to === "security" ? "route mirror" : "route", routes).setAttribute("d", line(pts));
      const end = pts[pts.length - 1], before = pts[pts.length - 2];
      const turn = (Math.atan2(end[1] - before[1], end[0] - before[0]) * 180) / Math.PI;
      const tip = make("path", "tip", routes);
      tip.setAttribute("d", "M1 0L-10 -6.5V6.5Z");
      tip.setAttribute("transform", `translate(${end}) rotate(${turn})`);
    }
  }

  function choose(id) {
    flow = id;
    buttons.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.flow === id)));
    says.forEach((p) => p.classList.toggle("on", p.dataset.flow === id));
    // Beschrijving die bij deze tab past; anders de gewone.
    for (const p of lab.querySelectorAll(".say")) {
      const own = p.querySelector(`[data-for="${id}"]`) || p.firstElementChild;
      for (const s of p.children) s.classList.toggle("on", s === own);
    }
    // Wat niet meedoet, wordt licht. De switch doet altijd mee: elke stroom loopt erlangs.
    const all = id === "alles", part = new Set([...FLOWS[id].flat(), "switch"]);
    if (part.has("datavloot")) part.add("net"); // GitHub staat op het internet
    lab.dataset.flow = id;
    for (const [n, o] of Object.entries(nodes)) o.el.classList.toggle("rest", !all && !part.has(n));
    git.classList.toggle("rest", !all && !part.has("datavloot"));
    lab.classList.toggle("picked", !all);
    routes.classList.remove("in");
    drawRoutes();
    requestAnimationFrame(() => requestAnimationFrame(() => routes.classList.add("in")));
  }

  // De route verschijnt pas als alle machines er staan.
  const built = (id) => nodes[id].el.style.opacity !== "0";
  function update() {
    for (const c of cables) c.path.classList.toggle("on", built(c.id) && built("switch"));
    lab.classList.toggle("ready", Object.keys(nodes).every(built));
  }

  buttons.forEach((b) => b.addEventListener("click", () => choose(b.dataset.flow)));
  layout();
  choose(flow);
  update();
  const seen = new MutationObserver(update);
  for (const n of Object.values(nodes)) seen.observe(n.el, { attributes: true, attributeFilter: ["style"] });
  new ResizeObserver(layout).observe(lab);
  document.fonts.ready.then(layout);
})();
