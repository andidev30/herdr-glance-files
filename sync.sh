#!/bin/sh
# Glance Files, Glance Agents and the Agents overview: install, keep in step and update, for the Herdr desktop app.
#   ./sync.sh install        copy the mods into ~/.config/herdr-app (backing up what they replace),
#                            merge keys.json, check every mod, and switch to a layout that uses them
#   ./sync.sh save           copy the live mods from ~/.config/herdr-app back into this repo
#   ./sync.sh update-icons   fetch the latest better-icons pack from github.com/munza/herdr-mods
set -eu
HERE=$(cd "$(dirname "$0")" && pwd)
APP=${HERDR_APP_HOME:-$HOME/.config/herdr-app}
MODS="glance-files glance-viewer glance-menu glance-tabs glance-agents glance-overview glance-changes"
LAYOUTS="agents-overview"   # kept in extras/: with a layouts/ folder herdr.dev takes the repo for a layout and leaves it out of its mods
ICONS=better-icons
ICONS_REPO=https://github.com/munza/herdr-mods.git
# Herdr writes gpui-kit.d.ts and jsconfig.json into every mod folder itself.
copy() { rsync -a --delete --exclude gpui-kit.d.ts --exclude jsconfig.json --exclude '.*' "$1/" "$2/"; }

install() {
  command -v herdr-app >/dev/null || { echo "herdr-app not found: install the Herdr desktop app first"; exit 1; }
  BACKUP="$HOME/.config/herdr-app-backups/glance-$(date +%Y%m%d-%H%M%S)"
  mkdir -p "$BACKUP/mods" "$APP/mods" "$APP/layouts"
  for m in $MODS; do [ -d "$APP/mods/$m" ] && cp -R "$APP/mods/$m" "$BACKUP/mods/"; done
  [ -f "$APP/keys.json" ] && cp "$APP/keys.json" "$BACKUP/"
  for l in $LAYOUTS; do [ -f "$APP/layouts/$l.json" ] && mkdir -p "$BACKUP/layouts" && cp "$APP/layouts/$l.json" "$BACKUP/layouts/"; done
  for m in $MODS; do copy "$HERE/mods/$m" "$APP/mods/$m"; done
  # The overview is a layout of its own; the tab bar's Overview button opens it.
  for l in $LAYOUTS; do cp "$HERE/extras/$l.json" "$APP/layouts/$l.json"; done
  # better-icons is munza's shared pack: an installed copy is the same pack, so it stays.
  if [ -d "$APP/mods/$ICONS" ]; then echo "$ICONS already installed: kept"; else copy "$HERE/mods/$ICONS" "$APP/mods/$ICONS"; fi
  # Merge keys: add this repo's section; never replace a key bound globally.
  python3 -I - "$APP/keys.json" "$HERE/keys.json" <<'PY'
import json, os, sys
path, mine = sys.argv[1], json.load(open(sys.argv[2]))
keys = json.load(open(path)) if os.path.exists(path) else {}
for section, binds in mine.items():
    for key, action in binds.items():
        if key in keys.get("global", {}):
            print(f"skipped {key}: bound globally to {keys['global'][key]}")
            continue
        keys.setdefault(section, {})[key] = action
open(path, "w").write(json.dumps(keys, indent=2, ensure_ascii=False) + "\n")
PY
  for m in $MODS $ICONS; do herdr-app check "$APP/mods/$m" 2>&1 | grep -v 'stranded script tasks' || true; done
  layout
  echo "Backup of what was replaced: $BACKUP"
}

# Clones the layout on show (Herdr's own layouts are read-only), points its Files block and
# tab bar at Glance, and adds the Agents block beside Files. A layout that already uses
# glance-files only gets the Agents block if it lacks one (backed up first).
layout() {
  current=$(herdr-app status 2>/dev/null | python3 -I -c 'import json,sys; print(json.load(sys.stdin).get("layout",""))' 2>/dev/null || true)
  [ -n "$current" ] || { echo "Herdr isn't running: open it, then run ./sync.sh install again to set up the layout."; return; }
  # The overview comes ready made; it has the agents already, so no Agents block goes in.
  case " $LAYOUTS " in *" $current "*) echo "Layout $current is on show: installed as it is. For another layout, switch to it and run this again."; return ;; esac
  if grep -q '"mod": *"glance-files"' "$APP/layouts/$current.json" 2>/dev/null; then
    if grep -q '"mod": *"glance-agents"' "$APP/layouts/$current.json" && grep -q '"toast"' "$APP/layouts/$current.json"; then echo "Layout $current already uses Glance"; return; fi
    target="$current"
    cp "$APP/layouts/$current.json" "${BACKUP:-$APP/layouts}/$current.json.bak"
  else
    target="$current-glance"
    if [ ! -f "$APP/layouts/$target.json" ]; then
      herdr-app do layout.clone "{\"name\":\"$current\",\"as\":\"$target\"}" >/dev/null
      sleep 1
    fi
  fi
  python3 -I - "$APP/layouts/$target.json" <<'PY'
