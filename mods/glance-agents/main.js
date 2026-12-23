// Glance agents: the focused Claude Code agent's subagents and background shells, as a little office.
// Each working subagent is a person typing at a desk, each background shell a retro terminal, and
// finished subagents go to the sofa. Data: probe.py, run on the agent's machine (through herdr-core
// for a remote one), reads the session from ~/.claude; the terminal's records say what still runs.
import { View, div, svg, image } from "gpui-kit";
import { v_flex, h_flex, ScrollHandle } from "gpui-base";
import { theme, props, settings, checking, exec, readTextFile, appHome, focused, terminals, layout, window as appWindow } from "herdr";
import { Detail } from "./detail.js";
import { motion, step, TICK_MS } from "./motion.js";

const ART = "mods/glance-agents/office";
const tint = (c, a) => (typeof c === "string" && c.length === 7 ? c + a : c);

// Geometry: sprites at 3/4 of their 3px grid. The office fills the panel's width: as many
// desks per row as fit (at least three), stretched to share the width. Set by fit() per render.
const K = 0.75, z = n => Math.round(n * K * 2) / 2;
const MIN_CELL = z(112), CELL_H = z(96);
let COLS = 4, CELL_W = MIN_CELL, W = COLS * CELL_W, SOFA_X = W - 98;
function fit(width) {
  W = Math.max(3 * MIN_CELL, Math.floor(width));
  COLS = Math.max(3, Math.floor(W / MIN_CELL));
  CELL_W = W / COLS;
  SOFA_X = W - 98;
}
const MIN_DESKS = 24;                 // the divider can squeeze the desks down to this
const MIN_CARD = 140;                 // and grow them until the card is this tall
const WALL = 34;                      // wall with windows and the clock
const BOSS_Y = WALL + 10;             // the main agent's row, clear of the wall
const TOP_H = BOSS_Y + CELL_H + 2;    // wall + the main agent's row
const MAX_ROWS = 3;                   // more desks than this scroll
const BOTTOM = 80;                    // shells and the lounge
const PERSON = { w: z(48), h: z(42) }, DESK = { w: z(72), h: z(48) };
const WALK = { duration: 1200, easing: "ease-in-out" };
const SEATS = 3;
const BRIEF_MS = 1400;                // a new subagent's briefing at the meeting table
const TABLE = { w: 90, h: 42.2 };

const SUMMARY_MS = 3000, DETAIL_MS = 2500;
const STALE_MS = 30 * 60 * 1000;      // a subagent silent this long without a record has stopped

