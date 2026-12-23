# Changelog

## 2026-12-24: Agents overview

New layout: **Agents overview**, opened from the tab bar's Overview button.

- Every connected computer is a building, every folder a room, and every agent a person at a desk with its subagents and shells. It's a pixel city at night, in the Silkscreen font.
- **Needs you** lists the agents waiting for you. Answer a Claude Code question or permission request with a click.
- The panel shows the selected agent's activity, the same steps as the Agents panel.
- Agents panel: the Activity and Files changed tabs are gone; the card shows the steps, with each edit's diff.
- Message a main agent from the panel (`hc send`). While it works, messages queue until it's done (Ctrl+Enter sends now), and Send becomes a Stop square (Esc).
- A shell that serves a page shows its address, with Copy URL.
- Slash commands: typing `/` in the message box lists Claude Code's commands and the agent's skills; a command's own output shows as Cmd, not as a message from you.
- Ports, as in VS Code: forward another machine's ports to this Mac through ssh, from its sign or a shell's page.
- New agent popup: building, agent (or a plain Terminal, which stays in its room and opens live over the right panel), folder and first task. Each room has a **+ New** button that fills in its computer and folder.
- `probe.py` gains a `many` mode: several sessions in one call, with each shell's local URL and the pending question or permission.
- Paste an image into the message box (Cmd-V): it's copied beside the agent and sent as a path.
- Pixel notifications: Herdr's toasts drawn as night-city cards with the agent's face (`"toast": "glance-overview"` in the layout).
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
