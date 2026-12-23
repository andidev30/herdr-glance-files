// A lazy file browser for the focused pane's folder. A click opens the file in its own
// Herdr tab (a `glance-viewer` mod), or shows the tab already open for it; Cmd-click opens
// it in the system's default app.
import { View, div, svg, image } from "gpui-kit";
import { followFileIcons, fileIcon, isLight } from "./file-icons.js";
import { v_flex, h_flex } from "gpui-base";
import { spaces, panes, focused, exec, watchFolder, theme, window, run, shared, setShared, notify, openOverlay, props, checking } from "herdr";

// shared(OPEN): { "<on>|<file>": { tab, root } }, root being the tree's folder when the
// file was opened. Older entries are a bare tab id.
// shared(MENU): the action chosen in the `glance-menu` popup, { id, context, action, path }.
const VIEWER = "glance-viewer", OPEN = "glance-viewer:open", MENU = "glance-files:menu";
// In the Agents overview the tree shows the folder of the agent picked in the city, shared(FOLDER)
// = { cwd, on }. There are no tabs there: a file opens in one window over the city, whose entry in
// shared(SHOW) is WINDOW (there while the window is open).
const OVERVIEW = "agents-overview", FOLDER = "glance-overview:folder", WINDOW = "window";
const inOverview = () => shared("layout") === OVERVIEW;
let last = null;

// Icon tint per file type, VS Code style, from the theme's own ANSI colors.
const EXT_COLOR = {
  ts: "ansi4", tsx: "ansi4", mts: "ansi4", cts: "ansi4", "d.ts": "ansi4", js: "ansi3", jsx: "ansi3", mjs: "ansi3", cjs: "ansi3",
  json: "ansi3", jsonc: "ansi3", json5: "ansi3", md: "ansi6", mdx: "ansi6", rs: "ansi1", go: "ansi6", py: "ansi4",
  rb: "ansi1", java: "ansi1", kt: "ansi5", swift: "ansi1", c: "ansi4", h: "ansi4", cpp: "ansi4", hpp: "ansi4", cs: "ansi5",
  php: "ansi5", lua: "ansi4", sql: "ansi6", html: "ansi1", htm: "ansi1", vue: "ansi2", svelte: "ansi1",
  css: "ansi5", scss: "ansi5", sass: "ansi5", less: "ansi5", yaml: "ansi5", yml: "ansi5", toml: "ansi5", ini: "ansi5",
  sh: "ansi2", bash: "ansi2", zsh: "ansi2", fish: "ansi2", ps1: "ansi4",
  png: "ansi5", jpg: "ansi5", jpeg: "ansi5", gif: "ansi5", webp: "ansi5", ico: "ansi5", svg: "ansi3",
  lock: "dim", log: "dim", sum: "dim",
};
const NAME_COLOR = { dockerfile: "ansi4", makefile: "ansi1", justfile: "ansi1", "cargo.toml": "ansi1", "package.json": "ansi2",
  "readme.md": "ansi4", "agents.md": "ansi5", "claude.md": "ansi5", license: "ansi3" };
function iconColor(name, dir, t) {
  const n = name.toLowerCase();
  if (dir) return n.startsWith(".") ? t.dim : t.ansi4;
  const ext = n.endsWith(".d.ts") ? "d.ts" : n.includes(".") ? n.split(".").pop() : "";
  const key = NAME_COLOR[n] ?? (n.startsWith(".env") ? "ansi3" : n.startsWith(".") && !EXT_COLOR[ext] ? "dim" : EXT_COLOR[ext]);
  return (key && t[key]) || t.muted;
}

