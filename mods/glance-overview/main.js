// Glance overview: every computer Herdr is connected to, as a pixel city at night. A computer is a
// building, a folder a room, an agent a person at a desk with its subagents beside it, and a
// background shell a terminal (with its address when it serves a page). Select anyone to see
// what they do, answer their question, or send them a message.
// Data: terminals() for who runs where; glance-agents' probe.py (over exec, on that machine) for
// Claude Code's subagents, shells and pending questions; hc to read its screen and send keys and text.
import { View, div, image, svg } from "gpui-kit";
import { InputState, Input, TextareaState, Textarea, ScrollHandle } from "gpui-base";
import { theme, props, settings, checking, exec, readTextFile, appHome, terminals, machines, shared, setShared, run, openOverlay, closeOverlay, notify, knownAgents, pickFolder, layout, window as appWindow } from "herdr";
// The Agents panel's activity card (timeline and Files changed), shared with glance-agents.
import { Detail } from "./activity.js";
import { readPrompt, moveTo, dialogOpen, inputEmpty, statusLine } from "./prompt.js";
import { contextMeter } from "./context.js";
import { LISTENING, readPorts, targetHost, sshArgs, urlPort } from "./ports.js";
import { person, pixels, seatOf, shirtOf, TERMINAL, MOON, antenna, avatar } from "./pixels.js";

const C = {
  page: "#0b0d12", ink: "#e6e8eb", ink2: "#c9ced5", muted: "#8b929b", line: "#2a2f3a", line2: "#3a4050", panel: "#13161c", head: "#1b1f27",
  field: "#0b0d11", btn: "#232833", accent: "#ffb454", accentInk: "#2a1a05", sign: "#0d0f14", room: "#2a2735", roomInk: "#f1ede4",
  term: "#9ff0b4", need: "#6aa8ff", needBg: "#e9f1ff", needInk: "#13233a", needText: "#9cc6ff", green: "#5fd17a", bash: "#fd5db1", bashInk: "#2a0717", frame: "#1f2430",
};
const SKY = ["#0a0e1c", "#0d1224", "#10162b", "#131a32", "#161e38", "#1a223d", "#1e2642"];
const WALLS = ["#6e3f36", "#2f4d55", "#4a3a5c", "#3f5a3a", "#5c4a36", "#3a4a66"];
const NEONS = ["#ffb454", "#5fe1d0", "#e48cff", "#9be15f", "#ff8f6b", "#8fb8ff"];
const APPS = { "claude-code": ["Claude Code", "#ffb08a", "#8a4a35"], codex: ["Codex", "#e6e8eb", "#5a5f6a"], pi: ["Pi", "#9cc6ff", "#35567d"], cursor: ["Cursor", "#d6d9de", "#4a4f5a"] };
// The command an agent runs as, when Herdr doesn't name the agent yet.
const CMD_APP = { claude: "claude-code", "cursor-agent": "cursor", agent: "cursor", codex: "codex", pi: "pi" };
const PIX = "Silkscreen", MONO = "JetBrains Mono";
const LAYOUT = "agents-overview", NEW_KEY = "glance-overview:new", FROM_KEY = "glance-overview:from";
const POLL_MS = 3000, DETAIL_MS = 2500;
// Claude Code's own slash commands, for the hints under "/" (its skills and
// plugin commands come from the probe).
const BUILTIN = [
  ["add-dir", "Add a working directory"], ["agents", "Manage agent configurations"], ["clear", "Clear the conversation and start fresh"],
  ["code-review", "Review the current diff for bugs"], ["compact", "Clear the history but keep a summary in context"],
  ["config", "Open settings"], ["context", "Show what fills the context window"], ["cost", "Show the cost and length of this session"],
  ["doctor", "Check the Claude Code installation"], ["export", "Export the conversation to a file or the clipboard"],
  ["help", "Show help and commands"], ["hooks", "Manage hooks"], ["init", "Write a CLAUDE.md for this codebase"],
  ["loop", "Run a prompt or command on an interval"], ["mcp", "Manage MCP servers"], ["memory", "Edit memory files"],
  ["model", "Pick the model"], ["permissions", "Manage allow and deny rules"], ["plugin", "Manage plugins"],
  ["resume", "Resume an earlier conversation"], ["review", "Review a pull request"], ["rewind", "Go back to an earlier point"],
  ["schedule", "Schedule a cloud agent"], ["security-review", "Security review of the pending changes"],
  ["simplify", "Clean up the changed code"], ["status", "Show version, model and account"], ["todos", "Show the todo list"],
  ["usage", "Show plan usage limits"],
].map(([name, desc]) => ({ name, desc, kind: "built-in" }));
// These open their dialog at once, also while Claude Code works: no need to queue them.
const DIALOGS = new Set(["mcp", "plugin", "model", "config", "status", "permissions", "hooks", "usage", "help"]);
const CMDS_MS = 60000, LOOK_MS = 3000;
const DIALOG_KEY = "glance-overview:dialog";
const WIN_KEY = "glance-overview:window", TOASTS_KEY = "glance-overview:toasts";
const TOAST_W = 360, TOAST_H = 76;
// From a clicked notification: whom to show, { id, address }.
const PICK_KEY = "glance-overview:pick";
const SEL_KEY = "glance-overview:sel", DRAFT_KEY = "glance-overview:draft";
// Forwarded ports, "<machine>:<port>" -> { machine, rport, lport, pid, target, name }.
const FWD_KEY = "glance-overview:forwards";
// For the Files and Changes column (glance-files, glance-changes): the folder of whoever is selected,
// { cwd, on }; and back from Files' menu, a folder to start a terminal in, { id, machine, folder }.
const FOLDER_KEY = "glance-overview:folder", TERM_KEY = "glance-overview:terminal";
const PANEL_KEY = "glance-overview:panel", ROWS_KEY = "glance-overview:rows";
const STEP_CUT = 160, SHELL_KIND = "__terminal", TERM_LABEL = "glance.room", QUEUE_KEY = "glance-overview:queue";
// Waits, apart from Herdr, until the agent is idle or done, then sends the queued text. It keeps
// waiting when you leave the overview; it gives up when the terminal ends or after 12 hours.
// An open dialog (/mcp…) also counts as idle: it waits for that to close (dialog, as dialogOpen).
// Its records (background shells, subagents) have states of their own: only the terminal's status counts.
// "1 shell still running" is a finished turn too (see leftover).
// Several texts go one after the other: Claude Code queues what comes while it works, in order.
const WAITER = `hc=$1 a=$2 n=0; shift 2
say() { for t in "$@"; do "$hc" send "$a" "$t" & c=$!; trap 'kill $c; exit 1' TERM; wait $c || exit 1; sleep 1; done; exit 0; }
dialog() { "$hc" read "$a" 2>/dev/null | awk 'index($0,"${"▔".repeat(20)}"){d=1} r&&/^ *(❯|!)/{d=0} {r=index($0,"${"─".repeat(20)}")} END{exit !d}'; }
while [ $n -lt 43200 ]; do
  j=$("$hc" get "$a" --json 2>/dev/null); s=\${j##*'"status":'}; s=\${s%%',"status_ms"'*}
  case "$j" in *'"state":"live","status":'*) ;; *) exit 1 ;; esac
  case "$s" in
    *'"state":"idle"'*|*'"state":"done"'*|*'"msg":"'[0-9]*' still running","state":"working"'*) dialog || say "$@" ;;
  esac
  sleep 2; n=$((n+2))
done`;
// The folders in "$1" on any machine, for the New agent popup: where that is, then its folders (links
// to folders too), hidden ones last. "~" is that machine's home; a folder that isn't there gives the
// nearest one above it that is.
const DIRS_MAX = 500;
const DIRS = `case "$1" in ""|"~") p=$HOME ;; "~/"*) p=$HOME/\${1#??} ;; /*) p=$1 ;; *) p=$HOME/$1 ;; esac
while [ ! -d "$p" ] && [ "$p" != / ]; do p=$(dirname -- "$p"); done
cd -- "$p" || exit 1
printf '%s\\0' "$(pwd)"
n=0; for d in */ .[!.]*/ ..?*/; do [ -d "$d" ] || continue; printf '%s\\0' "\${d%/}"; n=$((n+1)); [ "$n" -lt ${DIRS_MAX} ] || break; done`;
// Queued messages as they're sent: together, but a ! or / command on its own. Joined, the words
// after a "! ls" would run in the shell too.
const batches = items => items.reduce((out, x) => {
  const own = /^\s*(!|\/[\w:-]+(\s|$))/.test(x), last = out.at(-1);
  if (own || !last || last.own) out.push({ own, text: x }); else last.text += `\n\n${x}`;
  return out;
}, []).map(b => b.text);
// The start of a message, to find it among the steps. A shell command's step has its first line, as "! ls".
const opening = s => { const t = (s || "").trim(); return (t.startsWith("!") ? t.replace(/^!\s*/, "! ").split("\n")[0] : t).slice(0, 40).trim(); };
const TOOL = { AskUserQuestion: "Ask", ExitPlanMode: "Plan", EnterPlanMode: "Plan", Task: "Agent", TodoWrite: "Todo", NotebookEdit: "Edit" };
const PERMISSION = [["Yes", "Run it once"], ["Yes, and don't ask again", "For this kind of command"], ["No", "Then tell it what to do instead"]];

// A listening process by what it is: Vite and Next show as such, not as "node-MainThread".
const portLabel = p => /^node(-MainThread)?$/.test(p.name || "") ? (/vite/.test(p.cmd || "") ? "vite" : /next/.test(p.cmd || "") ? "next" : "node") : p.name;
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
function findNode(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) { const hit = findNode(child, id); if (hit) return hit; }
  return null;
}
const machineOf = a => { const i = a.lastIndexOf("/"); return i < 0 ? null : a.slice(0, i); };
const appOf = t => t.report?.app || t.agent || t.program?.key || t.pending || "agent";
// An agent Herdr started (zsh -lic "$@" … <agent>) that is running but hasn't
// reported yet, such as Codex waiting for you to sign in: its command, or null.
const pendingCmd = t => {
  const a = t.argv ?? [];
  if (t.agent || t.report?.app || a[1] !== "-lic" || !a[4]) return null;
  const cmd = a[4].split("/").pop(), fg = t.foreground?.name || (t.foreground?.argv?.[0] || "").split("/").pop();
  return fg === cmd || (t.foreground?.argv?.[0] || "").includes(`/${cmd}`) ? cmd : null;
};
// Mods have no setTimeout: a short wait between key presses is a sleep process.
const pause = sec => exec("sleep", [String(sec)]).catch(() => null);
const isClaude = t => appOf(t) === "claude-code" || t.program?.key === "claude";
// Claude Code's turn is over but something it started goes on: Herdr keeps calling that working, with
// "1 shell still running" as what it does. It's free for a message. Returns those words, or null.
const leftover = t => t.status === "working" && isClaude(t) && /^\d+ .*still running$/.test(t.report?.msg ?? "") ? t.report.msg : null;
const appInfo = t => APPS[appOf(t)] || [t.program?.name || t.agent || "Agent", C.ink2, "#4a505c"];
const tilde = p => (p || "").replace(/^\/(Users|home)\/[^/]+/, "~") || "~";
const base = p => tilde(p).split("/").filter(Boolean).pop() || "~";
// The bubble's word: "Bash · npm test" -> "Bash", "Reading ~/a/b.png" -> "Read". Never a path.
const toolOf = step => {
  if (!step) return null;
  const w = String(step).split(" · ")[0].trim().split(/\s+/)[0].replace(/[^A-Za-z]/g, "");
  return ({ Reading: "Read", Editing: "Edit", Writing: "Write", Running: "Bash", Searching: "Grep", Thinking: "Think" })[w] || w.slice(0, 7) || "...";
};
const ago = ms => { const s = Math.max(0, Math.round(ms / 1000)); return s < 60 ? `${s}s` : s < 3600 ? `${Math.round(s / 60)}m` : `${Math.floor(s / 3600)}h ${Math.round((s % 3600) / 60)}m`; };

// What `herdr-app check` draws: no processes start there.
const FIX_T = [
  { address: "t1", agent: "claude-code", state: "live", status: "working", cwd: "/Users/me/code/acme-shop", foreground: { pid: 1 }, records: { a1: { state: "working", title: "Checkout tests" }, b1: { state: "working", title: "Dev server" } } },
  { address: "t2", agent: "codex", state: "live", status: "blocked", cwd: "/Users/me/code/docs-site", report: { app: "codex", msg: "Asking which framework" } },
  { address: "box/t3", agent: "claude-code", state: "live", status: "working", cwd: "/home/me/srv/api", foreground: { pid: 2 }, records: {} },
];
const FIX_INFO = { t1: { cwd: "/Users/me/code/acme-shop", step: "Agent · Write tests", subs: [{ id: "a1", title: "Checkout tests", finished: false, end: 0, step: "Bash · npm test" }, { id: "a9", title: "Old", finished: true, end: 0 }], shells: [{ id: "b1", command: "npm run dev", url: "http://localhost:3000/" }] } };

