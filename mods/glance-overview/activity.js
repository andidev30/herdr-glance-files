// Copied from glance-agents/detail.js (mods can't import from another mod's folder): keep the two in step.
// Overview-only additions sit behind `plain` (no clock or rail) and `selectable` (text you can copy).
// The card under the office: what the selected subagent, shell or main agent is doing,
// or everyone who finished. Steps come from probe.py (the agent's transcript), a shell's
// log from the file Claude Code writes its output to.
import { div, svg, image } from "gpui-kit";
import { v_flex, h_flex, TextView } from "gpui-base";
import { theme, settings, checking, exec } from "herdr";
import { motion, step } from "./motion.js";

const DIR = "mods/glance-agents";
const tint = (c, a) => (typeof c === "string" && c.length === 7 ? c + a : c);
const fmtTime = s => s < 60 ? `${s}s` : s < 3600 ? `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, "0")}s` : s < 86400 ? `${Math.floor(s / 3600)}h ${Math.floor(s % 3600 / 60)}m` : `${Math.floor(s / 86400)}d ${Math.floor(s % 86400 / 3600)}h`;
const fmtTok = n => n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : `${(n / 1e3).toFixed(1)}k`;
const clock = ms => { const d = new Date(ms); return [d.getHours(), d.getMinutes(), d.getSeconds()].map(n => String(n).padStart(2, "0")).join(":"); };
const ago = s => s < 10 ? "just now" : s < 60 ? `${s}s ago` : s < 3600 ? `${Math.floor(s / 60)}m ago` : s < 86400 ? `${Math.floor(s / 3600)}h ago` : `${Math.floor(s / 86400)}d ago`;

const PAGE = 40;            // timeline rows drawn at first; "Show earlier" adds more
const CLAMP = 320;          // longer text opens on click
const GROUPED = new Set(["Read", "Grep", "Glob"]);
const TOOL_COLOR = t => ({ Task: t.accent ?? t.ansi5, Agent: t.accent ?? t.ansi5, Grep: t.ansi6, Glob: t.ansi6, Read: t.ansi4, Edit: t.ansi3, Write: t.ansi3,
  Bash: t.ansi2, Watch: t.ansi2, Stop: t.ansi1, Think: t.muted, Say: t.foreground, Result: t.ansi2, Report: t.ansi2, Web: t.ansi5, Todo: t.muted });
const STATUS = { working: "Working", blocked: "Needs you", done: "Done", idle: "Idle" };

// Consecutive Reads, Greps or Globs fold into one row.
function groupSteps(steps) {
  const rows = [];
  for (const s of steps) {
    const last = rows.at(-1);
    if (GROUPED.has(s.tool) && !s.running && last && last.tool === s.tool && (last.group || !last.running)) {
      if (last.group) last.items.push(s);
      else rows[rows.length - 1] = { group: true, tool: s.tool, id: `g-${last.id}`, at: last.at, items: [last, s] };
    } else rows.push(s);
  }
  return rows;
}

export class Detail {
  // pick(id): shows someone else (the lounge list and background Bash steps use it).
  constructor(d, cx, pick, scroll) {
    this.d = d;
    this.pick = pick;
    this.scroll = scroll;
    this.now = Date.now();
    this.open = new Set();
    this.fresh = new Set();
    this.tab = "activity";
    this.limit = PAGE;
    this.steps = null;     // null until the first read
    this.log = null;
    this.error = null;
  }

  toEnd() { if (this.lastIndex != null) this.scroll.scroll_to_item(this.lastIndex); }

  atEnd() {
    try {
      const o = this.scroll.offset(), v = this.scroll.viewport_size(), c = this.scroll.content_size();
      return o.y + v.height >= c.height - 40;
    } catch { return true; }
  }

  // A fresh read of the transcript: new steps fade in, and the view follows if it was at the end.
  setSteps(steps, cx) {
    const first = this.steps == null, follow = first || this.atEnd();
    const known = new Set((this.steps ?? []).map(s => s.id));
    this.steps = steps;
    // Overview: its last words (Say) open in full; they're what you read next.
    this.lastSay = [...steps].reverse().find(x => x.tool === "Say")?.id ?? null;
    if (!first) for (const s of steps) if (!known.has(s.id)) this.fresh.add(s.id);
    cx.notify();
    if (this.fresh.size) cx.timer.after(40, cx => { this.fresh.clear(); cx.notify(); });
    if (follow && this.tab === "activity" && !checking()) this.settle(cx);
  }

