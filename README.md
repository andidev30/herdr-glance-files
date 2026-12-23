# Glance Files

A Files panel for the [Herdr](https://herdr.dev) desktop app that feels like VS Code's explorer. The tree shows Material Icon Theme icons and git marks. A click opens the file in a preview tab, which the next click reuses. Files on another machine can be edited and saved too.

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
| `glance-viewer` | `hc exec --on <machine> -i` to save remote files, and `pbcopy` as a clipboard fallback | none | the file you save; a temporary copy under `~/.config/herdr-app/data/glance-viewer/`, removed after each remote save |

`glance-tabs` and `better-icons` run no programs.

The remote save stages the text beside the file (`mktemp`), then copies it over the file in place, so mode, owner and symlinks are kept. It checks the file before and after writing. A write by someone else in the same instant can still slip between the two checks.

## Credits

- **[mchlkim/herdr-file-explorer](https://github.com/mchlkim/herdr-file-explorer) (MIT):** the File Explorer mods `glance-files`, `glance-viewer` and `glance-menu` grew from.
- **[munza/herdr-mods](https://github.com/munza/herdr-mods) (Apache-2.0):** Better Icons, bundled unchanged. See `licenses/`.
- **[Material Icon Theme](https://github.com/material-extensions/vscode-material-icon-theme) (MIT):** the icons. See `mods/better-icons/LICENSE-material-icon-theme.txt`.
- **[haowjy/herdr-file-viewer](https://github.com/haowjy/herdr-file-viewer):** the idea of saving remote files through `hc exec -i`, rewritten here in plain `sh`.
- **Herdr's shipped `sheet-tabs` 0.1.21:** `glance-tabs` is a clone of it.

Built and used with Herdr 0.1.21 on macOS. MIT, see [LICENSE](LICENSE).
