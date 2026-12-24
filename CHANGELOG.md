# Changelog

## 2026-12-24: Long messages in full

- Fixed: the activity cut every message at 1,200 characters without saying so (thinking at 600), also when it was opened in full. A reply now shows to its end. One past 20,000 characters says how much is missing.
- The Agents overview's layout file moved from `layouts/` to `extras/`, so that herdr.dev lists this repo with its mods. `./sync.sh install` works as before.

## 2026-12-24: What the agent is doing right now

- While a Claude Code agent works, a line under its activity shows what its terminal says: `✻ Forming… 17s · ↓ 1.7k tokens`. It shows right after you send a message, before the first step, when it used to look as if nothing happened. A subagent shows Thinking… or Working….
- Compacting shows: `✻ Compacting conversation… 17s` under the activity, **Compacting** as the agent's status and on the button. It shows as soon as you send `/compact`, also when Claude Code had the summary ready and it takes no time.
- The activity says when the context was compacted and how big it was (`Compacted, was 330k tokens`), also when Claude Code did it by itself, which didn't show at all.
- Fixed: after compacting, the context bar kept the old size until the agent's next reply. It now drops within seconds, to an estimate marked `~`; the next reply gives the exact size.
- Fixed: the context bar went away while the agent worked on its first reply after compacting, and could show 0 after a reply that counted no tokens.
- Fixed: terminal color codes showed as text (`[2mCompacted…[22m`) in the output of slash commands and `!` commands.
- A click on a notification selects its agent in the city. In other layouts it opens the agent's tab, as before; the overview has no tabs, so there it seemed to do nothing.
- The agent's background shells are listed under its activity, by name. A click opens the shell's output.
- A shell's page shows its title and full command. When the command sends its output to a file (`… > run.log 2>&1`), the page shows the end of that file; it used to say Reading… forever.
- Fixed: a message sent while Claude Code works (Ctrl+Enter) didn't show in the activity. It shows at once as a Task, marked as waiting until the agent takes it up.
- Fixed: an agent that was done but had left a background shell running showed as Working. It now shows as Done and takes a message at once instead of queueing it.
- Fixed: a message queued for an agent with a background shell or subagent was dropped, though the overview said it was sent.

## 2026-12-24: Shell commands in the message box

- A message to Claude Code that starts with `!` is a shell command, as in its terminal: the box turns pink, its title says Shell command, and Send becomes **Run**. Delete the `!` and it's a message again.
- The activity shows these commands as Bash steps (`! git status`) with their output, instead of raw `<bash-input>` text.
- Fixed: a lone `!` was sent and left the agent's terminal in shell mode, so the next message ran as a command. It's no longer sent.
- Fixed: queued messages were sent as one text, so words queued after a `!` command would have run in the shell too. `!` and `/` commands now go on their own, in order.

## 2026-12-24: Browse folders on other machines

- New agent: **Browse** now shows for every building, not only This Mac. On another machine it lists that machine's folders in the popup: click one to go in, `..` to go up, and the folder box follows. This Mac keeps the macOS picker.
- With the list open, Enter in the folder box goes to the folder you typed, or the nearest one above it that exists.

## 2026-12-24: Files and Changes in the Agents overview