import json, sys
path = sys.argv[1]
layout = json.load(open(path))
swap = {"files": "glance-files", "sheet-tabs": "glance-tabs"}
agents = {"id": "glance-agents", "type": "block", "content": {"mod": "glance-agents", "props": {"bare": True}}}
def walk(node):
    if isinstance(node, dict):
        if node.get("mod") in swap: node["mod"] = swap[node["mod"]]
        for v in node.values(): walk(v)
        # The stack that holds Files gets an Agents block (the tab bar's Agents button selects it).
        kids = node.get("children")
        if node.get("type") == "stack" and isinstance(kids, list):
            mods = [(k.get("content") or {}).get("mod") for k in kids if isinstance(k, dict)]
            if "glance-files" in mods and "glance-agents" not in mods:
                kids.append(dict(agents, content=dict(agents["content"], props={"bare": True})))
    elif isinstance(node, list):
        for v in node: walk(v)
walk(layout)
# Notifications as pixel cards, unless the layout already chose its own toast mod.
layout.setdefault("toast", "glance-overview")
open(path, "w").write(json.dumps(layout, indent=2) + "\n")
PY
  if [ "$target" = "$current" ]; then
    echo "Added Glance Agents and the pixel notifications to layout $current."
  else
    herdr-app do layout.switch "{\"name\":\"$target\"}" >/dev/null
    echo "Switched to layout $target. Back to $current: cmd-shift-l, then $current."
  fi
}

save() {
  mkdir -p "$HERE/mods"
  for m in $MODS $ICONS; do copy "$APP/mods/$m" "$HERE/mods/$m"; done
  mkdir -p "$HERE/extras"
  for l in $LAYOUTS; do cp "$APP/layouts/$l.json" "$HERE/extras/$l.json"; done
  python3 -I - "$APP/keys.json" "$HERE/keys.json" <<'PY'
import json, sys
keys = json.load(open(sys.argv[1]))
mine = {k: v for k, v in keys.items() if k == "mod:glance-viewer"}
open(sys.argv[2], "w").write(json.dumps(mine, indent=2, ensure_ascii=False) + "\n")
PY
  echo "Saved. Review with: git -C \"$HERE\" status"
}

# better-icons wants every mod's copy of file-icons.js identical to its own, so those update too.
update_icons() {
  tmp=$(mktemp -d)
  trap 'rm -rf "$tmp"' EXIT
  git clone -q --depth 1 --filter=blob:none --sparse "$ICONS_REPO" "$tmp/repo"
  git -C "$tmp/repo" sparse-checkout set better-icons/mods/better-icons >/dev/null
  src="$tmp/repo/better-icons/mods/better-icons"
  [ -f "$src/icons.json" ] || { echo "better-icons not found in $ICONS_REPO"; exit 1; }
  before=$(python3 -I -c 'import json,sys; print(json.load(open(sys.argv[1])).get("source"))' "$HERE/mods/$ICONS/icons.json" 2>/dev/null || echo none)
  after=$(python3 -I -c 'import json,sys; print(json.load(open(sys.argv[1])).get("source"))' "$src/icons.json")
  copy "$src" "$HERE/mods/$ICONS"
  for m in glance-files glance-viewer; do cp "$src/file-icons.js" "$HERE/mods/$m/file-icons.js"; done
  echo "Icons: $before -> $after (munza/herdr-mods $(git -C "$tmp/repo" rev-parse --short HEAD))"
  if [ -d "$APP/mods/$ICONS" ]; then
    copy "$HERE/mods/$ICONS" "$APP/mods/$ICONS"
    for m in glance-files glance-viewer; do [ -d "$APP/mods/$m" ] && cp "$src/file-icons.js" "$APP/mods/$m/file-icons.js"; done
    echo "Installed copy updated too."
  fi
}

case "${1:-}" in
  install) install ;;
  save) save ;;
  update-icons) update_icons ;;
  *) sed -n '2,6p' "$0"; exit 2 ;;
esac