// VS Code's preview tab. shared(PREVIEW): { <space>: { id, tab } }, the one viewer per space
// that the next single click reuses. shared(SHOW): { <viewer id>: { file, on, seq, preview } },
// read by that viewer: a higher seq loads another file in place; preview false pins it (the
// viewer pins itself too, on Edit or the first change).
const PREVIEW = "glance-viewer:preview", SHOW = "glance-viewer:show";
const newId = () => `fv${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
const viewerPane = (tab) => panes().find(p => p.tab === tab && p.mod === VIEWER);

const docKey = (file, on) => `${on ?? ""}|${file}`;
const tabOf = (entry) => typeof entry === "string" ? entry : entry?.tab;
const hasViewer = (tab) => panes().some(p => p.tab === tab && p.mod === VIEWER);
const openIn = (tab) => tab ? Object.entries(shared(OPEN) ?? {}).find(([, v]) => tabOf(v) === tab) : null;
const viewing = (tab) => openIn(tab)?.[0] ?? null;

function location() {
  const picked = inOverview() ? shared(FOLDER) : null;
  if (picked?.cwd) return { cwd: picked.cwd, on: picked.on ?? null, space: null };
  const space = spaces().find(s => s.active), f = focused();
  const pane = f?.pane ? panes().find(p => p.pane === f.pane) : null;
  // A file tab has no folder of its own: show the one its file was opened from.
  const opened = pane?.mod === VIEWER && openIn(f.tab);
  if (opened) {
    const [k, v] = opened, bar = k.indexOf("|"), file = k.slice(bar + 1);
    return { cwd: v?.root ?? (file.replace(/[\\/][^\\/]*$/, "") || "/"), on: k.slice(0, bar) || null, space: space?.id };
  }
  // Another mod pane has no folder either: keep the tree where it was.
  if (pane?.mod && last?.space === space?.id) return last;
  const on = f?.pane === null ? (f.terminal?.includes("/") ? f.terminal.split("/")[0] : null) : space?.machine ?? null;
  return (last = { cwd: pane?.cwd || f?.cwd || space?.folder, on, space: space?.id });
}
const key = () => JSON.stringify(location());
const PER_FOLDER = 500, TOTAL = 5000;

async function directory(path, on) {
  if (!on && window()?.platform === "windows") {
    const r = await exec("powershell", ["-NoProfile", "-Command", "& { param($p) @(Get-ChildItem -LiteralPath $p -Force -ErrorAction Stop | Where-Object Name -ne '.git' | Select-Object -First 501 | ForEach-Object { @{ name=$_.Name; dir=($_.PSIsContainer -and -not ($_.Attributes -band [IO.FileAttributes]::ReparsePoint)) } }) | ConvertTo-Json -Compress } '" + path.replaceAll("'", "''") + "'"]);
    if (r.code !== 0) throw new Error(r.stderr || "Cannot list this folder");
    const result = JSON.parse(r.stdout || "[]");
    return Array.isArray(result) ? result : [result];
  }
  const script = 'n=0; for p in "$1"/* "$1"/.[!.]* "$1"/..?*; do [ -e "$p" ] || [ -L "$p" ] || continue; name=${p##*/}; [ "$name" = .git ] && continue; if [ -d "$p" ] && [ ! -L "$p" ]; then kind=d; else kind=f; fi; printf "%s\\0%s\\0" "$kind" "$name"; n=$((n+1)); [ "$n" -gt 500 ] && break; done; test -d "$1"';
  const r = await exec("sh", ["-c", script, "files", path], { on });
  if (r.code !== 0) throw new Error(r.stderr || "Cannot list this folder");
  const fields = r.stdout.split("\0"), out = [];
  for (let i = 0; i + 1 < fields.length; i += 2) out.push({ name: fields[i + 1], dir: fields[i] === "d" });
  return out;
}

export default class Files extends View {
  init(_props, cx) {
    this.saved = new Map();
    this.entries = new Map(); this.folders = new Set(); this.pending = new Set(); this.marks = {};
    this.menuDone = shared(MENU)?.id;
    // Switching layouts closes the overview's file window: none is open when this starts.
    if (!checking() && shared(SHOW)?.[WINDOW]) { const { [WINDOW]: _, ...show } = shared(SHOW); setShared(SHOW, show); }
    try { this.hideDots = localStorage.getItem("hideDots") === "1"; } catch { this.hideDots = false; }
    // Material Icon Theme icons from the better-icons mod; without it the tinted icons stay.
    if (!checking()) followFileIcons(this, cx);
    this.refresh(cx);
    cx.timer.every(10000, cx => this.refresh(cx));
  }

  watch(root, cx) {
    if (this.on || this.watched === root) return;
    this.watched = root;
    const context = this.context;
    cx.spawn(async cx => {
      try { while (this.context === context) { await watchFolder(root); if (this.current(context)) this.refresh(cx); } }
      catch { if (this.context === context) this.watched = null; }
    });
  }

  current(context) {
    return this.context === context && key() === context.key;
  }

  async loadFolder(path, context) {
    const { on, cwd: root } = context;
    const entries = await directory(path ? `${root}/${path}` : root, on);
    if (!this.current(context) || (path && !this.folders.has(path))) return;
    const used = [...this.entries.entries()].filter(([p]) => p !== path).reduce((n, [, e]) => n + e.length, 0);
    this.entries.set(path, entries.slice(0, Math.max(0, Math.min(PER_FOLDER, TOTAL - used))).sort((a, b) => Number(b.dir) - Number(a.dir) || a.name.localeCompare(b.name)));
    if (entries.length > PER_FOLDER || used + entries.length > TOTAL) this.limited = true;
  }

  refresh(cx) {
    const { cwd, on } = location(), next = key();
    if (next !== this.context?.key) {
      if (this.context) this.saved.set(this.context.key, { folders: this.folders });
      const saved = this.saved.get(next);
      this.context = { key: next, cwd, on }; this.root = cwd; this.on = on; this.entries = new Map(); this.folders = new Set(saved?.folders);
      this.pending = new Set(); this.marks = {}; this.watched = null; this.error = null; this.limited = false;
      this.loading = false;
    }
    if (!cwd || this.loading) return;
    const context = this.context;
    this.loading = true;
    this.limited = false;
    cx.spawn(async cx => {
      try {
        for (const path of ["", ...this.folders]) {
          if (!this.current(context)) return;
          await this.loadFolder(path, context);
        }
        const top = await exec("git", ["rev-parse", "--show-toplevel"], { cwd, on }).catch(() => null);
        const marks = {};
        if (top?.code === 0) {
          // Writes nothing under .git (index lock, fsmonitor cookie): the folder watch would refresh again.
          const status = await exec("git", ["--no-optional-locks", "-c", "core.fsmonitor=false", "status", "--porcelain=v1", "-z", "--no-renames", "--untracked-files=normal"], { cwd, on }).catch(() => null);
          if (status?.code === 0) for (const entry of status.stdout.split("\0").filter(Boolean).slice(0, TOTAL)) {
            const xy = entry.slice(0, 2);
            marks[`${top.stdout.trim()}/${entry.slice(3)}`] = xy === "??" || xy.includes("A") ? "A" : xy.includes("U") ? "U" : xy.includes("D") ? "D" : "M";
          }
        }
        if (!this.current(context)) return;
        this.marks = marks; this.error = null; this.watch(cwd, cx);
      } catch (e) { if (this.current(context)) this.error = String(e); }
      finally { if (this.context === context) this.loading = false; cx.notify(); }
    });
  }

  toggle(path, cx) {
    if (this.folders.has(path)) {
      for (const folder of [...this.folders]) if (folder === path || folder.startsWith(path + "/")) {
        this.folders.delete(folder);
        this.entries.delete(folder);
      }
    } else {
      this.folders.add(path);
      if (!this.entries.has(path) && !this.pending.has(path)) {
        const context = this.context;
        this.pending.add(path);
        cx.spawn(async cx => {
          try { await this.loadFolder(path, context); }
          catch (e) { if (this.current(context)) this.error = String(e); }
          finally { if (this.context === context) this.pending.delete(path); cx.notify(); }
        });
      }
    }
    cx.notify();
  }

  // pin: a double-click. VS Code keeps such a tab; a single click's tab is the preview tab.
  open(path, pin = false) {
    if (!this.root) return;
    if (inOverview()) { this.openWindow(`${this.root}/${path}`, this.on); return; }
    const file = `${this.root}/${path}`, on = this.on, key = docKey(file, on), open = { ...(shared(OPEN) ?? {}) };
    const name = path.split("/").pop(), space = spaces().find(s => s.active)?.id ?? "";
    // The second click of a double-click can come before the first click's tab exists.
    if (this.opening?.key === key) { if (pin) this.opening.pin = true; return; }
    const tab = tabOf(open[key]);
    if (tab && hasViewer(tab)) { run("tab.select", { id: tab }); if (pin) this.pin(open[key]?.id); return; }
    if (open[key]) delete open[key];
    const previews = { ...(shared(PREVIEW) ?? {}) }, prev = previews[space], show = { ...(shared(SHOW) ?? {}) };
    if (prev && hasViewer(prev.tab) && show[prev.id]?.preview !== false) {
      for (const [k, v] of Object.entries(open)) if (tabOf(v) === prev.tab) delete open[k];
      open[key] = { tab: prev.tab, root: this.root, id: prev.id };
      show[prev.id] = { file, on, seq: (show[prev.id]?.seq ?? 0) + 1, preview: !pin };
      if (pin) delete previews[space];
      setShared(OPEN, open); setShared(SHOW, show); setShared(PREVIEW, previews);
      run("tab.rename", { id: prev.tab, name });
      const pane = viewerPane(prev.tab);
      if (pane) { (this.named ??= new Set()).add(pane.pane); run("pane.rename", { pane: pane.pane, name }); }
      run("tab.select", { id: prev.tab });
      return;
    }
    setShared(OPEN, open);
    // run() gives back no tab id: the viewer pane that wasn't there before is the new tab's.
    const id = newId();
    this.opening = { key, root: this.root, id, space, pin, before: new Set(panes().filter(p => p.mod === VIEWER).map(p => p.pane)) };
    run("tab.new", { name, mod: VIEWER, props: { file, on, id, preview: !pin } });
    this.claim();
  }

  // The next file you click shows in the same window; the viewer asks first about unsaved changes.
  openWindow(file, on) {
    const show = shared(SHOW) ?? {}, cur = show[WINDOW], seq = (cur?.seq ?? 0) + 1;
    if (cur && docKey(cur.file, cur.on) === docKey(file, on)) return;
    setShared(SHOW, { ...show, [WINDOW]: { file, on, seq, preview: false } });
    if (cur) return;
    // The overview's own area (this panel is beside it), under its 46px top bar.
    const { width: W = 1000, height: H = 800 } = shared("glance-overview:window") ?? {};
    openOverlay({ mod: VIEWER, kind: "window", key: "glance-file", frame: "none", at: { x: 16, y: 62 },
      width: Math.min(W - 32, Math.max(560, Math.min(980, Math.round(W * 0.62)))), height: H - 78,
      props: { file, on, id: WINDOW, seq, window: true, colors: props()?.colors } });
  }

  pin(id) {
    if (!id) return;
    const show = { ...(shared(SHOW) ?? {}) }, previews = { ...(shared(PREVIEW) ?? {}) };
    show[id] = { ...(show[id] ?? {}), preview: false };
    for (const [space, v] of Object.entries(previews)) if (v?.id === id) delete previews[space];
    setShared(SHOW, show); setShared(PREVIEW, previews);
  }

  claim() {
    this.nameViewers();
    const o = this.opening, fresh = o && panes().find(p => p.mod === VIEWER && !o.before.has(p.pane));
    if (!fresh) return;
    this.opening = null;
    const open = { ...(shared(OPEN) ?? {}), [o.key]: { tab: fresh.tab, root: o.root, id: o.id } };
    // Forget closed viewers' entries, so SHOW doesn't grow forever.
    const live = new Set(Object.values(open).map(v => v?.id).filter(Boolean)), show = {};
    for (const [id, v] of Object.entries(shared(SHOW) ?? {})) if (live.has(id)) show[id] = v;
    show[o.id] = { seq: 0, preview: !o.pin };
    setShared(OPEN, open); setShared(SHOW, show);
    if (!o.pin) setShared(PREVIEW, { ...(shared(PREVIEW) ?? {}), [o.space]: { id: o.id, tab: fresh.tab } });
  }

  // A viewer pane's header shows the mod's name ("glance-viewer") until the pane has a name
  // of its own, and the viewer can't tell which pane it is. Name each one after its file.
  nameViewers() {
    if (checking()) return;
    this.named ??= new Set();
    const open = Object.entries(shared(OPEN) ?? {});
    for (const p of panes()) {
      if (p.mod !== VIEWER || p.name || this.named.has(p.pane)) continue;
      const entry = open.find(([, v]) => tabOf(v) === p.tab);
      if (!entry) continue;
      this.named.add(p.pane);
      run("pane.rename", { pane: p.pane, name: entry[0].split(/[\\/]/).pop() });
    }
  }

  openExternally(path, cx) {
    if (!this.root) return;
    const file = `${this.root}/${path}`;
    if (this.on) {
      notify({ title: "Can't open in a local app", body: `${path} is on ${this.on}.`, level: "warning" });
      return;
    }
    const mac = window()?.platform === "macos";
    cx.spawn(async () => {
      const r = await exec(mac ? "open" : "xdg-open", [file]).catch(e => ({ code: 1, stderr: String(e) }));
      if (r.code !== 0) notify({ title: "Couldn't open the file", body: (r.stderr || path).trim(), level: "error" });
    });
  }

  menu(path, dir) {
    if (!this.root) return;
    const p = { path, file: `${this.root}/${path}`, dir, expanded: this.folders.has(path), on: this.on, space: location().space, context: this.context.key };
    // Matches glance-menu's rows: 31px each, two 9px separators, 5px padding.
    const rows = 5 + (p.on ? 0 : 1) + (p.on || dir ? 0 : 1);
    openOverlay({ mod: "glance-menu", kind: "popup", width: 230, height: rows * 31 + 2 * 9 + 10, props: p });
  }

  // A choice from glance-menu that needs this tree: open in a tab, expand or collapse.
  answer(cx) {
    const req = shared(MENU);
    if (!req || req.id === this.menuDone) return;
    this.menuDone = req.id;
    if (req.context !== this.context?.key) return;
    if (req.action === "open") this.open(req.path);
    else if (req.action === "toggle") this.toggle(req.path, cx);
  }

  toggleDots(cx) {
    this.hideDots = !this.hideDots;
    try { localStorage.setItem("hideDots", this.hideDots ? "1" : "0"); } catch {}
    cx.notify();
  }

  icon(path, entry, open, t) {
    const pic = fileIcon(this.fileIcons, `${this.root ?? ""}/${path}`, { dir: entry.dir, open, light: isLight(t.background) });
    return pic ? image(pic).size(16).flex_none()
      : svg(`mods/glance-files/${entry.dir ? "folder" : "file"}.svg`).size(15).flex_none().text_color(iconColor(entry.name, entry.dir, t));
  }

  rows(prefix, depth, out, t, current) {
    if (out.length >= TOTAL || depth > 40) return out;
    for (const entry of this.entries.get(prefix) ?? []) {
      if (out.length >= TOTAL) break;
      if (this.hideDots && entry.name.startsWith(".")) continue;
      const path = prefix ? `${prefix}/${entry.name}` : entry.name, open = this.folders.has(path), mark = this.marks[`${this.root}/${path}`];
      out.push(h_flex().id(`file-${path}`).h(30).flex_none().pl(8 + depth * 16).pr(8).gap(8).items_center().rounded(7).cursor_pointer().hover(s => s.bg(t.hover))
        .when(!entry.dir && current === docKey(`${this.root}/${path}`, this.on), el => el.bg(t.selected))
        .on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); this.menu(path, entry.dir); })
        // A press reports a double-click reliably (click_count 2), as sheet-tabs' rename relies on;
        // on_click below may count it as one. Either way the file's tab is kept (pinned).
        .on_mouse_down("left", (e) => { if (e.click_count >= 2 && !entry.dir && !e.modifiers?.platform) this.open(path, true); })
        .on_click((e, cx) => {
          const double = (e.click_count ?? 1) >= 2;
          // A double-click on a folder would expand and collapse it again: the first click is enough.
          if (entry.dir) { if (!double) this.toggle(path, cx); }
          else if (e.modifiers?.platform) { if (!double) this.openExternally(path, cx); }
          else this.open(path, double);
        })
        .child(entry.dir ? svg(`mods/glance-files/chevron-${open ? "down" : "right"}.svg`).size(12).flex_none().text_color(t.dim) : div().w(12).flex_none())
        .child(this.icon(path, entry, open, t))
        .child(div().flex_1().min_w(0).truncate().when(entry.name.startsWith("."), el => el.text_color(t.muted)).child(entry.name))
        .when(Boolean(mark), el => el.child(div().text_size(11).text_color(mark === "A" ? t.ansi2 : mark === "D" || mark === "U" ? t.ansi1 : t.blocked).child(mark))));
      if (entry.dir && open) this.rows(path, depth + 1, out, t, current);
    }
    return out;
  }

  render(cx) {
    if (key() !== this.context?.key) this.refresh(cx);
    this.answer(cx);
    this.claim();
    const t = { ...theme(), ...(props()?.colors ?? {}) }, heading = props()?.heading, inWindow = inOverview() ? shared(SHOW)?.[WINDOW] : null;
    const current = inWindow ? docKey(inWindow.file, inWindow.on) : inOverview() ? null : viewing(focused()?.tab), list = this.rows("", 0, [], t, current);
    const empty = this.error || (this.loading ? "Loading files…" : !this.root ? "No folder" : this.entries.get("")?.length ? "Only hidden files" : "No files");
    // Herdr 0.1.21 stacks Files with Changes and passes { bare: true }: no box of its own there.
    const bare = props()?.bare === true;
    return v_flex().id("files").size_full().min_h(0).overflow_hidden().text_color(t.foreground).text_size(13.5)
      .when(!bare, el => el.rounded(10).bg(t.background).border_1().border_color(t.border))
      .child(h_flex().h(bare ? 32 : 42).flex_none().px(14).gap(8).items_center()
        .when(bare, el => el.text_size(12.5))
        .when(!bare, el => el.border_b(1).border_color(t.border))
        .child((bare ? div().font_medium() : div().font_semibold()).when(Boolean(heading), el => el.font_family(heading).font_weight(700).text_size(12)).child("Files"))
        .child(div().flex_1().min_w(0).truncate().text_right().text_size(bare ? 12.5 : 12).text_color(t.dim).child(this.root?.split(/[\\/]/).pop() ?? ""))
        .child(div().id("files-dots").size(24).flex_none().flex().items_center().justify_center().rounded(6).cursor_pointer().hover(s => s.bg(t.hover))
          .on_click((_e, cx) => this.toggleDots(cx))
          .child(svg(`mods/glance-files/${this.hideDots ? "eye-off" : "eye"}.svg`).size(14).text_color(this.hideDots ? t.dim : t.muted))))
      .child(v_flex().id("files-tree").flex_1().min_h(0).overflow_y_scrollbar().p(6).children(list)
        .when(Boolean(this.error) || !list.length, el => el.child(div().p(8).text_size(12).text_color(t.dim).child(empty)))
        .when(this.limited, el => el.child(div().p(8).text_size(11).text_color(t.dim).child("File list limited to 500 entries per folder and 5,000 total"))));
  }
}
