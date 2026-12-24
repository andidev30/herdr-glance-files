# Glance: Files, Agents and Overview

Two panels and an overview for the Herdr window. Glance Files is a Files panel like VS Code's explorer: Material icons, git letters, preview tabs, and editing, also on other machines. Glance Agents shows the focused Claude Code agent as a small pixel-art office, with its subagents at desks and its background shells as terminals. The Agents overview shows every connected computer as a pixel city at night: answer agents' questions, send them messages, start new ones.

![Glance Files](preview.png)

The sections up to Done when are Glance Files. [Glance Agents](#glance-agents) and the [Agents overview](#agents-overview) follow, each with its own.

## What you see

A Files panel that works like VS Code's explorer. The focused pane's folder is a tree you expand one folder at a time. Every row has a full-colour Material Icon Theme icon, and changed files carry a git letter. A single click opens the file in a preview tab: its name is slanted, and the next single click shows another file in the same tab. A double-click, switching to Edit or typing keeps the tab. Files open read-first: code colored with line numbers, Markdown rendered with its frontmatter as a properties card. Edit and `cmd-s` save, also for files on another Herdr machine. Right-click a row for a small menu of open, reveal, copy-path and new-terminal actions.

Four mods and one icon pack for Files (and `glance-agents`, below): `glance-files` (the panel), `glance-menu` (the right-click popup), `glance-viewer` (the file tab), `glance-tabs` (the tab bar, slanting preview tabs) and `better-icons` (munza's Material Icon Theme pack, bundled unchanged). All colors are `theme()` names, so everything follows the user's theme.

**Files panel (`glance-files`)**, top to bottom:

- The panel fills its block. With props `{ bare: true }` (Herdr 0.1.21 stacks Files with Changes in one panel and passes it), it has no box of its own. Otherwise it is rounded 10px with a 1px `border` and a `background` fill. Text is 13.5px `foreground`.
- Header, 32px high when bare (42px otherwise, with a 1px `border` line at the bottom), 14px side padding, 8px gap:
  - "Files": medium weight at 12.5px when bare, semibold otherwise.
  - The tree's root folder name (last path segment), `dim`, right-aligned, truncated.
  - An eye button: 24×24px, rounded 6px, `hover` background on hover. The 14px icon is `eye.svg` in `muted` when dotfiles show, or `eye-off.svg` in `dim` when they are hidden.
- The tree scrolls vertically, with 6px padding. Each row:
  - 30px high, rounded 7px, `hover` background on hover.
  - Left padding 8px + 16px per depth level, right padding 8px, 8px gap.
  - A 12px chevron in `dim` (`chevron-right.svg` closed, `chevron-down.svg` open). Files get a 12px empty spacer instead.
  - A 16px full-colour icon from `better-icons` (`image()`, not `svg()`). An open folder uses its open icon; a light theme uses the pack's light icons. Without `better-icons`, a 15px `folder.svg` / `file.svg` tinted by type from the theme's ANSI colors.
  - The name, truncated. Names starting with `.` are `muted`.
  - Changed files get an 11px git letter at the right: `A` (added or untracked) in `ansi2`, `D` and `U` in `ansi1`, `M` in `blocked`.
  - A file row has a `selected` background while the focused tab shows that file.
- Folders sort first, then names by `localeCompare`. `.git` is never listed.
- With no rows, one 12px `dim` line: "Loading files…", "No folder", "Only hidden files", "No files" or the error text. When a limit is hit, an 11px `dim` line reads "File list limited to 500 entries per folder and 5,000 total".

**Right-click menu (`glance-menu`)**, a pointer popup 230px wide:

- 5px padding, `popover` background, 12.8px text. Item rows are 31px high, 8px side padding, 9px gap, rounded 7px, each holding a 14px `muted` icon and a truncated label. The keyboard-highlighted row is `selected`, the hovered one `hover`. Separators are 1px `border` lines with 7px side and 4px vertical margins.
- Items, in order (icons from Herdr's shipped `workspace-chrome`):
  1. "Expand" / "Collapse" for a folder; "Open" for a file.
  2. "Open with default app" (local only).
  3. "Reveal in Finder" (local only).
  4. Separator.
  5. "Copy path", "Copy relative path", "Copy name".
  6. Separator.
  7. "New terminal here" (folder) or "New terminal in its folder" (file).
- Height is `rows × 31 + 2 × 9 + 10`: 245px for a local file, 214px for a local folder, 183px on another machine.

**File tab (`glance-viewer`)**: a Herdr tab named after the file, holding one `glance-viewer` pane whose header also shows the file name. Top to bottom:

- Header, 34px high, 12px side padding, 8px gap, 1px `border` bottom line, 12px text:
  - The file's 16px `better-icons` icon.
  - The file name at 13px:
    - A preview tab: slanted (`.SystemUIFont` italic, since Herdr's UI font Geist has no italic), normal weight, `muted`, with a tooltip.
    - A kept tab: semibold `foreground`.
    - With unsaved edits: "● name" in `blocked`.
  - The file's folder in `dim`, truncated: `~` for home, `machine:/folder` on another machine.
  - Status and buttons at the right. Buttons are 22px high, 8px side padding, rounded 5px, 1px `input` border.
- Body, one of:
  - A 12px-padded `dim` message: "Loading file…", "This file is no longer available", "Binary file · no text preview", or "Cannot open this file (binary, over 1 MiB, or unreadable)".
  - **The Markdown preview:** 28px side and 20px vertical padding, 14px text, content at most 920px wide and centered.
    - YAML frontmatter is cut off the top and drawn first as a properties card: 14px/10px padding, rounded 8px, 1px `border`, 12.5px text, one row per top-level key.
    - Each key is 104px wide in `ansi4`, medium weight; its value wraps.
    - `- item` lists, `[a, b]` lists and nested `key: value` maps become chips (7px/1px padding, rounded 5px, `hover` fill).
    - The rest renders with `TextView.markdown`, selectable.
  - **The code preview (`codeview.js`):**
    - Its own viewport with 20px rows, no wrap and 6px top/bottom padding.
    - A line-number gutter `digits × 9 + 24`px wide, `dim`.
    - Tokens colored by theme name: keys and functions `ansi4`, strings `ansi2`, numbers `ansi1`, constants and meta `ansi6`, keywords, tags and sections `ansi5`, types and attributes `ansi3`, comments `dim`, punctuation `muted`. Plain text is uncolored.
    - Lines stop at 4,000 columns. A 10px scrollbar track holds a 6px thumb.
  - **The editor:** Herdr's `Editor` with line numbers, `settings().font_family` at 13px, soft-wrapping only Markdown.

**Tab bar (`glance-tabs`)**: Herdr's `sheet-tabs` 0.1.21, unchanged except that a tab holding the preview viewer shows its name in `.SystemUIFont` italic.

## How it behaves

**Which folder the panel shows**

- **Usually:** the focused pane's `cwd`, falling back to `focused().cwd` and then the active space's `folder`.
- **A file tab is focused:** the folder the tree had when that file was opened.
- **Another mod pane is focused:** the tree stays where it was (within the same space).
- **The machine:** the terminal address's `machine/` prefix for a layout terminal block, else the active space's `machine`.
- **Expanded folders** are remembered per folder, machine and space while the mod runs.

**Refreshing**

- Every 10s the root and every expanded folder reload, then git status reruns.
- A local folder also reloads when `watchFolder(root)` reports a change.

**Clicks in the tree**

- **A folder:** expand or collapse it. A double-click counts once, so it doesn't open and close again.
- **A file, single click:**
  - If the file already has a live viewer tab, `tab.select` it.
  - Else, if this space has a preview tab that is still a preview, show the file there. Update `shared("glance-viewer:show")[id]` with the file and a higher `seq`, `tab.rename` and `pane.rename` the tab, and `tab.select` it.
  - Else open `tab.new {name, mod: "glance-viewer", props: {file, on, id, preview: true}}` and record it as the space's preview tab.
- **A file, double-click:** detected with `on_mouse_down("left")`'s `click_count === 2`, because `on_click`'s count isn't reliable. The tab showing the file is kept: `shared("glance-viewer:show")[id].preview = false`, and it leaves `shared("glance-viewer:preview")`. If the first click's tab doesn't exist yet, the pending open is marked to be kept.
- **Cmd-click:** a local file opens with `open`. On another machine, a warning toast "Can't open in a local app" appears.
- **Right-click:** opens `glance-menu` at the pointer.
- **The eye button:** hides or shows every entry starting with `.`. The choice is kept in `localStorage` key `hideDots`.

**The file tab**

- **Opening:** every file opens in the preview. A file over 200,000 characters opens in the editor instead, because lexing runs on the UI thread. "Edit"/"Preview" and `cmd-shift-v` switch between the two.
- **A preview tab** polls `shared("glance-viewer:show")[its id]` every 250ms. A higher `seq` loads the new file in place: a fresh state, scroll, folder watch and lexing. `preview: false` makes it a kept tab.
- **Pinning itself:** switching to the editor, or the first unsaved change, makes the tab a kept tab: it updates `show` and removes itself from `preview`.
- **Saving:** `cmd-s` or "Save ⌘S".
  - **A local file** is saved with `writeTextFile(file, text, <text last read>)`.
  - **A file on another machine:**
    1. Read it again. If it differs from the text last read, show "Changed on disk".
    2. Write the text to `~/.config/herdr-app/data/glance-viewer/save-<random>.txt`.
    3. Run `sh -c 'hc exec --on "$1" --timeout 60 -i -- sh -c "$2" save "$3" < "$4"'` locally, where `hc` is found on PATH or in `~/.local/bin`. The remote script `mktemp`s a file beside the target, `cat`s stdin into it, then `cat`s it over the target in place, so mode, owner and symlinks are kept.
    4. Read the file back and compare. Remove the temporary file.
  - The status reads "Saved", or "Saved on <machine>".
- **Changes on disk:**
  - Local files are re-read on `watchFolder`; remote files every 10s, except while a save runs.
  - With unsaved edits, the header shows "Changed on disk" with "Overwrite" and "Reload".
- **Read-only:** only a file over 400,000 characters, cut there with "… (file truncated)".
- **Closing:** `ctrl-w` with unsaved edits asks "Unsaved changes" (Save / Don't save / Cancel). `cmd-w` is Herdr's own `tab.close`.
- **Code preview selection:** click-drag, double-click for a word, triple-click for a line, Shift-click to extend. Cmd-C or "Copy ⌘C" copies, Cmd-A selects all, Esc clears. Arrows, PageUp/PageDown, Space, Home/End and the wheel scroll.

**The tab bar**

- **Redrawing:** `glance-tabs` checks `shared("glance-viewer:preview")` and `shared("glance-viewer:show")` every 300ms and redraws when the set of preview tabs changes.
- **Double-click:** on a preview tab it keeps the tab. On any other tab it is Herdr's rename.

## Built from

- **No layout of its own.** All mods have `"place": "none"`.
  - To use them, clone the shown layout (`layout.clone {"name":"main","as":"<yours>"}`).
  - In the clone, change `{"mod": "files"}` (block id `files`, props `{bare: true}`) to `"glance-files"`, and `{"mod": "sheet-tabs"}` to `"glance-tabs"`.
  - `./sync.sh install` does this.
- **keys.json** (merge; without it there's no save, preview toggle or close key):
  ```json
  "mod:glance-viewer": { "cmd-s": "glance-viewer.save", "cmd-shift-v": "glance-viewer.preview", "ctrl-w": "glance-viewer.close" }
  ```
- **Shared keys:**
  - `glance-viewer:open` = `{ "<machine or empty>|<file>": { tab, root, id } }`
  - `glance-viewer:preview` = `{ <space>: { id, tab } }`
  - `glance-viewer:show` = `{ <viewer id>: { file, on, seq, preview } }`
  - `glance-files:menu` = `{ id, context, action, path }`
- **`glance-files/`:** `main.js`, `mod.json` (`cloned_from: files 0.1.11`), `file-icons.js` (byte-for-byte munza's), and Lucide-style 24px stroke icons.
  - Functions: `spaces`, `panes`, `focused`, `exec`, `watchFolder`, `theme`, `window`, `run`, `shared`, `setShared`, `notify`, `openOverlay`, `props`, `checking`, `appHome`, `readTextFile`, plus `localStorage`.
  - Commands: `tab.new`, `tab.select`, `tab.rename`, `pane.rename`.
  - Programs:
    - `sh -c` lists a folder: up to 501 kind/name pairs separated by NUL, symlinks shown as files.
    - `git rev-parse --show-toplevel`.
    - `git --no-optional-locks -c core.fsmonitor=false status --porcelain=v1 -z --no-renames --untracked-files=normal`.
    - `open`.
- **`glance-menu/`:** `main.js` and `mod.json`. Icons are from `mods/workspace-chrome/`. Programs: `open`, `open -R`.
- **`glance-viewer/`:** `main.js`, `highlight.js` (`family(file)` and `lex(text, family)`, including `plain`), `codeview.js` (`CodeView`), `file-icons.js`, `mod.json`.
  - From `gpui-base`: `Editor`, `EditorState`, `TextView`.
  - Programs: `mkdir`, `rm`, `sh` with `hc exec`, and `pbcopy`, only when `cx.write_to_clipboard` throws.
- **`glance-tabs/`:** `mod.clone` of `sheet-tabs` 0.1.21, plus `previewTabs()`, `previewKey()` and `pinTab()`.
- **`better-icons/`:** github.com/munza/herdr-mods `better-icons` (Material Icon Theme 5.40.0, 1,184 SVGs, `icons.json`), unchanged. Its folder name is fixed, because icons are read by path.

## Watch out

- **Keys:** keep `cmd-s`, `cmd-shift-v` and `ctrl-w` unbound in `global`, or those bindings win over `mod:glance-viewer`.
- **`run("tab.new")` returns no tab id.** The first `glance-viewer` pane that wasn't there before the call is taken as the new tab, and recorded with its id.
- **A viewer can't tell which pane it is.** So `glance-files` does the renaming (`pane.rename`, `tab.rename`), and the viewer only follows its `id` in shared state.
- **`on_click`'s `click_count`** didn't report double-clicks reliably. Use `on_mouse_down`.
- **Geist has no italic.** `.italic()` alone draws upright text, so add `.font_family(".SystemUIFont")`.
- **The popup height is computed**, not measured. Change the row count in `menu()` when adding items.
- **Limits:**
  - The tree: 500 entries per folder, 5,000 rows, depth 40.
  - The viewer reads at most 1 MiB, edits up to 400,000 characters, and stops the code preview at 4,000 columns.
  - A remote save times out after 60s.
- **Remote saves:**
  - They need `hc` on this machine and `mktemp` on the remote one.
  - The check before writing and the read after it leave a small window for a simultaneous write.
- **Clones:** `glance-files` is a clone of `files` 0.1.11, `glance-tabs` of `sheet-tabs` 0.1.21 and `glance-changes` of `changes` 0.1.21. Herdr never updates them, so merge newer versions by hand.
- **`better-icons`:** if it is already installed, keep that copy. `./sync.sh update-icons` refreshes the bundled one and the two `file-icons.js` copies.
- **Platform:** built on macOS. Cmd-click and the menu's open actions use `open`, and the clipboard fallback uses `pbcopy`.

## Done when

- `herdr-app check` passes for `glance-files`, `glance-viewer`, `glance-menu`, `glance-tabs` and `better-icons`.
- **The tree:** with `glance-files` in the layout's `files` block, the header reads "Files" and the folder name. `package.json` shows the Node icon, `src` a green folder with `</>`, and `Dockerfile` the whale. An expanded `src` shows its open icon.
- **Git letters:** in a git repo, an edited tracked file shows `M` within 10s, and a new file shows `A`.
- **Preview tabs:**
  - Single-clicking `README.md`, then `package.json`, shows both in the same tab. The tab bar and the header name it after the file, slanted.
  - Double-clicking a file makes its name upright, and the next single click opens a new slanted tab.
  - Switching a preview tab to Edit makes it upright.
- **Reading:**
  - A `.ts` file opens colored with line numbers, and `cmd-shift-v` switches to the editor and back.
  - A Markdown file with frontmatter shows a properties card above the text.
- **Saving:**
  - Typing turns the name into "● name" in `blocked`, and `cmd-s` shows "Saved".
  - On a remote machine's space, `cmd-s` shows "Saved on <machine>", and the file there matches.
  - Changing the file from a terminal first shows "Changed on disk".
- **Closing:** `ctrl-w` with unsaved edits asks Save / Don't save / Cancel.
- **The menu:** right-clicking a local file opens a 230×245px menu with 7 items, and "Copy relative path" copies the tree-relative path.

## Glance Agents

**What you see.** `glance-agents` is a block in the panel stack that holds Files (id `glance-agents`, props `{bare: true}`). `glance-tabs` adds an **Agents** button that selects it, with a badge counting the focused agent's `records` in state `working`.

Top to bottom:
- A header: "Agents", a status dot, and the session's name.
- The office, as wide as the panel:
  - the top band: a wall with two skyline windows (day, dusk or night by the hour) and an LED clock; the main agent's desk on the left; a meeting table in the middle when there is room; a board on the right counting who's working, the shells and who's done;
  - the desks: four or more per row (84px or wider), three rows high by default, then scrolling. A desk is drawn only where a subagent works;
  - the bottom band: background shells as CRT terminals in a strip that scrolls sideways, a coffee machine and a water cooler, and the lounge sofa with up to three finished subagents, "+N" and a "LOUNGE · N" link.
- A 10px divider. Dragging it sets the desks' height, between 24px and what leaves the card 140px; a double-click resets it.
- The card for whoever is selected:
  - a one-line header: avatar, title, type, status pill, elapsed time and context tokens;
  - its activity, with no tabs: a timeline, with consecutive Read, Grep and Glob calls folded into one row and "Show 40 earlier" paging (edits show their diffs there);
  - for a shell: its command and log;
  - for the lounge: everyone who finished.

**Where the data comes from.**
- The focused agent: `focused().agent`, a Claude Code terminal (`report.app === "claude-code"`). The panel keeps the last one while focus is elsewhere.
- What still runs: its `records`; ids starting with `a` are subagents and with `b` are shells.
- The rest: `probe.py`, run as `python3 -c <script> <mode> <pid> …` with `exec` (`on` = the address's machine). It reads only:
  - `~/.claude/sessions/<foreground pid>.json` for the session id;
  - `~/.claude/projects/*/<session>.jsonl` and `<session>/subagents/agent-*.jsonl` (+ `.meta.json`: description, agentType, finished);
  - `/tmp/claude-<uid>/*/*/tasks/<shell id>.output` for shell output. A shell's command is found by grepping the transcripts for its id, including `call-started` lines.
  - the file such a command sends its output to (`> run.log 2>&1`), when its own output is empty: only if it was written since the shell started and is text (`redirected` in `probe.py`; `file` in the answer).
- Modes:
  - `summary` every 3s;
  - `steps` every 2.5s for the selected agent; it answers `{same: true}` while the file size is unchanged;
  - `shell` for a selected shell.
- All polling stops while the panel isn't the shown child of an unhidden `panel`, or the window isn't visible.

**Motion.** `motion.js` holds `{on, tick}`. A 250ms timer advances `tick` only while `on`; `on` means someone works and `window().active`. Every moving piece derives its pose from `step(n)`. Avoid `.loop()`: a single smooth loop makes Herdr redraw the window at 60 fps (measured ~28% CPU, against ~21% stepped and ~13% still). Walking between places uses `transition("left"/"top")` once per move.

**Done when** `herdr-app check` passes for `glance-agents`, and a running subagent shows at a desk within 3s, then walks to the sofa when its meta says `finished`.

## Agents overview

**What you see.** `extras/agents-overview.json` (it goes in `~/.config/herdr-app/layouts/`) is a 46px window-drag bar (`glance-overview`, props `{part: "top"}`) with the title, counts, Switch, Files, Changes and + New agent, over a row: the overview (`glance-overview`) and a hidden `panel` column (see Files and Changes below). All colours are fixed (night), not theme names. The font is Silkscreen from the mod's `fonts/`.
- Left, scrolling:
  - the Needs you strip, with one chip per blocked agent;
  - the scene: a sky of seven stepped bands, stars, a moon, and buildings in a wrapping row on a road.
- A building: a neon sign (machine name, or `host` from `hc machine ls`) with its address and an antenna, then a facade in its colour.
  - Rooms sit in a wrapping row: one per `cwd`.
  - A room has a name plate, a path and a window. Inside are the teams, then a counter of shells.
- A team: one agent terminal with its working subagents (records `a…` in state `working`). The label reads "app · N subagents · M done" and the rug is in the app's colour.
- People are 24×24 cells of plain divs (`pixels.js`). Hair, skin, clothes, accessories and desk props are picked by a hash of the id. Their state shows on the monitor and the mouth: working, needs or idle.
- Right, 472px wide: the selected agent, subagent or shell.

**Data.**
- Agents come from `terminals()` with `agent` or `report.app`; buildings from `machines()` plus any machine in an address.
- Every 3s, for each machine with Claude Code agents, `probe.py many pid:b1+b2,…` runs there. It returns `{name, cwd, step, ask, subs, shells:[{id, command, title, url}]}`.
  - `model` is the last reply's model and `ctx` its tokens (input, cache and output).
  - `max` is the model's window: 1M for Opus 4.7+, Sonnet 5+, Haiku 5.5+ and Fable, and for Opus and Sonnet 4.6 when the `model` setting has `[1m]`; else 200k.
  - `window` is where Claude Code compacts by itself, which the bar counts against: the size saved by `/autocompact`, else 400k on models with 1M by default (Claude Code 2.1.334 or later), else `max`. Once `ctx` is past it, `max`.
  - From `~/.claude/settings.json` it reads `model`, `modelSettings`, `autoCompactWindow` and two `env` values (`CLAUDE_CODE_AUTO_COMPACT_WINDOW`, `CLAUDE_CODE_DISABLE_1M_CONTEXT`). A project's own settings and the `--autocompact` flag aren't seen.
  - `ask` is the last tool call without a result: AskUserQuestion's first question with its options, or a command to allow.
  - `url` is the last `http://localhost|127.0.0.1|0.0.0.0|[::1]` in the shell's output.
- The selected one also polls `steps` (the whole timeline) or `shell` (14 log lines) every 2.5s. Steps go to `activity.js`, a copy of `glance-agents/detail.js` (a mod can't import from another mod's folder; keep the two in step), drawn with the night palette passed in theme names.

**Actions.**
- Answering: option i is `hc keys <addr> down×i enter`. Permission requests use Yes / Yes, don't ask again / No.
- Claude Code doesn't write a pending question to its transcript, so for the selected agent `prompt.js` reads its screen (`hc read`, every second while it asks): the tab line (`Ask  Color ✔   Size   Submit`), the question or the summary, numbered choices (`[✔]` boxes when several are allowed), the `❯` cursor and a `Next`/`Submit` line. A click moves the cursor there with up/down, then Space ticks a box or Enter picks. Several questions end on a summary with Submit answers. Back is `left`. Your own answer: move to the last choice, `ctrl+u` if it holds words from before, then `hc send --force` (hc won't type into a blocked agent without it); under ticked boxes that ticks it and moves to Next. Mods have no `setTimeout`: waits between key presses are `exec("sleep")`.
- Messaging: `hc send <addr> <text>`. While it works, the text is queued in `shared("glance-overview:queue")` and a detached `sh` loop polls `hc get <addr> --json` every 2s, then sends it once the status is idle or done (one loop per agent, restarted with the combined text). Stop is `hc keys <addr> esc`. While it asks, first move to the last ("type something else") choice; for a permission request, pick No first.
- Switch: `layout.switch` back to `shared("glance-overview:from")`, the last other layout shown.
- The bubble over a person is one short word (Bash, Read, Edit…), never a path.
- New agent: `space.new {folder, argv: knownAgents()[k].run, machine, task, focus: false}`.
- Browse: `pickFolder` on this Mac. On another machine, `exec("sh", ["-c", DIRS, "dirs", path], { on })` lists the folders (NUL-separated, hidden ones last, at most 500) in a 200px list under the folder box, which gets the absolute path of the folder you're in.
- New terminal: `hc run --bg --no-parent --no-notify --label glance.room=1 --cwd <folder> [--on <machine>]`. Terminals with that label show in their room. A click opens `openOverlay({kind: "window", at, width, height, layout: column[block mod part "termhead" 44px, block {terminal}]})` over the panel. The window's layout nodes must have no ids, or it doesn't show.

**A shell's page.** A shell whose output has a localhost URL shows it with Copy URL (`pbcopy`).

**Files and Changes.** `panel` (384px, 296 to 900, 16px margins) holds a stack `panel-body` with `files` (`glance-files`) and `changes` (`glance-changes`), framed 3px like the agent panel.
- Props: `bare`, `heading` (the title's font) and `colors` (theme names to override with the night palette).
- The top bar's buttons run `layout.select` and `layout.show` / `layout.hide`, as `glance-tabs` does, and read `layout()` for which one shows.
- Which folder: the overview writes `shared("glance-overview:folder")` = `{cwd, on}`, the selected one's room, every 300ms if it changed. Both mods use it instead of the focused pane while `shared("layout")` is `agents-overview`.
- `glance-changes` is Herdr's `changes` 0.1.21 with only that and the two props added.
- A file opens with `openOverlay({kind: "window", key: "glance-file", frame: "none", mod: "glance-viewer", props: {window: true, id: "window", …}})`, over the left of the overview. While it is open, `shared("glance-viewer:show").window` names its file; a higher `seq` loads another in place, or asks when there are unsaved changes.
- A layout switch closes windows. The viewer's `close()` then keeps unsaved text in `shared("glance-viewer:drafts")`, and the next viewer of that file restores it.
- "New terminal here" writes `shared("glance-overview:terminal")` = `{id, machine, folder}`, and the overview starts it.
- The agent panel is drawn at most `width - 420` wide (at least 360), so the dragged width comes back when the column closes.

**Context bar and card.** `probe.py context <pid>` reads what fills the main agent's context from its transcript, again only when the context size changed. The total is the last reply's `usage`. The categories come from the attachments Claude Code records after the last `compact_boundary` (`prompt_snapshot`, `skill_listing`, `mcp_instructions_delta`, `agent_listing_delta`, `deferred_tools_delta`, `deferred_tools_record`, `instructions`): length divided by a fixed ratio per kind, checked against `/context`. Messages is the rest. `context.js` draws the bar and the card (a `Popover`).

**While it works.** The same `hc read`, once a second for the selected agent, gives the line over Claude Code's input box (`statusLine` in `prompt.js`): a glyph, `Forming…`, and the time and tokens in brackets. It shows in a 28px row under the steps.
- The lowest line with such a glyph counts. One without `…` is a finished turn (`✻ Churned for 5s`), so there is nothing to show.
- Until the first read, for 4s after a send, and for subagents: Thinking…, or Working… when the last step is running.
- Herdr also says `working` when Claude Code's turn is over but a shell or subagent it started goes on; the report's `msg` is then "1 shell still running". Treat that as done (`leftover`): no Stop, no queue. Its shells are 28px rows above that line (three at most, then "2 more in its room"); with none, for a subagent, the line says "Done · 1 agent still running".
- In `hc get --json`, `records` (shells, subagents) have a `state` each, before the terminal's own `state` and `status.state`. The queue's waiter reads only what follows `"status":`.
- These reads don't open the dialog window: right after Close the screen can still show the old dialog.

**Compacting.** While it runs, only the terminal's screen says so (`Compacting conversation…`, read by `statusLine`); Herdr says `working`, and the transcript gets `/compact` and a `compact_boundary` line once it's over. With `"precomputed": true` there it took milliseconds, so a sent `/compact` counts as compacting until it's in the activity (`compacting` in `main.js`). Until the next reply, `ctx` is the boundary's `postTokens` (what's left of the conversation) plus the estimated categories besides Messages, and `about` is true. Against 11 past compactions it came out 2 to 23% under the size of the next request, which also carries your new message.

**A click on a notification.** The card's own action (`agent.focus`) opens the agent's tab. While `shared("layout")` is the overview there is no tab to open: the card writes `shared("glance-overview:pick")` = `{id, address}` instead, and the overview selects that agent.

**A message sent mid-turn.** Claude Code writes it as `queue-operation` (`enqueue`, then `remove` or `dequeue`) and, when it takes it up during the turn, as an `attachment` of type `queued_command`, not as a user message. `probe.py` shows it as a Task from the enqueue on. Skip `isMeta` ones (reminders that repeat old messages), other `commandMode`s (task notifications) and origins other than `human`.

**Shell commands.** `hc send <addr> "! <command>"` runs it in Claude Code's shell mode (several lines too). The box shows the mode whenever its text starts with `!`, for Claude Code only and not while it asks.
- Never send a bare `!`: it leaves the terminal in shell mode, and the next message runs as a command.
- Never join a `!` or `/` command with other queued messages: each is a send of its own, a second apart. Claude Code queues them in order.
- In the transcript: `<bash-input>` when it starts, `<bash-stdout>…<bash-stderr>` (HTML-escaped) when it ends. `probe.py` makes them one Bash step with `own: true`.

**Slash commands.** `probe.py commands <cwd>` lists `commands/*.md` and `skills/*/SKILL.md` (frontmatter name and description) of the project's and the user's `.claude`, synced skills (as `anthropic-skills:`), and enabled plugins (`plugin:name`, user scope or installed for that folder). The overview adds Claude Code's built-in commands and filters on the typed `/word`: names starting with it first, then names or descriptions holding it. In transcripts, a record with `rowSource: "local"` or `<local-command-stdout>` is Claude Code's own output, and `<command-name>` is the command you typed.

**Dialogs (`/mcp`, `/plugin`, `/model`…).** Claude Code still reports `idle` (or `working`) while one is open, so only the screen tells: `hc read` shows a `▔` line with no input box (`─` line, then `❯`) under it (`dialogOpen` in `prompt.js`).
- The overview looks for a few seconds after a slash command, after selecting an agent, when a queued command went out and when a turn ends; then once a second while a dialog is open.
- It shows the agent's terminal in the same window as a plain Terminal. `pane.focus` doesn't reach a terminal in a window, so the title bar takes the keyboard and passes each key on with `terminal.send_key`.
- Close presses Esc only while the screen still shows the dialog: one Esc too many stops the agent's turn.
- Letters typed in a dialog (a search) count as an unsent draft for `hc`, which then holds `hc send` for up to 60 s. Once the dialog is gone and the input box is empty, `hc keys <t> ctrl+u` clears that.
- Before any `hc send`, and in the queue's waiter, check that no dialog is open: the text would be typed into it.

**Ports.** `ports.js` runs `ss -ltnpH` on that machine (only sockets with a process, so only its user's), takes a name and `ps -o args=` per pid, and drops Claude Code's and VS Code Server's. Forward: the first free local port from the same number (`nc -z`), then `nohup ssh -N -o BatchMode=yes -o ExitOnForwardFailure=yes -o ServerAliveInterval=30 -L <local>:127.0.0.1:<port> [-p P] user@host &` from `hc machine ls`'s `ssh://` target. Its pid is kept in shared state; `kill -0` every poll drops forwards whose ssh ended.

**Watch out.**
- GPUI's `bg()` takes a colour, not a gradient: the sky and the room light are stepped bands.
- `exec` waits for every inherited output to close, so the queue's waiter is started with `nohup … </dev/null >/dev/null 2>&1 &`.

**Done when** `herdr-app check` passes for `glance-overview`. The Overview button opens the layout. A Claude Code agent asking a question shows its choices, and a click answers it.