export default class GlanceOverview extends View {
  init(p, cx) {
    // A layout can also name this mod its "toast": then it draws Herdr's notifications.
    const pr = { ...(props() ?? {}), ...(p ?? {}) };
    this.part = pr.part ?? (pr.overlay != null ? "toast" : "main");
    this.hosts = {};           // machine name -> { host, target }
    if (this.part === "toast") this.moveToast(pr, cx);
    if (this.part === "toastwin") {
      // Closes itself like Herdr's toast does, and frees its slot in the stack.
      cx.timer.after(pr.timeout ?? 6000, () => closeOverlay(pr.overlay));
      return;
    }
    // A dialog's title bar takes the keyboard for the terminal under it: a window's terminal
    // can't be focused by a command, only by a click.
    if (this.part === "termhead" && pr.dialog && !checking()) {
      this.keys = cx.focus_handle();
      this.keys.focus();
      cx.timer.after(80, () => this.keys.focus());   // once it's drawn
    }
    if (this.part !== "main") return;
    this.info = {};            // terminal address -> what probe.py said
    this.busy = new Set();     // machines being probed
    this.hosts = {};           // machine name -> { host, target }
    // Kept in shared state: a reload of the mod (an agent editing it) or showing the layout again
    // keeps what you were looking at and what you were typing.
    const kept = shared(SEL_KEY);
    this.sel = kept && kept.kind !== "term" ? kept : null;   // { kind: agent|sub|shell|term, address, id }
    this.detail = { key: null, steps: [], log: [], size: "" };
    this.fill = null;          // what fills the selected agent's context: { address, ctx, data }
    this.fillOpen = null;      // the agent whose Context card is open
    this.fillMore = new Set(); // its lists shown in full
    this.form = null; this.lastNew = shared(NEW_KEY) ?? null; this.lastTerm = shared(TERM_KEY)?.id; this.lastPick = shared(PICK_KEY)?.id; this.lastShut = shared(DIALOG_KEY)?.id;
    this.dialog = null;        // the agent whose dialog (/mcp, /plugin…) shows over the panel
    this.look(LOOK_MS);        // one may have been left open
    this.note = null;
    this.msg = TextareaState.new({ placeholder: "Tell it what to do next…", rows: 4 });
    this.panelW = shared(PANEL_KEY) ?? 472;
    this.msgRows = shared(ROWS_KEY) ?? 4;
    this.msg.set_auto_grow(this.msgRows, Math.max(this.msgRows, 12));
    this.msg.on("submit", (e, cx) => { if (!e?.shift) this.send(cx, Boolean(e?.secondary)); });
    this.msg.on("paste_other", (_e, cx) => this.pasteImage(cx));
    const draft = shared(DRAFT_KEY);
    if (draft?.text && draft.address === this.sel?.address) this.msg.set_value(draft.text);
    this.msg.on("change", (_e, cx) => {
      if (this.sel?.kind === "agent") setShared(DRAFT_KEY, { address: this.sel.address, text: this.msg.value() });
      this.hint = 0;
      if (cx && this.sel?.kind === "agent" && this.msg.value().startsWith("/")) this.loadCmds(this.sel.address, cx);
      cx?.notify?.();
    });
    this.cmds = {};   // "<machine>|<cwd>" -> { at, list }: skills and commands besides the built-in ones
    this.hint = 0;
    this.attach = [];          // pasted images: { address, preview, remote }
    this.pasteN = 0;
    this.folder = InputState.new({ placeholder: "~/code/project" });
    // With the folder list open, Enter goes to the folder you typed.
    this.folder.on("submit", (_e, cx) => { if (this.form?.dirs) this.browse(cx, this.folder.value().trim()); });
    this.ports = {};   // machine -> { at, list, error }
    this.portIn = InputState.new({ placeholder: "Port, e.g. 5173" });
    this.portIn.on("submit", (_e, cx) => { const n = Number(this.portIn.value().trim()); if (this.sel?.kind === "ports" && n > 0 && n < 65536) { this.portIn.set_value(""); this.forward(this.sel.machine, n, null, cx); } });
    // Your own answer to a question, or what to tell Claude instead of allowing.
    this.own = InputState.new({ placeholder: "Type your own answer…" });
    this.own.on("submit", (_e, cx) => this.sendOwn(cx));
    this.task = InputState.new({ placeholder: "What should it work on? (optional)" });
    if (checking()) { this.info = FIX_INFO; return; }
    cx.spawn(async cx => {
      try { this.script = await readTextFile(`${appHome()}/mods/glance-agents/probe.py`); } catch { this.note = "Install glance-agents: its probe.py reads Claude Code's sessions."; }
      // After a reload the selection is back but its activity isn't: read it now, not on the next tick.
      this.pollDetail(cx);
      const home = appHome().replace(/\/\.config\/herdr-app\/?$/, "");
      const hc = await exec("sh", ["-c", `[ -x "${home}/.local/bin/hc" ] && echo "${home}/.local/bin/hc" || command -v hc`], { timeout: 5000 }).catch(() => null);
      this.hc = hc?.stdout?.trim() || "hc";
      const ls = await exec(this.hc, ["machine", "ls", "--json"], { timeout: 8000 }).catch(() => null);
      try { for (const m of JSON.parse(ls?.stdout || "{}").machines ?? []) this.hosts[m.name] = { host: m.host, target: m.target }; } catch {}
      await exec("mkdir", ["-p", `${appHome()}/data/glance-overview`]).catch(() => null);
      // Pasted images older than a day have been sent long ago.
      exec("find", [`${appHome()}/data/glance-overview`, "-name", "paste-*.png", "-mtime", "+1", "-delete"]).catch(() => null);
      this.poll(cx); cx.notify();
    });
    cx.timer.every(POLL_MS, cx => { this.poll(cx); if (this.visible()) { this.checkQueue(cx); this.checkForwards(cx); } });
    // The Ports panel lists what listens on that machine, again every few seconds.
    cx.timer.every(4000, cx => { if (this.sel?.kind === "ports" && this.visible()) this.loadPorts(this.sel.machine, cx); });
    cx.timer.every(DETAIL_MS, cx => this.pollDetail(cx));
    cx.timer.every(500, cx => {
      const st = this.starting; if (!st) return;
      const t = terminals().find(x => x.state === "live" && !st.before.has(x.address) && machineOf(x.address) === st.machine && x.labels?.["herdr.space"]);
      const age = Date.now() - st.at;
      if (t && (t.agent || t.report?.app || pendingCmd(t) || age > 6000)) {
        this.starting = null;
        this.select(t.agent || t.report?.app ? { kind: "agent", address: t.address } : { kind: "term", address: t.address }, cx);
      } else if (age > 20000) this.starting = null;
    });
    // While the selected agent asks, its screen shows the prompt as it is now; while it works, what
    // Claude Code says it's doing (Forming… 17s), also before the first step. It's also read while
    // a slash command's dialog may be opening (look), and while one is open, to see it close.
    cx.timer.every(1000, cx => {
      const s = this.sel, team = s?.kind === "agent" && this.visible() ? this.findTeam(s.address) : null;
      // A command Claude Code itself kept until the end of its turn opens its dialog now.
      if (team && this.wasWorking === s.address && team.status !== "working") this.look(LOOK_MS);
      const works = team?.status === "working";
      // The line for it takes some of the activity's height: stay at the newest step.
      if (works && this.wasWorking !== s.address && this.activity?.atEnd()) this.activity.settle(cx);
      this.wasWorking = works ? s.address : null;
      if (!works) this.live = null;
      if (team && (team.needs || isClaude(team.t) && (works || this.looking()))) this.readScreen(s.address, cx);
      if (!team?.needs) this.prompt = null;
    });
    cx.timer.every(300, cx => {
      // Switch goes back to whichever layout was shown before this one.
      const l = shared("layout");
      if (l && l !== LAYOUT && l !== shared(FROM_KEY)) setShared(FROM_KEY, l);
      const n = shared(NEW_KEY) ?? null;
      if (n !== this.lastNew) { this.lastNew = n; if (n) this.openForm(cx); }
      const term = shared(TERM_KEY);
      if (term && term.id !== this.lastTerm) { this.lastTerm = term.id; this.startTerminal(term.machine ?? null, term.folder, cx); }
      const pick = shared(PICK_KEY);
      if (pick && pick.id !== this.lastPick) { this.lastPick = pick.id; this.show(pick.address, cx); }
      // Close on a dialog's title bar.
      const shut = shared(DIALOG_KEY);
      if (shut && shut.id !== this.lastShut) { this.lastShut = shut.id; this.closeDialog(shut.address, cx); }
      this.follow();
      this.fitTerm();
    });
  }

  visible() { return shared("layout") === LAYOUT && appWindow()?.visible !== false; }

  // ---- data ----
  poll(cx) {
    if (!this.script || !this.visible()) return;
    const by = new Map();
    for (const t of terminals()) {
      if (t.state !== "live" || !isClaude(t) || !t.foreground?.pid) continue;
      const m = machineOf(t.address), ids = Object.entries(t.records ?? {}).filter(([id, r]) => id.startsWith("b") && r.state === "working").map(([id]) => id);
      if (!by.has(m)) by.set(m, []);
      by.get(m).push([t.address, t.foreground.pid, ids]);
    }
    for (const [m, list] of by) {
      if (this.busy.has(m)) continue;
      this.busy.add(m);
      cx.spawn(async cx => {
        try {
          const r = await exec("python3", ["-c", this.script, "many", list.map(([, pid, ids]) => `${pid}:${ids.join("+")}`).join(",")], { on: m, timeout: 20000 });
          const d = JSON.parse(r.stdout || "{}");
          for (const [address, pid] of list) if (d[pid]) this.info[address] = d[pid];
        } catch { /* keep the last answer */ }
        this.busy.delete(m); cx.notify();
      });
    }
  }

  async probe(machine, args) {
    const r = await exec("python3", ["-c", this.script, ...args.map(String)], { on: machine, timeout: 20000 });
    if (r.code !== 0) throw new Error((r.stderr || `exit ${r.code}`).trim().split("\n").at(-1));
    return JSON.parse(r.stdout);
  }