  // Scrolls to the newest step once layout has caught up (a hidden panel lays out late).
  settle(cx) { for (const ms of [60, 250, 700]) cx.timer.after(ms, () => this.toEnd()); }

  setLog(r, cx) {
    const first = this.log == null, follow = first || this.atEnd();
    if (r.command) this.d.command = r.command;
    const lines = r.log ?? [];
    while (lines.length && !lines.at(-1)) lines.pop();
    this.log = lines.map(text => ({ text }));
    cx.notify();
    if (follow && !checking()) cx.timer.after(60, () => this.scroll.scroll_to_item(this.log.length));
  }

  // Pieces ---------------------------------------------------------------------------------

  mono() { return settings().font_family; }

  chip(t, tool) {
    const c = TOOL_COLOR(t)[tool] ?? t.muted;
    return div().flex_none().w(38).h(16).flex().items_center().justify_center().rounded(4).bg(tint(c, "1f"))
      .text_size(9).font_semibold().text_color(c).overflow_hidden().child(tool.length > 7 ? tool.slice(0, 6) + "…" : tool);
  }

  spinner(t, size = 12) { return svg("mods/workspace-chrome/spinner.svg").size(size).flex_none().text_color(t.working).when(motion.on, el => el.spin(900)); }

  node(t, s) {
    if (s.running) return this.spinner(t, 11);
    const c = TOOL_COLOR(t)[s.tool] ?? t.muted;
    return div().size(8).rounded(4).border_2().border_color(c).bg(t.background);
  }

  block(t, lines, diff, id = "") {
    const mono = this.mono();
    if (this.selectable && !diff)
      return div().mt(4).mb(2).px(8).py(4).rounded(6).bg(t.raised ?? t.hover).border_1().border_color(t.border).text_size(10.5).text_color(t.muted)
        .when(Boolean(mono), el => el.font_family(mono)).child(this.selectText(`out-${id}`, lines.join("\n"), true));
    return v_flex().mt(4).mb(2).py(4).rounded(6).bg(t.raised ?? t.hover).border_1().border_color(t.border).text_size(10.5)
      .when(Boolean(mono), el => el.font_family(mono))
      .children(lines.map((l, i) => {
        const add = diff && l.startsWith("+"), del = diff && l.startsWith("-");
        return div().id(`ln-${i}`).px(8).min_h(15).whitespace_nowrap().overflow_hidden()
          .when(add, el => el.bg(tint(t.ansi2, "1c")).text_color(t.ansi2))
          .when(del, el => el.bg(tint(t.ansi1, "1c")).text_color(t.ansi1))
          .when(!add && !del, el => el.text_color(t.muted)).child(l || " ");
      }));
  }

  toggle(id, cx) { this.open.has(id) ? this.open.delete(id) : this.open.add(id); cx.notify(); }

  // Overview only (selectable): text you can drag across and copy. Each view
  // reports its own selection; the last one made is what Copy takes.
  selectText(id, text, keepSpaces) {
    const esc = text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    const html = (keepSpaces ? esc.replace(/ {2}/g, " &nbsp;").replace(/^ /gm, "&nbsp;") : esc).replace(/\n/g, "<br>");
    return TextView.html(`sel-${id}`, `<span>${html}</span>`).selectable(true)
      .on_selection_change((sel, cx) => {
        if (sel?.text) { this.picked = { id, text: sel.text }; this.copied = false; }
        else if (this.picked?.id === id) this.picked = null;
        cx.notify();
      });
  }

  copy(text, cx) {
    exec("sh", ["-c", 'printf %s "$1" | pbcopy', "sh", text]).then(() => {
      this.copied = true; cx.notify();
      cx.timer.after(1500, () => { this.copied = false; cx.notify(); });
    }).catch(() => null);
  }

