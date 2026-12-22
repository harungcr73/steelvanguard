/* Dil, sahne arayüzü, cepheler, ekip, cephanelik */
(() => {
  const SV = window.SV, $ = s => document.querySelector(s), store = SV.store;
  const coarse = matchMedia("(pointer: coarse)").matches, still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let lang = store.get("lang", null);
  if (lang !== "tr" && lang !== "en") lang = (navigator.language || "tr").toLowerCase().startsWith("tr") ? "tr" : "en";
  const L = (tr, en) => (lang === "tr" ? tr : en), X = a => a[lang === "tr" ? 0 : 1];
  const by = (l, id) => l.find(x => x.id === id);
  let hero = "commando", gun = "ar_m4", zone = "green_hell";

  // ---------------------------------------------------------------- sahne
  const hud = $("#hud"), pad = $("#pad"), ov = { menu: $("#ov-menu"), pause: $("#ov-pause"), end: $("#ov-end") };
  const show = n => { for (const k in ov) ov[k].hidden = k !== n; };
  const cv = $("#game");
  const set = (el, k, v) => { if (el["_" + k] !== v) { el["_" + k] = v; k === "w" ? (el.style.transform = `scaleX(${v})`) : (el.textContent = v); } };
  const e = { hp: $("#h-hp"), sp: $("#h-sp"), ammo: $("#h-ammo"), lives: $("#h-lives"), bhp: $("#h-bhp") };
  let endInfo = null;

  var stageOn = false;
  var stage = SV.add(new SV.Stage(cv, {
    hero, weapon: gun, zone, still,
    pad: () => (coarse && stageOn ? (innerHeight > 520 ? 178 : 40) : 84),
    tick(s) {
      if (!s.playing) return;
      const p = s.p;
      set(e.hp, "w", Math.max(0, p.hp / p.max).toFixed(3));
      set(e.sp, "w", (1 - p.sp / s.C.cd).toFixed(2));
      set(e.ammo, "t", (p.reload > 0 ? L("dolduruluyor", "reloading") : `${p.mag} / ${s.W.mag}` + L(`, ${p.nades} bomba`, `, ${p.nades} grenades`)));
      set(e.lives, "t", "♥".repeat(Math.max(0, s.lives)));
      if (s.boss) set(e.bhp, "w", Math.max(0, s.boss.hp / s.boss.max).toFixed(3));
    },
    on(ev, d) {
      if (ev === "pause") { if (d) { show("pause"); $("#btn-resume").focus({ preventScroll: true }); } else { show(null); cv.focus({ preventScroll: true }); } }
      else if (ev === "end") { endInfo = d; endPanel(); show("end"); $("#btn-next").focus({ preventScroll: true }); }
      else hudText();
    },
  }));

  function hudText() {
    const s = stage;
    if (!s) return;
    $("#h-name").textContent = s.C.name;
    $("#h-weapon").textContent = s.W.name;
    const boss = s.boss && s.playing;
    $("#h-boss").hidden = !boss;
    if (boss) $("#h-bname").textContent = s.boss.d.name;
  }
  const nextZone = id => SV.ZONES[(SV.ZONES.findIndex(z => z.id === id) + 1) % 8].id;
  function endPanel() {
    const d = endInfo, z = by(SV.ZONES, d.zone), b = SV.BOSSES[z.boss];
    const t = `${Math.floor(d.time / 60)}:${String(Math.floor(d.time % 60)).padStart(2, "0")}`;
    $("#end-t").textContent = d.win ? L(`${b.name} düştü!`, `${b.name} is down!`) : L("Görev başarısız", "Mission failed");
    $("#end-p").textContent = d.win ? L(`${t} sürede, ${d.kills} düşmanla birlikte.`, `In ${t}, along with ${d.kills} enemies.`) : L(`${d.kills} düşman devirdin. Başka bir silah ya da askerle tekrar dene.`, `You took down ${d.kills} enemies. Try another weapon or soldier.`);
    $("#btn-next").textContent = d.win ? L(`Sıradaki cephe: ${by(SV.ZONES, nextZone(d.zone)).name}`, `Next front: ${by(SV.ZONES, nextZone(d.zone)).name}`) : L("Tekrar dene", "Try again");
    $("#btn-again").hidden = !d.win;
  }

  function play(id) {
    zone = id || zone;
    stageOn = true;
    document.documentElement.classList.toggle("playing-touch", coarse);
    if (!coarse) $("#top").scrollIntoView({ behavior: "instant", block: "start" });
    show(null); hud.hidden = false; pad.hidden = !coarse;
    stage.equip(hero, gun);
    stage.resize();
    stage.start(zone);
    cv.focus({ preventScroll: true });
    pick(zone);
  }
  function quit() {
    stageOn = false;
    document.documentElement.classList.remove("playing-touch");
    hud.hidden = true; pad.hidden = true;
    stage.menu(zone); stage.resize(); show("menu");
  }
  $("#btn-play").onclick = () => play();
  $("#btn-resume").onclick = () => stage.pause(false);
  $("#btn-pause").onclick = () => stage.pause(!stage.paused);
  $("#btn-quit").onclick = $("#btn-menu").onclick = quit;
  $("#btn-again").onclick = () => play(endInfo.zone);
  $("#btn-next").onclick = () => play(endInfo.win ? nextZone(endInfo.zone) : endInfo.zone);
  const snd = $("#btn-sound");
  snd.setAttribute("aria-pressed", String(SV.Sound.on));
  snd.onclick = () => { SV.Sound.set(!SV.Sound.on); snd.setAttribute("aria-pressed", String(SV.Sound.on)); if (!stage.paused) cv.focus({ preventScroll: true }); };

  const live = () => stage.playing && !stage.paused && !stage.over;
  const MAP = { KeyA: "left", ArrowLeft: "left", KeyD: "right", ArrowRight: "right", KeyS: "down", ArrowDown: "down", KeyJ: "fire", KeyF: "fire" };
  addEventListener("keydown", ev => {
    if (!stage.playing || stage.over || ev.ctrlKey || ev.metaKey || ev.altKey) return;
    if (ev.code === "Escape" || ev.code === "KeyP") { if (!ev.repeat) stage.pause(!stage.paused); return; }
    if (stage.paused || (ev.target.closest("button,a") && ev.code === "Space")) return;
    const k = MAP[ev.code];
    if (k) { stage.keys[k] = true; if (k === "fire") stage.pointer = null; }
    else if (ev.code === "Space" || ev.code === "KeyW" || ev.code === "ArrowUp") { if (!ev.repeat) stage.jump(); }
    else if (ev.code === "KeyG") { if (!ev.repeat) stage.grenade(); }
    else if (ev.code === "KeyK") { if (!ev.repeat) stage.special(); }
    else return;
    ev.preventDefault();
  });
  addEventListener("keyup", ev => { const k = MAP[ev.code]; if (k) stage.keys[k] = false; });
  const aim = ev => { const r = cv.getBoundingClientRect(); stage.pointer = { x: (ev.clientX - r.left) / stage.css, y: (ev.clientY - r.top) / stage.css }; };
  cv.addEventListener("pointerdown", ev => { if (!live() || ev.pointerType !== "mouse" || ev.button) return; aim(ev); stage.keys.fire = true; });
  addEventListener("pointermove", ev => { if (stage.pointer && ev.pointerType === "mouse") aim(ev); });
  addEventListener("pointerup", ev => { if (ev.pointerType === "mouse" && stage.pointer) { stage.pointer = null; stage.keys.fire = false; } });
  pad.querySelectorAll("button").forEach(b => {
    const k = b.dataset.k;
    b.addEventListener("pointerdown", ev => {
      ev.preventDefault();
      try { b.setPointerCapture(ev.pointerId); } catch {}
      b.classList.add("dn");
      if (!live()) return;
      if (k === "jump") stage.jump(); else if (k === "special") stage.special(); else if (k === "nade") stage.grenade(); else stage.keys[k] = true;
    });
    const up = () => { b.classList.remove("dn"); stage.keys[k] = false; };
    b.addEventListener("pointerup", up); b.addEventListener("pointercancel", up);
    b.addEventListener("contextmenu", ev => ev.preventDefault());
  });
  addEventListener("blur", () => stage.pause(true));
  document.addEventListener("visibilitychange", () => document.hidden && stage.pause(true));
  new IntersectionObserver(es => { if (es[es.length - 1].intersectionRatio < .35 && !stage.over) stage.pause(true); }, { threshold: [0, .35, 1] }).observe($("#stage"));

  // ---------------------------------------------------------------- cepheler
  const slats = $("#slats");
  const url = n => `assets/px/${n}.png`;
  const tile = (n, col, cb) => { // zemin karosunu tek başına tekrarlanabilir yap
    const i = SV.img(n), go = () => { const c = document.createElement("canvas"); c.width = c.height = 16; c.getContext("2d").drawImage(i, col * 16, 0, 16, 16, 0, 0, 16, 16); try { cb(`url(${c.toDataURL()})`); } catch {} /* file:// */ };
    i.complete && i.naturalWidth ? go() : i.addEventListener("load", go);
  };
  SV.ZONES.forEach(z => {
    const b = SV.BOSSES[z.boss], el = document.createElement("article"), k = Math.min(2.6, 380 / b.h) * (z.boss === "overlord_mk2" ? 1.12 : 1);
    el.className = "slat" + (b.move === "hover" ? " hover" : "");
    el.dataset.z = z.id;
    el.style.cssText = `--top:${z.top};background-image:url(${url(z.id + "_near")}),url(${url(z.id + "_far")}),url(${url(z.id + "_sky")})`;
    el.innerHTML = `<div class="soil"></div><div class="boss" style="width:${b.w * k}px;height:${b.box[3] * k}px;background:url(${url(z.boss + "_sheet")}) 0 0/${b.w * 4 * k}px auto;--sheet:${-b.w * 4 * k}px"></div><p class="no" aria-hidden="true">${z.num}</p><button type="button"></button><div class="info"><h3>${z.name}</h3><p class="vs"></p><p class="br"></p><button type="button" class="btn red"></button></div>`;
    tile(z.id + "_tiles", 0, u => { const s = el.querySelector(".soil").style; s.backgroundImage = u; s.backgroundSize = "48px 48px"; });
    el.querySelector(":scope>button").onclick = () => pick(z.id);
    el.querySelector(".info .btn").onclick = () => play(z.id);
    slats.append(el);
  });
  function pick(id) { [...slats.children].forEach(s => s.classList.toggle("on", s.dataset.z === id)); }
  function zoneText() {
    [...slats.children].forEach(el => {
      const z = by(SV.ZONES, el.dataset.z), b = SV.BOSSES[z.boss];
      el.querySelector(":scope>button").setAttribute("aria-label", `${z.num}. ${z.name}, boss: ${b.name}`);
      el.querySelector(".vs").textContent = `Boss: ${b.name}`;
      el.querySelector(".br").textContent = X(z.brief);
      el.querySelector(".info .btn").textContent = L("Bu cephede oyna", "Play this front");
    });
  }

  // ---------------------------------------------------------------- ekip
  const line = $("#line"), men = [];
  tile("ice_fortress_tiles", 0, u => $(".squad").style.setProperty("--ice", u));
  SV.CHARS.forEach(c => {
    const b = document.createElement("button");
    b.type = "button"; b.className = "man";
    b.innerHTML = `<canvas width="64" height="56"></canvas><span>${c.name[0] + c.name.slice(1).toLowerCase()}</span>`;
    b.onclick = () => { hero = c.id; sync(); };
    line.append(b);
    men.push({ c, b, x: b.querySelector("canvas").getContext("2d") });
  });
  let lineOn = false, t = 0;
  new IntersectionObserver(es => (lineOn = es[es.length - 1].isIntersecting)).observe(line);
  SV.add({ frame(dt) {
    if (!lineOn) return;
    t += still ? 0 : dt;
    men.forEach((m, i) => {
      const on = m.c.id === hero;
      m.x.clearRect(0, 0, 64, 56);
      SV.drawHero(m.x, m.c.id, gun, { x: 27, y: 56, face: 1, anim: on ? "run" : "idle", frame: on ? t * 12 | 0 : (t * 5 + i * 1.7) | 0 });
    });
  } });
  const stat = (n, v, r) => `<dt>${n}</dt><dd class="m"><i style="width:${Math.min(100, r * 100)}%"></i></dd><dd class="v">${v}</dd>`;

  // ---------------------------------------------------------------- cephanelik
  const rack = $("#rack");
  SV.WEAPONS.forEach(w => {
    const b = document.createElement("button");
    b.type = "button"; b.className = "gun"; b.dataset.w = w.id;
    b.innerHTML = `<img src="${url(w.id)}" alt="" width="44" height="18" loading="lazy"><span>${w.name}</span>`;
    b.onclick = () => { gun = w.id; sync(); };
    rack.append(b);
  });
  const range = SV.add(new SV.Stage($("#range"), { range: true, zone: "iron_factory", hero, weapon: gun }));
  if (still) range.o.still = true, range.mode = "menu", range.keys = {};

  function sync() {
    const c = by(SV.CHARS, hero), w = by(SV.WEAPONS, gun), nf = v => v.toLocaleString(lang, { maximumFractionDigits: 2 });
    men.forEach(m => m.b.setAttribute("aria-pressed", String(m.c.id === hero)));
    [...rack.children].forEach(b => b.setAttribute("aria-pressed", String(b.dataset.w === gun)));
    $("#brief").style.setProperty("--c", c.color);
    $("#b-name").textContent = c.name; $("#b-role").textContent = X(c.role); $("#b-desc").textContent = X(c.desc);
    $("#b-sname").textContent = X(c.sname);
    $("#b-sdesc").textContent = X(c.sdesc) + L(` ${c.cd} saniyede bir kullanılır.`, ` Ready every ${c.cd} seconds.`);
    $("#b-stats").innerHTML = stat(L("Can", "Health"), c.hp, c.hp / 200) + stat(L("Hız", "Speed"), c.speed, c.speed / 150) + stat(L("Hasar", "Damage"), "x" + nf(c.damage), c.damage / 1.25);
    $("#b-play").textContent = L(`${c.name} ile oyna`, `Play as ${c.name}`);
    $("#w-name").textContent = w.name; $("#w-type").textContent = X(w.type);
    const dmg = w.damage * w.pellets * (w.burst || 1);
    $("#w-stats").innerHTML = stat(L("Atış başına hasar", "Damage per shot"), dmg, Math.sqrt(dmg / 140)) + stat(L("Atış hızı", "Fire rate"), nf(w.rate) + L("/sn", "/s"), Math.sqrt(w.rate / 20)) + stat(L("Menzil", "Range"), w.range, w.range / 1000) + stat(L("Şarjör", "Magazine"), w.mag, Math.sqrt(w.mag / 150));
    range.equip(hero, gun);
    if (!stage.playing) stage.equip(hero, gun);
  }
  $("#b-play").onclick = () => play();

  // ---------------------------------------------------------------- fragman, menü, dil
  $("#video").onclick = function () {
    const f = document.createElement("iframe");
    f.src = "https://www.youtube-nocookie.com/embed/810N8M2CJFI?autoplay=1&playsinline=1&rel=0";
    f.title = "Steel Vanguard"; f.allow = "autoplay; encrypted-media; picture-in-picture"; f.allowFullscreen = true;
    this.replaceWith(f);
  };
  const links = [...document.querySelectorAll(".nav-links a")];
  const io = new IntersectionObserver(es => es.forEach(q => links.find(a => a.hash === "#" + q.target.id).classList.toggle("on", q.isIntersecting)), { rootMargin: "-45% 0px -50% 0px" });
  links.forEach(a => io.observe($(a.hash)));

  function applyLang() {
    document.documentElement.lang = lang;
    document.querySelectorAll("[data-en]").forEach(el => { if (el.dataset.tr === undefined) el.dataset.tr = el.textContent; el.textContent = lang === "tr" ? el.dataset.tr : el.dataset.en; });
    document.querySelectorAll("img[data-src-en]").forEach(i => { if (!i.dataset.srcTr) i.dataset.srcTr = i.getAttribute("src"); i.src = lang === "tr" ? i.dataset.srcTr : i.dataset.srcEn; });
    document.querySelectorAll("[data-lang-toggle]").forEach(b => (b.innerHTML = lang === "tr" ? "<b>TR</b> / EN" : "TR / <b>EN</b>"));
    zoneText(); sync(); hudText(); if (endInfo) endPanel();
  }
  $("[data-lang-toggle]").onclick = () => { lang = lang === "tr" ? "en" : "tr"; store.set("lang", lang); applyLang(); };
  pick(zone); applyLang();
})();
