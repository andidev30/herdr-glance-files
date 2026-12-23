// One file in its own Herdr tab, opened by `glance-files` (props: { file, on }): edit, save
// (cmd-s), close (ctrl-w, which asks about unsaved changes; cmd-w is tab.close and does
// not). A read-only preview (cmd-shift-v toggles it with the editor) renders Markdown and
// colors every other known format with ./highlight.js, drawn and selected by ./codeview.js;
// every file opens in the preview (plain text uncolored); only files over BIG characters open in the editor.
// A `mod:glance-viewer` key does not stop a global binding on the same key, so these keys
// must stay unbound globally.
import { View, div, image } from "gpui-kit";
import { v_flex, h_flex, Editor, EditorState, TextView } from "gpui-base";
import { props, spaces, panes, focused, run, exec, nextCommand, readTextFile, writeTextFile, watchFolder, theme, settings, home, appHome, checking, shared, setShared, closeOverlay } from "herdr";
import { followFileIcons, fileIcon, isLight } from "./file-icons.js";
import { lex, family } from "./highlight.js";
import { CodeView } from "./codeview.js";

const LANG = { ts: "js", tsx: "js", mts: "js", cts: "js", jsx: "js", mjs: "js", cjs: "js", toml: "yaml", yml: "yaml",
  jsonc: "json", json5: "json", jsonl: "json", geojson: "json", md: "markdown", mdx: "markdown", markdown: "markdown",
  sh: "bash", zsh: "bash", htm: "html", svelte: "html", vue: "html" };
