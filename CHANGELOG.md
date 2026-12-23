# Changelog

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
