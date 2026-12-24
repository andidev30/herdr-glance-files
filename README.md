# Glance: Files and Agents for Herdr

Two panels and an overview for the [Herdr](https://herdr.dev) desktop app, on the tab bar's right:

- **Glance Files:** a Files panel that feels like VS Code's explorer. The tree shows Material Icon Theme icons and git marks. A click opens the file in a preview tab, which the next click reuses. Files on another machine can be edited and saved too.
- **Glance Agents:** the focused Claude Code agent as a small pixel-art office, with its subagents at desks and its background shells as terminals. Click anyone to see what they're doing.
- **Agents overview:** every computer Herdr is connected to, as a pixel city at night, in a layout of its own. Answer an agent's question, send it a message or a slash command, or forward a dev server's port to this Mac.

What changed and when: [CHANGELOG.md](CHANGELOG.md).

## Glance Files

![Glance Files](preview.png)

- **Tree:** the focused pane's folder, one folder at a time.
  - Material Icon Theme icons, with open-folder icons when expanded.
  - `M` / `A` / `D` git letters.
  - An eye button that hides dotfiles.
- **Preview tabs, like VS Code:** a single click opens the file in a slanted preview tab, and the next single click replaces it.
  - A double-click (on the file or on the tab), switching to Edit, or typing keeps the tab.
- **Reading first:** every file opens as a preview.
  - Code is colored, with line numbers.
  - Markdown is rendered, and YAML frontmatter shows as a properties card instead of a run-on paragraph.
- **Editing:** **Edit** or `cmd-shift-v` switches to the editor, and `cmd-s` saves.
  - Works for files on remote Herdr machines (over ssh) too.
  - A save checks the file first: if an agent changed it meanwhile, you choose Overwrite or Reload.
- **Right-click menu:** open, open with default app, Reveal in Finder, copy path / relative path / name, and new terminal here.

## Glance Agents

An **Agents** button beside Files and Changes opens a small pixel-art office for the focused Claude Code agent. Its badge counts the subagents and background shells still running.

<img src="preview-agents.png" alt="Glance Agents: the office with four subagents at work, two background shells and three on the lounge sofa, and one subagent's activity below" width="500">

- **The main agent** sits at the front desk: typing while it works, dozing while it waits for you. A board beside it counts who's working, the shells and who's done.
- **Subagents** get a briefing at the meeting table, walk to a desk of their own, and walk over to the lounge sofa when they finish. A desk stands only while someone works at it.
- **Background shells** are retro terminals.
- **Click anyone** to see it in the card under the office:
  - the task it was given, and each step (Read, Grep, Edit, Bash…) with its output or diff;
  - for a shell, its command and live output.
- **Many agents:** desks scroll past three rows, shells scroll sideways, and the lounge lists everyone who finished.
- **Layout:** the office fills the panel's width. Drag the bar under it to give the card more room; double-click the bar to reset.
- **Remote agents:** works for agents on remote Herdr machines too. It reads only while the panel is shown.
- **Light on the CPU:** the office moves in pixel-art steps, four a second, only while someone works and the Herdr window is in front. Otherwise it stands still.

It needs `python3` on the machine where Claude Code runs.

## Agents overview

The **Overview** button on the tab bar opens a layout of its own. Its badge counts the agents waiting for you.

- **A building for each computer**, with its name in neon. An offline one has its lights off.
- **A room for each folder.** Each agent sits at a desk with its subagents beside it, on a rug in its app's color (Claude Code, Codex, Pi…). Background shells sit on the counter below.
- **New agent:** + New (top right, or on a room, which fills in its computer and folder) asks for a building, an agent, a folder and a first task. **Browse** picks the folder: the macOS picker on this Mac, a list of that machine's folders on another one (click to go in, `..` to go up). It lists what Herdr's own New menu lists: Terminal, the agents installed on that machine, and two that aren't (greyed out). The agent starts in a new space, shows in its room at once and is selected. One that hasn't reported to Herdr yet, such as Codex waiting for you to sign in, opens as its live terminal. A plain **Terminal** shows on that room's counter, and a click opens it, live, over the right panel (End stops it).
- **Needs you:** agents waiting for an answer are listed at the top.
  - A Claude Code question shows with its choices, and a click answers it in the agent's terminal. Several questions come one at a time, with a tab for each, as in the terminal: tick boxes where it allows several answers, then Next, and Submit at the end. **< Back** goes to the question before; your earlier answer is marked. The last choice opens a box for your own answer (what you type in the message box goes there too), and a permission's "No, and tell Claude…" does the same. The card follows the agent's screen (`hc read`, once a second while it asks), so it always matches what the terminal shows.
  - A permission request shows its command, with Yes / Yes, don't ask again / No.
- **Click anyone** to see their activity, as in the Agents panel: every step with its output and diffs.
  - Under its name: the model, how full its context is (of the size where Claude Code compacts by itself, as `/context` counts it: 400k by default on models with a 1M window, or what you set with `/autocompact`), and **Compact**, which sends `/compact` (queued while it works). Click the bar for what fills it: messages, tools, system prompt, skills, memory files and so on (estimates, within about 1k of `/context`).
  - Its latest reply opens in full; earlier long ones show their start and a Show more.
  - Drag across what it said or a step's output to select it, then **Copy selection** (above the steps) puts it on the clipboard.
  - While it works, the line under the steps is the one from its terminal (`✻ Forming… 17s · ↓ 1.7k tokens`), so you see it think before the first step. Background shells it started are listed there by name, also once it's done; a click opens one's output. Think steps show only when Claude Code keeps the text of its thinking, which it often doesn't.
  - A slash command's own output shows as **Cmd**, not as a message from you.
  - Start a message to Claude Code with `!` to run it as a shell command in the agent's folder, as in its terminal. The box turns pink and Send becomes **Run**; the command and its output show in the activity, and the agent sees them too.
- **Message a main agent** in a multi-line box: the text is typed into its terminal (`hc send`).
  - Enter sends and Shift+Enter starts a new line. While it works, Enter queues the message: a small process waits until the agent is done, then sends it, even if you leave the overview. Ctrl+Enter sends now, and the Send button becomes **Stop** (Esc in its terminal).
  - Typing `/` lists Claude Code's commands as you type, with that agent's skills and plugin commands (from its machine and folder): Up and Down choose, Tab or Enter fills it in, Esc closes the list.
  - A command that opens a dialog (`/mcp`, `/plugin`, `/model`, `/config`…) shows it live over the panel, also while the agent works. Use it with the keys it shows; it goes when the dialog closes, or press **Close**.
  - While it asks, what you type goes in as its own answer.
  - Paste an image (Cmd-V) into the box to send it along: it's copied beside the agent (`hc put`) and its path goes in the message.
  - **End agent** (click twice) ends it with its subagents and shells.
- **A shell's page:** a shell that serves a page (`localhost:3000` in its output) shows that address, with **Copy URL**. On another machine it's that machine's localhost: **Forward** brings it to this Mac.
- **Ports, as in VS Code:** **Ports** on another machine's sign lists the ports your processes listen on there (Docker's and the system's are left out), each with **Forward**. A forwarded port opens on this Mac as `localhost:<port>` (the next free number if that one is taken), only for you: it's `ssh -N -L` with your ssh key, nothing is opened to the network. Open, Copy and Stop sit beside it, and any other port can be forwarded by number. Forwards keep running until you stop them.
- **Files and Changes:** two buttons on the top bar open a column on the right with the selected agent's folder, on its computer.
  - Select another agent and the column follows. Drag its edge to resize it.
  - A file opens in a window over the city, with the same preview, Edit and save as a file tab. The next file you click shows in that window; Close or Esc closes it.
  - With unsaved changes it asks first. If you switch layouts instead, the text is kept until you open that file again.
  - **Changes** lists the uncommitted files with their diffs, and commits them all (`git add -A`, then `git commit`).
- **Switch** returns to the layout you came from.
- **Resize:** drag the bar between the city and the panel (double-click it for the default width); it's remembered. The message box grows as you type.
- **Pixel notifications:** Herdr's toasts in the bottom corner (an agent finished, an agent needs you) become small night-city cards. Each card shows that agent's face, a "Done!" or "Needs you" tag, and its folder and computer. A click goes to the agent: its tab, or in the overview the agent itself, selected in the city. They stack at the bottom left (once the overview has been opened, so it knows the window's size; until then they stay at Herdr's bottom right). The layout's `"toast": "glance-overview"` turns them on.

It reuses `glance-agents`' `probe.py`.

## Install

Ask your agent:

> Read ~/.config/herdr-app/AGENTS.md, then add this mod: herdr.dev/mods/andidev30/herdr-glance-files

Or clone this repo and run the script. It backs up what it replaces, merges `keys.json` without touching keys you already use, checks every mod, and switches to a copy of your layout that uses Glance:

```sh
git clone https://github.com/andidev30/herdr-glance-files && cd herdr-glance-files
./sync.sh install
```

Back to your own layout: `cmd-shift-l`, then pick it.

To do it by hand:
1. Copy the folders in `mods/` to `~/.config/herdr-app/mods/`. Keep your own `better-icons` if you already have it: it's the same pack.
2. Merge `keys.json` into yours.
3. In a clone of your layout, change `"mod": "files"` to `"glance-files"` and `"mod": "sheet-tabs"` to `"glance-tabs"`.
4. In the stack that holds the Files block, add `{"id": "glance-agents", "type": "block", "content": {"mod": "glance-agents", "props": {"bare": true}}}`.
5. Copy `extras/agents-overview.json` (the Agents overview's layout) to `~/.config/herdr-app/layouts/`.
6. For the pixel notifications, add `"toast": "glance-overview"` at the top of your layout.

## Updating the icons

`mods/better-icons` is [munza's Better Icons](https://github.com/munza/herdr-mods/tree/main/better-icons), bundled unchanged. To pull its latest version (and the matching `file-icons.js`):

```sh
./sync.sh update-icons
```

## What it runs

| Mod | Runs | Network | Writes |
|---|---|---|---|
| `glance-files` | `sh`, `git status` and `git rev-parse` (here or on the space's machine), and `open` on Cmd-click | none | nothing |
| `glance-menu` | `open` / `open -R` | none | nothing |
| `glance-agents` | `python3 -c` with its `probe.py` (here or on the agent's machine) every few seconds while the panel is shown. It only reads: `~/.claude/sessions`, the session's transcripts under `~/.claude/projects`, the shell output files Claude Code writes under `/tmp/claude-<uid>`, and for a shell you open whose command sends its output to a file (`> run.log`), the end of that file | none | nothing |
| `glance-overview` | `python3 -c` with `glance-agents`' `probe.py` (on each machine with a Claude Code agent) every 3 seconds while the overview is shown, reading what that row says plus pending questions; `hc read` once a second while the selected agent asks, to show its prompt, or works, to show what it's doing, and around a slash command, to show its dialog; `hc keys` / `hc send` when you answer or send a message; `probe.py commands` once a minute per agent folder while you type `/` (it reads the skill and command files' names and descriptions); `ss` and `ps` on another machine when you open its Ports; `ssh -N -L` for each forwarded port, and `nc -z` to find a free local port; `ps` to find a queued message's waiter; `pbcopy` for Copy URL and Copy selection | a small `sh` waiter per agent with queued messages, which ends once it sends them; one `ssh` per forwarded port, until you stop it | pasted images under `~/.config/herdr-app/data/glance-overview/`, removed after a day |
| `glance-changes` | `git status`, `git diff` and `git rev-parse` (here or on the agent's machine), and `git add -A` and `git commit` when you press Commit | none | the commit |
| `glance-viewer` | `hc exec --on <machine> -i` to save remote files, and `pbcopy` as a clipboard fallback | none | the file you save; a temporary copy under `~/.config/herdr-app/data/glance-viewer/`, removed after each remote save |

`glance-tabs` and `better-icons` run no programs.

The remote save stages the text beside the file (`mktemp`), then copies it over the file in place, so mode, owner and symlinks are kept. It checks the file before and after writing. A write by someone else in the same instant can still slip between the two checks.

## Credits

- **[mchlkim/herdr-file-explorer](https://github.com/mchlkim/herdr-file-explorer) (MIT):** the File Explorer mods `glance-files`, `glance-viewer` and `glance-menu` grew from.
- **[munza/herdr-mods](https://github.com/munza/herdr-mods) (Apache-2.0):** Better Icons, bundled unchanged. See `licenses/`.
- **[Material Icon Theme](https://github.com/material-extensions/vscode-material-icon-theme) (MIT):** the icons. See `mods/better-icons/LICENSE-material-icon-theme.txt`.
- **[haowjy/herdr-file-viewer](https://github.com/haowjy/herdr-file-viewer):** the idea of saving remote files through `hc exec -i`, rewritten here in plain `sh`.
- **Herdr's shipped `sheet-tabs` and `changes` 0.1.21:** `glance-tabs` and `glance-changes` are clones of them.
- **[Lucide](https://lucide.dev) (ISC):** the robot icon on the Agents button and the building icon on the Overview button. The office's and the city's pixel art is drawn for this repo.
- **[Silkscreen](https://github.com/googlefonts/silkscreen) (OFL-1.1):** the overview's pixel font, bundled in `mods/glance-overview/fonts/` with its license.

Built and used with Herdr 0.1.21 on macOS. MIT, see [LICENSE](LICENSE).
