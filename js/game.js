/* Steel Vanguard tarayıcı sahnesi: oyunun sprite'ları ve veri tablolarıyla koş-ve-ateş-et.
   Dünya birimi = oyundaki piksel. Zemin y = 0, yukarısı negatif. */
(() => {
  const SV = window.SV;
  const BASE = document.currentScript.src.replace(/js\/game\.js.*$/, "");
  const by = (list, id) => list.find(x => x.id === id);
  const rnd = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const T = 16, GRAV = 900;
  const ROWS = { idle: [0, 4, 6], run: [1, 8, 12], jump: [2, 4, 10], shoot: [3, 3, 14], hurt: [4, 2, 10], death: [5, 6, 10] };
  const BOB = { idle: [0, 0, 1, 1], run: [0, -1, 0, -1, 0, -1, 0, -1], jump: [2, -1, -1, 0] };

  SV.store = {
    get(k, d) { try { const v = JSON.parse(localStorage.getItem("sv-" + k)); return v === null ? d : v; } catch { return d; } },
    set(k, v) { try { localStorage.setItem("sv-" + k, JSON.stringify(v)); } catch {} },
  };

  // ---------------------------------------------------------------- görseller
  const imgs = {}, whites = {};
  const img = SV.img = n => {
    if (!imgs[n]) { const i = imgs[n] = new Image(); i.src = `${BASE}assets/px/${n}.png`; }
    return imgs[n];
  };
  const ok = i => i.complete && i.naturalWidth > 0;
  function white(n) {
    if (whites[n]) return whites[n];
    const i = img(n);
    if (!ok(i)) return i;
    const c = document.createElement("canvas");
    c.width = i.naturalWidth; c.height = i.naturalHeight;
    const x = c.getContext("2d");
    x.drawImage(i, 0, 0);
    x.globalCompositeOperation = "source-atop";
    x.fillStyle = "rgba(255,255,255,.8)";
    x.fillRect(0, 0, c.width, c.height);
    return (whites[n] = c);
  }
  function spr(c, n, sx, sy, w, h, dx, dy, flash) {
    const i = flash ? white(n) : img(n);
    if (i instanceof HTMLCanvasElement || ok(i)) c.drawImage(i, sx, sy, w, h, dx, dy, w, h);
  }

  /* Asker + kol + silah. Sprite sağa bakar. */
  SV.drawHero = (c, id, wid, o) => {
    const w = by(SV.WEAPONS, wid), r = ROWS[o.anim], f = r[0] === 5 ? Math.min(5, o.frame) : o.frame % r[1];
    c.save();
    c.translate(Math.round(o.x), Math.round(o.y));
    c.scale(o.face || 1, 1);
    spr(c, id + "_sheet", f * 48, r[0] * 48, 48, 48, -24, -46, o.flash);
    if (o.anim !== "death" && o.anim !== "hurt") {
      c.translate(1 - (o.kick || 0), -22 + ((BOB[o.anim] || [0])[f] || 0));
      c.rotate(o.aim || 0);
      spr(c, wid, 0, 0, 44, 18, -12, -11, o.flash);
      if (o.muzzle > 0) spr(c, "muzzle_flash", (o.muzzle | 0) % 3 * 24, 0, 24, 16, w.muzzle[0] - 14, w.muzzle[1] - 19);
      spr(c, id + "_arm", 0, 0, 18, 10, -3, -4, o.flash);
    }
    c.restore();
  };

  // ---------------------------------------------------------------- ses
  const Sound = SV.Sound = {
    on: SV.store.get("sound", true), ctx: null, buf: {}, last: {}, music: null,
    unlock() {
      if (!this.ctx) { const A = window.AudioContext || window.webkitAudioContext; if (A) this.ctx = new A(); }
      if (this.ctx && this.ctx.state === "suspended") this.ctx.resume();
    },
    play(n, v = .3) {
      if (!this.on || !this.ctx) return;
      const now = this.ctx.currentTime;
      if (now - (this.last[n] || -1) < .05) return;
      this.last[n] = now;
      const b = this.buf[n];
      if (!b) {
        this.buf[n] = "wait";
        fetch(`${BASE}assets/sfx/${n}.mp3`).then(r => r.arrayBuffer()).then(a => this.ctx.decodeAudioData(a)).then(d => (this.buf[n] = d)).catch(() => {});
        return;
      }
      if (b === "wait") return;
      const s = this.ctx.createBufferSource(), g = this.ctx.createGain();
      s.buffer = b; g.gain.value = v;
      s.connect(g).connect(this.ctx.destination);
      s.start();
    },
    track(n) {
      if (this.music && this.music.n === n) { if (this.on) this.music.a.play().catch(() => {}); return; }
      this.stop();
      if (!n) return;
      const a = new Audio(`${BASE}assets/sfx/music_${n}.mp3`);
      a.loop = true; a.volume = .22;
      this.music = { n, a };
      if (this.on) a.play().catch(() => {});
    },
    pause() { if (this.music) this.music.a.pause(); },
    stop() { if (this.music) { this.music.a.pause(); this.music = null; } },
    set(v) { this.on = v; SV.store.set("sound", v); if (this.music) v ? this.music.a.play().catch(() => {}) : this.music.a.pause(); },
  };

  // ---------------------------------------------------------------- sahne
  class Stage {
    constructor(cv, o = {}) {
      this.cv = cv; this.c = cv.getContext("2d"); this.o = o;
      this.hero = o.hero || "commando"; this.weapon = o.weapon || "ar_m4";
      this.keys = {}; this.t = 0; this.mode = "menu"; this.paused = false; this.visible = true;
      this.pointer = null;
      this.resize();
      new ResizeObserver(() => this.resize()).observe(cv);
      new IntersectionObserver(e => { this.visible = e[e.length - 1].isIntersecting; }).observe(cv);
      this.setup(o.zone || "green_hell", o.range ? "range" : "menu");
    }

    resize() {
      const r = this.cv.getBoundingClientRect(), d = Math.min(3, window.devicePixelRatio || 1);
      if (!r.width || !r.height) return;
      const want = this.o.range ? Math.min(r.height / 130, r.width / 330) : Math.min(r.height / 270, r.width / 250);
      this.s = Math.max(1, Math.floor(want * d));
      this.cv.width = Math.round(r.width * d); this.cv.height = Math.round(r.height * d);
      this.css = this.s / d;
      this.VW = this.cv.width / this.s; this.VH = this.cv.height / this.s;
      const pad = this.o.pad ? this.o.pad() : 0;
      this.GY = Math.round(this.VH - (this.o.range ? 24 : Math.max(38, pad / this.css)));
      this.strip = null;
      if (this.p && this.mode === "menu") this.cam = Math.max(0, this.cam);
    }

    get playing() { return this.mode === "play"; }

    setup(zone, mode) {
      this.zone = by(SV.ZONES, zone); this.mode = mode; this.paused = false;
      this.en = []; this.shots = []; this.fx = []; this.tasks = []; this.plats = []; this.barrels = []; this.drops = []; this.allies = []; this.nums = [];
      this.boss = null; this.beams = []; this.kills = 0; this.time = 0; this.cam = 0; this.shake = 0; this.strip = null; this.over = 0; this.tier = 0; this.lives = 3;
      this.keys = {}; this.pointer = null;
      const ch = by(SV.CHARS, this.hero);
      this.p = { x: 60, y: 0, vx: 0, vy: 0, w: 14, h: 32, hp: ch.hp, max: ch.hp, face: 1, aim: 0, jumps: 0, ground: true, cd: 0, mag: 0, reload: 0, spin: 0, inv: 0, hurt: 0, kick: 0, muz: 0, sp: mode === "menu" ? 5 : 0, rage: 0, cloak: 0, shield: 0, armor: 0, dash: 0, nades: 3, an: 0, dead: 0, step: 0 };
      this.p.mag = this.W.mag;
      if (mode === "range") {
        this.L = 0; this.arena = 400;
        this.dummy(0); this.dummy(1);
        return;
      }
      this.L = mode === "menu" ? 900 : 1750;
      for (let x = 260; x < this.L - 120; x += rnd(170, 240)) {
        const n = 4 + (Math.random() * 3 | 0), y = -(Math.random() < .6 ? 56 : 80);
        this.plats.push({ x, y, w: n * T });
        if (Math.random() < .35) this.plats.push({ x: x + n * T + 24, y: y - 48, w: 4 * T });
        x += n * T;
      }
      this.arena = Math.max(this.VW, 420);
      this.plats.push({ x: this.L + this.arena * .16, y: -58, w: 5 * T }, { x: this.L + this.arena * .84 - 5 * T, y: -58, w: 5 * T });
      const gap = 120 / this.zone.density;
      for (let x = 330; x < this.L - 60; x += rnd(gap * .75, gap * 1.3)) {
        const id = this.zone.enemies[Math.random() * this.zone.enemies.length | 0];
        const pl = this.plats.find(q => x > q.x + 8 && x < q.x + q.w - 8);
        this.spawn(id, x, pl && Math.random() < .55 && !["zombie", "crawler", "heavy"].includes(id) ? pl : null);
        if (Math.random() < .22) this.barrels.push({ x: x + 34, y: 0, hp: 20 });
      }
      this.emit();
    }

    get W() { return by(SV.WEAPONS, this.weapon); }
    get C() { return by(SV.CHARS, this.hero); }

    dummy(i) {
      const e = this.spawn(i ? "heavy" : "rifleman", 0, null);
      e.x = 60 + (i ? 185 : 130); e.dummy = i + 1; e.hp = e.max = 260; e.awake = true;
    }

    spawn(id, x, pl) {
      const d = SV.ENEMIES[id];
      const e = { id, d, x, y: pl ? pl.y : d.flying ? -rnd(70, 105) : 0, vx: 0, vy: 0, w: d.size[0], h: d.size[1], hp: d.hp, max: d.hp, face: -1, cd: rnd(.4, 1.4), an: Math.random() * 4, anim: "idle", flash: 0, pl, base: 0, awake: false, shootT: 0, aimT: 0, dead: 0 };
      e.base = e.y;
      this.en.push(e);
      return e;
    }

    after(t, fn) { this.tasks.push({ t, fn }); }
    sfx(n, v) { if (this.mode === "play") Sound.play(n, v); }
    emit(ev, d) { if (this.o.on) this.o.on(ev || "state", d); }
    boom(x, y, big) {
      this.fx.push({ k: "explosion", x, y, t: 0, s: big ? 1.7 : 1 });
      this.shake = Math.max(this.shake, big ? 6 : 3);
      this.sfx(big ? "explosion_big" : "explosion", .3);
    }

    start(zone) {
      this.setup(zone, "play");
      Sound.unlock(); Sound.track("battle");
      this.emit();
    }
    menu(zone) { Sound.stop(); this.setup(zone || this.zone.id, "menu"); }
    pause(v) {
      if (!this.playing || this.paused === v) return;
      this.paused = v; this.keys = {}; this.pointer = null;
      if (v) Sound.pause(); else { Sound.unlock(); if (Sound.music) Sound.track(Sound.music.n); }
      this.emit("pause", v);
    }
    equip(hero, weapon) {
      if (hero && hero !== this.hero) { this.hero = hero; const r = this.p.hp / this.p.max; this.p.max = this.C.hp; this.p.hp = Math.max(1, r * this.p.max); }
      if (weapon) this.weapon = weapon;
      this.p.mag = this.W.mag; this.p.reload = 0; this.p.cd = .15;
      this.emit();
    }

    // -------------------------------------------------------------- hedefler
    foes() { return this.boss && !this.boss.dead ? [...this.en, this.boss] : this.en; }
    alive(e) { return e.hp > 0 && !e.dead; }
    onScreen(e, m = 0) { return e.x > this.cam - m && e.x < this.cam + this.VW + m; }
    mid(e) { return { x: e.x, y: e.y - e.h / 2 }; }
    target(range) {
      let best = null, bd = range;
      for (const e of this.foes()) {
        if (!this.alive(e) || !this.onScreen(e, -4) || e.y - e.h / 2 < -this.GY) continue;
        const d = Math.max(0, Math.hypot(e.x - this.p.x, e.y - e.h / 2 + 22 - this.p.y) - e.w / 2);
        if (d < bd) { bd = d; best = e; }
      }
      return best;
    }

    hit(e, dmg, x, y, dir) {
      if (!this.alive(e)) return;
      if (e.id === "shield" && dir && dir === -e.face && !e.dummy) dmg *= .35;
      e.hp -= dmg; e.flash = .06; e.awake = true;
      if (e.dummy) this.dealt = (this.dealt || 0) + dmg;
      if (x !== undefined && this.fx.length < 60) this.fx.push({ k: "hit_spark", x, y, t: 0 });
      if (this.nums.length < 24) this.nums.push({ x: e.x + rnd(-8, 8), y: e.y - e.h - 4, v: Math.round(dmg), t: 0 });
      if (e.hp > 0) { this.sfx("enemy_hit", .1); return; }
      e.dead = .001;
      if (e.dummy) { this.after(.9, () => { this.en = this.en.filter(q => q !== e); this.dummy(e.dummy - 1); }); return; }
      if (e.isBoss) return this.bossDown();
      this.kills++;
      this.sfx("enemy_death", .22);
      if (e.d.flying || e.d.static) this.boom(e.x, e.y - e.h / 2);
      if (Math.random() < .2) this.drops.push({ k: "health", x: e.x, y: e.y - 10, vy: -120, t: 0 });
      else this.drops.push({ k: "coin", x: e.x, y: e.y - 10, vy: -140, t: 0 });
    }

    blast(x, y, r, dmg, own) {
      this.boom(x, y, r > 60);
      if (own) {
        for (const e of this.foes()) if (Math.hypot(e.x - x, e.y - e.h / 2 - y) < r + e.w / 2) this.hit(e, dmg);
      } else if (Math.hypot(this.p.x - x, this.p.y - 16 - y) < r) this.hurt(dmg);
      for (const b of this.barrels) if (b.hp > 0 && Math.hypot(b.x - x, b.y - 10 - y) < r + 6) { b.hp = 0; this.after(.12, () => this.blast(b.x, b.y - 10, 62, 90, true)); }
      this.barrels = this.barrels.filter(b => b.hp > 0);
    }

    hurt(dmg) {
      const p = this.p;
      if (this.mode !== "play" || p.inv > 0 || p.shield > 0 || p.dash > 0 || p.dead || this.over) return;
      p.hp -= dmg * .75 * (p.armor > 0 ? .5 : 1);
      p.hurt = .16; p.inv = .3; this.shake = Math.max(this.shake, 2);
      this.sfx("hurt", .25);
      if (p.hp <= 0) {
        p.hp = 0; p.dead = .001; p.an = 0; this.lives--;
        this.sfx("player_death", .35);
        if (this.lives > 0) this.after(1.3, () => { p.dead = 0; p.hp = p.max; p.inv = 2.5; p.vy = 0; p.y = Math.min(p.y, 0); p.nades = Math.max(p.nades, 2); });
        else this.after(1.1, () => this.finish(false));
      }
    }

    finish(win) {
      if (this.over) return;
      this.over = 1;
      Sound.stop();
      this.sfx(win ? "level_complete" : "level_fail", .4);
      this.emit("end", { win, kills: this.kills, time: this.time, zone: this.zone.id });
    }

    // -------------------------------------------------------------- oyuncu ateşi
    fire(aim) {
      const p = this.p, w = this.W, rage = p.rage > 0;
      if (p.cd > 0 || p.reload > 0) return;
      if (w.spinup && p.spin < w.spinup) return;
      p.cd = 1 / (w.rate * (rage ? 1.6 : 1));
      const dmg = w.damage * this.C.damage * (rage ? 1.3 : 1) * (p.cloak > 0 ? 1.5 : 1);
      const shot = () => {
        if (p.dead) return;
        const a0 = p.world, ca = Math.cos(a0), sa = Math.sin(a0), m = w.muzzle[0] - 12;
        const ox = p.x + p.face + ca * m, oy = p.y - 23 + sa * m;
        p.kick = Math.min(4, 1 + w.shake); p.muz = 3;
        if (w.shake > 1) this.shake = Math.max(this.shake, w.shake);
        this.sfx(w.sound, .16);
        if (w.kind === "beam") {
          for (const e of this.foes()) {
            if (!this.alive(e)) continue;
            const q = this.mid(e), t = (q.x - ox) * ca + (q.y - oy) * sa, off = Math.abs((q.x - ox) * sa - (q.y - oy) * ca);
            if (t > 0 && t < w.range && off < Math.max(e.w, e.h) / 2) this.hit(e, dmg, q.x, q.y);
          }
          this.fx.push({ k: "beam", x: ox, y: oy, a: a0, len: w.range, t: 0, col: w.glow, wd: 5 });
          return;
        }
        for (let i = 0; i < w.pellets; i++) {
          const a = a0 + rnd(-1, 1) * w.spread * Math.PI / 360;
          this.shots.push({ own: 1, x: ox, y: oy, vx: Math.cos(a) * w.speed, vy: Math.sin(a) * w.speed - (w.kind === "grenade" ? 130 : 0), dmg, life: w.range / w.speed * (w.kind === "grenade" ? 2 : 1), n: w.projectile, splash: w.splash, pierce: w.pierce || 0, g: w.kind === "grenade" ? 600 : 0, hits: new Set() });
        }
      };
      p.world = aim;
      shot();
      for (let i = 1; i < (w.burst || 1); i++) this.after(i * .06, shot);
      if (--p.mag <= 0) { p.reload = w.reload; this.sfx("reload", .25); }
    }

    grenade() {
      const p = this.p;
      if (!p.nades || p.dead || !this.playing) return;
      p.nades--;
      this.sfx("grenade_throw", .3);
      this.shots.push({ own: 1, x: p.x, y: p.y - 28, vx: p.face * 230 + p.vx * .4, vy: -230, dmg: 90, life: 1.6, n: "grenade", splash: 60, g: 700, pierce: 0, hits: new Set() });
    }

    special() {
      const p = this.p, c = this.C;
      if (p.sp > 0 || p.dead || this.mode === "range") return;
      p.sp = c.cd;
      this.sfx("special", .35);
      const near = r => this.foes().filter(e => this.alive(e) && this.onScreen(e) && Math.abs(e.x - p.x) < r + e.w / 2);
      const ring = (col, r) => this.fx.push({ k: "ring", x: p.x, y: p.y - 18, r, t: 0, col });
      switch (c.special) {
        case "rage": p.rage = 8; ring("#ff8a2a", 40); break;
        case "dash": p.dash = .28; p.dashHits = new Set(); break;
        case "shield": p.shield = 5; break;
        case "cloak": p.cloak = 6; ring("#c8d4e4", 36); break;
        case "deadeye": {
          const t = this.target(900), a = t ? Math.atan2(t.y - t.h / 2 - (p.y - 22), t.x - p.x) : p.face > 0 ? 0 : Math.PI;
          for (const e of this.foes()) {
            const q = this.mid(e), dx = q.x - p.x, dy = q.y - (p.y - 22);
            if (this.alive(e) && dx * Math.cos(a) + dy * Math.sin(a) > 0 && Math.abs(dx * Math.sin(a) - dy * Math.cos(a)) < Math.max(e.w, e.h) / 2 + 4) this.hit(e, 400, q.x, q.y);
          }
          this.fx.push({ k: "beam", x: p.x, y: p.y - 22, a, len: 900, t: 0, col: "#ffc820", wd: 9 });
          this.shake = 7; break;
        }
        case "turret": this.allies.push({ x: p.x + p.face * 22, y: p.y, t: 12, cd: 0, a: p.face > 0 ? 0 : Math.PI }); break;
        case "shadow_strike": {
          const ts = near(260).sort((a, b) => dist(a, p) - dist(b, p)).slice(0, 5);
          p.inv = Math.max(p.inv, .15 * ts.length + .4);
          ts.forEach((e, i) => this.after(i * .12, () => {
            if (!this.alive(e)) return;
            ring("#8a2ad0", 24);
            p.x = clamp(e.x - e.face * -14, this.minX(), this.maxX()); p.y = Math.min(0, e.y); p.vy = 0;
            this.hit(e, 120, e.x, e.y - e.h / 2);
          }));
          break;
        }
        case "nova_blast": near(150).forEach(e => { this.hit(e, 150, e.x, e.y - e.h / 2); if (!e.isBoss) e.vx = Math.sign(e.x - p.x) * 200; }); ring("#22d8ff", 150); this.shake = 6; break;
        case "airstrike": for (let i = 0; i < 8; i++) this.after(.25 + i * .13, () => this.shots.push({ own: 1, x: p.x + p.face * (50 + i * 28), y: -this.GY - 10, vx: p.face * 40, vy: 420, dmg: 90, life: 3, n: "rocket", splash: 48, g: 0, pierce: 0, hits: new Set() })); break;
        case "ground_slam": near(170).filter(e => e.y > p.y - 70).forEach(e => this.hit(e, 200, e.x, e.y - e.h / 2)); p.armor = 4; this.shake = 9; this.sfx("explosion_big", .3);
          this.fx.push({ k: "slam", x: p.x, y: p.y, t: 0 }); break;
      }
    }

    // -------------------------------------------------------------- güncelleme
    minX() { return this.boss ? this.L + 12 : this.mode === "play" ? Math.max(14, this.cam + 10) : 14; }
    maxX() { return this.boss ? this.L + this.arena - 12 : this.L + this.arena - 12; }

    bot() {
      const p = this.p, k = this.keys;
      const t = this.target(230);
      k.fire = !!t;
      const near = t && Math.abs(t.x - p.x) < 95;
      k.right = !near || (this.boss && p.x < this.L + this.arena * .28); k.left = false;
      if (this.boss) k.right = p.x < this.L + this.arena * .28;
      if (p.ground && (Math.random() < .008 || this.shots.some(s => !s.own && Math.abs(s.x - p.x) < 50 && Math.abs(s.y - p.y + 16) < 14 && Math.random() < .2))) this.jump();
      if (t && Math.random() < .004) this.special();
    }

    jump() {
      const p = this.p;
      if (p.dead || p.jumps >= 2) return;
      const j = this.C.jump * (this.zone.gravity < 1 ? .88 : 1);
      p.vy = -j * (p.jumps ? .95 : 1); p.jumps++; p.ground = false;
      this.sfx("jump", .16);
    }

    step(dt) {
      this.t += dt;
      const p = this.p, W = this.W, C = this.C;
      if (!this.over) this.time += dt;
      for (const t of this.tasks) t.t -= dt;
      const due = this.tasks.filter(t => t.t <= 0);
      if (due.length) { this.tasks = this.tasks.filter(t => t.t > 0); due.forEach(t => t.fn()); }
      if (this.mode === "menu") this.bot();
      if (this.mode === "range") { this.keys = { fire: this.en.some(e => this.alive(e)) }; }
      const k = this.keys;
      for (const n of ["cd", "inv", "hurt", "rage", "cloak", "shield", "armor", "dash", "sp"]) p[n] = Math.max(0, p[n] - dt);
      p.kick = Math.max(0, p.kick - 20 * dt); p.muz = Math.max(0, p.muz - 60 * dt); p.an += dt;
      if (p.reload > 0 && (p.reload -= dt) <= 0) { p.reload = 0; p.mag = W.mag; }

      // hareket
      if (!p.dead) {
        const mv = (k.right ? 1 : 0) - (k.left ? 1 : 0);
        const sp = C.speed * 1.12 * (k.fire && W.move_penalty ? W.move_penalty : 1);
        const acc = p.ground ? 1100 * Math.max(.35, this.zone.friction) : 700;
        const goal = mv * sp;
        p.vx += clamp(goal - p.vx, -acc * dt, acc * dt);
        if (mv) p.face = mv;
        if (p.dash > 0) {
          p.vx = p.face * 520;
          for (const e of this.foes()) if (this.alive(e) && !p.dashHits.has(e) && Math.abs(e.x - p.x) < 20 + e.w / 2 && Math.abs(e.y - p.y) < 50) { p.dashHits.add(e); this.hit(e, 80, e.x, e.y - e.h / 2); }
        } else if (p.dashHits) { p.vx = 0; p.dashHits = null; }
        // nişan: imleç ya da otomatik
        let a = p.face > 0 ? 0 : Math.PI;
        if (k.fire) {
          if (this.pointer) a = Math.atan2(this.pointer.y - this.GY - (p.y - 22), this.pointer.x + this.cam - p.x);
          else {
            const t = this.target(Math.max(W.range + 30, 200));
            if (t) {
              const dx = t.x - p.x, dy = t.y - t.h / 2 - (p.y - 22);
              a = Math.atan2(dy - (W.kind === "grenade" ? Math.abs(dx) * .12 : 0), dx);
            }
          }
          p.face = Math.cos(a) >= 0 ? 1 : -1;
          p.spin += dt;
        } else p.spin = 0;
        p.aim = clamp(Math.atan2(Math.sin(a), Math.cos(a) * p.face), -1.57, 1.57);
        p.world = a;
        if (k.fire && !this.over) this.fire(a);
      } else { p.vx *= .9; p.dead += dt; }
      const py = p.y;
      p.vy += GRAV * this.zone.gravity * dt;
      p.x = clamp(p.x + p.vx * dt, this.minX(), this.maxX());
      p.y += p.vy * dt;
      p.ground = false;
      const land = y => { if (p.vy > 260) this.sfx("land", .12); p.y = y; p.vy = 0; p.ground = true; p.jumps = 0; };
      if (p.vy >= 0 && !k.down) for (const q of this.plats) if (p.x > q.x - 5 && p.x < q.x + q.w + 5 && py <= q.y + .01 && p.y >= q.y) { land(q.y); break; }
      if (p.y >= 0) land(0);
      if (!p.ground && !p.jumps) p.jumps = 1;

      // kamera ve boss girişi
      if (this.mode !== "range") {
        const lead = this.VW * (this.mode === "menu" ? (this.VW > 420 ? .55 : .3) : .38);
        let goal = clamp(p.x - lead, 0, this.L + this.arena - this.VW);
        if (this.boss) goal = clamp(goal, this.L, Math.max(this.L, this.L + this.arena - this.VW));
        this.cam += (goal - this.cam) * Math.min(1, dt * (this.boss ? 3 : 7));
        if (!this.boss && p.x > this.L + 40) this.enterBoss();
      }

      for (const e of this.en) this.enemy(e, dt);
      this.en = this.en.filter(e => !(e.dead > 1.2 && !e.dummy) && (e.x > this.cam - 260 || e.dummy));
      if (this.boss) this.bossStep(this.boss, dt);
      this.moveShots(dt);

      for (const a of this.allies) {
        a.t -= dt; a.cd -= dt;
        let b = null, bd = 260;
        for (const e of this.foes()) if (this.alive(e) && this.onScreen(e) && dist(e, a) < bd) { bd = dist(e, a); b = e; }
        if (b) {
          a.a = Math.atan2(b.y - b.h / 2 - a.y + 18, b.x - a.x);
          if (a.cd <= 0) { a.cd = .14; this.shots.push({ own: 1, x: a.x + Math.cos(a.a) * 14, y: a.y - 18 + Math.sin(a.a) * 14, vx: Math.cos(a.a) * 600, vy: Math.sin(a.a) * 600, dmg: 11, life: .5, n: "bullet", pierce: 0, g: 0, hits: new Set() }); this.sfx("shoot_smg", .08); }
        }
      }
      this.allies = this.allies.filter(a => a.t > 0);

      for (const d of this.drops) {
        d.t += dt; d.vy += 600 * dt; d.y += d.vy * dt;
        const fl = this.plats.find(q => d.x > q.x && d.x < q.x + q.w && d.y > q.y - 8 && d.y < q.y + 6);
        if (d.vy > 0 && fl) { d.y = fl.y - 7; d.vy = 0; } else if (d.y > -7) { d.y = -7; d.vy = 0; }
        if (!p.dead && Math.abs(d.x - p.x) < 20 && Math.abs(d.y - p.y + 14) < 28) {
          d.got = true;
          if (d.k === "health") { p.hp = Math.min(p.max, p.hp + 30); this.sfx("special", .12); }
          else { this.sfx("coin", .18); if (Math.random() < .12) p.nades = Math.min(5, p.nades + 1); }
        }
      }
      this.drops = this.drops.filter(d => !d.got && d.t < 14);
      for (const f of this.fx) f.t += dt;
      this.fx = this.fx.filter(f => f.t < (f.k === "explosion" ? .55 : f.k === "hit_spark" ? .16 : f.k === "beam" ? .18 : .4));
      for (const n of this.nums) n.t += dt;
      this.nums = this.nums.filter(n => n.t < .6);
      this.shake = Math.max(0, this.shake - 22 * dt);
      if (this.mode === "menu" && (this.time > 45 || (this.over && (this.over += dt) > 3))) this.setup(this.zone.id, "menu");
    }

    see() { return this.p.cloak <= 0 && !this.p.dead && this.mode !== "range"; }
    foeShot(e, a, sp, dmg, n = "enemy_bullet", o = {}) {
      this.shots.push({ x: o.x ?? e.x + Math.cos(a) * 18, y: o.y ?? e.y - (e.id === "turret" ? 16 : e.h * .7) + Math.sin(a) * 10, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, dmg, life: o.life || 2.2, n, g: o.g || 0, splash: o.splash, home: o.home, own: 0 });
    }

    enemy(e, dt) {
      e.an += dt; e.flash = Math.max(0, e.flash - dt);
      if (e.dead) { if (e.dead < .01) e.an = 0; e.dead += dt; if (e.d.flying && !e.dummy) e.y = Math.min(0, e.y + 160 * dt); return; }
      if (e.dummy) { e.anim = "idle"; return; }
      const p = this.p, dx = p.x - e.x, ad = Math.abs(dx), b = e.d.behavior;
      if (!e.awake && ad < e.d.detect + 40 && this.onScreen(e, 10)) e.awake = true;
      e.cd -= dt; e.shootT = Math.max(0, e.shootT - dt);
      e.vx *= Math.pow(.02, dt);
      e.anim = "idle";
      if (e.awake && this.see()) {
        e.face = dx > 0 ? 1 : -1;
        const a = Math.atan2(p.y - 16 - (e.y - e.h * .6), dx);
        e.a = a;
        const go = v => { e.x += v * dt; e.anim = "run"; };
        if (b === "melee" || b === "zombie" || b === "crawler") {
          if (ad > 16) go(e.face * e.d.speed);
          else if (e.cd <= 0 && Math.abs(p.y - e.y) < 34) { e.cd = e.d.cooldown; e.shootT = .25; this.hurt(e.d.damage); }
        } else {
          if (e.d.flying) { e.y = e.base + Math.sin(this.t * 2 + e.x * .01) * 10; }
          if (ad > e.d.range * .85 && !e.d.static) go(e.face * e.d.speed);
          if (e.cd <= 0 && ad < e.d.range + 40 && this.onScreen(e, -6)) {
            if (b === "sniper") {
              e.cd = e.d.cooldown; e.aimT = .75;
              this.after(.75, () => { if (this.alive(e)) { this.foeShot(e, e.a, e.d.proj_speed, e.d.damage); e.shootT = .2; this.sfx("shoot_sniper", .12); } });
            } else if (b === "grenadier") {
              e.cd = e.d.cooldown; e.shootT = .3;
              const tt = .95;
              this.shots.push({ x: e.x, y: e.y - 30, vx: dx / tt, vy: (p.y - 6 - e.y + 30) / tt - 300 * tt, g: 600, dmg: e.d.damage, splash: 34, life: 3, n: "grenade", own: 0 });
              this.sfx("grenade_throw", .15);
            } else {
              e.cd = e.d.cooldown + rnd(.2, .8);
              const n = e.d.burst || 1, fl = b === "flamer";
              for (let i = 0; i < n; i++) this.after(i * e.d.burst_gap, () => {
                if (!this.alive(e)) return;
                e.shootT = .15;
                this.foeShot(e, e.a + rnd(-.07, .07) * (fl ? 3 : 1), e.d.proj_speed * .8, e.d.damage, e.d.projectile, { life: fl ? .55 : 2 });
                if (!fl) this.sfx("enemy_shoot", .08);
              });
            }
          }
        }
      }
      e.aimT = Math.max(0, e.aimT - dt);
      e.x += e.vx * dt;
      if (e.pl) e.x = clamp(e.x, e.pl.x + 6, e.pl.x + e.pl.w - 6);
      if (this.boss) e.x = clamp(e.x, this.L + 8, this.L + this.arena - 8);
      if (e.shootT > 0) e.anim = "shoot";
    }

    // -------------------------------------------------------------- boss
    enterBoss() {
      const id = this.zone.boss, d = SV.BOSSES[id], sc = d.scale;
      this.en = this.en.filter(e => e.x > this.L);
      const hov = d.move === "hover";
      this.boss = { id, d, isBoss: true, sc, w: (d.box[2] - d.box[0]) * .72 * sc, h: (d.box[3] - d.box[1]) * .92 * sc, x: this.L + this.arena + 60, y: hov ? -Math.min(105, this.GY * .5) : 0, home: hov ? -Math.min(105, this.GY * .5) : 0, hp: d.hp * (this.mode === "menu" ? .5 : 1), max: d.hp * (this.mode === "menu" ? .5 : 1), face: -1, an: 0, anim: 0, flash: 0, st: "enter", t: 1.6, cd: 0, last: "", ph: 0, vx: 0, dead: 0 };
      this.sfx("boss_roar", .4);
      if (this.mode === "play") Sound.track("boss");
      this.shake = 5;
      this.emit("boss");
    }

    bossDown() {
      const b = this.boss;
      b.dead = .001; b.anim = 0;
      this.en.forEach(e => this.alive(e) && this.hit(e, 9999));
      this.shots = this.shots.filter(s => s.own); this.beams = [];
      for (let i = 0; i < 9; i++) this.after(i * .17, () => this.boom(b.x + rnd(-.5, .5) * b.w, b.y - rnd(.1, 1) * b.h, i > 6));
      this.after(2.1, () => this.mode === "menu" ? (this.over = .01) : this.finish(true));
    }

    bossStep(b, dt) {
      b.an += dt; b.flash = Math.max(0, b.flash - dt);
      if (b.dead) { b.dead += dt; if (b.d.move === "hover") b.y = Math.min(0, b.y + 90 * dt); return; }
      const p = this.p, dx = p.x - b.x, lo = this.L + b.w * .5, hi = this.L + this.arena - b.w * .5;
      b.t -= dt;
      let ph = 0;
      b.d.phases.forEach((q, i) => { if (b.hp / b.max <= q.at) ph = i; });
      if (ph !== b.ph) { b.ph = ph; this.sfx("boss_roar", .35); this.shake = 6; this.fx.push({ k: "ring", x: b.x, y: b.y - b.h / 2, r: 110, t: 0, col: "#ff4a3a" }); this.emit("phase", ph); }
      const P = b.d.phases[ph];
      if (b.st === "enter") {
        b.x += (hi - 6 - b.x) * Math.min(1, dt * 2.4); b.anim = 1;
        if (b.t <= 0) { b.st = "move"; b.t = .8; }
        return;
      }
      if (b.st !== "charge") b.face = dx > 0 ? 1 : -1;
      if (b.st === "move") {
        b.anim = 1;
        const sp = b.d.speed * P.speed;
        if (b.d.move === "hover") { b.x += clamp(p.x + Math.sin(this.t * .7) * 130 - b.x, -sp * dt, sp * dt); b.y = b.home + Math.sin(this.t * 1.8) * 9; }
        else if (Math.abs(dx) > b.w * .5 + 70) b.x += b.face * sp * dt;
        if (b.t <= 0) {
          let a; const l = P.attacks;
          do a = l[Math.random() * l.length | 0]; while (l.length > 1 && a === b.last);
          b.last = a; b.st = "attack"; b.t = 1.1; b.anim = 2;
          this.attack(b, a);
        }
      } else if (b.st === "charge") {
        b.anim = 1; b.x += b.vx * dt;
        if (b.x < lo || b.x > hi) { b.t = 0; this.shake = 5; }
        if (b.t <= 0) { b.st = "move"; b.t = P.pause; }
      } else if (b.t <= 0) { b.st = "move"; b.t = P.pause * rnd(.8, 1.2); }
      b.x = clamp(b.x, lo, hi);
      if (!p.dead && Math.abs(p.x - b.x) < b.w * .42 + 5 && p.y > b.y - b.h * .85 && p.y - 30 < b.y) this.hurt(b.d.contact);
      for (const l of this.beams) {
        l.t += dt;
        if (l.t < .7) continue;
        l.a = l.from + (l.to - l.from) * Math.min(1, (l.t - .7) / 1.3);
        const X = p.x - b.x, Y = p.y - 16 - (b.y - b.h * .55), al = X * Math.cos(l.a) + Y * Math.sin(l.a), off = Math.abs(X * Math.sin(l.a) - Y * Math.cos(l.a));
        if (al > 0 && off < 11) this.hurt(16);
      }
      this.beams = this.beams.filter(l => l.t < 2);
    }

    attack(b, a) {
      const p = this.p, up = b.y - b.h * .55, on = fn => () => { if (!b.dead) fn(); };
      const aim = () => Math.atan2(p.y - 16 - up, p.x - b.x), mx = () => b.x + b.face * b.w * .45;
      const from = (o = {}) => Object.assign({ x: mx(), y: b.y - b.h * .55 }, o);
      switch (a) {
        case "aimed_burst": for (let i = 0; i < 6; i++) this.after(.25 + i * .11, on(() => { this.foeShot(b, aim() + rnd(-.05, .05), 250, 9, "enemy_bullet", from()); this.sfx("enemy_shoot", .12); })); break;
        case "rockets": for (let i = 0; i < 3; i++) this.after(.3 + i * .25, on(() => { this.foeShot(b, -Math.PI / 2 + b.face * (.5 + i * .25), 170, 16, "rocket", from({ y: b.y - b.h * .85, home: 2.6, splash: 26, life: 3.4 })); this.sfx("shoot_rocket", .15); })); break;
        case "bombs": for (let i = 0; i < 5; i++) this.after(.2 + i * .2, on(() => this.foeShot(b, Math.PI / 2, 30, 18, "bomb", { x: b.x + rnd(-60, 60), y: b.y, g: 420, splash: 30, life: 4 }))); break;
        case "spray": for (let i = 0; i < 11; i++) this.after(.25 + i * .05, on(() => { this.foeShot(b, aim() + (i - 5) * .11, 190, 8, "enemy_bullet", from()); this.sfx("enemy_shoot", .1); })); break;
        case "summon": if (this.en.filter(e => this.alive(e)).length < 3) for (let i = 0; i < 2; i++) { const e = this.spawn(b.d.summon, this.L + (i ? this.arena - 16 : 16), null); e.awake = true; this.fx.push({ k: "ring", x: e.x, y: e.y - 16, r: 26, t: 0, col: "#ff8a2a" }); } break;
        case "cannon": this.after(.45, on(() => { this.foeShot(b, aim(), 290, 24, "bomb", from({ splash: 34 })); this.shake = 4; this.sfx("shoot_gl", .3); })); break;
        case "charge": b.t = 9; this.after(.55, on(() => { b.st = "charge"; b.t = 1.1; b.vx = b.face * 230; })); break;
        case "slam": this.after(.5, on(() => { this.shake = 7; this.sfx("explosion_big", .25); for (const d of [-1, 1]) this.shots.push({ x: b.x + d * b.w * .3, y: -8, vx: d * 170, vy: 0, dmg: 18, life: 2.4, n: "wave", g: 0, own: 0 }); })); break;
        case "toxic_spit": for (let i = 0; i < 4; i++) this.after(.25 + i * .14, on(() => { const tt = 1.05, tx = p.x + rnd(-50, 50); this.shots.push({ x: mx(), y: up - 10, vx: (tx - mx()) / tt, vy: (-6 - up + 10) / tt - 250 * tt, g: 500, dmg: 14, life: 3, n: "toxic", own: 0 }); })); break;
        case "ice_rain": for (let i = 0; i < 10; i++) this.after(.4 + i * .13, on(() => this.shots.push({ x: p.x + rnd(-90, 90), y: -Math.min(this.GY, 230), vx: 0, vy: 90, g: 260, dmg: 13, life: 3, n: "ice_shard", own: 0 }))); break;
        case "orb_ring": for (let r = 0; r < 2; r++) this.after(.35 + r * .5, on(() => { for (let i = 0; i < 12; i++) this.foeShot(b, (i + r * .5) * Math.PI / 6, 115, 12, "boss_orb", { x: b.x, y: up, life: 4 }); this.sfx("shoot_energy", .2); })); break;
        case "laser_sweep": { const s = b.face, c0 = s > 0 ? 0 : Math.PI, hv = b.d.move === "hover"; b.t = 2.1; this.beams.push({ t: 0, a: c0 + s * (hv ? 1.35 : .28), from: c0 + s * (hv ? 1.35 : .28), to: c0 + s * (hv ? .25 : -.45) }); this.sfx("shoot_laser", .3); break; }
      }
    }

    moveShots(dt) {
      const p = this.p, foes = this.foes();
      for (const s of this.shots) {
        s.life -= dt; s.vy += (s.g || 0) * dt;
        if (s.home > 0) {
          s.home -= dt;
          const a = Math.atan2(s.vy, s.vx), want = Math.atan2(p.y - 16 - s.y, p.x - s.x);
          let da = want - a; da = Math.atan2(Math.sin(da), Math.cos(da));
          const na = a + clamp(da, -2.3 * dt, 2.3 * dt);
          s.vx = Math.cos(na) * 170; s.vy = Math.sin(na) * 170;
        }
        const n = Math.max(1, Math.ceil(Math.hypot(s.vx, s.vy) * dt / 8));
        for (let i = 0; i < n && s.life > 0; i++) {
          s.x += s.vx * dt / n; s.y += s.vy * dt / n;
          let bang = false;
          if (s.own) {
            for (const e of foes) if (this.alive(e) && !s.hits.has(e) && Math.abs(s.x - e.x) < e.w / 2 + 3 && s.y < e.y + 2 && s.y > e.y - e.h - 3) {
              s.hits.add(e);
              if (s.splash) { bang = true; break; }
              this.hit(e, s.dmg, s.x, s.y, Math.sign(s.vx));
              if (s.pierce-- <= 0) { s.life = 0; break; }
            }
            if (!bang && s.life > 0) for (const b of this.barrels) if (Math.abs(s.x - b.x) < 9 && s.y > b.y - 20) { b.hp -= s.dmg; if (b.hp <= 0) { this.barrels = this.barrels.filter(q => q !== b); this.after(.02, () => this.blast(b.x, b.y - 10, 62, 90, true)); } s.life = 0; if (s.splash) bang = true; break; }
          } else if (!p.dead && Math.abs(s.x - p.x) < p.w / 2 + 3 && s.y < p.y && s.y > p.y - p.h) {
            if (s.splash) bang = true; else { this.hurt(s.dmg); if (s.n !== "wave") s.life = 0; }
          }
          if (s.y > -1 && s.n !== "wave") { if (s.splash) bang = true; else s.life = 0; }
          if (bang) { s.life = 0; this.blast(s.x, s.y, s.splash, s.dmg, s.own); }
        }
        if (s.life <= 0 && s.life > -dt * 1.01 && s.splash && s.n !== "bomb" && !s.done && s.y < -1 && s.life !== 0) this.blast(s.x, s.y, s.splash, s.dmg, s.own);
      }
      this.shots = this.shots.filter(s => s.life > 0 && s.y > -this.GY - 60);
    }

    // -------------------------------------------------------------- çizim
    layer(n, par) {
      const i = img(n), c = this.c;
      if (!ok(i)) return;
      const x0 = -((this.cam * par) % 640), y = this.GY - 352;
      for (let x = Math.floor(x0); x < this.VW; x += 640) c.drawImage(i, x, y);
    }

    ground() {
      const i = img(this.zone.id + "_tiles");
      if (!ok(i)) return null;
      const cv = document.createElement("canvas"), h = Math.ceil(this.VH - this.GY) + 1;
      cv.width = Math.ceil(this.VW / T + 2) * T; cv.height = h;
      const x = cv.getContext("2d");
      for (let a = 0; a < cv.width; a += T) for (let b = 0; b < h; b += T) x.drawImage(i, b ? T : 0, 0, T, T, a, b, T, T);
      const g = x.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, "rgba(13,24,48,0)"); g.addColorStop(1, "rgba(13,24,48,.72)");
      x.fillStyle = g; x.fillRect(0, 4, cv.width, h);
      return cv;
    }

    draw() {
      const c = this.c, z = this.zone, p = this.p;
      if (!this.VW) return;
      c.setTransform(this.s, 0, 0, this.s, 0, 0);
      c.imageSmoothingEnabled = false;
      c.fillStyle = z.top; c.fillRect(0, 0, this.VW, this.VH);
      this.layer(z.id + "_sky", .03); this.layer(z.id + "_far", .18); this.layer(z.id + "_near", .45);
      const cam = Math.round(this.cam + (this.shake ? rnd(-1, 1) * this.shake * .5 : 0)), sy = this.shake ? Math.round(rnd(-1, 1) * this.shake * .4) : 0;
      if (!this.strip) this.strip = this.ground();
      if (this.strip) c.drawImage(this.strip, -(((cam % T) + T) % T), this.GY + sy);
      c.save();
      c.translate(-cam, this.GY + sy);
      const vis = (x, m = 80) => x > cam - m && x < cam + this.VW + m;
      const tl = z.id + "_tiles";
      for (const q of this.plats) if (q.x + q.w > cam && q.x < cam + this.VW) for (let a = 0; a < q.w; a += T) spr(c, tl, (a === 0 ? 4 : a >= q.w - T ? 6 : 5) * T, 0, T, T, q.x + a, q.y);
      for (const b of this.barrels) if (vis(b.x)) spr(c, "barrel", 0, 0, 16, 20, b.x - 8, b.y - 20);
      for (const a of this.allies) {
        spr(c, "deploy_turret", 0, 0, 24, 20, Math.round(a.x - 12), Math.round(a.y - 20));
        c.save(); c.translate(a.x, a.y - 18); c.rotate(a.a); spr(c, "turret_barrel", 0, 0, 28, 12, -6, -6); c.restore();
      }
      for (const d of this.drops) d.k === "coin" ? spr(c, "coin", (d.t * 10 | 0) % 6 * 12, 0, 12, 12, Math.round(d.x - 6), Math.round(d.y - 6)) : (i => ok(i) && c.drawImage(i, Math.round(d.x - i.naturalWidth / 2), Math.round(d.y + 7 - i.naturalHeight)))(img(d.k));

      for (const e of this.en) if (vis(e.x)) {
        const an = e.dead ? "death" : e.anim, r = ROWS[an], f = e.dead ? Math.min(5, e.dead * 10 | 0) : (e.an * r[2] | 0) % r[1];
        c.save();
        c.translate(Math.round(e.x), Math.round(e.y));
        if (e.dead > .8) c.globalAlpha = clamp((1.2 - e.dead) / .4, 0, 1);
        c.save(); c.scale(e.face, 1);
        spr(c, e.id + "_sheet", f * 48, r[0] * 48, 48, 48, -24, e.d.flying && e.id === "drone" ? -31 : -46, e.flash > 0);
        c.restore();
        if (e.id === "turret" && !e.dead) { c.translate(0, -17); c.rotate(e.a === undefined ? Math.PI : e.a); spr(c, "turret_barrel", 0, 0, 28, 12, -6, -6, e.flash > 0); }
        c.restore();
        if (e.aimT > 0) { c.strokeStyle = `rgba(255,60,50,${.35 + .4 * (1 - e.aimT)})`; c.lineWidth = 1; c.beginPath(); c.moveTo(e.x, e.y - 21); c.lineTo(e.x + Math.cos(e.a) * 420, e.y - 21 + Math.sin(e.a) * 420); c.stroke(); }
        if (!e.dead && e.hp < e.max) { c.fillStyle = "#0d1830"; c.fillRect(Math.round(e.x) - 11, Math.round(e.y - e.h - 10), 22, 4); c.fillStyle = "#e0302a"; c.fillRect(Math.round(e.x) - 10, Math.round(e.y - e.h - 9), 20 * e.hp / e.max, 2); }
      }

      const b = this.boss;
      if (b && b.dead < 2) {
        const f = b.dead ? 0 : (b.an * 8 | 0) % 4;
        c.save();
        c.translate(Math.round(b.x), Math.round(b.y));
        if (b.dead) c.globalAlpha = clamp(2 - b.dead, 0, 1);
        c.scale(b.face * b.sc, b.sc);
        const oy = b.d.move === "hover" ? b.d.box[3] : b.d.box[3] - 1;
        spr(c, b.id + "_sheet", f * b.d.w, b.anim * b.d.h, b.d.w, b.d.h, -b.d.w / 2, -oy, b.flash > 0 || (b.dead && (b.dead * 14 | 0) % 2));
        c.restore();
        for (const l of this.beams) {
          const on = l.t > .7, y = b.y - b.h * .55;
          c.save(); c.translate(b.x, y); c.rotate(l.a);
          c.fillStyle = on ? "rgba(255,58,74,.45)" : "rgba(255,58,74,.5)"; c.fillRect(0, on ? -7 : -.5, 700, on ? 14 : 1);
          if (on) { c.fillStyle = "#fff0f0"; c.fillRect(0, -3, 700, 6); }
          c.restore();
        }
      }

      const an = p.dead ? "death" : p.hurt > 0 ? "hurt" : !p.ground ? "jump" : Math.abs(p.vx) > 12 ? "run" : "idle";
      const fr = p.dead ? p.dead * 10 | 0 : an === "jump" ? (p.vy < -120 ? 1 : p.vy < 120 ? 2 : 3) : p.an * ROWS[an][2] | 0;
      if (p.rage > 0 || p.armor > 0) { const i = img("aura"); if (ok(i)) { c.globalAlpha = .6 + .3 * Math.sin(this.t * 14); c.drawImage(i, p.x - 27, p.y - 46, 54, 54); c.globalAlpha = 1; } }
      if (!(p.inv > .3 && (this.t * 12 | 0) % 2)) {
        c.globalAlpha = p.cloak > 0 ? .35 : 1;
        SV.drawHero(c, this.hero, this.weapon, { x: p.x, y: p.y, face: p.face, anim: an, frame: fr, aim: p.aim, kick: p.kick, muzzle: p.muz, flash: p.dash > 0 });
        c.globalAlpha = 1;
      }
      if (p.shield > 0 && (p.shield > 1 || (this.t * 10 | 0) % 2)) spr(c, "shield_bubble", 0, 0, 56, 56, Math.round(p.x - 28), Math.round(p.y - 48));

      for (const s of this.shots) if (vis(s.x, 30)) {
        if (s.n === "wave") { spr(c, "shockwave", 64, 0, 64, 24, Math.round(s.x - 32), -23); continue; }
        const i = img(s.n);
        if (!ok(i)) continue;
        c.save(); c.translate(s.x, s.y); c.rotate(s.n === "ice_shard" ? 0 : Math.atan2(s.vy, s.vx));
        c.drawImage(i, -i.naturalWidth / 2, -i.naturalHeight / 2); c.restore();
      }
      for (const f of this.fx) {
        if (f.k === "explosion") { c.save(); c.translate(f.x, f.y); c.scale(f.s, f.s); spr(c, "explosion", Math.min(7, f.t / .55 * 8 | 0) * 64, 0, 64, 64, -32, -32); c.restore(); }
        else if (f.k === "hit_spark") spr(c, "hit_spark", Math.min(3, f.t / .04 | 0) * 16, 0, 16, 16, Math.round(f.x - 8), Math.round(f.y - 8));
        else if (f.k === "ring") { c.strokeStyle = f.col; c.globalAlpha = 1 - f.t / .4; c.lineWidth = 4; c.beginPath(); c.arc(f.x, f.y, f.r * Math.sqrt(f.t / .4), 0, 7); c.stroke(); c.globalAlpha = 1; }
        else if (f.k === "slam") { c.save(); c.translate(f.x, f.y); c.scale(3, 1.6); spr(c, "shockwave", Math.min(3, f.t * 10 | 0) * 64, 0, 64, 24, -32, -23); c.restore(); }
        else if (f.k === "beam") { c.save(); c.translate(f.x, f.y); c.rotate(f.a); c.globalAlpha = 1 - f.t / .18; c.fillStyle = f.col; c.fillRect(0, -f.wd / 2, f.len, f.wd); c.fillStyle = "#fff"; c.fillRect(0, -1, f.len, 2); c.restore(); }
      }
      if (this.mode !== "menu") {
        c.font = "8px 'Russo One', sans-serif"; c.textAlign = "center"; c.lineWidth = 2; c.strokeStyle = "#0d1830"; c.fillStyle = "#fff";
        for (const n of this.nums) { c.globalAlpha = 1 - n.t / .6; c.strokeText(n.v, n.x, n.y - n.t * 26); c.fillText(n.v, n.x, n.y - n.t * 26); }
        c.globalAlpha = 1;
      }
      c.restore();
    }

    frame(dt) {
      if (!this.visible || !this.VW) return;
      if (!this.paused && !(this.o.still && this.mode === "menu")) this.step(dt);
      this.draw();
      if (this.o.tick) this.o.tick(this);
    }
  }
  SV.Stage = Stage;

  const stages = SV.stages = [];
  let last = 0;
  SV.add = s => (stages.push(s), s);
  requestAnimationFrame(function loop(now) {
    const dt = Math.min(.034, (now - last) / 1000 || 0);
    last = now;
    for (const s of stages) s.frame(dt);
    requestAnimationFrame(loop);
  });
})();