const tool = step => step ? step.split(" · ")[0] : null;
const lookOf = id => { let h = 7; for (const c of String(id)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h % 6; };
const machineOf = address => { const i = address.lastIndexOf("/"); return i < 0 ? null : address.slice(0, i); };
const isClaude = t => Boolean(t) && (t.report?.app === "claude-code" || t.program?.key === "claude");
function findNode(n, id) {
  if (!n || typeof n !== "object") return null;
  if (n.id === id) return n;
  for (const c of n.children ?? []) { const f = findNode(c, id); if (f) return f; }
  return findNode(n.root, id);
}

// What `herdr-app check` renders: no processes are started there.
const FIXTURE = {
  session: { name: "check", startedAt: 0 }, main: { step: "Bash · npm test", tokens: 120000 },
  subs: [{ id: "a1", title: "Read the runner", type: "Explore", finished: false, start: 0, end: 0, step: "Read · a.ts", tokens: 9000 },
    { id: "a2", title: "Earlier work", type: "general-purpose", finished: true, start: 0, end: 0, tokens: 5000 }],
  shells: [{ id: "b1", title: "Dev server", command: "npm run dev", start: 0 }],
};

export default class GlanceAgents extends View {
  init(_props, cx) {
    this.scroll = ScrollHandle.new();
    this.now = Date.now();
    this.reset(null, cx);
    if (checking()) {
      this.target = { address: "t0", machine: null, pid: 1, status: "working", records: { a1: { state: "working" }, b1: { state: "working", title: "Dev server" } } };
      this.apply(FIXTURE, cx);
      return;
    }
    cx.spawn(async cx => {
      this.script = await readTextFile(`${appHome()}/mods/glance-agents/probe.py`);
      this.track(cx);
    });
    cx.timer.every(1000, cx => { this.now = Date.now(); this.info.now = this.now; this.track(cx); cx.notify(); });
    cx.timer.every(TICK_MS, cx => { if (motion.on) { motion.tick++; cx.notify(); } });
    cx.timer.every(SUMMARY_MS, cx => this.poll(cx));
    cx.timer.every(DETAIL_MS, cx => this.pollDetail(cx));
  }

  // Data --------------------------------------------------------------------------------------

  reset(target, cx) {
    this.target = target;
    this.session = null;
    this.mainInfo = { step: null, tokens: 0 };
    this.slots = []; this.subs = []; this.done = []; this.shells = [];
    this.shellInfo = new Map();
    this.arriving = new Set();   // at the edge for one frame, then they walk in
    this.walking = new Set();    // bob while they move
    this.leaving = new Map();    // id -> where they were sitting, while they walk out
    this.seating = new Set();    // just arrived at the lounge
    this.briefing = new Set();   // new ones at the meeting table, before they walk to their desk
    this.loaded = false;
    this.error = null;
    this.show("main", cx);
  }

  // Whether anyone can see the panel: polling a remote machine for nobody is waste.
  visible() {
    const root = layout(), panel = findNode(root, "panel"), body = findNode(root, "panel-body");
    const shown = !panel || (!panel.hidden && (!body || body.active === "glance-agents"));
    return shown && appWindow()?.visible !== false;
  }

  // Follows the focused agent (a Claude Code one); keeps the last one while focus is elsewhere.
  track(cx) {
    const all = terminals(), f = focused();
    let t = all.find(x => x.address === (f?.agent ?? f?.terminal));
    if (!isClaude(t)) t = this.target && all.find(x => x.address === this.target.address);
    if (!isClaude(t)) t = null;
    const pid = t?.foreground?.pid ?? null;
    if ((t?.address ?? null) !== (this.target?.address ?? null) || (t && pid !== this.target?.pid)) {
      this.reset(t ? { address: t.address, machine: machineOf(t.address), pid } : null, cx);
      this.wasVisible = false;
    }
    if (t) Object.assign(this.target, { status: t.status, records: t.records ?? {}, title: t.title, msg: t.report?.msg });
    // The office moves only while someone works and the window is in front: a still office costs nothing.
    const w = appWindow();
    const busy = ["working", "blocked"].includes(t?.status) || this.subs.length > 0 || this.shells.length > 0
      || this.briefing.size > 0 || this.walking.size > 0 || this.leaving.size > 0;
    motion.on = busy && w?.active !== false && w?.visible !== false;
    const vis = Boolean(t) && this.visible();
    if (vis && !this.wasVisible) { this.poll(cx, true); this.pollDetail(cx, true); if (this.info.tab === "activity") this.info.settle(cx); }
    this.wasVisible = vis;
  }

  async run(args) {
    const r = await exec("python3", ["-c", this.script, ...args.map(String)], { on: this.target.machine, timeout: 20000 });
    if (r.code !== 0) throw new Error((r.stderr || `exit ${r.code}`).trim().split("\n").at(-1));
    return JSON.parse(r.stdout);
  }

  poll(cx, now = false) {
    const target = this.target;
    if (!this.script || !target?.pid || this.busy || (!now && !this.visible())) return;
    const ids = Object.keys(target.records ?? {}).filter(id => id.startsWith("b") && !this.shellInfo.has(id));
    this.busy = true;
    cx.spawn(async cx => {
      try {
        const d = await this.run(["summary", target.pid, ids.join(",")]);
        if (this.target !== target) return;
        if (d.error) { this.error = d.error === "no-session" ? "No Claude Code session for this terminal" : d.error; this.session = null; }
        else { this.error = null; this.apply(d, cx); }
      } catch (e) {
        if (this.target === target) this.error = String(e?.message ?? e);
      } finally {
        this.busy = false;
        cx.notify();
      }
    });
  }

  // A summary in: who sits where, who walks to the sofa, which shells print.
  apply(d, cx) {
    const now = Date.now(), records = this.target?.records ?? {};
    this.session = d.session;
    this.mainInfo = d.main ?? this.mainInfo;
    for (const s of d.shells ?? []) this.shellInfo.set(s.id, s);
    const live = s => records[s.id]?.state === "working" || (!s.finished && (records[s.id] || now - s.end < STALE_MS));
    const working = (d.subs ?? []).filter(live);
    const finished = (d.subs ?? []).filter(s => !live(s)).sort((a, b) => b.end - a.end);
    const ids = new Set(working.map(s => s.id));

    // Leaving: they walk out to the right and turn up on the sofa.
    for (const s of this.subs.filter(s => !ids.has(s.id))) {
      this.slots[s.slot] = null;
      if (this.loaded) { this.leaving.set(s.id, { slot: s.slot, look: s.look }); this.seating.add(s.id); this.walking.add(s.id); }
    }
    const kept = new Map(this.subs.filter(s => ids.has(s.id)).map(s => [s.id, s]));
    const born = [];
    this.subs = working.sort((a, b) => a.start - b.start).map(s => {
      const old = kept.get(s.id);
      if (old) return Object.assign(old, s);
      let slot = this.slots.indexOf(null);
      if (slot < 0) { slot = this.slots.length; this.slots.push(null); }
      this.slots[slot] = s.id;
      if (this.loaded) born.push(s.id);
      return { ...s, slot, look: lookOf(s.id) };
    });
    while (this.slots.length && this.slots.at(-1) == null) this.slots.pop();
    this.done = finished.map(s => ({ ...s, look: lookOf(s.id) }));
    this.shells = Object.entries(records).filter(([id]) => id.startsWith("b")).map(([id, r]) => {
      const i = this.shellInfo.get(id) ?? {};
      return { id, title: r.title || i.title || "Background shell", command: i.command || "", start: i.start ?? null };
    });

    // New ones: a moment at the meeting table (when it fits), then a walk to the desk.
    const walkIn = (ids, cx) => {
      for (const id of ids) { this.arriving.add(id); this.walking.add(id); }
      if (!cx || checking()) return;
      cx.timer.after(50, cx => { for (const id of ids) this.arriving.delete(id); cx.notify(); });
      cx.timer.after(WALK.duration + 60, cx => { for (const id of ids) this.walking.delete(id); cx.notify(); });
    };
    if (born.length && this.table && cx && !checking()) {
      for (const id of born) this.briefing.add(id);
      cx.timer.after(BRIEF_MS, cx => {
        for (const id of born) this.briefing.delete(id);
        walkIn(born.filter(id => this.subs.some(s => s.id === id)), cx);
        cx.notify();
      });
    } else if (born.length) walkIn(born, cx);
    if (this.leaving.size && cx && !checking()) {
      const gone = [...this.leaving.keys()];
      cx.timer.after(50, cx => { this.seating.clear(); cx.notify(); });
      cx.timer.after(WALK.duration + 60, cx => { for (const id of gone) { this.walking.delete(id); this.leaving.delete(id); } cx.notify(); });
    }
    this.loaded = true;
    const next = this.describe(this.sel);
    if (next) this.info.d = next;
  }

  // What the card shows for someone, from the latest summary.
  describe(id) {
    const sub = this.subs.find(s => s.id === id), done = this.done.find(s => s.id === id), sh = this.shells.find(s => s.id === id);
    if (!this.target) return { kind: "none", title: "No agent" };
    if (id === "lounge") return { kind: "lounge", title: "Lounge", items: this.done };
    if (sub) return { kind: "sub", id, title: sub.title, type: sub.type, look: sub.look, start: sub.start, tokens: sub.tokens };
    if (done) return { kind: "done", id, title: done.title, type: done.type, look: done.look, start: done.start, end: done.end, tokens: done.tokens };
    if (sh) return { kind: "shell", id, title: sh.title, command: sh.command, start: sh.start };
    if (id !== "main" && String(id).startsWith("b")) {
      const i = this.shellInfo.get(id);
      return { kind: "shell", id, title: i?.title ?? "Background shell", command: i?.command ?? "", start: i?.start ?? null, ended: true };
    }
    if (id !== "main") return null;
    return { kind: "main", id: "main", title: this.session?.name || this.target.title || "Claude Code", type: null, look: "main",
      start: this.session?.startedAt ?? null, tokens: this.mainInfo.tokens, status: this.target.status, msg: this.target.msg };
  }

  // Shows what someone is doing in the card under the office.
  show(id, cx) {
    this.sel = id;
    this.info = new Detail(this.describe(id) ?? this.describe("main"), cx, (other, cx) => this.show(other, cx), this.scroll);
    this.info.now = this.now;
    if (cx && !checking()) this.pollDetail(cx, true);
  }

  pollDetail(cx, now = false) {
    const info = this.info, d = info.d, target = this.target;
    if (!this.script || !target?.pid || (!now && !this.visible())) return;
    if (!["main", "sub", "done", "shell"].includes(d.kind) || info.busy || (d.kind === "done" && info.final)) return;
    const args = d.kind === "shell" ? ["shell", target.pid, d.id] : ["steps", target.pid, d.kind === "main" ? "main" : d.id, info.size ?? ""];
    info.busy = true;
    cx.spawn(async cx => {
      try {
        const r = await this.run(args);
        if (this.info !== info) return;
        info.error = null;
        if (d.kind === "shell") info.setLog(r, cx);
        else if (!r.same) { info.size = r.size; info.setSteps(r.steps ?? [], cx); if (r.tokens) info.d.tokens = r.tokens; }
        if (info.d.kind === "done") info.final = true;
      } catch (e) {
        if (this.info === info) info.error = String(e?.message ?? e);
      } finally {
        info.busy = false;
        cx.notify();
      }
    });
  }

  rows() { return Math.max(1, Math.ceil(this.slots.length / COLS)); }
  // The desks' height: up to three rows by default, or where the divider was dragged.
  // Dragged taller than the desks in use, the office sets out empty ones.
  deskHeight() {
    const room = (this.height ?? 900) - 30 - TOP_H - BOTTOM - 2 - 10 - 8 - MIN_CARD;
    const max = Math.max(MIN_DESKS, room);
    return Math.max(MIN_DESKS, Math.min(max, this.deskH ?? Math.min(this.rows(), MAX_ROWS) * CELL_H));
  }

  // The bar between the office and the card: drag to trade desk rows for card space; double-click resets.
  divider(t) {
    const on = Boolean(this.drag);
    return h_flex().id("divider").flex_none().h(10).mx(8).items_center().justify_center().cursor_row_resize()
      .on_mouse_down("left", (e, cx) => {
        if (e.click_count === 2) { this.deskH = null; this.drag = null; cx.notify(); return; }
        this.drag = { y: e.position.y, h: this.deskHeight() };
        cx.stop_propagation();
        cx.notify();
      })
      .child(div().id("divider-grip").w(36).h(3).rounded(2).bg(on ? (t.accent ?? t.working) : t.border).hover(h => h.bg(t.muted)));
  }

  dragTo(e, cx) {
    if (!this.drag) return;
    if (!e.pressed_button) { this.drag = null; cx.notify(); return; }
    const zoom = settings()?.zoom || 1;
    this.deskH = this.drag.h + (e.position.y - this.drag.y) / zoom;
    this.deskH = this.deskHeight();
    cx.notify();
  }
  desk(slot) { return { x: (slot % COLS) * CELL_W, y: Math.floor(slot / COLS) * CELL_H }; }
  seat(i) { return { x: SOFA_X + 6 + i * 28, y: 30 }; }

  // Pieces --------------------------------------------------------------------------------

  sprite(name, x, y, w, h) {
    return div().id(`art-${name}-${x}-${y}`).absolute().left(x).top(y).child(image(`${ART}/${name}.svg`).w(w).h(h));
  }

  // A person, positioned by state so a change of place is a walk.
  person(id, look, x, y, scale = 1) {
    const w = PERSON.w * scale, h = PERSON.h * scale;
    const key = String(id);
    const walking = this.walking.has(id) || key.startsWith("out-") || (key.startsWith("seat-") && this.seating.has(key.slice(5)));
    return div().id(`p-${id}`).absolute().left(x).top(y).w(w).h(h)
      .transition("left", WALK).transition("top", WALK)
      // Walking: a bounce every step; otherwise a slow breath, out of step with the others.
      .child(div().id(`p-${id}-bob`).relative().top(walking ? -2 * step(2) : step(10, lookOf(id) * 3) < 5 ? 0 : -1).size_full()
        .child(image(`${ART}/person-${look}.svg`).w(w).h(h)));
  }

  // Typing hands, out of step with each other.
  hands(id, dx, y, skin) {
    const seed = lookOf(id);
    const hand = (k, hx, off) => div().id(`h-${id}-${k}`).absolute().left(hx).top(y - 2.5 * step(2, seed + off)).size(z(6)).bg(skin);
    return [hand("l", dx + z(16), 0), hand("r", dx + z(50), 1)];
  }

  bubble(t, id, x, y, doing, busy) {
    const tl = tool(doing), c = busy ? t.working : t.dim;
    const box = div().id(`b-${id}`).absolute().left(x).top(y).px(4).h(13).flex().items_center().rounded(7)
      .bg(t.background).border_1().border_color(tint(c, "80")).text_size(8.5).text_color(c);
    if (!busy) return box.child("zz").opacity(step(8) < 4 ? 0.85 : 0.45);
    return tl ? box.child(tl).opacity(step(4) < 2 ? 1 : 0.65)
      : box.min_w(20).justify_center().child(["·", "··", "···", " ··", "  ·", ""][step(6)]);
  }

  // A desk cell: click zone (behind), and desk, hands, bubble and name (in front).
  workstation(t, s, look, x, y, title, step, id, busy = true) {
    const on = this.sel === id;
    const dx = x + (CELL_W - DESK.w) / 2;
    const skin = ["#f2c9a0", "#d9a074", "#a8714a"][look === "main" ? 0 : look % 3];
    const seated = s && !this.walking.has(s.id) && !this.arriving.has(s.id) && !this.briefing.has(s.id);
    const zone = div().id(`cell-${id}`).absolute().left(x + 2).top(y + 1).w(CELL_W - 4).h(CELL_H - 2).rounded(8)
      .when(on, el => el.bg(tint(t.accent ?? t.working, "1c")).border_1().border_color(tint(t.accent ?? t.working, "60")))
      .when(Boolean(s), el => el.cursor_pointer().hover(h => h.bg(t.hover))
        .tooltip(step ? `${title}\n${step}` : title).on_click((_e, cx) => { this.show(id, cx); cx.notify(); }));
    const front = [["desk", dx, y + z(32), DESK.w, DESK.h]];
    if (seated) {
      if (busy) front.push(...this.hands(id, dx, y + z(32) + z(13), skin));
      front.push(this.bubble(t, id, x + (CELL_W - PERSON.w) / 2 + z(38), y + 4, step, busy));
    }
    front.push(div().id(`lb-${id}`).absolute().left(x + 2).top(y + z(79)).w(CELL_W - 4).truncate().text_center()
      .text_size(s ? 9.5 : 9).text_color(!s ? t.dim : on ? t.foreground : t.muted).when(on, el => el.font_medium()).child(s ? title : "free desk"));
    return { zone, px: x + (CELL_W - PERSON.w) / 2, py: y + z(9), front };
  }

  // A background shell: a retro terminal whose screen keeps printing.
  terminal(t, s, i, x, y) {
    const on = this.sel === s.id, green = "#7ee787";
    const lines = [0, 1, 2].map(k => div().id(`tl-${s.id}-${k}`).absolute().left(x + 9).top(y + 7 + k * 4.5).h(1.5)
      .w([20, 13, 23][(k + i) % 3]).bg(green).opacity(step(3, k + i) === 0 ? 0.15 : 0.8));
    const cursor = div().id(`tc-${s.id}`).absolute().left(x + 9).top(y + 18).text_size(7).line_height(1).text_color(green).child(step(2) ? "$  " : "$ █");
    return [
      div().id(`tm-sel-${s.id}`).absolute().left(x - 3).top(y - 3).w(51).h(42).rounded(6).cursor_pointer()
        .when(on, el => el.bg(tint(t.accent ?? t.ansi2, "22")).border_1().border_color(tint(t.accent ?? t.ansi2, "60")))
        .hover(h => h.bg(t.hover)).tooltip(s.command ? `${s.title}\n$ ${s.command.split("\n")[0].slice(0, 120)}` : s.title)
        .on_click((_e, cx) => { this.show(s.id, cx); cx.notify(); }),
      this.sprite("terminal", x, y, 45, 36), ...lines, cursor,
    ];
  }

  draw(parts) { return parts.map(p => Array.isArray(p) ? this.sprite(...p) : p); }

  // Wall, clock, the main agent's desk and the board.
  topBand(t) {
    const back = [], front = [];
    back.push(div().id("wall").absolute().left(0).top(0).w(W).h(WALL).bg(tint(t.ansi4, "14")));
    back.push(div().id("base").absolute().left(0).top(WALL).w(W).h(1).bg(t.border));
    // Windows onto a skyline whose sky follows the hour; an LED clock between them.
    const d = new Date(this.now), hour = d.getHours();
    const sky = hour >= 7 && hour < 16 ? "day" : (hour >= 16 && hour < 19) || (hour >= 5 && hour < 7) ? "dusk" : "night";
    back.push([`window-${sky}`, 16, 5, 54, 24.75], [`window-${sky}`, W - 70, 5, 54, 24.75]);
    const hh = String(hour).padStart(2, "0"), mm = String(d.getMinutes()).padStart(2, "0");
    back.push(div().id("clock").absolute().left(W / 2 - 23).top(7).w(46).h(19).rounded(3).bg("#1b1d22").border_2().border_color("#4a4f5a")
      .flex().items_center().justify_center().text_size(10.5).font_semibold().text_color("#ffb454")
      .when(Boolean(settings()?.font_family), el => el.font_family(settings().font_family))
      .child(`${hh}:${mm}`));
    const st = this.target?.status;
    const busy = st === "working" || st === "blocked";
    const mainStep = st === "blocked" ? "Needs you" : this.mainInfo.step;
    const boss = this.target ? this.workstation(t, { id: "main" }, "main", 0, BOSS_Y, "Claude · main", busy ? mainStep : this.target.msg ?? "Waiting for you", "main", busy) : null;
    if (boss) { back.push(boss.zone); front.push(...boss.front); }
    else back.push(["desk", (CELL_W - DESK.w) / 2, BOSS_Y + z(32), DESK.w, DESK.h]);
    // The board on the right, as wide as fits up to 200px.
    const boardW = Math.min(W - CELL_W - 28, 200);
    // The meeting table, centred between the main desk and the board when there is room.
    const gapL = CELL_W, gapR = W - boardW - 14;
    this.table = gapR - gapL >= TABLE.w + 16 ? { x: (gapL + gapR - TABLE.w) / 2 } : null;
    if (this.table) {
      const tx = this.table.x, ty = BOSS_Y + 60 - TABLE.h;
      this.table.cx = tx + TABLE.w / 2;
      [...this.briefing].forEach((id, i) => {
        const s = this.subs.find(v => v.id === id);
        if (s) back.push(this.person(`brief-${id}`, s.look, tx + 22 + i * 16, ty - 6, 0.9));
      });
      back.push(["meeting", tx, ty, TABLE.w, TABLE.h]);
      if (this.briefing.size) back.push(div().id("brief-bubble").absolute().left(tx + 4).top(ty - 20).px(4).h(13).flex().items_center().rounded(7)
        .bg(t.background).border_1().border_color(tint(t.working, "80")).text_size(8.5).text_color(t.working).child("briefing")
        .opacity(step(2) ? 0.6 : 1));
    }
    back.push(div().id("board").absolute().left(W - boardW - 14).top(BOSS_Y + 5).w(boardW).h(62).rounded(4).bg("#f4f1ea").border_2().border_color("#8b95a5")
      .px(8).flex().items_center().text_size(8.5).text_color("#2b2b2b").child(v_flex().gap(4)
        .child(h_flex().gap(4).items_center().child(div().size(5).rounded(3).bg("#d19a66")).child(`${this.subs.length} working`))
        .child(h_flex().gap(4).items_center().child(div().size(5).rounded(3).bg("#7ee787")).child(`${this.shells.length} shells`))
        .child(h_flex().gap(4).items_center().child(div().size(5).rounded(3).bg("#9aa0a8")).child(`${this.done.length} done`))));
    return div().id("top-band").relative().w(W).h(TOP_H).flex_none()
      .children(this.draw([...back, ...(boss ? [this.person("main", "main", boss.px, boss.py)] : []), ...front]));
  }

  // The desks; past MAX_ROWS rows they scroll.
  deskBand(t) {
    const h = this.deskHeight();
    const rows = Math.max(this.rows(), Math.floor(h / CELL_H)), back = [], people = [], front = [];
    // A desk stands only where someone works (and stays while they walk away); the rest is floor.
    const leavingSlots = new Set([...this.leaving.values()].map(l => l.slot));
    for (let slot = 0; slot < rows * COLS; slot++) {
      const { x, y } = this.desk(slot);
      const s = this.subs.find(v => v.id === this.slots[slot]);
      if (!s) {
        if (leavingSlots.has(slot)) front.push(["desk", x + (CELL_W - DESK.w) / 2, y + z(32), DESK.w, DESK.h]);
        continue;
      }
      const ws = this.workstation(t, s, s.look, x, y, s.title, s.step, s.id);
      back.push(ws.zone); front.push(...ws.front);
    }
    if (!this.subs.length && !this.leaving.size) back.push(div().id("no-subs").absolute().left(0).top(0).w(W).h(Math.min(h, CELL_H))
      .flex().items_center().justify_center().text_size(9.5).text_color(t.dim).child(this.target ? "No subagents working" : ""));
    for (const s of this.subs) {
      if (this.briefing.has(s.id)) continue;
      const { x, y } = this.desk(s.slot);
      // Arriving: from under the meeting table (just above this band), else from the right.
      const from = !this.arriving.has(s.id) ? null : this.table ? { x: this.table.cx - PERSON.w / 2, y: -PERSON.h } : { x: W + 10, y: y + z(9) };
      people.push(this.person(s.id, s.look, from ? from.x : x + (CELL_W - PERSON.w) / 2, from ? from.y : y + z(9)));
    }
    // Finished ones walk out to the right, towards the lounge.
    for (const [id, l] of this.leaving) people.push(this.person(`out-${id}`, l.look, W + 10, this.desk(l.slot).y + z(9)));
    const inner = div().id("desks").relative().w(W).h(rows * CELL_H).children(this.draw([...back, ...people, ...front]));
    return div().id("desk-band").relative().w(W).flex_none().h(h)
      .child(div().id("desk-scroll").size_full().overflow_y_scrollbar().child(inner));
  }

  // Shells (a strip that scrolls sideways), coffee, and the lounge.
  bottomBand(t) {
    const n = this.shells.length;
    const stripW = SOFA_X - 14;
    const strip = [];
    this.shells.forEach((s, i) => strip.push(...this.terminal(t, s, i, 8 + i * 54, 32)));
    const after = 8 + n * 54;
    strip.push(this.sprite("coffee", after + 4, 38, 22.5, 31.5), this.sprite("cooler", after + 32, 38, 22.5, 38.25));
    // Bubbles rising in the water cooler's jug.
    [[0, 1700], [3, 2300]].forEach(([dx, period], k) => strip.push(div().id(`bubble-${k}`).absolute().left(after + 38 + dx).top(45)
      .size(1.5).rounded(1).bg("#ffffff").top(45 - 1.5 * step(4, k * 2))));
    strip.push(div().id("steam").absolute().left(after + 8).top(24).w(14).text_center().text_size(8.5).text_color(t.dim).child(["∿", " ∿", "∿ ", "  "][step(4)]));
    const lounge = [], seated = this.done.slice(0, SEATS);
    lounge.push(["sofa-back", SOFA_X, 40, 90, 22.5]);
    seated.forEach((s, i) => {
      const p = this.seat(i);
      lounge.push(this.person(`seat-${s.id}`, s.look, this.seating.has(s.id) ? SOFA_X - 40 : p.x, p.y, 0.8));
    });
    lounge.push(["sofa-front", SOFA_X, 57, 90, 18]);
    seated.forEach((s, i) => {
      const p = this.seat(i);
      lounge.push(div().id(`seat-hit-${s.id}`).absolute().left(p.x).top(p.y - 3).w(29).h(36).rounded(5).cursor_pointer()
        .when(this.sel === s.id, el => el.border_1().border_color(tint(t.accent ?? t.ansi2, "90")))
        .hover(h => h.bg(tint(t.foreground, "14"))).tooltip(`${s.title}\nDone`).on_click((_e, cx) => { this.show(s.id, cx); cx.notify(); }));
    });
    const extra = this.done.length - SEATS;
    const label = h_flex().id("lounge-label").absolute().left(SOFA_X).top(6).gap(4).items_center().px(4).h(15).rounded(5).cursor_pointer()
      .when(this.sel === "lounge", el => el.bg(tint(t.accent ?? t.ansi2, "22")))
      .hover(h => h.bg(t.hover)).on_click((_e, cx) => { this.show("lounge", cx); cx.notify(); })
      .child(div().text_size(8.5).font_semibold().text_color(t.dim).child(`LOUNGE · ${this.done.length}`))
      .child(svg("mods/glance-agents/chevron-right.svg").size(9).text_color(t.dim));
    if (extra > 0) lounge.push(div().id("lounge-more").absolute().left(SOFA_X + 70).top(24).px(4).h(13).flex().items_center().rounded(7)
      .bg(t.background).border_1().border_color(t.border).text_size(8.5).text_color(t.muted).cursor_pointer()
      .on_click((_e, cx) => { this.show("lounge", cx); cx.notify(); }).child(`+${extra}`));
    return div().id("bottom-band").relative().w(W).h(BOTTOM).flex_none()
      .child(div().id("floor-line").absolute().left(0).top(0).w(W).h(1).bg(tint(t.border, "80")))
      .child(div().id("srv-label").absolute().left(8).top(8).text_size(8.5).font_semibold().text_color(t.dim).child(`BACKGROUND SHELLS · ${n}`))
      .child(div().id("strip").absolute().left(0).top(0).w(stripW).h(BOTTOM).overflow_x_scroll()
        .child(div().id("strip-inner").relative().w(Math.max(stripW, after + 56)).h(BOTTOM).children(strip)))
      .when(after + 56 > stripW, el => el.child(div().id("strip-fade").absolute().left(stripW - 18).top(24).w(18).h(52).bg(tint(t.raised ?? t.hover, "c0"))
        .flex().items_center().justify_center().text_size(10).text_color(t.muted).child("›")))
      .children(this.draw(lounge)).child(label);
  }

  render() {
    const t = theme();
    fit((this.width ?? 352) - 16);
    const bare = props()?.bare === true;
    const st = this.target?.status;
    const dot = { working: t.working, blocked: t.blocked, done: t.done ?? t.ansi2, idle: t.idle ?? t.dim }[st] ?? t.dim;
    const name = this.target ? (this.session?.name || this.target.title || "Claude Code") : "No agent focused";
    return v_flex().id("glance-agents").size_full().min_h(0).overflow_hidden().text_color(t.foreground).text_size(12.5)
      .on_size_change((size, cx) => {
        if (Math.abs((this.width ?? 0) - size.width) > 0.5 || Math.abs((this.height ?? 0) - size.height) > 0.5) { this.width = size.width; this.height = size.height; cx.notify(); }
      })
      .on_window_mouse_move((e, cx) => this.dragTo(e, cx))
      .on_mouse_up("left", (_e, cx) => { if (this.drag) { this.drag = null; cx.notify(); } })
      .when(!bare, el => el.rounded(10).bg(t.background).border_1().border_color(t.border))
      .child(h_flex().h(30).flex_none().px(14).gap(8).items_center().text_size(12.5)
        .child(div().font_medium().child("Agents"))
        .child(div().flex_1())
        .when(Boolean(this.error), el => el.child(div().id("probe-error").flex_none().px(5).h(16).flex().items_center().rounded(4)
          .text_size(9.5).text_color(t.blocked).bg(tint(t.blocked, "1f")).tooltip(this.error ?? "").child("can't read")))
        .when(Boolean(this.target), el => el.child(div().size(6).flex_none().rounded(3).bg(dot)))
        .child(div().min_w(0).truncate().text_color(t.dim).child(name)))
      .child(div().flex_none().px(8).child(v_flex().id("office").w(W).rounded(10).overflow_hidden()
        .bg(t.raised ?? t.hover).border_1().border_color(t.border)
        .child(this.topBand(t)).child(this.deskBand(t)).child(this.bottomBand(t))))
      .child(this.divider(t))
      .child(this.info.render());
  }
}