const LIMIT = 400000;
const base = (file) => file.split(/[\\/]/).pop();
const folder = (file) => file.replace(/[\\/][^\\/]*$/, "") || "/";
function ext(file) {
  const name = base(file);
  return name.includes(".") ? name.split(".").pop().toLowerCase() : "txt";
}
const isMarkdown = (file) => LANG[ext(file)] === "markdown";
// Lexing runs on the UI thread; past this the preview waits until asked for.
const BIG = 200000;
// The editor knows only these names; the grammar maps everything onto them
// (JSON keys and values are both `string`).
function syntax(t) {
  return { keyword: t.ansi5, string: t.ansi2, "string.escape": t.ansi6, comment: t.dim, function: t.ansi4,
    type: t.ansi3, number: t.ansi1, boolean: t.ansi1, constant: t.ansi6, operator: t.muted, punctuation: t.dim };
}
// YAML frontmatter at the top of a Markdown file. The Markdown renderer would run it into
// one paragraph, so it is split off and shown as a small properties card instead.
function frontmatter(text) {
  const m = /^﻿?---[ \t]*\r?\n([\s\S]*?)\r?\n(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/.exec(text);
  return m ? { meta: properties(m[1]), body: text.slice(m[0].length) } : { meta: null, body: text };
}
// Top-level `key: value` lines become rows; `- item` lines become the last key's items;
// anything else (wrapped or nested lines) continues the last value.
function properties(yaml) {
  const rows = [];
  for (const line of yaml.split(/\r?\n/)) {
    if (!line.trim() || /^\s*#/.test(line)) continue;
    const kv = /^([^\s:#-][^:]*):(?:\s+(.*))?\s*$/.exec(line);
    if (kv) {
      const value = (kv[2] ?? "").trim();
      rows.push({ key: kv[1], value: /^[|>][+-]?$/.test(value) ? "" : value.replace(/^(["'])(.*)\1$/, "$2"), items: [] });
      continue;
    }
    const last = rows[rows.length - 1], item = /^\s*-\s+(.*)$/.exec(line), nested = /^\s+([^\s:#-][^:]*):\s+(.+)$/.exec(line);
    if (!last) rows.push({ key: "", value: line.trim(), items: [] });
    else if (item) last.items.push(item[1].trim().replace(/^(["'])(.*)\1$/, "$2"));
    // A nested `key: value` (a map under the last key) reads as one "key: value" item.
    else if (nested && !last.value) last.items.push(`${nested[1].trim()}: ${nested[2].trim().replace(/^(["'])(.*)\1$/, "$2")}`);
    else last.value = last.value ? `${last.value} ${line.trim()}` : line.trim();
  }
  return rows;
}
// `[a, b]` flow lists read better as items too.
function listOf(value) {
  const m = /^\[(.*)\]$/.exec(value);
  return m ? m[1].split(",").map(s => s.trim().replace(/^(["'])(.*)\1$/, "$2")).filter(Boolean) : null;
}

// writeTextFile writes on this computer only. A file on another machine is saved by handing
// the text to `hc exec --on <machine> -i` on stdin (no argv size limit): the script there
// stages it beside the file, then copies it over the file in place, so the file keeps its
// mode, owner, links and symlink. The caller checks for changes before and after.
const SAVE_SCRIPT = 'f=$1; d=$(dirname -- "$f"); tmp=$(mktemp "$d/.herdr-save-XXXXXX") || exit 1; ' +
  'trap \'rm -f "$tmp"\' EXIT; cat > "$tmp" || exit 1; cat "$tmp" > "$f"';
async function writeRemote(file, text, on) {
  const dir = `${appHome()}/data/glance-viewer`;
  await exec("mkdir", ["-p", "-m", "700", dir]);
  const payload = `${dir}/save-${Date.now()}-${Math.random().toString(36).slice(2)}.txt`;
  await writeTextFile(payload, text, null);
  try {
    const r = await exec("sh", ["-c", 'H=$(command -v hc || echo "$HOME/.local/bin/hc"); exec "$H" exec --on "$1" --timeout 60 -i -- sh -c "$2" save "$3" < "$4"',
      "save", on, SAVE_SCRIPT, file, payload], { timeout: 70000 });
    if (r.code !== 0) throw new Error((r.stderr || r.stdout || "").trim().split("\n").pop() || `Couldn't save on ${on}`);
  } finally {
    await exec("rm", ["-f", payload]).catch(() => {});
  }
}

const SHOW = "glance-viewer:show", PREVIEW = "glance-viewer:preview";
// Unsaved text of a window a layout switch closed, { "<on>|<file>": { text, saved } }: opening the file
// again, in a window or a tab, brings it back.
const DRAFTS = "glance-viewer:drafts";
const docKey = (d) => `${d.on ?? ""}|${d.file}`;
function takeDraft(d) {
  if (checking()) return null;
  const { [docKey(d)]: draft, ...rest } = shared(DRAFTS) ?? {};
  if (draft) setShared(DRAFTS, rest);
  return draft ?? null;
}

// Token kinds from ./highlight.js.
function palette(t) {
  return { plain: t.foreground, key: t.ansi4, string: t.ansi2, number: t.ansi1, constant: t.ansi6, keyword: t.ansi5,
    function: t.ansi4, type: t.ansi3, comment: t.dim, punct: t.muted, meta: t.ansi6, section: t.ansi5, tag: t.ansi5,
    attr: t.ansi3, added: t.ansi2, removed: t.ansi1, hunk: t.ansi6 };
}

export default class FileViewer extends View {
  init(_props, cx) {
    const p = props() ?? {};
    // id and preview come from glance-files: a preview tab (VS Code's italic one) shows whatever
    // file the next single click in the tree picks, until it is pinned.
    this.id = p.id ?? null; this.isPreview = p.preview === true; this.seq = p.seq ?? 0; this.gen = 0;
    // In the Agents overview it is a window, not a tab: it has a close button, and Esc closes it.
    this.overlay = p.window ? p.overlay : null;
    if (this.overlay && !checking()) { this.frame = cx.focus_handle(); this.frame.focus(); }
    this.asking = false;
    this.focus = cx.focus_handle();
    this.d = null;
    if (!p.file) return;
    this.load(p.file, p.on ?? null, cx);
    if (!checking()) followFileIcons(this, cx);
    // watchFolder is local only, so a file on another machine is polled.
    cx.timer.every(10000, cx => { if (this.d?.on) this.read(cx); });
    if (this.id && !checking()) cx.timer.every(250, cx => this.sync(cx));
    cx.spawn(async cx => {
      for (;;) {
        const command = String(await nextCommand()).split(/[.:]/).pop();
        if (command === "save") await this.save(false);
        if (command === "close") this.closeFile();
        if (command === "preview") this.togglePreview();
        cx.notify();
      }
    });
  }

  load(file, on, cx) {
    this.d?.state?.release();
    this.d = { file, on, fam: family(file), previewable: true, preview: true,
      text: "", state: null, saved: undefined, disk: undefined, dirty: false, readonly: false, truncated: false,
      error: null, status: null };
    this.gen++; this.lexed = null; this.parsed = null; this.asking = false;
    this.view = new CodeView(this.focus);
    this.read(cx);
    if (!on) this.watch(cx);
  }

  // What glance-files asked of this viewer: another file in place, or to stop being the preview tab.
  sync(cx) {
    const want = (shared(SHOW) ?? {})[this.id];
    if (!want) return;
    const next = (want.seq ?? 0) > this.seq && want.file;
    // A window has unsaved changes and another file was clicked: ask, then show that one (see leave).
    if (next && this.overlay && this.d?.dirty) {
      if (!this.asking) { this.asking = true; cx.notify(); }
    } else if (next && !this.d?.dirty) {
      this.seq = want.seq; this.isPreview = want.preview !== false;
      this.load(want.file, want.on ?? null, cx);
      cx.notify();
    } else if (want.preview === false && this.isPreview) {
      this.isPreview = false;
      cx.notify();
    }
  }

  // Editing keeps the tab: the next single click in the tree opens a new one.
  pinSelf() {
    if (!this.isPreview) return;
    this.isPreview = false;
    if (!this.id || checking()) return;
    const show = { ...(shared(SHOW) ?? {}) }, previews = { ...(shared(PREVIEW) ?? {}) };
    show[this.id] = { ...(show[this.id] ?? {}), preview: false };
    for (const [space, v] of Object.entries(previews)) if (v?.id === this.id) delete previews[space];
    setShared(SHOW, show); setShared(PREVIEW, previews);
  }

  togglePreview() {
    if (!this.d?.previewable) return;
    this.d.preview = !this.d.preview;
    if (!this.d.preview) this.pinSelf();
  }

  read(cx) {
    const d = this.d;
    cx.spawn(async cx => {
      try {
        if (d.saving) return;
        const text = await readTextFile(d.file, { on: d.on });
        if (d.saving) return;
        if (text === d.saved) { d.disk = undefined; return; }
        // Changed on disk under unsaved edits: keep the edits and say so.
        if (d.dirty) { d.disk = text; return; }
        d.saved = text; d.disk = undefined; d.error = null;
        if (text === null) { d.error = "This file is no longer available"; return; }
        if (text.includes("\0")) { d.error = "Binary file · no text preview"; return; }
        const truncated = text.length > LIMIT, readonly = truncated;
        const value = truncated ? text.slice(0, LIMIT) + "\n… (file truncated)" : text;
        d.text = value;
        if (d.state && d.readonly === readonly) { d.state.set_value(value); return; }
        if (!d.state && value.length > BIG && !isMarkdown(d.file)) d.preview = false;
        if (this.d === d && !d.preview) this.pinSelf();
        d.state?.release(); d.readonly = readonly; d.truncated = truncated;
        d.state = EditorState.new({ language: LANG[ext(d.file)] ?? ext(d.file), readonly, value,
          font_family: settings().font_family, font_size: 13, soft_wrap: isMarkdown(d.file), syntax: syntax(this.colors()) });
        const draft = readonly ? null : takeDraft(d);
        if (draft && draft.text !== text) {
          d.saved = draft.saved; d.text = draft.text; d.dirty = true; d.preview = false;
          if (text !== draft.saved) d.disk = text;
          d.state.set_value(draft.text);
          if (this.d === d) this.pinSelf();
        }
        d.state.on("change", (_e, cx) => {
          d.text = d.state.value();
          const dirty = !d.readonly && d.text !== d.saved;
          if (dirty) d.status = null;
          if (dirty === d.dirty) return;
          d.dirty = dirty;
          if (dirty && this.d === d) this.pinSelf();
          if (!dirty && d.disk !== undefined) { d.saved = undefined; this.read(cx); }
          cx.notify();
        });
      } catch { d.error = "Cannot open this file (binary, over 1 MiB, or unreadable)"; }
      finally { cx.notify(); }
    });
  }

  watch(cx) {
    const { file } = this.d, dir = folder(file), name = base(file), gen = this.gen;
    cx.spawn(async cx => {
      try {
        while (this.gen === gen) {
          const changed = await watchFolder(dir);
          if (this.gen !== gen) return;
          if (changed.some(p => p === file || p.endsWith(`/${name}`))) this.read(cx);
        }
      } catch { /* the folder went away; the next read reports it */ }
    });
  }

  async save(overwrite) {
    const d = this.d;
    if (!d?.state || d.readonly || d.error) return;
    if (!d.dirty && !overwrite) { d.status = "No changes to save"; return; }
    const text = d.state.value();
    d.saving = true;
    try {
      if (d.on) {
        // Refuse to replace what someone (an agent) wrote since the file was read.
        const now = await readTextFile(d.file, { on: d.on });
        if (!overwrite && now !== d.saved) { d.disk = now; return; }
        d.status = `Saving on ${d.on}…`;
        await writeRemote(d.file, text, d.on);
        if (await readTextFile(d.file, { on: d.on }) !== text) throw new Error(`the file on ${d.on} doesn't match what was sent`);
      } else {
        const expected = overwrite ? await readTextFile(d.file) : d.saved;
        await writeTextFile(d.file, text, expected ?? null);
      }
      d.saved = text; d.disk = undefined; d.dirty = false; d.status = d.on ? `Saved on ${d.on}` : "Saved";
      if (this.asking) { this.asking = false; this.leave(); }
    } catch (e) {
      // A stale snapshot: someone (an agent) wrote the file since it was read.
      const now = await readTextFile(d.file, { on: d.on }).catch(() => undefined);
      if (now !== undefined && now !== d.saved && now !== text) d.disk = now;
      else d.status = `Save failed: ${String(e?.message ?? e)}`;
    } finally {
      d.saving = false;
    }
  }

  reload(cx) {
    Object.assign(this.d, { dirty: false, disk: undefined, saved: undefined, status: null });
    this.read(cx);
  }

  closeFile() {
    if (this.d?.dirty && !this.asking) { this.asking = true; return; }
    this.asking = false;
    this.leave();
  }

  // Its key and buttons act with this pane focused. Closes the whole tab only when this
  // viewer is all it holds; a terminal split in beside it stays.
  leave() {
    if (this.overlay) {
      if (this.d) this.d.dirty = false;
      const want = (shared(SHOW) ?? {})[this.id];
      if (want?.file && (want.seq ?? 0) > this.seq) return;  // sync shows it on its next tick
      closeOverlay(this.overlay);
      return;
    }
    const f = focused(), me = panes().find(p => p.pane === f?.pane && p.mod === "glance-viewer");
    if (!me) return;
    const tab = spaces().flatMap(s => s.tabs ?? []).find(t => t.id === me.tab);
    if (tab && tab.panes <= 1) run("tab.close", { id: me.tab });
    else run("pane.close", { pane: me.pane });
  }

  // Not leaving after all: the file clicked meanwhile isn't shown.
  stay() {
    this.asking = false;
    const show = shared(SHOW) ?? {}, want = show[this.id];
    if (!this.overlay || !want || (want.seq ?? 0) <= this.seq) return;
    this.seq = want.seq;
    setShared(SHOW, { ...show, [this.id]: { ...want, file: this.d.file, on: this.d.on } });
  }

  // The window went, by its button or with its layout.
  async close() {
    if (!this.overlay || checking()) return;
    const { [this.id]: _, ...show } = shared(SHOW) ?? {}, d = this.d;
    setShared(SHOW, show);
    if (d?.dirty) setShared(DRAFTS, { ...(shared(DRAFTS) ?? {}), [docKey(d)]: { text: d.text, saved: d.saved } });
  }

  colors() { return { ...theme(), ...(props()?.colors ?? {}) }; }

  button(t, key, label, action) {
    return h_flex().id(key).h(22).px(8).flex_none().items_center().rounded(5).border_1().border_color(t.input)
      .cursor_pointer().hover(s => s.bg(t.hover)).text_color(t.foreground)
      // A press the window sees drags it.
      .when(Boolean(this.overlay), el => el.on_mouse_down("left", (_e, cx) => cx.stop_propagation()))
      .on_click((_e, cx) => { cx.stop_propagation(); action(cx); cx.notify(); }).child(label);
  }

  status(t, d) {
    const later = (fn) => (cx) => cx.spawn(async cx => { await fn(); cx.notify(); });
    const mode = d.previewable && d.state && !d.error
      ? [this.button(t, "fv-mode", d.preview ? "Edit" : "Preview", () => this.togglePreview())] : [];
    const copy = d.preview && !isMarkdown(d.file) && this.view.range()
      ? [this.button(t, "fv-copy", "Copy  ⌘C", (cx) => this.copy(this.view.selectedText(), cx))] : [];
    return [...this.notice(t, d, later), ...copy, ...mode];
  }

  copy(text, cx) {
    if (!text) return;
    this.d.status = `Copied ${text.length.toLocaleString()} characters`;
    try { cx.write_to_clipboard(text); }
    catch {
      // Without a clipboard grant, pbcopy does it (macOS only).
      cx.spawn(async cx => {
        const r = await exec("sh", ["-c", 'printf %s "$1" | pbcopy', "copy", text]).catch(e => ({ code: 1, stderr: String(e) }));
        if (r.code !== 0) { this.d.status = `Copy failed: ${(r.stderr || "pbcopy").trim()}`; cx.notify(); }
      });
    }
  }

  notice(t, d, later) {
    if (this.asking) return [div().text_color(t.blocked).child("Unsaved changes"),
      this.button(t, "fv-ask-save", "Save", later(() => this.save(false))),
      this.button(t, "fv-ask-drop", "Don't save", () => { this.asking = false; this.leave(); }),
      this.button(t, "fv-ask-cancel", "Cancel", () => this.stay())];
    if (d.disk !== undefined) return [div().text_color(t.blocked).child("Changed on disk"),
      this.button(t, "fv-overwrite", "Overwrite", later(() => this.save(true))),
      this.button(t, "fv-reload", "Reload", (cx) => this.reload(cx))];
    if (d.truncated) return [div().text_color(t.dim).child("Read-only (too large to edit)")];
    if (d.dirty) return [div().text_color(t.blocked).child("Unsaved"), this.button(t, "fv-save", "Save  ⌘S", later(() => this.save(false)))];
    return d.status ? [div().text_color(/failed/.test(d.status) ? t.ansi1 : t.dim).child(d.status)] : [];
  }

  render(cx) {
    const t = this.colors(), d = this.d, win = Boolean(this.overlay);
    if (!d) return div().size_full().p(12).bg(t.background).text_color(t.dim).child("No file");
    let dir = folder(d.file);
    if (!d.on && dir.startsWith(home())) dir = "~" + dir.slice(home().length);
    return v_flex().id("glance-viewer").size_full().min_h(0).overflow_hidden().bg(t.background).text_color(t.foreground).text_size(13)
      .when(win, el => el.border_3().border_color(t.input).track_focus(this.frame)
        .on_key_down((e, cx) => { if (e.key === "escape") { cx.stop_propagation(); this.closeFile(); cx.notify(); } }))
      .child(h_flex().h(34).flex_none().px(12).gap(8).items_center().border_b(1).border_color(t.border).text_size(12)
        .when(Boolean(this.fileIcons), el => el.child(image(fileIcon(this.fileIcons, d.file, { light: isLight(t.background) })).size(16).flex_none()))
        // A preview tab (replaced by the next single click) reads lighter and slanted, as in VS Code.
        .child(div().id("fv-name").flex_none().text_size(13)
          .when(this.isPreview, el => el.font_family(".SystemUIFont").italic().font_normal().tooltip("Preview tab: the next file you click replaces it. Double-click the file or edit it to keep it."))
          .when(!this.isPreview, el => el.font_semibold())
          .text_color(d.dirty ? t.blocked : this.isPreview ? t.muted : t.foreground)
          .child(d.dirty ? `● ${base(d.file)}` : base(d.file)))
        .child(div().flex_1().min_w(0).truncate().text_color(t.dim).child(d.on ? `${d.on}:${dir}` : dir))
        .children(this.status(t, d))
        .when(win && !this.asking, el => el.child(this.button(t, "fv-close", "Close", () => this.closeFile()))))
      // In a window, a press in the text selects it rather than dragging the window.
      .child(win ? v_flex().id("fv-body").flex_1().min_h(0).on_mouse_down("left", (_e, cx) => cx.stop_propagation()).child(this.body(t, d)) : this.body(t, d));
  }

  body(t, d) {
    return !d.state || d.error
      ? div().p(12).text_color(t.dim).child(d.error || "Loading file…")
      : !d.preview ? Editor.new(d.state).flex_1().min_h(0)
      : isMarkdown(d.file) ? this.markdown(t, d)
        : this.highlighted(t, d);
  }

  markdown(t, d) {
    if (this.parsed?.text !== d.text) this.parsed = { text: d.text, ...frontmatter(d.text) };
    const { meta, body } = this.parsed;
    return v_flex().id("fv-preview").flex_1().min_h(0).overflow_y_scrollbar().px(28).py(20).text_size(14)
      .child(v_flex().w_full().max_w(920).mx_auto()
        .when(Boolean(meta?.length), el => el.child(this.metaCard(t, meta)))
        .when(Boolean(body.trim()), el => el.child(TextView.markdown("fv-md", body).selectable(true))));
  }

  metaCard(t, rows) {
    const chip = (text, i) => div().id(`fv-chip-${i}`).px(7).py(1).rounded(5).bg(t.hover).text_color(t.foreground).child(text);
    return v_flex().id("fv-meta").mb(18).px(14).py(10).gap(6).rounded(8).border_1().border_color(t.border).text_size(12.5)
      .children(rows.map((row, r) => {
        const items = row.items.length ? row.items : listOf(row.value);
        const value = items
          ? h_flex().flex_wrap().gap(5).children(items.map((item, i) => chip(item, `${r}-${i}`)))
          : div().text_color(t.foreground).child(row.value || "—");
        return h_flex().id(`fv-meta-${r}`).gap(14).items_start()
          .child(div().w(104).flex_none().truncate().text_color(t.ansi4).font_medium().child(row.key))
          .child(div().flex_1().min_w(0).child(value));
      }));
  }

  highlighted(t, d) {
    if (this.lexed !== d.text) { this.lexed = d.text; this.view.setLines(lex(d.text, d.fam), d.text); }
    return v_flex().id("fv-hl").flex_1().min_h(0).track_focus(this.focus)
      .on_key_down((e, cx) => {
        if (!this.view.key(e, (text) => this.copy(text, cx))) return;
        cx.stop_propagation();
        cx.notify();
      })
      .child(this.view.render(t, palette(t), settings().font_family));
  }
}