  pollDetail(cx, force = false) {
    const s = this.sel;
    if (!s || !this.script || (!force && !this.visible()) || this.detailBusy) return;
    const t = terminals().find(x => x.address === s.address);
    const pid = t?.foreground?.pid;
    if (!pid || !isClaude(t)) return;
    if (s.kind === "agent") { this.loadCmds(s.address, cx); this.loadFill(s.address, pid, cx); }
    const key = `${s.address}|${s.kind}|${s.id ?? ""}`;
    this.detailBusy = true;
    cx.spawn(async cx => {
      try {
        if (s.kind === "shell") {
          const d = await this.probe(machineOf(s.address), ["shell", pid, s.id]);
          if (this.key() === key) this.detail = { key, steps: [], log: (d.log ?? []).map(l => l.replace(/\x1b?\[[0-9;?]*[A-Za-z]/g, "")).filter(l => l.trim()).slice(-14), size: "", file: d.file ?? null, command: d.command };
        } else {
          const d = await this.probe(machineOf(s.address), ["steps", pid, s.kind === "sub" ? s.id : "main", this.detail.key === key ? this.detail.size : ""]);
          if (!d.same && this.key() === key) {
            this.detail = { key, steps: [], log: [], size: d.size };
            this.activityFor(key, cx).setSteps(d.steps ?? [], cx);
          }
        }
      } catch { /* the next tick tries again */ }
      this.detailBusy = false; cx.notify();
    });
  }

  // Read again only when the context changed: it goes through the whole transcript.
  loadFill(address, pid, cx) {
    const ctx = this.info[address]?.model?.ctx;
    if (!ctx || this.fillBusy || (this.fill?.address === address && this.fill.ctx === ctx)) return;
    this.fillBusy = true;
    cx.spawn(async cx => {
      try {
        const data = await this.probe(machineOf(address), ["context", pid]);
        if (this.sel?.address === address) this.fill = { address, ctx, data };
      } catch { /* the next tick tries again */ }
      this.fillBusy = false; cx.notify();
    });
  }

  activityFor(key, cx) {
    if (this.activity?.key !== key) {
      const address = this.sel?.address;
      this.activity = new Detail({}, cx, (id, cx) => this.select({ kind: "shell", address, id }, cx), ScrollHandle.new());
      this.activity.key = key;
      this.activity.plain = true;
      this.activity.selectable = true;
    }
    return this.activity;
  }

  // The night palette in the theme's names, for the shared activity card.
  nightTheme() {
    return { ...theme(), background: C.field, raised: C.head, hover: "#1f2430", border: C.line, foreground: C.ink, muted: C.muted, dim: "#6b717c",
      accent: C.accent, working: C.accent, blocked: C.need, idle: C.muted };
  }

  // What it's doing right now, as the line over Claude Code's input box. Until that's read, and for
  // a subagent (it has none), only that it thinks, or works when a step is running.
  busyLine(team, sub) {
    const s = this.sent, compacting = !sub && this.compacting(team);
    // Just sent: it takes a moment until Herdr hears that it works.
    const just = compacting || !sub && s?.address === team.address && !s.failed && !s.plain && !/^[!/]/.test(s.text) && Date.now() - s.at < 4000;
    const line = () => div().id("busy").flex_none().h(28).px(10).flex().items_center().gap(8).border_t_1().border_color(C.line).font_family(MONO).text_size(11.5);
    // Shells have rows of their own (shellRows); this is for a subagent that goes on.
    if (!sub && !just && team.leftover) return team.shells.length ? null : line().text_color(C.muted).child(`Done · ${team.leftover}`);
    if (!isClaude(team.t) || team.needs || !(sub || just || team.status === "working")) return null;
    const read = !sub && this.live?.address === team.address ? this.live : null, live = read?.text ? read : null;
    // Its screen says the turn is over: Herdr hears it a moment later.
    if (read?.done && !just) return null;
    const running = this.activity?.key === this.key() && this.activity.steps?.at(-1)?.running;
    return line()
      .child(div().flex_none().w(12).text_color(C.accent).child(live?.glyph ?? "✻"))
      .child(div().flex_none().max_w(260).truncate().text_color("#ffc46e").child(live?.text ?? (compacting ? "Compacting conversation…" : running || read ? "Working…" : "Thinking…")))
      .child(div().flex_1().min_w(0).truncate().text_color(C.muted).child(live?.detail ?? ""));
  }

  // Its context is being compacted: its screen says so, or /compact was just sent. That may take a
  // minute, or no time at all when Claude Code had the summary ready: then it shows until the
  // command is in the activity.
  compacting(team) {
    if (this.live?.address === team.address && /^Compacting/.test(this.live.text ?? "")) return true;
    const s = this.sent;
    return s?.address === team.address && !s.failed && !s.plain && isClaude(team.t) && !team.needs && /^\/compact(\s|$)/.test(s.text)
      && Date.now() - s.at < 8000 && !this.landed(s);
  }

  // The selected agent's steps.
  stepsOf(address) { return this.activity?.key === `${address}|agent|` ? this.activity.steps ?? [] : []; }

  // A sent message is in its activity as a Task: among the steps that came after it was sent (after),
  // as the same words may have been sent before.
  landed(m) {
    const steps = this.stepsOf(m.address), from = m.after ? steps.findIndex(x => x.id === m.after) + 1 : 0;
    return !m.failed && !m.plain && steps.slice(from).some(x => (x.tool === "Task" || x.own) && x.text && opening(x.text).startsWith(opening(m.text)));
  }

  // The shells it has running in the background, whether it works or is done: a click opens one's output.
  shellRows(team) {
    const shown = team.shells.slice(0, 3), more = team.shells.length - shown.length;
    return [...shown.map(s => div().id(`run-${s.id}`).flex_none().h(28).px(8).flex().items_center().gap(8).border_t_1().border_color(C.line).font_family(MONO).text_size(11.5)
      .cursor_pointer().hover(st => st.bg(C.head)).tooltip("Show its output")
      .on_click((_e, cx) => this.select({ kind: "shell", address: team.address, id: s.id }, cx))
      .child(pixels(`run-term-${s.id}`, TERMINAL, 1.25, 12, 12))
      .child(div().flex_1().min_w(0).truncate().text_color(C.term).child(s.title || s.cmd))
      .child(div().flex_none().text_size(10).text_color(C.accent).child("shell running…"))
      .child(svg("mods/glance-overview/chevron-right.svg").size(11).flex_none().text_color(C.muted))),
    ...(more > 0 ? [div().flex_none().h(22).px(10).flex().items_center().font_family(MONO).text_size(10).text_color(C.muted).child(`${more} more in its room`)] : [])];
  }

  activityCard(team, sub) {
    const a = this.activity?.key === this.key() ? this.activity : null;
    const card = div().id("activity").flex_1().min_h(0).flex().flex_col().bg(C.field).border_2().border_color(C.line).overflow_hidden();
    if (a && a.steps != null) {
      const t = this.nightTheme();
      // Just the steps: no tabs. Copy selection shows while text is selected.
      return card.when(Boolean(a.picked), el => el.child(div().flex().justify_end().px(10).py(4).border_b_1().border_color(C.line).child(a.copyButton(t))))
        .child(a.timeline(t)).children([...(sub ? [] : this.shellRows(team)), this.busyLine(team, sub)].filter(Boolean));
    }
    const now = sub?.step || team.step;
    return card.p(12).gap(8)
      .when(Boolean(now), el => el.child(div().text_size(12).whitespace_normal().text_color("#d5d9df").child(String(now).slice(0, STEP_CUT))))
      .child(div().text_size(12).text_color(C.muted).child(isClaude(team.t) ? "Reading its activity…" : now ? "That's all this agent reports." : "No details from this agent."));
  }

  key() { const s = this.sel; return s ? `${s.address}|${s.kind}|${s.id ?? ""}` : null; }

  model() {
    const now = Date.now();
    const ts = (checking() ? FIX_T : terminals()).filter(t => t.state === "live")
      .map(t => { const cmd = !checking() && pendingCmd(t); return cmd ? { ...t, pending: CMD_APP[cmd] || cmd } : t; })
      .filter(t => t.agent || t.report?.app || t.pending);
    const known = checking() ? [{ name: null, layout: "ready" }, { name: "box", layout: "ready" }] : machines();
    const terms = checking() ? [] : terminals().filter(t => t.state === "live" && t.labels?.[TERM_LABEL]);
    const names = [null, ...known.map(m => m.name).filter(n => n !== null)];
    for (const t of ts) if (!names.includes(machineOf(t.address))) names.push(machineOf(t.address));
    const inbox = [];
    let working = 0, shellCount = 0;
    const buildings = names.map((name, bi) => {
      const online = name === null || known.find(m => m.name === name)?.layout !== "unavailable";
      const rooms = new Map();
      for (const t of ts.filter(x => machineOf(x.address) === name)) {
        const info = this.info[t.address], recs = t.records ?? {}, subsAll = info?.subs ?? [];
        const subs = Object.entries(recs).filter(([id, r]) => id.startsWith("a") && r.state === "working")
          .map(([id, r]) => { const s = subsAll.find(x => x.id === id); return { id, title: s?.title || r.title || "Subagent", step: s?.step }; });
        const shells = Object.entries(recs).filter(([id, r]) => id.startsWith("b") && r.state === "working")
          .map(([id, r]) => { const s = (info?.shells ?? []).find(x => x.id === id); return { id, cmd: s?.command || r.title || "shell", title: s?.title || r.title, url: s?.url || null }; });
        const needs = t.status === "blocked";
        const team = { t, address: t.address, app: appInfo(t), status: leftover(t) ? "done" : t.status || "idle", leftover: leftover(t), needs, pending: Boolean(t.pending), ask: needs ? info?.ask ?? null : null,
          model: info?.model ?? null, step: info?.step || t.report?.msg || (t.pending ? "Not reporting yet: open its terminal (sign in?)" : null), subs, shells, done: subsAll.filter(s => s.finished).length, name: info?.name };
        const cwd = info?.cwd || t.cwd || "~";
        if (!rooms.has(cwd)) rooms.set(cwd, { cwd, teams: [], terms: [] });
        rooms.get(cwd).teams.push(team);
        if (needs) inbox.push({ team, where: `${base(cwd)} · ${this.machineName(name)}`, text: team.ask?.text || t.report?.msg || "Needs you" });
        if (t.status === "working" && !leftover(t)) working++;
        working += subs.length; shellCount += shells.length;
      }
      // Plain terminals started from a room's + New: a terminal icon on that room's counter.
      for (const t of terms.filter(x => machineOf(x.address) === name)) {
        const cwd = t.foreground?.cwd || t.cwd || "~";
        if (!rooms.has(cwd)) rooms.set(cwd, { cwd, teams: [], terms: [] });
        rooms.get(cwd).terms.push({ address: t.address, label: t.foreground?.name && !/^\d/.test(t.foreground.name) ? t.foreground.name : (t.foreground?.argv?.[0] || t.argv?.[0] || "shell").split("/").pop().replace(/^-/, "") });
      }
      return { name, bi, online, title: this.machineName(name), addr: name === null ? "local" : (this.hosts[name]?.host && this.hosts[name].host !== name ? name : "remote"), rooms: [...rooms.values()] };
    });
    const roomCount = buildings.reduce((n, b) => n + b.rooms.length, 0);
    return { buildings, inbox, stats: { computers: buildings.length, projects: roomCount, working, shells: shellCount }, now };
  }

  machineName(name) { return name === null ? "This Mac" : this.hosts[name]?.host || name; }

  // ---- actions ----
  select(sel, cx) {
    const prev = this.sel;
    this.sel = sel; this.detail = { key: null, steps: [], log: [], size: "" };
    setShared(SEL_KEY, sel ?? null);
    // The draft belongs to one agent: show it again when you come back to that one.
    if (sel?.address !== prev?.address) { const d = shared(DRAFT_KEY); this.msg.set_value(d && d.address === sel?.address ? d.text ?? "" : ""); }
    if (this.termWin) { closeOverlay(this.termWin); this.termWin = null; }
    this.dialog = null;
    if (sel?.kind === "term") this.openTerm(sel.address);
    if (sel?.kind === "agent") this.look(LOOK_MS);
    if (sel?.kind === "ports") this.loadPorts(sel.machine, cx);
    if (sel?.kind === "agent") this.loadCmds(sel.address, cx);
    this.pollDetail(cx, true); cx.notify();
  }

  // Files and Changes show the folder of whoever is selected; with nobody selected, the last one.
  follow() {
    const s = this.sel; if (!s?.address) return;
    const rooms = (this.lastModel?.buildings ?? []).flatMap(b => b.rooms);
    const cwd = (s.kind === "term" ? rooms.find(r => r.terms.some(t => t.address === s.address)) : this.findTeam(s.address)?.room)?.cwd;
    const next = { cwd, on: machineOf(s.address) };
    if (cwd && cwd !== "~" && !same(shared(FOLDER_KEY), next)) setShared(FOLDER_KEY, next);
  }

  // The width you dragged, unless the Files column leaves less: the city keeps 420px.
  panelWidth() { return Math.min(this.panelW, Math.max(360, (this.size?.width ?? 1400) - 420)); }

  termSpot() { return `${this.size?.width}x${this.size?.height}x${this.panelWidth()}`; }

  // The panel moved under the terminal window (Files opened, the window was resized): once it
  // has settled, lay the terminal over it again.
  fitTerm() {
    const spot = this.termSpot(), settled = spot === this.lastSpot;
    this.lastSpot = spot;
    if (!this.termWin || (this.sel?.kind !== "term" && !this.dialog) || this.drag || !settled || spot === this.termAt) return;
    if (!terminals().some(t => t.address === this.sel.address && t.state === "live")) return;
    closeOverlay(this.termWin); this.openTerm(this.sel.address);
  }

  endDrag(kind, cx) {
    this.drag = null;
    if (kind === "split") {
      setShared(PANEL_KEY, this.panelW);
      // The terminal window doesn't follow the panel by itself: lay it over again.
      if (this.termWin && (this.sel?.kind === "term" || this.dialog)) { closeOverlay(this.termWin); this.openTerm(this.sel.address); }
    } else setShared(ROWS_KEY, this.msgRows);
    cx.notify();
  }

  // A plain terminal, or an agent's while a dialog is open in it (this.dialog), live, in a window
  // laid exactly over the right panel.
  openTerm(address) {
    const W = this.size?.width ?? 1400, H = this.size?.height ?? 860, TOP = 46, width = this.panelWidth();
    this.termAt = this.termSpot();
    // No ids in a window's layout: with them the window doesn't show.
    this.termWin = openOverlay({
      kind: "window", width: width - 16, height: H - 32, at: { x: W - width, y: TOP + 16 },
      layout: { type: "column", children: [
        { type: "block", size: { px: 44 }, content: { mod: "glance-overview", props: { part: "termhead", address, ...(this.dialog ? { dialog: this.dialogCmd || "Dialog" } : {}) } } },
        { type: "block", content: { terminal: address } },
      ] },
    });
  }

  // A key pressed while the title bar has the keyboard, as the terminal's own. Cmd keys stay Herdr's.
  typeKey(address, e, cx) {
    const m = e.modifiers ?? {}, k = e.keystroke || "";
    if (m.platform || /^cmd-|^super-/.test(k)) return;
    cx.stop_propagation();
    const char = e.key_char && e.key_char.trim().length === 1 && !m.control && !m.alt ? e.key_char : null;
    run("terminal.send_key", { terminal: address, keys: char && !/[A-Z]/.test(char) ? char : k });
  }

  termHead(cx) {
    const p = props() ?? {}, t = terminals().find(x => x.address === p.address);
    const where = t ? [base(t.foreground?.cwd || t.cwd), machineOf(p.address) ? this.machineName?.(machineOf(p.address)) ?? machineOf(p.address) : "This Mac"].join(" · ") : "";
    const btn = (id, label, onClick, danger) => div().id(id).flex_none().h(26).px(9).flex().items_center().cursor_pointer()
      .bg(danger ? "#3a1c1c" : C.btn).border_2().border_color(danger ? "#6b2b2b" : C.line2).text_color(danger ? "#ffb0b0" : C.ink)
      .font_family(PIX).font_weight(700).text_size(10).hover(s => s.opacity(0.85))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click((_e, cx) => onClick(cx)).child(label);
    // A dialog in an agent's terminal: Close leaves the dialog. No End here, it would end the agent.
    if (p.dialog) return div().id("term-head").track_focus(this.keys).on_key_down((e, cx) => this.typeKey(p.address, e, cx)).size_full().flex().items_center().gap(10).px(12).bg(C.head).border_b_3().border_color(C.line).text_color(C.ink)
      .child(pixels("term-head-ic", TERMINAL, 2, 12, 12))
      .child(div().flex_1().min_w(0).flex().flex_col()
        .child(div().truncate().font_family(PIX).font_weight(700).text_size(12).text_color("#ffe3b8").child(p.dialog))
        .child(div().truncate().font_family(MONO).text_size(10).text_color(C.muted).child(`${where} · arrows, Enter and Esc work here`)))
      .child(btn("term-close", "Close", () => setShared(DIALOG_KEY, { id: Date.now(), address: p.address })));
    return div().id("term-head").size_full().flex().items_center().gap(10).px(12).bg(C.head).border_b_3().border_color(C.line).text_color(C.ink)
      .child(pixels("term-head-ic", TERMINAL, 2, 12, 12))
      .child(div().flex_1().min_w(0).flex().flex_col()
        .child(div().font_family(PIX).font_weight(700).text_size(12).text_color("#ffe3b8").child("Terminal"))
        .child(div().truncate().font_family(MONO).text_size(10).text_color(C.muted).child(where)))
      .child(btn("term-end", "End", () => { run("terminal.kill", { terminal: p.address }); closeOverlay(p.overlay); }, true))
      .child(btn("term-x", "x", () => closeOverlay(p.overlay)));
  }

  // ---- a slash command's dialog (/mcp, /plugin, /model…), live over the panel ----
  look(ms) { this.lookUntil = Date.now() + ms; }
  looking() { return Boolean(this.dialog) || Date.now() < this.lookUntil; }

  showDialog(address) {
    if (this.dialog === address) return;
    const s = this.sent;
    this.dialogCmd = s?.address === address && s.text.startsWith("/") ? s.text.split(/\s/)[0] : null;
    this.dialog = address;
    if (this.termWin) closeOverlay(this.termWin);
    this.openTerm(address);
  }

  // screen: what the terminal shows now.
  hideDialog(screen) {
    if (!this.dialog) return;
    // What you typed in the dialog (a search) still counts as an unsent draft for hc, which would
    // hold the next message for up to a minute: Ctrl+U in the empty input box clears that.
    if (inputEmpty(screen)) this.hcRun(["keys", this.dialog, "ctrl+u"]).catch(() => null);
    if (this.termWin) closeOverlay(this.termWin);
    this.termWin = null; this.dialog = null; this.lookUntil = 0; this.sent = null;
    this.msg.focus();
  }

  // Esc until it's gone (a page inside it takes one more). Each time only if the dialog still
  // shows: an Esc too many would stop the agent's work.
  closeDialog(address, cx) {
    cx.spawn(async cx => {
      let r = null;
      for (let i = 0; i < 6; i++) {
        r = await this.hcRun(["read", address]).catch(() => null);
        if (r?.code !== 0 || !dialogOpen(r.stdout)) break;
        // Through the window's own terminal: hc would wait for 3 s without a key first.
        if (this.dialog === address) run("terminal.send_key", { terminal: address, keys: "escape" });
        else break;
        await pause(0.4);
      }
      if (this.dialog === address) this.hideDialog(r?.stdout);
      cx.notify();
    });
  }

  hcRun(args) { return exec(this.hc || "hc", args, { timeout: 10000 }); }

  answer(team, i, label, cx) {
    if (checking()) return;
    const keys = [...Array(i).fill("down"), "enter"];
    this.answered = { address: team.address, label, at: Date.now() };
    cx.spawn(async cx => { await this.hcRun(["keys", team.address, ...keys]).catch(() => null); cx.notify(); });
    cx.notify();
  }

  // ---- the prompt on its screen (questions, permission) ----
  readScreen(address, cx) {
    if (this.screenBusy || checking()) return;
    this.screenBusy = true;
    // Read only for what it's doing, an open dialog isn't looked for: you may have just closed one.
    const looking = this.looking();
    cx.spawn(async cx => {
      const r = await this.hcRun(["read", address]).catch(() => null);
      this.screenBusy = false;
      const team = this.findTeam(address);
      const p = r?.code === 0 && team?.needs ? readPrompt(r.stdout) : null;
      if (this.sel?.address !== address || this.sel.kind !== "agent") return;
      this.live = r?.code === 0 && team?.status === "working" && isClaude(team.t) ? { address, ...statusLine(r.stdout) } : null;
      if (r?.code === 0 && team && isClaude(team.t) && (looking || team.needs)) {
        const open = dialogOpen(r.stdout);
        if (open && !team.needs) this.showDialog(address);
        else if (!open) this.hideDialog(r.stdout);
      }
      this.prompt = p ? { address, at: Date.now(), p } : null;
      cx.notify();
    });
  }

  promptFor(address) {
    const pr = this.prompt;
    return pr?.address === address && Date.now() - pr.at < 5000 ? pr.p : null;
  }

  // ← in its terminal: the question before (from the summary, the last one).
  back(team, p, cx) {
    if (checking()) return;
    p.busy = true; this.ownOpen = null;
    cx.spawn(async cx => {
      await this.hcRun(["keys", team.address, "left"]).catch(() => null);
      await pause(0.25);
      this.screenBusy = false; this.readScreen(team.address, cx);
    });
    cx.notify();
  }

  // Your own words: the cursor goes to "Type something else" and they're typed
  // there (Enter answers it; under ticked boxes it ticks it and goes to Next).
  // A permission's "No, and tell Claude…" opens its box first.
  sendOwn(cx) {
    const s = this.sel, text = this.own.value().trim();
    const team = s && this.findTeam(s.address), p = team && this.promptFor(s.address);
    if (!p || checking()) return;
    const i = p.items.findIndex(x => x.kind === "other");
    // An empty box only does for a plain "No" to a permission.
    if (i < 0 || !text && !p.items[i].enter) return;
    this.own.set_value(""); this.ownOpen = null;
    this.sendAnswer(team, p, i, text, cx);
  }

  sendAnswer(team, p, i, text, cx) {
    const item = p.items[i];
    p.busy = true;
    if (!p.tabs.length || p.tabs.length === 1 && item.checked == null) this.answered = { address: team.address, label: text, at: Date.now() };
    cx.spawn(async cx => {
      // Ctrl+U clears words given before (going back keeps them in the box).
      await this.hcRun(["keys", team.address, ...moveTo(p, i), ...(item.enter ? ["enter"] : item.value ? ["ctrl+u"] : [])]).catch(() => null);
      await pause(0.4);
      // It's asking, so hc only types into it when told to (--force).
      const r = text ? await this.hcRun(["send", "--force", team.address, text]).catch(e => ({ code: 1, stderr: String(e) })) : { code: 0 };
      if (r.code !== 0) this.sent = { address: team.address, text: `Not sent: ${(r.stderr || "").trim().split("\n").at(-1)}`, at: Date.now(), failed: true };
      await pause(0.3);
      this.screenBusy = false; this.readScreen(team.address, cx);
    });
    cx.notify();
  }

  // A click on a choice: the cursor goes there, then Space ticks a box or Enter picks it.
  choose(team, p, i, cx) {
    if (checking()) return;
    const item = p.items[i];
    if (item.kind === "other") { this.ownOpen = this.ownOpen === team.address ? null : team.address; if (this.ownOpen) { this.own.set_value(item.value || ""); this.own.focus(); } cx.notify(); return; }
    const tick = item.checked != null && item.kind !== "next";
    const keys = [...moveTo(p, i), tick ? "space" : "enter"];
    if (tick) { item.checked = !item.checked; p.cursor = i; }
    else {
      p.busy = true;
      // The last step of the prompt: the card can go until the agent says otherwise.
      if (p.tabs.length <= 1 || /^(Submit answers|Cancel)$/.test(item.label)) this.answered = { address: team.address, label: item.label, at: Date.now() };
    }
    cx.spawn(async cx => {
      await this.hcRun(["keys", team.address, ...keys]).catch(() => null);
      await pause(0.25);
      this.screenBusy = false; this.readScreen(team.address, cx);
    });
    cx.notify();
  }

  // Enter: straight in when it's free, queued while it works. now (Ctrl-Enter): straight in anyway.
  send(cx, now = false) {
    const s = this.sel;
    const pics = this.attach.filter(a => a.address === s?.address && a.remote);
    const text = [this.msg.value().trim(), ...pics.map(a => a.remote)].filter(Boolean).join(" ");
    if (!s || s.kind !== "agent" || !text || checking()) return;
    // A ! with no command would leave its terminal in shell mode, and the next message would run there.
    if (this.shellMode(this.findTeam(s.address)) && !this.msg.value().trim().slice(1).trim()) return;
    if (this.attach.some(a => a.address === s.address && !a.remote && !a.error)) return;  // still copying
    this.attach = this.attach.filter(a => a.address !== s.address);
    this.msg.set_value("");
    setShared(DRAFT_KEY, null);
    const team = this.findTeam(s.address);
    const direct = team && isClaude(team.t) && DIALOGS.has(/^\/(\S+)/.exec(text)?.[1]);
    if (!now && !direct && team?.status === "working" && !team.needs) { this.enqueue(s.address, text, cx); return; }
    this.deliver(s.address, text, team, cx);
  }

  // As in Claude Code, a message that starts with ! is a shell command. An answer isn't.
  shellMode(team) { return Boolean(team) && isClaude(team.t) && !team.needs && /^\s*!/.test(this.msg.value()); }

  // rest: more messages to send after it, each on its own.
  deliver(address, text, team, cx, rest = []) {
    const s = { address };
    this.sent = { address, text, at: Date.now(), after: this.stepsOf(address).at(-1)?.id };
    // The line that says it works takes some of the activity's height: stay at the newest step.
    if (this.stepsOf(address).length && this.activity.atEnd()) this.activity.settle(cx);
    // While it asks, the text is the "something else" answer: move to that choice first.
    const ask = team?.needs ? team.ask : null;
    const p = team?.needs ? this.promptFor(address) : null;
    const own = p ? p.items.findIndex(x => x.kind === "other") : -1;
    if (own >= 0) { this.sendAnswer(team, p, own, text, cx); this.sent = { address, text, at: Date.now() }; return; }
    let before = !ask ? [] : ask.kind === "permission" ? ["down", "down", "enter"] : ask.multi ? [] : Array(ask.options.length).fill("down");
    let wait = ask?.kind === "permission";
    if (p) {
      // From the screen: "Type something else" takes the words where it is; a
      // permission's "No, and tell Claude…" opens a box for them first.
      const other = p.items.findIndex(x => x.kind === "other"), no = p.items.findIndex(x => /tell Claude/i.test(x.label));
      before = other >= 0 ? moveTo(p, other) : no >= 0 ? [...moveTo(p, no), "enter"] : [];
      wait = other < 0 && no >= 0;
    }
    const claude = team && isClaude(team.t) && !team.needs;
    cx.spawn(async cx => {
      // With a dialog open the words would go into it (in /plugin, Space ticks and Enter picks):
      // show the dialog instead and keep the message.
      if (claude) {
        const r = await this.hcRun(["read", address]).catch(() => null);
        if (r?.code === 0 && dialogOpen(r.stdout)) {
          if (rest.length) this.enqueue(address, [text, ...rest], cx);   // back in the queue, which waits for that
          else if (this.sel?.address === address && !this.msg.value()) this.msg.set_value(text);
          this.sent = { address, text: "Not sent: a dialog is open in its terminal. Close it, then send again.", at: Date.now(), failed: true };
          if (this.sel?.address === address && this.sel.kind === "agent") this.showDialog(address);
          cx.notify();
          return;
        }
      }
      if (before.length) { await this.hcRun(["keys", s.address, ...before]).catch(() => null); if (wait) await pause(0.4); }
      const r = await this.hcRun(["send", s.address, text]).catch(e => ({ code: 1, stderr: String(e) }));
      if (r.code !== 0) this.sent = { address: s.address, text: `Not sent: ${(r.stderr || "").trim().split("\n").at(-1)}`, at: Date.now(), failed: true };
      else for (const more of rest) { await pause(1); await this.hcRun(["send", address, more]).catch(() => null); }
      if (r.code === 0 && claude && text.startsWith("/") && this.sel?.address === address) {
        // Its dialog, if it has one, opens within a moment; the 1 s timer keeps looking after this.
        this.look(3 * LOOK_MS);
        await pause(0.4);
        this.readScreen(address, cx);
      }
      cx.notify();
    });
    cx.notify();
  }

  endAgent(address, cx) {
    const c = this.confirmEnd;
    if (c?.address === address && Date.now() - c.at < 4000) {
      this.confirmEnd = null;
      run("terminal.kill", { terminal: address });
      this.select(null, cx);
      return;
    }
    this.confirmEnd = { address, at: Date.now() };
    cx.notify();
    cx.timer.after(4100, cx => cx.notify());
  }

  stop(address, cx) {
    this.sent = { address, text: "Stopped it (Esc).", at: Date.now(), plain: true };
    cx.spawn(async cx => { await this.hcRun(["keys", address, "esc"]).catch(() => null); this.pollDetail(cx, true); cx.notify(); });
    cx.notify();
  }

  // ---- the queue: shared, so it outlives this view; one waiter process per agent ----
  queueOf(address) { return (shared(QUEUE_KEY) ?? {})[address] ?? null; }

  setQueue(address, entry) {
    const q = { ...(shared(QUEUE_KEY) ?? {}) };
    if (entry) q[address] = entry; else delete q[address];
    setShared(QUEUE_KEY, q);
  }

  async wait(address, items) {
    const r = await exec("sh", ["-c", 'W=$1; shift; nohup sh -c "$W" sh "$@" </dev/null >/dev/null 2>&1 & echo $!', "sh", WAITER, this.hc, address, ...batches(items)], { timeout: 5000 });
    return Number(r.stdout.trim()) || null;
  }

  // text: one message, or several.
  enqueue(address, text, cx) {
    const cur = this.queueOf(address), items = [...(cur?.items ?? []), ...[text].flat()];
    this.setQueue(address, { items, pid: null, at: Date.now() });
    cx.spawn(async cx => {
      if (cur?.pid) await exec("kill", [String(cur.pid)]).catch(() => null);
      const pid = await this.wait(address, items).catch(() => null);
      // shared() hands back a copy, so compare what's in it, not the array itself.
      if (same(this.queueOf(address)?.items, items)) this.setQueue(address, { items, pid, at: Date.now() });
      cx.notify();
    });
    cx.notify();
  }

  // Drop one queued message (i), or send them all now (i = null, now = true).
  unqueue(address, i, now, cx) {
    const cur = this.queueOf(address); if (!cur) return;
    const items = i == null ? [] : cur.items.filter((_, k) => k !== i);
    this.setQueue(address, items.length ? { items, pid: null, at: Date.now() } : null);
    cx.spawn(async cx => {
      if (cur.pid) await exec("kill", [String(cur.pid)]).catch(() => null);
      if (now) {
        // While it asks they are its answer: one text.
        const team = this.findTeam(address), [first, ...rest] = team?.needs ? [cur.items.join("\n\n")] : batches(cur.items);
        this.deliver(address, first, team, cx, rest);
      }
      else if (items.length) { const pid = await this.wait(address, items).catch(() => null); if (same(this.queueOf(address)?.items, items)) this.setQueue(address, { items, pid, at: Date.now() }); }
      cx.notify();
    });
    cx.notify();
  }

  // A waiter that ended has sent its text (or its agent is gone): clear it from the list.
  checkQueue(cx) {
    const q = shared(QUEUE_KEY) ?? {};
    for (const [address, e] of Object.entries(q)) {
      // No pid on record (older builds lost it, or the mod reloaded while starting
      // it): look for its waiter; none means it has sent the message and ended.
      if (!e.pid) {
        if (Date.now() - (e.at ?? 0) < 8000 || this.adopting) continue;
        this.adopting = true;
        cx.spawn(async cx => {
          const r = await exec("ps", ["-axo", "pid=,command="]).catch(() => null);
          this.adopting = false;
          if (!r || r.code !== 0 || !same(this.queueOf(address)?.items, e.items)) return;
          const line = r.stdout.split("\n").find(l => l.includes("hc=$1 a=$2") && l.includes(` ${address} `));
          if (line) this.setQueue(address, { ...e, pid: Number(line.trim().split(/\s+/)[0]) });
          else { this.setQueue(address, null); this.sent = { address, text: e.items.length > 1 ? `${e.items.length} queued messages` : e.items[0], at: Date.now() }; if (this.sel?.address === address) this.look(LOOK_MS); }
          cx.notify();
        });
        continue;
      }
      cx.spawn(async cx => {
        const r = await exec("kill", ["-0", String(e.pid)]).catch(() => ({ code: 1 }));
        if (r.code !== 0 && this.queueOf(address)?.pid === e.pid) {
          this.setQueue(address, null);
          this.sent = { address, text: e.items.length > 1 ? `${e.items.length} queued messages` : e.items[0], at: Date.now() }; if (this.sel?.address === address) this.look(LOOK_MS);
          cx.notify();
        }
      });
    }
  }

  // A pasted image: saved from the clipboard, copied beside the agent (hc put), and its path
  // goes into the message, which Claude Code reads as an image.
  pasteImage(cx) {
    const s = this.sel;
    if (!s || s.kind !== "agent" || checking()) return;
    const n = ++this.pasteN, rel = `data/glance-overview/paste-${Date.now()}-${n}.png`, file = `${appHome()}/${rel}`;
    const item = { address: s.address, preview: null, remote: null, error: null };
    this.attach.push(item); cx.notify();
    cx.spawn(async cx => {
      try {
        const save = await exec("osascript", ["-e", `set f to open for access POSIX file "${file}" with write permission`, "-e", "set eof f to 0",
          "-e", "write (the clipboard as «class PNGf») to f", "-e", "close access f"], { timeout: 10000 });
        if (save.code !== 0) throw new Error("The clipboard holds no image.");
        item.preview = rel; cx.notify();
        const put = await this.hcRun(["put", s.address, file]);
        if (put.code !== 0) throw new Error((put.stderr || "").trim().split("\n").at(-1) || "Couldn't copy it to the agent.");
        item.remote = JSON.parse(put.stdout).path;
      } catch (e) { item.error = String(e?.message || e); }
      cx.notify();
    });
  }

  // Selects whoever runs there: the agent, or its terminal while it hasn't reported yet.
  show(address, cx) {
    const t = terminals().find(x => x.address === address && x.state === "live");
    if (!t || (this.sel?.kind !== "sub" && this.sel?.kind !== "shell" && this.sel?.address === address)) return;
    this.select({ kind: t.agent || t.report?.app ? "agent" : "term", address }, cx);
  }

  // A click on a notification. Its own action opens the agent's tab; the overview has no tabs, so
  // there the agent is selected in the city instead.
  openToast(p, address) {
    if (address && shared("layout") === LAYOUT && terminals().some(x => x.address === address && x.state === "live")) setShared(PICK_KEY, { id: `${Date.now()}-${address}`, address });
    else if (p.action?.name) run(p.action.name, p.action.args ?? {});
    closeOverlay(p.overlay);
  }

  openTerminal(address) {
    run("layout.switch", { name: shared(FROM_KEY) || "main-files" });
    run("agent.focus", { terminal: address });
  }

  // ---- slash command hints ----
  cmdKey(address) {
    const team = this.findTeam(address);
    return team ? `${machineOf(address) ?? ""}|${team.room.cwd}` : null;
  }

  loadCmds(address, cx) {
    const team = this.findTeam(address), key = this.cmdKey(address);
    if (!team || !this.script || team.app[0] !== "Claude Code" || (this.cmds[key] && Date.now() - this.cmds[key].at < CMDS_MS)) return;
    this.cmds[key] = { at: Date.now(), list: this.cmds[key]?.list ?? [] };
    cx.spawn(async cx => {
      try { this.cmds[key] = { at: Date.now(), list: await this.probe(machineOf(address), ["commands", team.room.cwd]) }; cx.notify(); } catch {}
    });
  }

  // The commands that match what's typed, while the message is a bare "/word".
  hints(team) {
    const v = this.msg.value(), m = /^\/(\S*)$/.exec(v);
    if (!m || v === this.hintsOff || team.app[0] !== "Claude Code") return [];
    const q = m[1].toLowerCase(), all = [...BUILTIN, ...(this.cmds[this.cmdKey(team.address)]?.list ?? [])].filter(c => !c.name.startsWith("_") && !c.name.includes(":_"));
    const starts = all.filter(c => c.name.toLowerCase().startsWith(q) || c.name.toLowerCase().split(":").pop().startsWith(q));
    const has = q ? all.filter(c => !starts.includes(c) && (c.name.toLowerCase().includes(q) || c.desc.toLowerCase().includes(q))) : [];
    return [...starts, ...has];
  }

  pickHint(c, cx) {
    this.msg.set_value(`/${c.name} `);
    this.hint = 0;
    cx.notify();
  }

  hintList(team, list, cx) {
    const sel = Math.min(this.hint, list.length - 1), from = Math.max(0, Math.min(sel - 3, list.length - 8)), shown = list.slice(from, from + 8);
    return div().id("hints").flex().flex_col().bg(C.head).border_2().border_color(C.line)
      .children(shown.map((c, j) => { const i = from + j, on = i === sel;
        return div().id(`hint-${i}`).flex().items_center().gap(10).px(10).py(4).cursor_pointer().bg(on ? C.field : C.head).hover(s => s.bg(C.field))
          .on_click((_e, cx) => this.pickHint(c, cx))
          .child(div().flex_none().max_w(200).truncate().font_family(MONO).text_size(12).text_color(on ? C.needText : C.ink).child(`/${c.name}`))
          .child(div().flex_1().min_w(0).truncate().text_size(11).text_color(C.muted).child(c.desc || c.kind)); }))
      .child(div().px(10).py(3).border_t_1().border_color(C.line).text_size(10).text_color(C.muted)
        .child(`${list.length} command${list.length === 1 ? "" : "s"} · ↑↓ choose · Tab or Enter picks · Esc closes`));
  }

  // ---- ports (forwarded to this Mac, as VS Code does) ----
  loadPorts(machine, cx) {
    if (checking() || this.portsBusy) return;
    this.portsBusy = true;
    cx.spawn(async cx => {
      const r = await exec("sh", ["-c", LISTENING], { on: machine, timeout: 10000 }).catch(e => ({ code: 1, stderr: String(e) }));
      this.portsBusy = false;
      const out = r.stdout || "";
      this.ports[machine] = out.trim() === "no-ss" ? { at: Date.now(), list: [], error: "That machine has no `ss` to list its ports. Forward one by number below." }
        : r.code !== 0 ? { at: Date.now(), list: this.ports[machine]?.list ?? [], error: `Couldn't list its ports: ${(r.stderr || "").trim().split("\n").at(-1)}` }
        : { at: Date.now(), list: readPorts(out), error: null };
      cx.notify();
    });
  }

  forwards() { return shared(FWD_KEY) ?? {}; }
  forwardOf(machine, rport) { return this.forwards()[`${machine}:${rport}`] ?? null; }

  setForward(key, f) {
    const all = { ...this.forwards() };
    if (f) all[key] = f; else delete all[key];
    setShared(FWD_KEY, all);
  }

  // ssh -N -L <local>:<host>:<port> in the background. The local port is the
  // same number when it's free here, else the next free one.
  forward(machine, rport, host, cx) {
    const key = `${machine}:${rport}`;
    if (checking() || this.forwardOf(machine, rport) || this.fwdBusy?.[key]) return;
    const args = sshArgs(this.hosts[machine]?.target);
    if (!args) { this.portNote = { machine, text: "That machine isn't reached over ssh, so its ports can't be forwarded." }; cx.notify(); return; }
    this.fwdBusy = { ...(this.fwdBusy ?? {}), [key]: true };
    const target = targetHost(host ?? this.ports[machine]?.list.find(p => p.port === rport)?.host);
    const lp = this.ports[machine]?.list.find(p => p.port === rport), name = lp ? portLabel(lp) : null;
    cx.spawn(async cx => {
      let lport = null;
      for (let p = rport; p < rport + 20 && p < 65536; p++) {
        const busy = await exec("nc", ["-z", "127.0.0.1", String(p)], { timeout: 3000 }).catch(() => ({ code: 1 }));
        if (busy.code !== 0) { lport = p; break; }
      }
      let text = null;
      if (!lport) text = `No free port near ${rport} on this Mac.`;
      else {
        const ssh = ["ssh", "-N", "-o", "BatchMode=yes", "-o", "ExitOnForwardFailure=yes", "-o", "ServerAliveInterval=30", "-o", "ServerAliveCountMax=3", "-L", `${lport}:${target}:${rport}`, ...args];
        const r = await exec("sh", ["-c", 'nohup "$@" </dev/null >/dev/null 2>&1 & echo $!', "sh", ...ssh], { timeout: 5000 }).catch(() => null);
        const pid = Number(r?.stdout?.trim()) || null;
        await pause(1.5);
        const alive = pid && (await exec("kill", ["-0", String(pid)]).catch(() => ({ code: 1 }))).code === 0;
        if (alive) this.setForward(key, { machine, rport, lport, pid, target, name, at: Date.now() });
        else text = `ssh couldn't forward port ${rport}. Can you ssh to that machine with a key?`;
      }
      this.portNote = text ? { machine, text } : null;
      const { [key]: _, ...rest } = this.fwdBusy; this.fwdBusy = rest;
      cx.notify();
    });
    cx.notify();
  }

  stopForward(key, cx) {
    const f = this.forwards()[key]; if (!f) return;
    this.setForward(key, null);
    exec("kill", [String(f.pid)]).catch(() => null);
    cx.notify();
  }

  // A forward whose ssh has ended (the machine went away, or it was killed) goes.
  checkForwards(cx) {
    for (const [key, f] of Object.entries(this.forwards())) {
      cx.spawn(async cx => {
        const r = await exec("kill", ["-0", String(f.pid)]).catch(() => ({ code: 1 }));
        if (r.code !== 0 && this.forwards()[key]?.pid === f.pid) { this.setForward(key, null); cx.notify(); }
      });
    }
  }

  findTeam(address) {
    for (const b of this.lastModel?.buildings ?? []) for (const r of b.rooms) for (const t of r.teams) if (t.address === address) return Object.assign(t, { room: r, building: b });
    return null;
  }

  // ---- new agent ----
  // preset: { machine, folder } when it's opened from a room's + button.
  openForm(cx, preset = null) {
    this.form = { machine: preset?.machine ?? null, kinds: [], kind: null, error: null, room: preset ? base(preset.folder) : null };
    if (preset?.folder) this.folder.set_value(preset.folder);
    this.loadKinds(cx);
    cx.notify();
  }

  loadKinds(cx) {
    const f = this.form; if (!f || checking()) return;
    f.kinds = []; f.kind = null;
    cx.spawn(async cx => {
      try {
        // As Herdr's New menu: Terminal, the installed agents, then two that aren't.
        const all = await knownAgents({ on: f.machine }), list = all.filter(k => k.installed);
        if (this.form === f) {
          f.kinds = [{ key: SHELL_KIND, name: "Terminal", run: null, installed: true }, ...list, ...all.filter(k => !k.installed).slice(0, 2)];
          f.kind = list[0]?.key ?? SHELL_KIND;
        }
      } catch (e) { if (this.form === f) f.error = `Couldn't list agents: ${e?.message || e}`; }
      cx.notify();
    });
  }

  // Another machine's folders, listed in the popup: the system's picker only knows this Mac.
  // The folder box follows the folder you're in.
  browse(cx, path) {
    const f = this.form; if (!f) return;
    const dirs = f.dirs = { path: f.dirs?.path ?? null, list: f.dirs?.list ?? [], busy: true, error: null };
    cx.notify();
    cx.spawn(async cx => {
      const r = await exec("sh", ["-c", DIRS, "dirs", path], { on: f.machine, timeout: 10000 }).catch(e => ({ code: 1, stderr: String(e?.message || e) }));
      if (this.form !== f || f.dirs !== dirs) return;   // closed, or gone elsewhere meanwhile
      dirs.busy = false;
      if (r.code === 0) {
        const [at, ...list] = r.stdout.split("\0").slice(0, -1);
        dirs.path = at; dirs.list = list;
        this.folder.set_value(at);
      } else dirs.error = /denied|can't cd/i.test(r.stderr || "") ? `Can't open ${path}: no access.` : `Couldn't list folders: ${(r.stderr || "").trim().split("\n").at(-1) || "no answer"}`;
      cx.notify();
    });
  }

  start(cx) {
    const f = this.form; if (!f) return;
    const k = f.kinds.find(x => x.key === f.kind), folder = this.folder.value().trim();
    if (!k || !k.installed) { f.error = "Pick an agent."; cx.notify(); return; }
    if (!folder) { f.error = "Pick a folder."; cx.notify(); return; }
    if (k.key === SHELL_KIND) {
      this.form = null; cx.notify();
      this.startTerminal(f.machine, folder, cx);
      return;
    }
    const task = this.task.value().trim();
    run("space.new", { folder, argv: k.run, machine: f.machine, focus: false, ...(task ? { task } : {}) });
    // Its terminal is shown as soon as it's there: as the agent once it reports,
    // otherwise live (an agent that wants you to sign in first).
    this.starting = { before: new Set(terminals().map(t => t.address)), machine: f.machine, at: Date.now() };
    this.form = null; this.task.set_value(""); cx.notify();
  }

  // A plain shell in the background, labelled so its room shows it; it opens over the panel.
  startTerminal(machine, folder, cx) {
    const home = appHome().replace(/\/\.config\/herdr-app\/?$/, "");
    const cwd = machine === null ? folder.replace(/^~(?=\/|$)/, home) : folder.replace(/^~\/?/, "");
    const args = ["run", "--bg", "--json", "--no-parent", "--no-notify", "--label", `${TERM_LABEL}=1`, ...(cwd ? ["--cwd", cwd] : []), ...(machine ? ["--on", machine] : [])];
    cx.spawn(async cx => {
      const r = await exec(this.hc || "hc", args, { timeout: 20000 }).catch(e => ({ code: 1, stderr: String(e) }));
      let address = null; try { address = JSON.parse(r.stdout).address; } catch {}
      if (address) this.select({ kind: "term", address }, cx);
      else { this.note = `Couldn't start a terminal: ${(r.stderr || "").trim().split("\n").at(-1)}`; cx.notify(); }
    });
  }

  // ---- drawing ----
  render(cx) {
    if (this.part === "top") return this.top(cx);
    if (this.part === "toast") return this.moved ? div() : this.toast(cx);
    if (this.part === "toastwin") return this.toast(cx);
    if (this.part === "termhead") return this.termHead(cx);
    const m = this.model(); this.lastModel = m;
    const font = settings()?.font_family;
    return div().id("ov").size_full().relative().flex().bg(C.page).text_color(C.ink).text_size(13)
      .on_size_change((size) => {
        this.size = size;
        const w = { width: size.width, height: size.height + 46 }, old = shared(WIN_KEY);
        if (!old || old.width !== w.width || old.height !== w.height) setShared(WIN_KEY, w);
      })
      .on_window_mouse_move((e, cx) => {
        const d = this.drag; if (!d) return;
        if (e.pressed_button !== "left") { this.endDrag(d.kind, cx); return; }
        if (d.kind === "split") {
          const W = this.size?.width ?? 1400;
          this.panelW = Math.round(Math.min(Math.max(W - e.local_position.x - 6, 360), Math.max(360, W - 420)));
        } else {
          const rows = Math.min(Math.max(d.rows + Math.round((e.position.y - d.y) / 19), 2), 30);
          if (rows !== this.msgRows) { this.msgRows = rows; this.msg.set_auto_grow(rows, Math.max(rows, 12)); }
        }
        cx.notify();
      })
      .on_window_mouse_up("left", (_e, cx) => { if (this.drag) this.endDrag(this.drag.kind, cx); })
      .when(Boolean(font), el => el.font_family(font))
      .child(div().id("ov-left").flex_1().min_w(0).h_full().overflow_y_scroll().p(16).pr(8).flex().flex_col().gap(14)
        .when(m.inbox.length > 0, el => el.child(this.inbox(m.inbox, cx)))
        .when(Boolean(this.note), el => el.child(div().text_color(C.needText).child(this.note)))
        .child(this.scene(m, cx)))
      // Drag to share the width between the city and the panel; double-click for the default.
      .child(div().id("split").flex_none().w(12).h_full().flex().items_center().justify_center().cursor_col_resize()
        .hover(s => s.bg("#ffffff08"))
        .on_mouse_down("left", (e, cx) => {
          cx.stop_propagation();
          if (e.click_count === 2) { this.panelW = 472; this.endDrag("split", cx); return; }
          this.drag = { kind: "split" };
        })
        .child(div().w(3).h(48).bg(this.drag?.kind === "split" ? C.accent : C.line2)))
      .child(this.panel(m, cx))
      .when(Boolean(this.form), el => el.child(this.formView(cx)));
  }

  top(cx) {
    const ts = checking() ? FIX_T : terminals().filter(t => t.state === "live" && (t.agent || t.report?.app));
    const working = ts.filter(t => t.status === "working" && !leftover(t)).length, needs = ts.filter(t => t.status === "blocked").length;
    const chip = (id, text, border, color) => div().id(id).px(9).py(3).bg("#161a22").border_2().border_color(border).text_color(color).font_family(PIX).text_size(11).child(text);
    // The column on the right, as the tab bar's Files and Changes in the other layouts.
    const root = layout(), side = findNode(root, "panel"), shown = side && !side.hidden ? findNode(root, "panel-body")?.active : null;
    const sideButton = (id, label, icon, tip) => { const on = shown === id;
      return div().id(`btn-side-${id}`).flex_none().h(34).px(12).flex().items_center().gap(8).cursor_pointer()
        .bg(on ? C.head : C.page).text_color(on ? "#ffe3b8" : C.muted).font_family(PIX).font_weight(700).text_size(11)
        .border_2().border_color(on ? C.accent : C.line).hover(s => s.bg(C.head)).tooltip(tip)
        // The bar drags the window and a double-click maximizes it: not from here.
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .on_click(() => {
          if (on) { run("layout.hide", { id: "panel" }); return; }
          run("layout.select", { stack: "panel-body", child: id });
          run("layout.show", { id: "panel" });
        })
        .child(svg(icon).size(14).text_color(on ? C.accent : C.muted)).child(label); };
    return div().id("ov-top").size_full().flex().items_center().gap(12).pl(84).pr(16).bg(C.page).text_color(C.ink)
      .child(div().font_family(PIX).font_weight(700).text_size(17).text_color("#ffe3b8").child("Agents overview"))
      .child(chip("c-agents", `${ts.length} agents`, "#262b35", C.ink2))
      .child(chip("c-work", `${working} working`, "#4a3a1f", "#ffc46e"))
      .when(needs > 0, el => el.child(chip("c-needs", `${needs} needs you`, "#35567d", C.needText)))
      .child(div().flex_1())
      .child(this.button("back", "Switch", false, () => run("layout.switch", { name: shared(FROM_KEY) || "main-files" })))
      .when(Boolean(side), el => el.child(div().w(2).h(22).bg(C.line))
        .child(sideButton("files", "Files", "mods/glance-files/file.svg", "Files in the selected agent's folder"))
        .child(sideButton("changes", "Changes", "mods/glance-changes/changes.svg", "Uncommitted changes in the selected agent's folder")))
      .child(this.button("new", "+ New agent", true, () => setShared(NEW_KEY, Date.now())));
  }

  // ---- a notification (the layout's "toast") ----
  // Herdr puts toasts at the bottom right; this one reopens itself as a small window at the
  // bottom left, stacked over earlier ones. Without a known window size it stays where it is.
  moveToast(p, cx) {
    const win = shared(WIN_KEY);
    if (!win?.height || (!p.title && !p.body) || p.overlay == null) return;
    const now = Date.now(), life = p.timeout ?? 6000;
    const live = (shared(TOASTS_KEY) ?? []).filter(x => x.until > now);
    const slot = [0, 1, 2, 3, 4, 5].find(i => !live.some(x => x.slot === i)) ?? 0;
    setShared(TOASTS_KEY, [...live, { slot, until: now + life + 300 }]);
    openOverlay({ kind: "window", frame: "none", width: TOAST_W, height: TOAST_H,
      at: { x: 16, y: win.height - 16 - (slot + 1) * (TOAST_H + 8) },
      mod: "glance-overview", props: { ...p, overlay: undefined, part: "toastwin", timeout: life } });
    this.moved = true;
    closeOverlay(p.overlay);
  }

  toast(cx) {
    const p = props() ?? {};
    // Nothing to say: go away at once rather than show an empty card.
    if (!p.title && !p.body) { if (p.overlay != null) closeOverlay(p.overlay); return div(); }
    const address = p.action?.args?.terminal ?? p.action?.args?.agent ?? null;
    const t = address ? terminals().find(x => x.address === address) : null;
    const text = `${p.title ?? ""} ${p.body ?? ""}`;
    const kind = p.level === "error" ? "error" : /need|wait|block|question|permission|answer/i.test(text) || p.level === "warning" ? "needs" : /done|finish|complete|ready/i.test(text) || p.level === "success" ? "done" : "info";
    const [say, color, ink] = { done: ["Done!", C.green, "#0c1a10"], needs: ["Needs you", C.need, "#0b1626"], error: ["Oops", "#ff6b6b", "#2a0a0a"], info: ["Psst", C.accent, C.accentInk] }[kind];
    const where = t ? [base(t.foreground?.cwd || t.cwd), machineOf(t.address) ? this.machineName(machineOf(t.address)) : null].filter(Boolean).join(" · ") : null;
    const line = (v, el) => p.fitHeight ? el.child(v) : el.truncate().child(String(v ?? "").split("\n", 1)[0]);
    const face = address ? pixels(`toast-face`, avatar(seatOf(address)), 2, 24, 16)
      : pixels("toast-moon", MOON, 3, 11, 11);
    return div().id("toast").relative().flex().items_center().gap(12).pl(14).pr(14)
      .when(Boolean(p.fitHeight), el => el.w_full().min_h(70).py(12)).when(!p.fitHeight, el => el.size_full())
      .bg(C.panel).border_3().border_color(C.line).text_color(C.ink).cursor_pointer()
      .hover(s => s.bg(C.head))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click(() => this.openToast(p, address))
      .child(div().absolute().left(0).top(0).bottom(0).w(5).bg(color))
      .child(div().flex_none().w(56).h(44).ml(2).flex().items_end().justify_center().bg(C.room).border_2().border_color(C.line2).overflow_hidden().child(face))
      .child(div().flex_1().min_w(0).flex().flex_col().gap(3)
        .child(div().flex().items_center().gap(6).min_w(0)
          .child(div().flex_none().px(5).bg(color).text_color(ink).font_family(PIX).font_weight(700).text_size(10).child(say))
          .when(Boolean(where), el => el.child(div().min_w(0).truncate().font_family(PIX).text_size(10).text_color(C.muted).child(where))))
        .child(line(p.title, div().text_size(13).font_weight(600).text_color("#fff1dc")))
        .when(Boolean(p.body), el => el.child(line(p.body, div().text_size(12).text_color(C.ink2)))));
  }

  // The address the dev server printed, as it shows in the bar: on a remote
  // machine it is that machine's localhost, not the tunnel's.
  copyUrl(url, cx) {
    exec("sh", ["-c", 'printf %s "$1" | pbcopy', "sh", url]).then(() => {
      this.copied = url;
      cx.notify();
      cx.timer.after(1500, () => { if (this.copied === url) { this.copied = null; cx.notify(); } });
    }).catch(() => null);
  }

  button(id, label, primary, onClick, opts = {}) {
    return div().id(`btn-${id}`).flex_none().h(opts.h ?? 34).px(opts.px ?? 14).flex().items_center().justify_center().cursor_pointer()
      .bg(opts.bg ?? (primary ? C.accent : C.btn)).text_color(opts.ink ?? (primary ? C.accentInk : C.ink)).font_family(PIX).font_weight(700).text_size(opts.size ?? 11)
      .border_2().border_color(opts.edge ?? (primary ? "#c97f22" : C.line2))
      .hover(s => s.opacity(0.88))
      .on_click((_e, cx) => onClick(cx))
      .child(label);
  }

  inbox(list, cx) {
    return div().id("inbox").flex().flex_wrap().items_center().gap(8)
      .child(div().font_family(PIX).font_weight(700).text_size(12).text_color(C.needText).child(`Needs you · ${list.length}`))
      .children(list.map((q, i) => div().id(`q-${i}`).flex().items_center().gap(8).min_h(32).px(8).py(4).bg(C.needBg).border_2().border_color(C.need)
        .text_color(C.needInk).text_size(12).cursor_pointer().hover(s => s.opacity(0.9))
        .on_click((_e, cx) => this.select({ kind: "agent", address: q.team.address }, cx))
        .child(div().w(20).h(20).flex().items_center().justify_center().bg(C.need).font_family(PIX).font_weight(700).child(q.team.ask?.kind === "permission" ? "!" : "?"))
        .child(div().font_weight(600).child(q.where))
        .child(div().max_w(420).truncate().text_color("#3b5170").child(q.text))));
  }

  scene(m, cx) {
    const stars = [];
    for (let i = 0; i < 46; i++) { const x = (i * 97) % 100, y = (i * 53) % 46; stars.push(div().id(`star-${i}`).absolute().left(`${x}%`).top(8 + y * 5).w(i % 5 ? 2 : 3).h(i % 5 ? 2 : 3).bg(i % 3 ? "#ffffff70" : "#ffffffb0")); }
    return div().id("scene").relative().flex().flex_col().border_3().border_color(C.frame).overflow_hidden()
      .bg("#1e2642")
      .children(SKY.map((c, i) => div().id(`sky-${i}`).absolute().left(0).w_full().top(`${i * 100 / SKY.length}%`).h(`${100 / SKY.length + 0.5}%`).bg(c)))
      .children(stars)
      .child(div().id("moon").absolute().top(16).right(26).child(pixels("moon-px", MOON, 4, 11, 11)))
      .child(div().id("city").flex().flex_wrap().items_end().gap(22).px(20).pt(56)
        .children(m.buildings.map(b => this.building(b, m, cx))))
      .child(div().id("road").mt(22).h(30).bg("#23262d").border_t_4().border_color("#383c45").flex().items_center().gap(28).px(10).overflow_hidden()
        .children([...Array(40)].map((_, i) => div().id(`lane-${i}`).flex_none().w(22).h(4).bg("#e9d48a"))));
  }

  building(b, m, cx) {
    const wall = b.online ? WALLS[b.bi % WALLS.length] : "#3a3d44", neon = b.online ? NEONS[b.bi % NEONS.length] : "#6b717c";
    // Wide enough for its rooms side by side; they wrap only when the city is narrower.
    const width = Math.max(260, b.rooms.reduce((w, r) => w + this.roomWidth(r) + 14, 0) + 24);
    return div().id(`bld-${b.bi}`).flex_grow(1).flex_basis(Math.min(width, 1400)).min_w(240).flex().flex_col().opacity(b.online ? 1 : 0.75)
      .child(div().flex().items_end().justify_center().gap(8).pb(6)
        .child(div().px(12).py(4).bg(C.sign).border_3().border_color(C.line).font_family(PIX).font_weight(700).text_size(15).text_color(neon).child(b.title))
        .child(div().mb(3).px(6).py(1).bg(C.sign).border_2().border_color(C.line).font_family(MONO).text_size(10).text_color(C.ink2).child(b.addr))
        .when(b.name !== null && b.online, el => {
          const n = Object.values(this.forwards()).filter(f => f.machine === b.name).length, on = this.sel?.kind === "ports" && this.sel.machine === b.name;
          return el.child(div().id(`ports-${b.bi}`).mb(3).px(6).py(1).cursor_pointer().bg(on ? C.accent : C.sign).border_2().border_color(on ? C.accent : C.line)
            .font_family(PIX).font_weight(700).text_size(10).text_color(on ? C.accentInk : C.ink2).hover(s => s.opacity(0.85))
            .tooltip("Forward this machine's ports to this Mac, as VS Code does")
            .on_click((_e, cx) => this.select({ kind: "ports", machine: b.name }, cx)).child(n ? `Ports · ${n}` : "Ports"));
        })
        .child(pixels(`ant-${b.bi}`, antenna(b.online ? "#ff5d5d" : "#3a3d44"), 4, 3, 8)))
      .child(div().h(9).bg("#2d323d").border_b_2().border_color("#1b1e25"))
      .child(div().id(`facade-${b.bi}`).bg(wall).px(12).pt(12).pb(14).flex().flex_col().gap(12)
        .when(!b.online, el => el.child(this.lightsOff(b)))
        .when(b.online && b.rooms.length === 0, el => el.child(div().py(14).flex().justify_center().text_color("#ffffffa0").font_family(PIX).text_size(11).child("No agents here yet")))
        .child(div().flex().flex_wrap().gap(14).children(b.rooms.map((r, i) => this.room(r, b, i, cx)))))
      .child(div().h(8).bg("#4a4e58").border_t_2().border_color("#60656f"));
  }

  lightsOff(b) {
    return div().flex().flex_col().gap(10).items_center()
      .child(div().flex().gap(10).children([0, 1, 2].map(i => div().id(`off-${b.bi}-${i}`).w(56).h(34).bg("#10131a").border_3().border_color("#1c1f26"))))
      .child(div().px(10).py(3).bg("#2a1414").border_2().border_color("#6b2b2b").text_color("#ff9d9d").font_family(PIX).text_size(11).child("Lights off · offline"));
  }

  teamLabel(t) {
    const note = [t.subs.length ? `${t.subs.length} subagent${t.subs.length > 1 ? "s" : ""}` : null, t.done ? `${t.done} done` : null].filter(Boolean).join(" · ") || "alone";
    return `${t.app[0]} · ${note}`;
  }

  roomWidth(r) {
    // A team is as wide as its desks or its label (pixel font, ~7.5px a letter), whichever is wider.
    const people = r.teams.reduce((w, t) => w + Math.max(94 + t.subs.length * 84 + 8, this.teamLabel(t).length * 7.5 + 8) + 10, 0);
    // Shell labels are cut at ~32 characters and their counter wraps, so they ask for little width.
    const shells = r.teams.reduce((w, t) => w + t.shells.reduce((x, s) => x + Math.min(s.cmd.length, 32) * 7 + (s.url ? 120 : 0) + 44, 0), 0);
    return Math.max(220, people, Math.min(shells + (r.terms?.length ?? 0) * 90, 420)) + 24;
  }

  room(r, b, i, cx) {
    const shells = r.teams.flatMap(t => t.shells.map(s => ({ ...s, team: t })));
    return div().id(`room-${b.bi}-${i}`).flex_grow(1).flex_basis(this.roomWidth(r)).min_w(0).flex().flex_col().gap(5)
      .child(div().flex().items_center().gap(8).min_w(0)
        .child(div().flex_none().px(7).py(1).bg("#efe4c8").text_color("#2b2118").font_family(PIX).font_weight(700).text_size(11).child(base(r.cwd)))
        .child(div().min_w(0).truncate().font_family(MONO).text_size(11).text_color("#ffffffb0").child(tilde(r.cwd)))
        .child(div().flex_1())
        .when(b.online, el => el.child(div().id(`room-new-${b.bi}-${i}`).flex_none().px(7).py(1).bg("#00000040").border_2().border_color("#ffffff30")
          .text_color("#ffffffd0").font_family(PIX).font_weight(700).text_size(10).cursor_pointer().tooltip("New agent or terminal in this folder")
          .hover(s => s.bg(C.accent).text_color(C.accentInk).border_color(C.accent))
          .on_click((_e, cx) => this.openForm(cx, { machine: b.name, folder: r.cwd })).child("+ New"))))
      .child(div().flex_1().border_4().border_color("#161920").bg(C.room).relative()
        .child(div().absolute().top(0).left(0).w_full().h(10).bg("#332d40"))
        .pt(10).px(8).flex().flex_col().gap(8)
        .child(div().flex().flex_wrap().items_end().gap(10).children(r.teams.map((t, k) => this.team(t, `${b.bi}-${i}-${k}`, cx))))
        .child(div().flex().flex_wrap().items_end().gap(4).min_h(8).pl(4).border_b_4().border_color("#5a3d26")
          .children(shells.map(s => this.shellTile(s, cx)))
          .children((r.terms ?? []).map(t => this.termTile(t, cx)))));
  }

  team(t, key, cx) {
    const [name, color, rug] = t.app;
    const tiles = [this.agentTile(t, null, cx), ...t.subs.map(s => this.agentTile(t, s, cx))];
    return div().id(`team-${key}`).flex().flex_col().gap(2)
      .child(div().font_family(PIX).text_size(10).text_color(color).child(this.teamLabel(t)))
      .child(div().flex().items_end().px(4).border_b(5).border_color(rug).children(tiles));
  }

  agentTile(t, sub, cx) {
    const id = sub ? `${t.address}#${sub.id}` : t.address;
    const sel = this.sel && this.sel.address === t.address && (sub ? this.sel.kind === "sub" && this.sel.id === sub.id : this.sel.kind === "agent");
    const asking = !sub && t.needs && !(this.answered?.address === t.address && Date.now() - this.answered.at < 8000);
    const state = asking ? "needs" : sub ? "working" : t.status === "working" ? "working" : "idle";
    // Silkscreen has no "…": three dots instead.
    const bubble = asking ? (t.ask?.kind === "permission" ? "!" : "?") : sub ? toolOf(sub.step) || "..." : t.status === "working" ? toolOf(t.step) || "..." : "zz";
    const size = sub ? 52 : 64, cell = size / 24, w = sub ? 84 : 94;
    return div().id(`ag-${id}`).relative().w(w).pt(18).pb(4).px(2).flex().flex_col().items_center().gap(3).cursor_pointer()
      .when(sel, el => el.bg("#ffb45426").border_2().border_color(C.accent))
      .when(!sel && asking, el => el.border_2().border_color(C.need))
      .hover(s => s.bg("#ffffff12"))
      .on_click((_e, cx) => this.select(sub ? { kind: "sub", address: t.address, id: sub.id } : t.pending ? { kind: "term", address: t.address } : { kind: "agent", address: t.address }, cx))
      .child(div().absolute().top(1).right(3).px(5).bg(asking ? C.need : state === "idle" ? "#3a3f47" : C.accent).text_color(asking ? "#0b1626" : state === "idle" ? C.ink2 : C.accentInk)
        .max_w(w - 8).truncate().font_family(PIX).font_weight(700).text_size(10).child(bubble))
      .child(pixels(`px-${id}`, person(seatOf(id), state), cell, 24, 24))
      .child(div().w_full().text_size(11).text_color(C.roomInk).truncate().text_center().child(sub ? sub.title : "Main"));
  }

  termTile(t, cx) {
    const sel = this.sel?.kind === "term" && this.sel.address === t.address;
    return div().id(`tm-${t.address}`).flex().items_center().gap(6).py(3).pl(3).pr(7).cursor_pointer()
      .when(sel, el => el.bg("#ffb45426").border_2().border_color(C.accent))
      .hover(st => st.bg("#ffffff12")).tooltip("Your terminal: click to type in it")
      .on_click((_e, cx) => this.select({ kind: "term", address: t.address }, cx))
      .child(pixels(`tmi-${t.address}`, TERMINAL, 2, 12, 12))
      .child(div().font_family(MONO).text_size(11).text_color("#ffe3b8").child(t.label));
  }

  shellTile(s, cx) {
    const sel = this.sel?.kind === "shell" && this.sel.id === s.id && this.sel.address === s.team.address;
    return div().id(`sh-${s.team.address}-${s.id}`).flex().items_center().gap(6).py(3).pl(3).pr(7).cursor_pointer()
      .when(sel, el => el.bg("#ffb45426").border_2().border_color(C.accent))
      .hover(st => st.bg("#ffffff12"))
      .on_click((_e, cx) => this.select({ kind: "shell", address: s.team.address, id: s.id }, cx))
      .child(pixels(`term-${s.id}`, TERMINAL, 2, 12, 12))
      .child(div().font_family(MONO).text_size(11).text_color(C.term).max_w(220).truncate().child(s.cmd))
      .when(Boolean(s.url), el => el.child(div().font_family(MONO).text_size(11).text_color(C.needText).child(s.url.replace(/^https?:\/\//, "").replace(/\/$/, ""))));
  }

  // ---- the right panel ----
  panel(m, cx) {
    const s = this.sel, team = s ? this.findTeam(s.address) : null;
    const body = s?.kind === "ports" ? this.portsPanel(s.machine, cx) : s?.kind === "term" ? this.empty(m) : !s || !team ? this.empty(m) : s.kind === "shell" ? this.shellPanel(team, team.shells.find(x => x.id === s.id), cx) : this.agentPanel(team, s.kind === "sub" ? team.subs.find(x => x.id === s.id) : null, cx);
    return div().id("panel").flex_none().w(this.panelWidth()).h_full().p(16).pl(0)
      .child(div().id("panel-box").size_full().flex().flex_col().bg(C.panel).border_3().border_color(C.line).overflow_hidden().child(body));
  }

  empty(m) {
    return div().size_full().flex().flex_col().items_center().justify_center().gap(8).p(24).text_color(C.muted).text_center()
      .child(div().font_family(PIX).text_size(13).text_color(C.ink2).child(m.stats.working ? `${m.stats.working} at work` : "All quiet"))
      .child(div().text_size(12).child("Click anyone in the city to see what they're doing, answer their question or send them a message. Click a terminal to see its output. Ports on a machine's sign forwards its ports to this Mac."));
  }

  head(id, sprite, title, where, status, statusBg, statusInk) {
    // Compact: a small face, the name and where on two short lines, the state on the right.
    return div().id(`head-${id}`).flex().items_center().gap(10).px(12).py(7).bg(C.head).border_b_3().border_color(C.line)
      .child(div().flex_none().bg(C.room).border_1().border_color(C.line2).child(sprite))
      .child(div().flex_1().min_w(0).flex().flex_col().gap(1)
        .child(div().font_family(PIX).font_weight(700).text_size(12).text_color("#fff1dc").truncate().child(title))
        .child(div().text_size(11).text_color(C.muted).truncate().child(where)))
      .child(div().flex_none().px(6).bg(statusBg).text_color(statusInk).font_family(PIX).text_size(10).child(status));
  }

  // Model, what fills its context (a click lists it), and Compact (/compact, queued while it works).
  contextBar(team, cx) {
    const m = team.model; if (!m) return null;
    const name = (m.model || "").replace(/^claude-/, "").replace(/-(\d+)-(\d+)(-.*)?$/, " $1.$2").replace(/^\w/, c => c.toUpperCase());
    const pct = m.ctx / m.window * 100, tone = pct >= 80 ? "#ff6b6b" : pct >= 60 ? C.accent : C.green;
    const data = this.fill?.address === team.address ? this.fill.data : null, busy = this.compacting(team);
    return div().id("ctx-bar").flex().items_center().gap(10).px(12).py(5).bg(C.panel).border_b_1().border_color(C.line).text_size(11)
      .child(div().flex_none().px(6).bg(C.line).text_color(C.ink2).font_family(PIX).text_size(10).child(name || "Model"))
      .child(div().flex_1().min_w(0).child(contextMeter(m, data, tone, {
        open: this.fillOpen === team.address, more: this.fillMore,
        onOpen: (open, cx) => { this.fillOpen = open ? team.address : null; cx.notify(); },
        onMore: (id, cx) => { if (!this.fillMore.delete(id)) this.fillMore.add(id); cx.notify(); },
      }, C, PIX)))
      .child(div().id("btn-compact").flex_none().h(22).px(8).flex().items_center()
        .bg(C.btn).border_1().border_color(C.line2).text_color(busy ? C.accent : C.ink2).font_family(PIX).font_weight(700).text_size(10)
        .when(!busy, el => el.cursor_pointer().hover(s => s.opacity(0.88)).tooltip(team.status === "working" ? "Runs /compact once it's done" : "Run /compact now")
          .on_click((_e, cx) => this.compact(team, cx)))
        .child(busy ? "Compacting…" : "Compact"));
  }

  compact(team, cx) {
    if (checking()) return;
    if (team.status === "working" && !team.needs) this.enqueue(team.address, "/compact", cx);
    else this.deliver(team.address, "/compact", team, cx);
  }

  label(text) { return div().font_family(PIX).text_size(11).text_color(C.muted).child(text); }

  agentPanel(team, sub, cx) {
    const id = sub ? `${team.address}#${sub.id}` : team.address;
    const answered = this.answered?.address === team.address && Date.now() - this.answered.at < 8000 ? this.answered : null;
    const asking = !sub && team.needs && !answered;
    const where = `${team.app[0]}${sub ? " subagent" : ""} · ${base(team.room.cwd)} · ${team.building.title}`;
    const status = asking ? "Needs you" : sub ? "Working" : this.compacting(team) ? "Compacting" : { working: "Working", blocked: "Needs you", done: "Done", idle: "Idle" }[team.status] || "Idle";
    // "Sent" goes once the message is in its activity as a Task (or after 15 s).
    const sent = this.sent?.address === team.address && Date.now() - this.sent.at < 15000 && !this.landed(this.sent) ? this.sent : null;
    const queued = sub ? null : this.queueOf(team.address);
    const hints = sub ? [] : this.hints(team), shell = !sub && this.shellMode(team);
    const options = team.ask?.kind === "permission" ? PERMISSION.map(([label, desc]) => ({ label, desc })) : team.ask?.options ?? [];
    return div().size_full().flex().flex_col()
      .child(this.head(id, pixels(`av-${id}`, avatar(seatOf(id)), 1.75, 24, 16), sub ? sub.title : `Main · ${base(team.room.cwd)}`, where, status,
        asking ? C.need : status === "Idle" || status === "Done" ? C.line2 : C.accent, asking ? "#0b1626" : status === "Idle" || status === "Done" ? C.ink2 : C.accentInk))
      .when(!sub && Boolean(team.model), el => el.child(this.contextBar(team, cx)))
      .child(div().id("agent-body").flex_1().min_h(0).p(16).flex().flex_col().gap(14)
        .when(asking, el => el.child(this.promptFor(team.address) ? this.promptCard(team, this.promptFor(team.address), cx) : this.question(team, options, cx)))
        .when(Boolean(answered), el => el.child(div().font_family(PIX).text_size(11).text_color(C.green).child(`Sent: ${answered.label}`)))
        .child(this.activityCard(team, sub))
        .when(!sub, el => el.child(div().flex().flex_col().gap(6)
          .child(shell ? div().font_family(PIX).text_size(11).text_color(C.bash).child(`Shell command · ${base(team.room.cwd)}`) : this.label(`Message Main · ${base(team.room.cwd)}`))
          .when(this.attach.some(a => a.address === team.address), el => el.child(div().flex().flex_wrap().gap(8)
            .children(this.attach.filter(a => a.address === team.address).map((a, i) => div().id(`pic-${i}`).relative().w(72).h(54).bg(C.field).border_2().border_color(a.error ? "#6b2b2b" : a.remote ? C.line2 : C.accent)
              .tooltip(a.error || (a.remote ? a.remote : "Copying…"))
              .when(!a.error && Boolean(a.preview), el => el.child(image(a.preview).w(68).h(50)))
              .when(Boolean(a.error), el => el.child(div().p(4).text_size(9).text_color("#ff9d9d").child(a.error)))
              .child(div().id(`pic-x-${i}`).absolute().top(0).right(0).w(16).h(16).flex().items_center().justify_center().bg("#000000aa").text_color(C.ink).text_size(10).cursor_pointer()
                .on_click((_e, cx) => { this.attach = this.attach.filter(x => x !== a); cx.notify(); }).child("x"))))))
          .when(Boolean(queued), el => el.child(div().flex().flex_col().gap(6).p(10).bg("#1d1a12").border_2().border_color("#4a3a1f")
            .child(div().flex().items_center().gap(8)
              .child(div().font_family(PIX).font_weight(700).text_size(10).text_color("#ffc46e").child(`Queued · ${queued.items.length}`))
              .child(div().flex_1().text_size(11).text_color(C.muted).child("Sent when it's done"))
              .child(div().id("q-now").px(7).py(1).bg(C.accent).text_color(C.accentInk).font_family(PIX).font_weight(700).text_size(10).cursor_pointer()
                .hover(s => s.opacity(0.85)).on_click((_e, cx) => this.unqueue(team.address, null, true, cx)).child("Send now")))
            .children(queued.items.map((q, i) => div().id(`qm-${i}`).flex().items_start().gap(8).text_size(12)
              .child(div().flex_1().min_w(0).whitespace_normal().text_color("#e9dcc0").child(q.length > STEP_CUT ? q.slice(0, STEP_CUT) + "…" : q))
              .child(div().id(`qm-x-${i}`).flex_none().w(16).h(16).flex().items_center().justify_center().bg("#00000060").text_color(C.ink2).text_size(10).cursor_pointer()
                .hover(s => s.bg("#6b2b2b")).tooltip("Remove from the queue").on_click((_e, cx) => this.unqueue(team.address, i, false, cx)).child("x"))))))
          .when(hints.length > 0, el => el.child(this.hintList(team, hints, cx)))
          .child(div().id("msg-box").bg(C.field).border_2().border_color(shell ? C.bash : C.line).font_family(MONO).text_size(13)
            // Enter sends (queued while it works), Ctrl-Enter sends now, Shift-Enter is a new line.
            // While "/" hints show: up/down choose, Tab or Enter picks, Esc closes.
            .on_key_down((e, cx) => {
              const k = e.keystroke, list = this.hints(team);
              if (list.length) {
                if (k === "up" || k === "down") { cx.stop_propagation(); this.hint = (Math.min(this.hint, list.length - 1) + (k === "up" ? list.length - 1 : 1)) % list.length; cx.notify(); return; }
                if (k === "tab" || k === "enter") { cx.stop_propagation(); this.pickHint(list[Math.min(this.hint, list.length - 1)], cx); return; }
                if (k === "escape") { cx.stop_propagation(); this.hintsOff = this.msg.value(); cx.notify(); return; }
              }
              if (k === "enter" || k === "ctrl-enter" || k === "cmd-enter") { cx.stop_propagation(); this.send(cx, k !== "enter"); }
            })
            .child(Textarea.new(this.msg)))
          .child(div().text_size(11).text_color(sent?.failed ? "#ff9d9d" : sent ? C.green : C.muted)
            .child(sent ? (sent.failed || sent.plain ? sent.text : `Sent: ${sent.text}`) : asking ? "Or type your own answer: it's sent as the other choice." : this.attach.some(a => a.address === team.address) ? "Pasted images go with the message, as files beside the agent." : shell ? (team.status === "working" ? "Enter queues it until it's done · Ctrl+Enter sends now" : "Enter runs it in the agent's folder · The agent sees the output") : team.status === "working" ? "Enter queues it until it's done · Ctrl+Enter sends now · Shift+Enter new line" : "Enter sends · Shift+Enter new line"))))
        .when(Boolean(sub), el => el.child(div().p(12).bg(C.head).border_2().border_color(C.line).text_size(12).text_color(C.ink2)
          .child("A subagent only takes orders from its main agent. ")
          .child(div().text_color(C.accent).cursor_pointer().child(`Write to Main · ${base(team.room.cwd)}`).on_click((_e, cx) => this.select({ kind: "agent", address: team.address }, cx))))))
      .child(div().flex().items_center().gap(8).justify_end().px(16).py(8).border_t_2().border_color(C.line)
        // End the agent (and its subagents and shells): a second click within 4s confirms.
        .when(!sub, el => {
          const sure = this.confirmEnd?.address === team.address && Date.now() - this.confirmEnd.at < 4000;
          return el.child(div().id("btn-end").flex_none().h(28).px(10).flex().items_center().cursor_pointer()
            .bg(sure ? "#ff6b6b" : C.btn).border_2().border_color(sure ? "#ff6b6b" : "#6b2b2b").text_color(sure ? "#2a0a0a" : "#ffb0b0")
            .font_family(PIX).font_weight(700).text_size(10).hover(s => s.opacity(0.88))
            .tooltip("End this agent, its subagents and its shells")
            .on_click((_e, cx) => this.endAgent(team.address, cx))
            .child(sure ? "Sure? End it" : "End agent"))
            .child(div().flex_1());
        })
        // While it works the button stops it (Esc, as in its terminal), like Claude's own stop square.
        .when(!sub && team.status === "working" && !team.needs, el => el.child(div().id("btn-stop").flex_none().h(28).px(12).flex().items_center().gap(7).cursor_pointer()
          .bg("#3a1c1c").border_2().border_color("#ff6b6b").text_color("#ffb0b0").font_family(PIX).font_weight(700).text_size(10)
          .hover(s => s.bg("#4a2222")).tooltip("Stop what it's doing (Esc)")
          .on_click((_e, cx) => this.stop(team.address, cx))
          .child(div().w(9).h(9).bg("#ff6b6b")).child("Stop")))
        .when(!sub && !(team.status === "working" && !team.needs), el => el.child(this.button("send", shell ? "Run" : "Send", true, cx => this.send(cx), { h: 28, px: 14, size: 10, ...(shell ? { bg: C.bash, ink: C.bashInk, edge: "#a83272" } : {}) }))));
  }

  question(team, options, cx) {
    const ask = team.ask;
    return div().flex().flex_col().gap(8)
      .child(div().relative().p(12).bg(C.needBg).border_3().border_color(C.need).text_color(C.needInk).flex().flex_col().gap(6)
        .child(div().font_family(PIX).font_weight(700).text_size(11).text_color("#2b5da8").child(ask ? (ask.kind === "permission" ? `${ask.tool || "Tool"} wants to run` : "Question") : "Needs you"))
        .child(div().text_size(14).font_weight(500).child(ask?.text || team.t.report?.msg || "It's waiting for you in its terminal."))
        .when(Boolean(ask?.cmd), el => el.child(div().p(8).bg(C.needInk).text_color("#cfe1ff").font_family(MONO).text_size(12).child(ask.cmd)))
        .when(Boolean(ask?.multi), el => el.child(div().text_size(11).child("Several answers allowed: pick them in the terminal.")))
        .when((ask?.more ?? 0) > 0, el => el.child(div().text_size(11).child(`${ask.more} more question${ask.more > 1 ? "s" : ""} after this one.`))))
      .when(!ask?.multi, el => el.children(options.map((o, i) => div().id(`opt-${i}`).flex().items_center().gap(10).px(10).py(8).bg("#17202b").border_2().border_color(C.need).cursor_pointer()
        .hover(s => s.bg("#1c2633"))
        .on_click((_e, cx) => this.answer(team, i, o.label, cx))
        .child(div().flex_none().w(22).h(22).flex().items_center().justify_center().bg(C.need).text_color("#0b1626").font_family(PIX).font_weight(700).child(String(i + 1)))
        .child(div().flex_1().min_w(0).flex().flex_col().gap(1)
          .child(div().text_size(13).font_weight(600).child(o.label))
          .when(Boolean(o.desc), el => el.child(div().text_size(12).text_color(C.muted).child(o.desc)))))))
      .when(!ask, el => el.child(this.button("goto", "Answer in the terminal", false, () => this.openTerminal(team.address), { h: 36 })));
  }

  // The prompt as its screen shows it: a tab per question (ticked once answered),
  // the question or the summary, and its choices. Each click is the key press
  // it stands for, so the terminal and this card stay the same.
  promptCard(team, p, cx) {
    const permission = !p.tabs.length;
    const review = p.items.some(x => x.label === "Submit answers");
    const multi = p.items.some(x => x.checked != null);
    const items = p.items.map((x, i) => ({ ...x, i }));
    const ownOpen = this.ownOpen === team.address;
    return div().flex().flex_col().gap(8).when(Boolean(p.busy), el => el.opacity(0.6))
      .child(div().p(12).bg(C.needBg).border_3().border_color(C.need).text_color(C.needInk).flex().flex_col().gap(6)
        .child(div().flex().items_center().gap(6).flex_wrap()
          .child(div().font_family(PIX).font_weight(700).text_size(11).text_color("#2b5da8").mr(4)
            .child(permission ? "Needs your OK" : review ? "Check and submit" : p.tabs.length > 2 ? "Questions" : "Question"))
          .when(p.tabs.length > 1, el => el.children(p.tabs.map((t, i) => div().id(`ptab-${i}`).px(6).py(1).text_size(10.5).font_weight(600)
            .bg(t.done ? C.need : "#d3e3fb").text_color(t.done ? "#0b1626" : "#2b5da8")
            .child(t.done ? `${t.label} ✓` : t.label))))
          .when(p.tabs.length > 1, el => el.child(div().flex_1()).child(div().id("p-back").flex_none().px(8).py(2).cursor_pointer()
            .bg("#d3e3fb").border_1().border_color(C.need).text_color("#2b5da8").font_family(PIX).font_weight(700).text_size(10)
            .hover(s => s.bg("#c2d6f5")).tooltip("The question before (← in its terminal)")
            .on_click((_e, cx) => this.back(team, p, cx)).child("< Back"))))
        .children(p.body.map((l, i) => div().id(`pbody-${i}`).whitespace_normal()
          .text_size(i === 0 && !review && !permission ? 14 : 12.5).font_weight(i === 0 && !review ? 600 : 400)
          .when(permission && i > 0, el => el.font_family(MONO).text_size(12))
          .child(l)))
        .when(multi, el => el.child(div().text_size(11).text_color("#2b5da8").child("Tick any, then Next."))))
      .children(items.map((x, n) => {
        const next = x.kind === "next", other = x.kind === "other";
        if (other && ownOpen) return div().id(`popt-${x.i}`).flex().flex_col().gap(6).p(8).bg("#17202b").border_2().border_color("#8fc1ff")
          .child(div().text_size(11).text_color(C.muted).child(x.enter ? "Tell Claude what to do instead:" : "Your own answer:"))
          .child(div().flex().items_center().gap(8)
            .child(div().flex_1().min_w(0).h(34).px(8).flex().items_center().bg(C.field).border_2().border_color(C.line).font_family(MONO).text_size(13).child(Input.new(this.own)))
            .child(this.button("own-send", "Send", true, cx => this.sendOwn(cx), { h: 34 })));
        const label = other ? (x.value || (x.enter ? x.label : "Type your own answer…")) : x.label;
        return div().id(`popt-${x.i}`).flex().items_center().gap(10).px(10).py(next ? 6 : 8).cursor_pointer()
          .bg(next ? C.need : x.checked || x.chosen ? "#1d3350" : "#17202b").border_2().border_color(x.checked || x.chosen ? "#8fc1ff" : C.need)
          .text_color(next ? "#0b1626" : C.ink)
          .hover(s => s.opacity(0.9))
          .on_click((_e, cx) => this.choose(team, p, x.i, cx))
          .when(!next, el => el.child(div().flex_none().w(22).h(22).flex().items_center().justify_center()
            .bg(x.checked ? "#8fc1ff" : C.need).text_color("#0b1626").font_family(PIX).font_weight(700)
            .child(x.checked == null ? (other && !x.value ? "+" : String(n + 1)) : x.checked ? "x" : "")))
          .child(div().flex_1().min_w(0).flex().flex_col().gap(1)
            .child(div().flex().items_center().gap(8)
              .child(div().text_size(13).font_weight(600).when(next, el => el.font_family(PIX).text_size(11)).when(other && !x.value && !x.enter, el => el.text_color(C.muted)).child(label))
              .when(Boolean(x.chosen), el => el.child(div().text_size(10).text_color("#8fc1ff").child("your answer"))))
            .when(Boolean(x.desc) && x.desc !== x.label, el => el.child(div().text_size(12).text_color(C.muted).child(x.desc))));
      }));
  }

  shellPanel(team, shell, cx) {
    if (!shell) return this.empty(this.lastModel);
    const d = this.detail.key === this.key() ? this.detail : null, log = d?.log ?? [];
    const remote = machineOf(team.address) !== null;
    return div().size_full().flex().flex_col()
      .child(this.head(`sh-${shell.id}`, pixels(`sh-av-${shell.id}`, TERMINAL, 2.5, 12, 12), shell.title || shell.cmd, `Shell · ${base(team.room.cwd)} · ${team.building.title}`, "Running", C.green, "#0c1a10"))
      .child(div().id("shell-body").flex_1().overflow_y_scroll().p(16).flex().flex_col().gap(16)
        .when(Boolean(shell.url), el => el.child(this.pageLink(shell, remote)))
        .when(Boolean(shell.title), el => el.child(div().flex().flex_col().gap(7).child(this.label("Command"))
          .child(div().font_family(MONO).text_size(11).text_color(C.term).whitespace_normal().child((d?.command || shell.cmd).slice(0, 600)))))
        .child(div().flex().flex_col().gap(7).child(this.label("Output"))
          // Its command sends the output to a file: that's what shows.
          .when(Boolean(d?.file), el => el.child(div().font_family(MONO).text_size(11).text_color(C.muted).whitespace_normal().child(`From ${tilde(d.file)}`)))
          .child(div().p(10).bg(C.field).border_2().border_color(C.line).flex().flex_col().gap(2).font_family(MONO).text_size(11)
            .when(log.length === 0, el => el.child(div().text_color(C.muted).child(d ? "No output yet." : "Reading…")))
            .children(log.map((l, i) => div().id(`log-${i}`).min_w(0).whitespace_normal().text_color(/https?:\/\//.test(l) ? C.needText : C.ink2).child(l.slice(0, 300)))))));
  }

  // The page a shell serves: its address and Copy URL. On another machine that's
  // its localhost, so Forward brings it to this Mac (as VS Code does).
  pageLink(shell, remote) {
    const machine = remote ? machineOf(this.sel.address) : null, rport = remote ? urlPort(shell.url) : null;
    const fwd = rport ? this.forwardOf(machine, rport) : null;
    const local = fwd ? shell.url.replace(/^(https?:\/\/)[^/]+/, `$1localhost:${fwd.lport}`) : null;
    return div().flex().flex_col().gap(7).child(this.label("Page"))
      .child(div().flex().items_center().gap(10).px(10).py(7).bg(C.field).border_2().border_color(C.line)
        .child(div().flex_1().min_w(0).truncate().font_family(MONO).text_size(12).text_color(C.needText).child(local || shell.url))
        .when(remote && !fwd, el => el.child(div().flex_none().text_size(11).text_color(C.muted).child(`on ${this.machineName(machine)}`)))
        .when(remote && Boolean(fwd), el => el.child(div().flex_none().text_size(11).text_color(C.green).child("forwarded")))
        .when(Boolean(fwd), el => el.child(this.button("open-web", "Open", false, () => exec("open", [local]).catch(() => null), { h: 26, px: 10, size: 10 })))
        .when(remote && !fwd && Boolean(rport), el => el.child(this.button("fwd-web", this.fwdBusy?.[`${machine}:${rport}`] ? "Forwarding…" : "Forward", false, cx => this.forward(machine, rport, null, cx), { h: 26, px: 10, size: 10 })))
        .child(this.button("copy-web", this.copied === (local || shell.url) ? "Copied!" : "Copy URL", true, cx => this.copyUrl(local || shell.url, cx), { h: 26, px: 10, size: 10 })))
      .when(remote && !fwd, el => el.child(div().text_size(11).text_color(C.muted).child("Forward opens it on this Mac as localhost, only for you, through ssh (like VS Code).")));
  }

  portsPanel(machine, cx) {
    const info = this.ports[machine], fwds = Object.entries(this.forwards()).filter(([, f]) => f.machine === machine);
    const title = this.machineName(machine);
    const small = (id, text, primary, onClick) => this.button(id, text, primary, onClick, { h: 24, px: 9, size: 10 });
    const row = (id, left, mid, right) => div().id(id).flex().items_center().gap(10).px(10).py(6).bg(C.field).border_2().border_color(C.line)
      .child(div().flex_none().w(64).font_family(MONO).text_size(13).font_weight(600).text_color(C.ink).child(left))
      .child(div().flex_1().min_w(0).flex().flex_col().gap(1).children(mid))
      .child(div().flex_none().flex().gap(6).children(right));
    const note = this.portNote?.machine === machine ? this.portNote.text : null;
    return div().size_full().flex().flex_col()
      .child(this.head(`ports-${machine}`, pixels(`ports-av`, TERMINAL, 2.5, 12, 12), `Ports · ${title}`, "Forwarded to this Mac through ssh, only for you", fwds.length ? `${fwds.length} forwarded` : "None yet", fwds.length ? C.green : C.line2, fwds.length ? "#0c1a10" : C.ink2))
      .child(div().id("ports-body").flex_1().min_h(0).overflow_y_scroll().p(16).flex().flex_col().gap(14)
        .when(Boolean(note), el => el.child(div().text_size(12).text_color("#ff9d9d").whitespace_normal().child(note)))
        .child(div().flex().flex_col().gap(6).child(this.label("Forwarded"))
          .when(!fwds.length, el => el.child(div().text_size(12).text_color(C.muted).child("Nothing yet. Forward a port below and it opens here as localhost.")))
          .children(fwds.map(([key, f]) => {
            const url = `http://localhost:${f.lport}`;
            return row(`fw-${key}`, String(f.rport),
              [div().font_family(MONO).text_size(12).text_color(C.needText).truncate().child(`localhost:${f.lport}`),
               div().text_size(11).text_color(C.muted).truncate().child(`${f.name ? f.name + " · " : ""}${f.target === "127.0.0.1" ? "" : f.target + " · "}since ${new Date(f.at).toTimeString().slice(0, 5)}`)],
              [small(`fw-open-${key}`, "Open", false, () => exec("open", [url]).catch(() => null)),
               small(`fw-copy-${key}`, this.copied === url ? "Copied!" : "Copy", false, cx => this.copyUrl(url, cx)),
               small(`fw-stop-${key}`, "Stop", false, cx => this.stopForward(key, cx))]);
          })))
        .child(div().flex().flex_col().gap(6).child(this.label(`Listening on ${title}`))
          .when(!info, el => el.child(div().text_size(12).text_color(C.muted).child("Looking…")))
          .when(Boolean(info?.error), el => el.child(div().text_size(12).text_color(C.muted).whitespace_normal().child(info.error)))
          .when(Boolean(info) && !info.error && !info.list.length, el => el.child(div().text_size(12).text_color(C.muted).child("None of your processes listens on a port there.")))
          .children((info?.list ?? []).map(p => {
            const fwd = this.forwardOf(machine, p.port), busy = this.fwdBusy?.[`${machine}:${p.port}`];
            return row(`lp-${p.port}`, String(p.port),
              [div().text_size(12).font_weight(600).text_color(C.ink2).truncate().child(portLabel(p)),
               div().id(`lp-cmd-${p.port}`).text_size(11).text_color(C.muted).truncate().tooltip(p.cmd || p.name).child(p.cmd || p.name)],
              [fwd ? div().text_size(11).text_color(C.green).child(`→ localhost:${fwd.lport}`)
                : small(`lp-fwd-${p.port}`, busy ? "Forwarding…" : "Forward", true, cx => this.forward(machine, p.port, p.host, cx))]);
          })))
        .child(div().flex().flex_col().gap(6).child(this.label("Forward a port"))
          .child(div().flex().items_center().gap(8)
            .child(div().flex_1().min_w(0).h(32).px(8).flex().items_center().bg(C.field).border_2().border_color(C.line).font_family(MONO).text_size(13).child(Input.new(this.portIn)))
            .child(this.button("fwd-any", "Forward", true, cx => { const n = Number(this.portIn.value().trim()); if (n > 0 && n < 65536) { this.portIn.set_value(""); this.forward(machine, n, null, cx); } }, { h: 32, px: 12, size: 10 })))
          .child(div().text_size(11).text_color(C.muted).whitespace_normal().child("Forwards keep running until you stop them, also when the overview isn't shown."))));
  }

  // The folders of the one you're in: a click goes in, ".." goes up.
  dirList(d) {
    const row = (id, name, path, dim) => div().id(id).flex_none().h(28).px(10).flex().items_center().gap(8).cursor_pointer()
      .hover(s => s.bg(C.head)).on_click((_e, cx) => this.browse(cx, path))
      .child(svg("mods/glance-files/folder.svg").size(14).flex_none().text_color(dim ? C.muted : C.accent))
      .child(div().flex_1().min_w(0).truncate().font_family(MONO).text_size(12).text_color(dim ? C.muted : C.ink).child(name));
    const say = (text, color = C.muted) => div().flex_none().px(10).py(6).text_size(12).text_color(color).whitespace_normal().child(text);
    const at = d.path === "/" ? "" : d.path;
    // The id has the folder in it, so each one starts scrolled to the top.
    const list = div().id(`dirs-${d.path}`).size_full().overflow_y_scrollbar().flex().flex_col().py(4)
      .when(d.busy && d.path !== null, el => el.opacity(0.6))
      .when(Boolean(d.error), el => el.child(say(d.error, "#ff9d9d")))
      .when(d.path === null && d.busy, el => el.child(say("Looking for folders…")))
      .when(Boolean(at), el => el.child(row("dir-up", "..", at.replace(/\/[^/]*$/, "") || "/", true)))
      .children(d.list.map((name, i) => row(`dir-${i}`, name, `${at}/${name}`, name.startsWith("."))))
      .when(d.path !== null && !d.list.length && !d.busy, el => el.child(say("No folders in here.")))
      .when(d.list.length >= DIRS_MAX, el => el.child(say(`Only the first ${DIRS_MAX} are listed. Type the folder above for another one.`)));
    return div().h(200).bg(C.field).border_2().border_color(C.line).child(list);
  }

  // ---- the New agent popup ----
  formView(cx) {
    const f = this.form, list = this.lastModel?.buildings ?? [];
    const card = (id, on, children, onClick) => div().id(id).flex().flex_col().items_center().gap(4).px(8).py(10).cursor_pointer()
      .bg(on ? C.head : C.field).border_2().border_color(on ? C.accent : C.line).hover(s => s.opacity(0.9)).on_click((_e, cx) => onClick(cx)).children(children);
    return div().id("form-veil").absolute().top(0).left(0).size_full().bg("#05070bcc").flex().items_start().justify_center().pt(70)
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .child(div().id("form").w(520).flex().flex_col().bg(C.panel).border_3().border_color(C.line).h_auto()
        .child(div().flex().items_center().justify_between().pl(16).pr(8).py(8).bg(C.accent).text_color(C.accentInk)
          .child(div().font_family(PIX).font_weight(700).text_size(15).child(f.room ? `New in ${f.room}` : "New agent"))
          .child(div().id("form-x").w(30).h(30).flex().items_center().justify_center().bg(C.accentInk).text_color(C.accent).font_family(PIX).cursor_pointer()
            .on_click((_e, cx) => { this.form = null; cx.notify(); }).child("x")))
        .child(div().p(18).flex().flex_col().gap(16)
          .child(div().flex().flex_col().gap(7).child(this.label("Which building"))
            .child(div().flex().flex_wrap().gap(8).children(list.filter(b => b.online).map(b => card(`pick-${b.bi}`, f.machine === b.name, [
              div().w(30).h(8).bg(NEONS[b.bi % NEONS.length]),
              div().w(30).h(22).bg(WALLS[b.bi % WALLS.length]),
              div().font_family(PIX).font_weight(700).text_size(11).text_color(NEONS[b.bi % NEONS.length]).child(b.title),
              div().font_family(MONO).text_size(10).text_color(C.muted).child(b.addr)],
              cx => {
                // An open folder list was the other machine's.
                if (f.machine !== b.name && f.dirs) { f.dirs = null; this.folder.set_value(""); }
                f.machine = b.name; this.loadKinds(cx); cx.notify();
              })))))
          .child(div().flex().flex_col().gap(7).child(this.label("Who"))
            .when(f.kinds.length === 0, el => el.child(div().text_size(12).text_color(C.muted).child(f.error || "Looking for installed agents…")))
            .child(div().flex().flex_wrap().gap(8).children(f.kinds.map(k => div().id(`kind-${k.key}`).h(40).px(14).flex().items_center().gap(8)
              .bg(f.kind === k.key ? C.head : C.field).border_2().border_color(f.kind === k.key ? C.accent : C.line)
              .when(k.installed, el => el.cursor_pointer().on_click((_e, cx) => { f.kind = k.key; cx.notify(); }))
              .when(!k.installed, el => el.opacity(0.45).tooltip(`${k.name || k.key} isn't installed${f.machine ? " on that machine" : ""}`))
              .child(k.key === SHELL_KIND ? pixels(`kind-term`, TERMINAL, 1.5, 12, 12)
                : k.icon ? (k.tint ? svg(k.icon).size(14).text_color(C.ink) : image(k.icon).size(14))
                : div().w(10).h(10).bg((APPS[k.key] || APPS[CMD_APP[k.key]] || [, C.ink2])[1]))
              .child(div().text_size(13).font_weight(600).child(k.name || k.key))
              .when(!k.installed, el => el.child(div().text_size(11).text_color(C.muted).child("not installed")))))))
          .child(div().flex().flex_col().gap(7).child(this.label("Which room (folder)"))
            .child(div().flex().gap(8)
              .child(div().flex_1().min_w(0).h(40).px(10).flex().items_center().bg(C.field).border_2().border_color(C.line).font_family(MONO).text_size(13).child(Input.new(this.folder)))
              .child(this.button("browse", f.dirs ? "Close" : "Browse", false, cx => {
                if (f.dirs) { f.dirs = null; cx.notify(); }
                else if (f.machine !== null) this.browse(cx, this.folder.value().trim());
                else cx.spawn(async cx => { const p = await pickFolder({ prompt: "Folder for the new agent" }); if (p) { this.folder.set_value(p); cx.notify(); } });
              }, { h: 40 })))
            .when(Boolean(f.dirs), el => el.child(this.dirList(f.dirs))))
          .when(f.kind !== SHELL_KIND, el => el.child(div().flex().flex_col().gap(7).child(this.label("First task"))
            .child(div().h(40).px(10).flex().items_center().bg(C.field).border_2().border_color(C.line).text_size(13).child(Input.new(this.task)))))
          .when(Boolean(f.error) && f.kinds.length > 0, el => el.child(div().text_size(12).text_color("#ff9d9d").child(f.error)))
          .child(div().flex().justify_end().gap(10)
            .child(this.button("cancel", "Cancel", false, cx => { this.form = null; cx.notify(); }, { h: 40 }))
            .child(this.button("start", f.kind === SHELL_KIND ? "Open terminal" : "Move in", true, cx => this.start(cx), { h: 40, px: 20 })))));
  }
}