  // Long prose shows its start; a click opens the rest.
  prose(t, s, color, quote = false) {
    const plain = s.text.replace(/\*\*|__|`/g, "");
    // The last Say starts open; a click flips it either way.
    const long = plain.length > CLAMP, open = this.open.has(s.id) !== (Boolean(this.plain) && s.id === this.lastSay);
    const text = long && !open ? plain.slice(0, CLAMP).trimEnd() + "…" : plain;
    if (this.selectable) {
      const t2 = theme();
      return v_flex().flex_1().min_w(0).gap(2).text_size(11.5).text_color(color)
        .child(this.selectText(`tx-${s.id}`, quote ? `“${text}”` : text))
        .when(long, el => el.child(div().id(`more-${s.id}`).text_size(10).text_color(t2.dim).cursor_pointer().hover(h => h.text_color(t2.foreground))
          .on_click((_e, cx) => this.toggle(s.id, cx)).child(open ? "Show less" : "Show more")));
    }
    return div().id(`tx-${s.id}`).flex_1().min_w(0).text_size(11.5).line_height(1.45).text_color(color)
      .when(long, el => el.cursor_pointer().on_click((_e, cx) => this.toggle(s.id, cx)))
      .child(quote ? `“${text}”` : text);
  }

  // One line: chip, text, result, chevron; opens to its output.
  line(t, s, more, open, onClick) {
    const mono = this.mono();
    return h_flex().id(`st-${s.id}`).gap(8).items_center().px(4).mx(-4).py(1).rounded(5)
      .when(more, el => el.cursor_pointer().hover(h => h.bg(t.hover)).on_click(onClick))
      .child(this.chip(t, s.tool))
      .child(div().flex_1().min_w(0).truncate().text_size(11.5).text_color(t.foreground).when(Boolean(mono) && s.tool !== "Agent" && !s.prose, el => el.font_family(mono)).child(s.text || " "))
      .child(s.running ? div().flex_none().text_size(10).text_color(t.working).child("running…")
        : div().flex_none().max_w(120).truncate().text_size(10).text_color(s.res === "error" ? t.ansi1 : t.dim).child(s.res ?? ""))
      .when(more, el => el.child(svg(`${DIR}/${s.shell ? "chevron-right" : open ? "chevron-down" : "chevron-right"}.svg`).size(11).flex_none().text_color(t.dim)));
  }

  row(t, s, i, last) {
    const c = TOOL_COLOR(t)[s.tool] ?? t.muted;
    const open = this.open.has(s.id), fresh = this.fresh.has(s.id);
    const rail = (grow, show) => div().w(2).flex_1().when(!grow, el => el.flex_none().h(5)).bg(show ? t.border : tint(t.border, "00"));
    let body;
    if (s.group) {
      const names = s.items.map(x => s.tool === "Grep" ? x.text.split(" in ")[0] : s.tool === "Glob" ? x.text : x.text.split("/").pop());
      const summary = { ...s, text: `${s.items.length} ${s.tool === "Read" ? "files" : "searches"} · ${names.slice(0, 3).join(", ")}${names.length > 3 ? ", …" : ""}`, res: "" };
      body = v_flex().py(1).child(this.line(t, summary, true, open, (_e, cx) => this.toggle(s.id, cx)))
        .when(open, el => el.child(v_flex().mt(3).ml(4).pl(8).border_l(1).border_color(t.border).children(s.items.map(x =>
          v_flex().child(this.line(t, x, Boolean(x.out?.length), this.open.has(x.id), (_e, cx) => this.toggle(x.id, cx)))
            .when(this.open.has(x.id) && Boolean(x.out?.length), el => el.child(this.block(t, x.out, false, x.id)))))));
    } else if (s.tool === "Task" || s.tool === "Result") {
      body = v_flex().gap(3).mt(1).mb(5).px(9).py(6).rounded(8).bg(tint(c, "12")).border_1().border_color(tint(c, "40"))
        .child(h_flex().gap(8).items_center().child(this.chip(t, s.tool))
          .child(div().text_size(10).text_color(t.dim).child(s.tool === "Task" ? (s.from ?? "From Claude Code · main") : "Sent back to main")))
        .child(this.prose(t, s, t.foreground));
    } else if (s.tool === "Think" || s.tool === "Say" || s.tool === "Cmd") {
      // Cmd: what Claude Code itself printed for a slash command (not the model).
      body = h_flex().gap(8).items_start().py(2).min_w(0).child(this.chip(t, s.tool))
        .child(this.prose(t, s, s.tool === "Say" ? t.foreground : t.muted, s.tool === "Think"));
    } else {
      const more = Boolean(s.out?.length || s.diff?.length || s.shell);
      const click = s.shell ? (_e, cx) => { this.pick?.(s.shell, cx); cx.notify(); } : (_e, cx) => this.toggle(s.id, cx);
      body = v_flex().py(1).child(this.line(t, s, more, open, click))
        .when(open && !s.shell && more, el => el.child(this.block(t, s.diff ?? s.out, Boolean(s.diff), s.id)));
    }
    return h_flex().id(`step-${s.id}`).gap(8).items_stretch().px(4)
      .opacity(fresh ? 0 : 1).transition("opacity", { duration: 450, easing: "ease-out" })
      // The overview leaves out the clock and the timeline rail: the chips say enough.
      .when(!this.plain, el => el.child(v_flex().w(52).flex_none().items_end().pt(3).text_size(9).whitespace_nowrap().text_color(t.dim).child(s.at ? clock(s.at) : ""))
        .child(v_flex().w(10).flex_none().items_center()
          .child(rail(false, i > 0)).child(div().flex_none().size(11).flex().items_center().justify_center().child(this.node(t, s))).child(rail(true, !last))))
      .child(div().flex_1().min_w(0).child(body));
  }

  timeline(t) {
    const rows = groupSteps(this.steps);
    if (!rows.length) return this.note(t, "Nothing yet");
    const hidden = Math.max(0, rows.length - this.limit), shown = rows.slice(hidden);
    const out = [];
    if (hidden) out.push(h_flex().id("earlier").mx(8).mb(4).h(24).justify_center().items_center().gap(6).rounded(6).cursor_pointer()
      .border_1().border_color(t.border).text_size(10.5).text_color(t.muted).hover(h => h.bg(t.hover).text_color(t.foreground))
      .on_click((_e, cx) => { this.limit += PAGE; cx.notify(); })
      .child(`Show ${Math.min(PAGE, hidden)} earlier`).child(div().text_color(t.dim).child(`of ${hidden}`)));
    shown.forEach((s, i) => out.push(this.row(t, s, i + (hidden ? 1 : 0), i === shown.length - 1)));
    this.lastIndex = out.length - 1;
    return v_flex().id("timeline").flex_1().min_h(0).overflow_y_scrollbar().track_scroll(this.scroll).pt(6).pb(6).bg(t.background).children(out);
  }

  note(t, text, busy = false) {
    return h_flex().flex_1().min_h(0).p(14).gap(8).items_start().bg(t.background).text_size(11.5).text_color(t.dim)
      .when(busy, el => el.child(this.spinner(t, 11))).child(div().flex_1().min_w(0).child(text));
  }

  // Every file the steps changed, merged per file and grouped per folder.
  changes() {
    const files = new Map();
    for (const s of this.steps ?? []) {
      if ((s.tool !== "Edit" && s.tool !== "Write") || s.running || s.res === "error") continue;
      const f = files.get(s.text) ?? { path: s.text, add: 0, del: 0, diffs: [], created: Boolean(s.created) };
      f.add += Number((s.res ?? "").match(/\+(\d+)/)?.[1] ?? 0);
      f.del += Number((s.res ?? "").match(/−(\d+)/)?.[1] ?? 0);
      if (f.diffs.length) f.diffs.push("⋯");
      f.diffs.push(...(s.diff ?? []));
      files.set(s.text, f);
    }
    return [...files.values()].sort((a, b) => a.path.localeCompare(b.path));
  }

  files(t) {
    const list = this.changes();
    if (!list.length) return this.note(t, "No files changed yet");
    const mono = this.mono();
    const add = list.reduce((n, f) => n + f.add, 0), del = list.reduce((n, f) => n + f.del, 0);
    const out = [h_flex().px(10).py(6).gap(8).text_size(10.5).text_color(t.dim)
      .child(div().flex_1().child(`${list.length} files`)).child(div().text_color(t.ansi2).child(`+${add}`)).child(div().text_color(t.ansi1).child(`−${del}`))];
    let dir = null;
    for (const f of list) {
      const i = f.path.lastIndexOf("/"), d = i < 0 ? "" : f.path.slice(0, i), name = f.path.slice(i + 1);
      if (d !== dir) { dir = d; out.push(div().px(10).pt(6).pb(2).truncate().text_size(10).text_color(t.dim).when(Boolean(mono), el => el.font_family(mono)).child(d ? `${d}/` : "./")); }
      const open = this.open.has(`f:${f.path}`);
      out.push(v_flex().px(6)
        .child(h_flex().id(`f-${f.path}`).h(22).px(6).gap(8).items_center().rounded(5).cursor_pointer().hover(h => h.bg(t.hover))
          .on_click((_e, cx) => this.toggle(`f:${f.path}`, cx))
          .child(div().size(6).flex_none().rounded(3).bg(f.created ? t.ansi2 : t.ansi3))
          .child(div().flex_1().min_w(0).truncate().text_size(11.5).when(Boolean(mono), el => el.font_family(mono)).child(name))
          .when(f.add > 0, el => el.child(div().text_size(10).text_color(t.ansi2).child(`+${f.add}`)))
          .when(f.del > 0, el => el.child(div().text_size(10).text_color(t.ansi1).child(`−${f.del}`)))
          .child(svg(`${DIR}/${open ? "chevron-down" : "chevron-right"}.svg`).size(11).flex_none().text_color(t.dim)))
        .when(open, el => el.child(div().pl(14).child(this.block(t, f.diffs.slice(0, 80), true)))));
    }
    return v_flex().id("files-list").flex_1().min_h(0).overflow_y_scrollbar().pb(6).bg(t.background).children(out);
  }

  lounge(t) {
    const items = this.d.items ?? [];
    if (!items.length) return this.note(t, "No subagent has finished in this session yet");
    return v_flex().id("lounge-list").flex_1().min_h(0).overflow_y_scrollbar().py(4).bg(t.background)
      .children(items.map(s => h_flex().id(`dn-${s.id}`).h(30).mx(6).px(6).gap(8).items_center().rounded(6).cursor_pointer().hover(h => h.bg(t.hover))
        .on_click((_e, cx) => { this.pick?.(s.id, cx); cx.notify(); })
        .child(image(`${DIR}/office/person-${s.look}.svg`).w(20).h(17.5).flex_none())
        .child(div().flex_1().min_w(0).truncate().text_size(11.5).child(s.title))
        .child(div().flex_none().text_size(10).text_color(t.dim).child(`${ago(Math.max(0, Math.floor((this.now - s.end) / 1000)))}${s.tokens ? ` · ${fmtTok(s.tokens)}` : ""}`))));
  }

  tabs(t) {
    const tab = (id, label, n) => h_flex().id(`tab-${id}`).h(26).px(4).gap(6).items_center().cursor_pointer()
      .border_b(2).border_color(this.tab === id ? (t.accent ?? t.working) : tint(t.border, "00"))
      .text_size(11.5).text_color(this.tab === id ? t.foreground : t.muted).hover(h => h.text_color(t.foreground))
      .on_click((_e, cx) => { this.tab = id; cx.notify(); if (id === "activity") cx.timer.after(40, () => this.toEnd()); })
      .child(label).when(n != null, el => el.child(div().px(5).rounded(4).bg(t.hover).text_size(10).text_color(t.dim).child(String(n))));
    return h_flex().flex_none().px(10).gap(14).border_b(1).border_color(t.border)
      .child(tab("activity", "Activity", this.steps?.length ?? null))
      .child(tab("files", "Files changed", this.steps ? this.changes().length : null))
      .when(Boolean(this.selectable && this.picked), el => el.child(div().flex_1()).child(this.copyButton(t)));
  }

  copyButton(t) {
    return h_flex().id("copy-sel").flex_none().h(20).px(8).items_center().rounded(5).cursor_pointer().border_1().border_color(t.border)
      .text_size(10.5).text_color(this.copied ? t.ansi2 : t.foreground).hover(h => h.bg(t.hover))
      .on_click((_e, cx) => this.copy(this.picked.text, cx)).child(this.copied ? "Copied!" : "Copy selection");
  }

  render() {
    const t = theme(), d = this.d;
    let card = v_flex().flex_1().min_h(0).mx(8).mb(8).rounded(10).border_1().border_color(t.border).bg(t.raised ?? t.hover).overflow_hidden();
    if (d.kind === "none") return card.child(this.note(t, "Focus a Claude Code terminal to see its subagents and background shells here."));
    const lounge = d.kind === "lounge";
    const end = d.kind === "done" ? d.end : this.now;
    const elapsed = d.start ? Math.max(0, Math.floor((end - d.start) / 1000)) : null;
    const working = d.kind === "sub" || (d.kind === "main" && (d.status === "working" || !d.status));
    const tone = d.kind === "main" && d.status === "blocked" ? t.blocked : working ? t.working : d.kind === "main" ? (t.idle ?? t.dim) : d.ended ? t.dim : t.ansi2;
    const label = lounge ? `${(d.items ?? []).length} finished` : d.kind === "done" ? "Done" : d.kind === "shell" ? (d.ended ? "Ended" : "Running")
      : d.kind === "main" ? STATUS[d.status] ?? "Working" : "Working";
    const status = h_flex().flex_none().gap(4).px(6).h(17).items_center().rounded(9).bg(tint(tone, "1f"))
      .child(d.kind === "done" || lounge ? svg(`${DIR}/check.svg`).size(10).text_color(tone)
        : working ? this.spinner(t, 10) : div().size(5).rounded(3).bg(tone).opacity(d.kind === "shell" && !d.ended && step(4) >= 2 ? 0.3 : 1))
      .child(div().text_size(10).text_color(tone).child(label));
    const avatar = d.kind === "shell" ? image(`${DIR}/office/terminal.svg`).w(17).h(13.5)
      : image(`${DIR}/office/${lounge ? "sofa-back" : `person-${d.look}`}.svg`).w(lounge ? 20 : 18).h(lounge ? 5 : 16);
    const meta = lounge ? "" : [elapsed != null ? fmtTime(elapsed) : null, d.kind !== "shell" && d.tokens ? fmtTok(d.tokens) : null].filter(Boolean).join(" · ");
    const head = h_flex().flex_none().h(36).px(10).gap(8).items_center()
      .child(div().size(24).flex_none().flex().items_center().justify_center().rounded(6).bg(t.background).border_1().border_color(t.border).child(avatar))
      .child(div().flex_1().min_w(0).truncate().text_size(12).font_semibold().child(d.title))
      .when(Boolean(d.type) && d.type !== "general-purpose", el => el.child(div().flex_none().px(4).h(16).flex().items_center().rounded(4).border_1().border_color(t.border).text_size(9.5).text_color(t.muted).child(d.type)))
      .child(status)
      .when(Boolean(meta), el => el.child(div().id("meta").flex_none().text_size(10).text_color(t.dim)
        .when(Boolean(d.tokens), el => el.tooltip("Time since it started · context tokens")).child(meta)));
    card = card.child(head);
    if (lounge) return card.child(this.lounge(t));
    if (d.kind === "shell") {
      const mono = this.mono();
      card = card.child(h_flex().flex_none().mx(10).px(7).py(4).gap(6).rounded(6).bg(t.background).text_size(10.5).when(Boolean(mono), el => el.font_family(mono))
        .child(div().text_color(t.ansi2).child("$")).child(div().id("shell-cmd").flex_1().min_w(0).truncate().tooltip(d.command || "").child((d.command || "…").split("\n")[0])));
      if (this.log == null) return card.child(this.note(t, this.error ?? "Reading its output…", !this.error));
      return card.child(v_flex().id("log").flex_1().min_h(0).overflow_y_scrollbar().track_scroll(this.scroll).m(10).py(5).rounded(7).bg(t.background)
        .text_size(10.5).when(Boolean(mono), el => el.font_family(mono))
        .when(!this.log.length, el => el.child(div().px(8).text_color(t.dim).child("No output yet")))
        .children(this.log.map((l, i) => div().id(`log-${i}`).px(8).min_h(15).whitespace_nowrap().text_color(/error|fail/i.test(l.text) ? t.ansi1 : /✔|✓|pass|success/i.test(l.text) ? t.ansi2 : t.foreground).child(l.text)))
        .when(!d.ended, el => el.child(div().px(8).text_color(t.ansi2).child(step(2) ? " " : "▍"))));
    }
    if (this.steps == null) return card.child(this.note(t, this.error ?? "Reading the transcript…", !this.error));
    return card.child(this.tabs(t)).child(this.tab === "files" ? this.files(t) : this.timeline(t));
  }
}