- The overview's top bar has **Files** and **Changes** buttons. Each opens a column on the right, in the night palette; drag its edge to resize it.
- Both follow whoever you select in the city: that agent's folder, on its computer.
- The overview has no tabs, so a file opens in a window over the city. The next file you click shows in the same window, and Close or Esc closes it.
- Unsaved changes: clicking another file or closing asks first (Save / Don't save / Cancel). Switching layouts closes the window but keeps the text, and opening the file again brings it back.
- Files' "New terminal here" starts a terminal in the overview, in that folder's room.
- New mod `glance-changes`: Herdr's Changes panel, following the overview's selection. Other layouts keep Herdr's own.
- The agent panel gives way when the column opens, so the city keeps its room; a terminal open over the panel moves with it.
- Fixed: `/mcp`, `/plugin`, `/model`, `/config` and the other commands that open a dialog seemed to do nothing. The dialog opened in the agent's terminal, where the overview didn't show it.
  - The agent's terminal now shows live over the panel while a dialog is open, with the keyboard on it, and goes when the dialog closes. **Close** leaves it too.
  - They open while the agent works, instead of waiting in the queue.
  - A message is no longer typed into an open dialog: a sent one stays in the box, a queued one waits for the dialog to close.
- Fixed: **Ports** didn't open when no message draft was kept.
- Fixed: the context bar took every model without `[1m]` for a 200k one, then jumped to 1M past 200k. It now knows each model's window, and counts against the size where Claude Code compacts by itself (400k by default on 1M models), as `/context` does.
- The context bar shows what fills the context, in Claude's colors. Click it for the list, as Claude's own Context popover: every category with its size and share, the autocompact buffer and free space, and the MCP tools, memory files, agents and skills behind them. `probe.py context <pid>` reads it from the transcript, so nothing is typed into the agent; the categories are estimates, the total is real.
- `sync.sh install` leaves the overview's layout as it is when it's the one on show.

## 2026-12-24: Agents overview

New layout: **Agents overview**, opened from the tab bar's Overview button.

- Every connected computer is a building, every folder a room, and every agent a person at a desk with its subagents and shells. It's a pixel city at night, in the Silkscreen font.
- **Needs you** lists the agents waiting for you. Answer a Claude Code question or permission request with a click.
- Questions follow the agent's screen: several questions as tabs, tick boxes, Next and Submit, **< Back**, and a box for your own answer (also for a permission's "tell Claude what to do").
- The panel shows the selected agent's activity, the same steps as the Agents panel. Its latest reply opens in full, and text can be selected and copied (Copy selection).
- Under the agent's name: the model, how full its context is, and a **Compact** button.
- Agents panel: the Activity and Files changed tabs are gone; the card shows the steps, with each edit's diff.
- Message a main agent from the panel (`hc send`). While it works, messages queue until it's done (Ctrl+Enter sends now), and Send becomes a Stop square (Esc).
- A shell that serves a page shows its address, with Copy URL.
- Slash commands: typing `/` in the message box lists Claude Code's commands and the agent's skills; a command's own output shows as Cmd, not as a message from you.
- Ports, as in VS Code: forward another machine's ports to this Mac through ssh, from its sign or a shell's page.
- New agent popup: building, agent (or a plain Terminal, which stays in its room and opens live over the right panel), folder and first task. Each room has a **+ New** button that fills in its computer and folder. The agent list matches Herdr's New menu, and an agent that hasn't reported yet (Codex at its sign-in) shows in its room and opens as its terminal.
- `probe.py` gains a `many` mode (several sessions in one call, with each shell's local URL, the pending question or permission, and the model and context use) and a `commands` mode (the slash commands and skills an agent knows).
- Paste an image into the message box (Cmd-V): it's copied beside the agent and sent as a path.
- Pixel notifications: Herdr's toasts drawn as night-city cards with the agent's face, folder and computer, stacked at the bottom left (`"toast": "glance-overview"` in the layout).
- `sync.sh install` also copies `layouts/agents-overview.json`, and sets the layout's toast to `glance-overview` when it has none.

## 2026-12-24: Glance Agents

New panel: **Agents**, beside Files and Changes on the tab bar.

- The focused Claude Code agent as a pixel-art office:
  - the main agent at the front desk;
  - subagents at desks while they work, after a briefing at the meeting table;
  - finished subagents on the lounge sofa;
  - background shells as retro terminals.
- A card under the office shows whoever you click:
  - the task and every step, with output and diffs;
  - the files changed, merged per file;
  - for a shell, its command and live output.
- Many agents: desks scroll past three rows, shells scroll sideways, and the lounge lists everyone who finished.
- The office fills the panel's width. A bar under it resizes the office against the card; double-click the bar to reset.
- Works for agents on remote Herdr machines. `probe.py` runs there through herdr-core and only reads `~/.claude` and Claude Code's shell output.
- Polls only while the panel is shown. The office moves in 4 fps steps, and only while someone works and the window is in front.
- The Agents button's badge counts the focused agent's subagents and shells still running.
- `sync.sh install` installs it and adds the Agents block to the stack that holds Files.

## 2026-12-23: Glance Files

First release.

- `glance-files`: the Files panel, with Material Icon Theme icons (munza's Better Icons) and git letters.
- `glance-viewer`: a VS Code-style preview tab.
  - Code is colored and Markdown rendered, with frontmatter shown as a properties card.
  - Editing and saving work on remote machines too.
- `glance-menu`: the right-click menu.
- `glance-tabs`: the tab bar, with slanted preview tabs.
