# Glance agents probe: reads one Claude Code session from disk and prints JSON.
# Runs on the machine where Claude runs (herdr passes it as `python3 -c`), read-only.
#   summary <pid> <shell ids,>   the session, its subagents and the given background shells
#   steps   <pid> <main|agentId> one agent's timeline
#   shell   <pid> <shellId>      a background shell's command and the end of its output
#   many    <pid:shellId+shellId,...>  a short summary of several sessions at once (the overview)
import glob, json, os, re, sys
from datetime import datetime

HOME = os.path.expanduser("~")
CLAUDE = os.environ.get("CLAUDE_CONFIG_DIR") or os.path.join(HOME, ".claude")
MAX_STEPS = 300


def out(v):
    sys.stdout.write(json.dumps(v, separators=(",", ":")))
    sys.exit(0)


def ms(ts):
    try:
        return int(datetime.fromisoformat(ts.replace("Z", "+00:00")).timestamp() * 1000)
    except Exception:
        return None


def tail_lines(path, size):
    """The last complete lines within `size` bytes."""
    try:
        with open(path, "rb") as f:
            f.seek(0, 2)
            end = f.tell()
            f.seek(max(0, end - size))
            data = f.read()
    except OSError:
        return []
    lines = data.split(b"\n")
    if end > size:
        lines = lines[1:]
    res = []
    for l in lines:
        if not l.strip():
            continue
        try:
            res.append(json.loads(l))
        except Exception:
            pass
    return res


def first_turn(path):
    """The first user or assistant line (attachments copied from the parent come first)."""
    try:
        with open(path, "rb") as f:
            for _ in range(200):
                l = f.readline()
                if not l:
                    break
                try:
                    d = json.loads(l)
                except Exception:
                    continue
                if d.get("type") in ("user", "assistant"):
                    return d
    except OSError:
        pass
    return {}


def session(pid):
    try:
        s = json.load(open(os.path.join(CLAUDE, "sessions", f"{pid}.json")))
    except Exception:
        out({"error": "no-session"})
    sid = s.get("sessionId")
    found = glob.glob(os.path.join(CLAUDE, "projects", "*", f"{sid}.jsonl"))
    s["transcript"] = found[0] if found else None
    s["base"] = found[0][:-6] if found else None
    return s


def rel(p, cwd):
    if not isinstance(p, str):
        return ""
    for c in (cwd or "", HOME):
        if c and p.startswith(c.rstrip("/") + "/"):
            return p[len(c.rstrip("/")) + 1:]
    return p


def short(name):
    if name.startswith("mcp__"):
        return "MCP"
    return {"Task": "Agent", "MultiEdit": "Edit", "NotebookEdit": "Edit", "TodoWrite": "Todo", "WebFetch": "Web", "WebSearch": "Web",
            "ToolSearch": "Tools", "TaskStop": "Stop", "TaskOutput": "Bash", "SubagentHandback": "Report", "BashOutput": "Bash", "KillShell": "Bash", "Monitor": "Watch"}.get(name, name)


def label(name, inp, cwd):
    """One line for a tool call."""
    inp = inp if isinstance(inp, dict) else {}
    if name in ("Read", "Write", "Edit", "MultiEdit", "NotebookEdit"):
        return rel(inp.get("file_path") or inp.get("notebook_path"), cwd)
    if name == "Grep":
        p = rel(inp.get("path"), cwd)
        return f'"{inp.get("pattern", "")}"' + (f" in {p}" if p else "")
    if name == "Glob":
        return inp.get("pattern", "")
    if name in ("Bash", "Monitor"):
        return (inp.get("command") or "").strip().split("\n")[0][:300]
    if name in ("Agent", "Task"):
        return inp.get("description") or (inp.get("prompt") or "")[:120]
    if name == "SubagentHandback":
        return (inp.get("message") or "").strip().split("\n")[0][:200]
    for v in inp.values():
        if isinstance(v, str) and v.strip():
            return v.strip().split("\n")[0][:200]
    return ""


def clip(lines, n=24, w=220):
    res = [l[:w] for l in lines[:n]]
    if len(lines) > n:
        res.append(f"… {len(lines) - n} more lines")
    return res


def result_text(c):
    if isinstance(c, str):
        return c
    if isinstance(c, list):
        return "\n".join(x.get("text", "") for x in c if isinstance(x, dict) and x.get("type") == "text")
    return ""


def finish(step, r, content, is_error):
    """Fills a step from its tool result."""
    name = step["name"]
    r = r if isinstance(r, dict) else {}
    text = result_text(content)
    if is_error:
        step["res"] = "error"
        cmd = ["$ " + l for l in (step.get("cmd") or "").split("\n")[:6]] if step.get("cmd") else []
        step["out"] = cmd + clip(text.split("\n"), 12)
        return
    if name == "Read":
        f = r.get("file") or {}
        body = f.get("content") if isinstance(f, dict) else None
        lines = (body if isinstance(body, str) else text).split("\n")
        n = f.get("numLines") if isinstance(f, dict) and f.get("numLines") else len(lines)
        step["res"] = f"{n} lines"
        step["out"] = clip(lines, 20)
    elif name in ("Edit", "MultiEdit", "Write", "NotebookEdit"):
        diff, add, dele = [], 0, 0
        for h in r.get("structuredPatch") or []:
            for l in h.get("lines") or []:
                if l.startswith("+"): add += 1
                elif l.startswith("-"): dele += 1
                diff.append(l)
        if not diff and name == "Write" and isinstance(r.get("content"), str):
            diff = ["+" + l for l in r["content"].split("\n")]
            add = len(diff)
        step["res"] = f"+{add} −{dele}" if dele else f"+{add}"
        step["diff"] = clip(diff, 60)
        step["created"] = r.get("type") == "create"
    elif name == "Grep":
        n = r.get("numFiles")
        if r.get("mode") == "content" or r.get("numLines"):
            step["res"] = f'{r.get("numLines", 0)} lines'
            step["out"] = clip((r.get("content") or text).split("\n"), 16)
        else:
            step["res"] = f"{n or 0} files"
            step["out"] = clip([rel(p, step.get("cwd")) for p in r.get("filenames") or []], 16)
    elif name == "Glob":
        names = r.get("filenames") or []
        step["res"] = f"{r.get('numFiles', len(names))} files"
        step["out"] = clip([rel(p, step.get("cwd")) for p in names], 16)
    elif name in ("Bash", "BashOutput"):
        if r.get("backgroundTaskId"):
            step["res"] = "in background"
            step["shell"] = r["backgroundTaskId"]
            return
        so = (r.get("stdout") or text or "").rstrip("\n")
        se = (r.get("stderr") or "").rstrip("\n")
        lines = (so + ("\n" + se if se else "")).split("\n") if (so or se) else []
        step["res"] = "interrupted" if r.get("interrupted") else r.get("returnCodeInterpretation") or (f"{len(lines)} lines" if len(lines) > 1 else lines[0][:40] if lines else "done")
        cmd = ["$ " + l for l in (step.get("cmd") or "").split("\n")[:6]] if step.get("cmd") else []
        step["out"] = cmd + clip(lines[-30:] if len(lines) > 30 else lines, 30)
    elif name == "Monitor":
        step["res"] = "watching"
        if r.get("taskId"):
            step["shell"] = r["taskId"]
    elif name in ("Agent", "Task"):
        step["res"] = step.get("type") or "subagent"
        if text:
            step["out"] = clip(text.split("\n"), 20)
    else:
        if text:
            step["out"] = clip(text.split("\n"), 12)
        step["res"] = "done"


def parse(lines, cwd, main):
    """Transcript lines -> timeline steps (oldest first)."""
    steps, pending = [], {}
    for d in lines:
        t = d.get("type")
        if t not in ("user", "assistant") or d.get("isMeta") or d.get("isCompactSummary"):
            continue
        at = ms(d.get("timestamp", "")) or 0
        c = (d.get("message") or {}).get("content")
        lc = d.get("cwd") or cwd
        if t == "user":
            if isinstance(c, str):
                s = c.strip()
                # A slash command you typed, and what Claude Code printed for it.
                if s.startswith("<command-name>"):
                    m = re.search(r"<command-name>(.*?)</command-name>", s, re.S)
                    g = re.search(r"<command-args>(.*?)</command-args>", s, re.S)
                    if m:
                        steps.append({"id": d.get("uuid"), "tool": "Task", "text": (m.group(1).strip() + " " + (g.group(1).strip() if g else "")).strip()[:1200], "at": at, "from": "From you" if main else None})
                    continue
                o = re.search(r"<local-command-std(?:out|err)>(.*?)</local-command-std(?:out|err)>", s, re.S)
                if o or d.get("rowSource") == "local":
                    s = (o.group(1) if o else s).strip()
                    if s:
                        steps.append({"id": d.get("uuid"), "tool": "Cmd", "text": s[:1200], "at": at})
                    continue
                if s and not s.startswith(("<", "Caveat:", "This session is being continued")):
                    steps.append({"id": d.get("uuid"), "tool": "Task", "text": s[:1200], "at": at, "from": "From you" if main else None})
                continue
            for x in c or []:
                if not isinstance(x, dict):
                    continue
                if x.get("type") == "tool_result":
                    st = pending.pop(x.get("tool_use_id"), None)
                    if st is not None and st["tool"] != "Result":
                        st["running"] = False
                        finish(st, d.get("toolUseResult"), x.get("content"), x.get("is_error"))
                elif x.get("type") == "text":
                    s = x.get("text", "").strip()
                    if s and not s.startswith("<") and not s.startswith("[Request interrupted"):
                        steps.append({"id": d.get("uuid"), "tool": "Task", "text": s[:1200], "at": at, "from": "From you" if main else None})
            continue
        for i, x in enumerate(c or []):
            if not isinstance(x, dict):
                continue
            k = x.get("type")
            if k == "tool_use":
                name = x.get("name", "")
                inp = x.get("input") or {}
                st = {"id": x.get("id"), "name": name, "tool": short(name), "text": label(name, inp, lc), "at": at, "running": True, "cwd": lc}
                if name in ("Agent", "Task"):
                    st["type"] = inp.get("subagent_type")
                if name in ("Bash", "Monitor") and inp.get("description"):
                    st["cmd"] = (inp.get("command") or "").strip()[:2000]
                    st["text"] = inp["description"].strip()[:200]
                    st["prose"] = True
                if name == "SubagentHandback":
                    st["tool"] = "Result"
                    st["text"] = (inp.get("message") or "").strip()[:2000]
                    st["running"] = False
                steps.append(st)
                pending[x.get("id")] = st
            elif k == "thinking" and (x.get("thinking") or "").strip():
                steps.append({"id": f'{d.get("uuid")}-{i}', "tool": "Think", "text": x["thinking"].strip()[:600], "at": at})
            elif k == "text" and (x.get("text") or "").strip():
                steps.append({"id": f'{d.get("uuid")}-{i}', "tool": "Say", "text": x["text"].strip()[:1200], "at": at})
    for s in steps:
        s.pop("cwd", None)
        s.pop("name", None)
        if s.get("running") and s.get("cmd"):
            s["out"] = ["$ " + l for l in s["cmd"].split("\n")[:6]]
        s.pop("cmd", None)
    return steps[-MAX_STEPS:]


def usage(lines, path=None):
    """Context size after the last reply: what the agent holds now."""
    if path and not any(d.get("type") == "assistant" for d in lines):
        lines = tail_lines(path, 1024 * 1024)
    for d in reversed(lines):
        u = (d.get("message") or {}).get("usage") if d.get("type") == "assistant" else None
        if u:
            return sum(u.get(k) or 0 for k in ("input_tokens", "output_tokens", "cache_read_input_tokens", "cache_creation_input_tokens"))
    return 0


def model_info(lines, path=None):
    """The model of the last reply, its context now (tokens sent with it plus its
    reply), and the window: 1M when the configured model says [1m] or it already
    holds more than 200k, else 200k."""
    if path and not any(d.get("type") == "assistant" for d in lines):
        lines = tail_lines(path, 1024 * 1024)
    for d in reversed(lines):
        m = d.get("message") or {}
        u = m.get("usage") if d.get("type") == "assistant" else None
        if not u or m.get("model") in (None, "<synthetic>"):
            continue
        ctx = sum(u.get(k) or 0 for k in ("input_tokens", "output_tokens", "cache_read_input_tokens", "cache_creation_input_tokens"))
        wide = ctx > 200_000
        try:
            # Only the "model" key of the settings is read.
            wide = wide or "[1m]" in str(json.load(open(os.path.join(CLAUDE, "settings.json"))).get("model") or "")
        except Exception:
            pass
        return {"model": m.get("model"), "ctx": ctx, "window": 1_000_000 if wide else 200_000}
    return None


def last_step(lines, cwd):
    for d in reversed(lines):
        if d.get("type") != "assistant":
            continue
        for x in reversed((d.get("message") or {}).get("content") or []):
            if isinstance(x, dict) and x.get("type") == "tool_use":
                n = x.get("name", "")
                lab = label(n, x.get("input"), d.get("cwd") or cwd)
                if n in ("Read", "Write", "Edit", "MultiEdit"):
                    lab = lab.split("/")[-1]
                return f"{short(n)} · {lab[:60]}"
    return None


def subagents(s, now):
    base = s.get("base")
    res = []
    if not base:
        return res
    metas = glob.glob(os.path.join(base, "subagents", "agent-*.meta.json"))
    items = []
    for m in metas:
        j = m[:-len(".meta.json")] + ".jsonl"
        try:
            items.append((os.path.getmtime(j), m, j))
        except OSError:
            pass
    items.sort(reverse=True)
    for i, (mt, m, j) in enumerate(items[:80]):
        try:
            meta = json.load(open(m))
        except Exception:
            meta = {}
        aid = os.path.basename(j)[len("agent-"):-len(".jsonl")]
        fl = first_turn(j)
        tl = tail_lines(j, 96 * 1024)
        res.append({"id": aid, "title": meta.get("description") or "Subagent", "type": meta.get("agentType"),
                    "finished": bool(meta.get("finished")), "start": ms(fl.get("timestamp", "")) or int(mt * 1000), "end": int(mt * 1000),
                    "step": None if meta.get("finished") else last_step(tl, s.get("cwd")), "tokens": usage(tl, j)})
    return res


def find_shell(s, sid):
    """Where a background shell writes, and the call that started it."""
    uid = os.getuid() if hasattr(os, "getuid") else 0
    tmp = os.environ.get("CLAUDE_CODE_TMPDIR") or "/tmp"
    outs = glob.glob(os.path.join(tmp, f"claude-{uid}", "*", "*", "tasks", f"{sid}.output"))
    info = {"id": sid, "path": outs[0] if outs else None, "command": None, "title": None, "start": None}
    base = s.get("base")
    files = ([s["transcript"]] if s.get("transcript") else []) + (glob.glob(os.path.join(base, "subagents", "*.jsonl")) if base else [])
    if not files:
        return info
    import subprocess
    try:
        hit = subprocess.run(["grep", "-F", "-m1", "-H", f'"{sid}"'] + files, capture_output=True, text=True, timeout=8).stdout
    except Exception:
        hit = ""
    for row in hit.split("\n"):
        if not row:
            continue
        f, _, line = row.partition(":")
        try:
            d = json.loads(line)
        except Exception:
            continue
        tuid = None
        for x in (d.get("message") or {}).get("content") or []:
            if isinstance(x, dict) and x.get("type") == "tool_result":
                tuid = x.get("tool_use_id")
        if not tuid:
            continue
        info["start"] = ms(d.get("timestamp", ""))
        try:
            uses = subprocess.run(["grep", "-F", "-m4", f'"{tuid}"', f], capture_output=True, text=True, timeout=8).stdout.split("\n")
            for use in uses:
                try:
                    u = json.loads(use)
                except Exception:
                    continue
                inp = None
                if u.get("toolUseId") == tuid:
                    inp = u.get("input")
                for x in (u.get("message") or {}).get("content") or []:
                    if isinstance(x, dict) and x.get("id") == tuid:
                        inp = x.get("input")
                if isinstance(inp, dict):
                    info["command"] = (inp.get("command") or "").strip()
                    info["title"] = inp.get("description")
                    info["start"] = ms(u.get("timestamp", "")) or info["start"]
                    break
        except Exception:
            pass
        break
    return info


URL = None


def shell_url(path):
    """The last local address a shell printed (a dev server), or None."""
    global URL
    import re
    if URL is None:
        URL = (re.compile(r"\x1b\[[0-9;?]*[A-Za-z]"), re.compile(r"https?://(?:localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])(?::\d+)?[^\s\"'<>)\]]*"))
    try:
        with open(path, "rb") as f:
            f.seek(0, 2)
            end = f.tell()
            f.seek(max(0, end - 16 * 1024))
            text = URL[0].sub("", f.read().decode("utf-8", "replace"))
    except (OSError, TypeError):
        return None
    hits = URL[1].findall(text)
    return hits[-1].rstrip(".,;") if hits else None


def pending(lines, cwd):
    """The tool call still waiting for its result: a question, or a command to allow."""
    done = set()
    for d in reversed(lines):
        content = (d.get("message") or {}).get("content")
        if not isinstance(content, list):
            continue
        for x in content:
            if not isinstance(x, dict):
                continue
            if x.get("type") == "tool_result":
                done.add(x.get("tool_use_id"))
        if d.get("type") != "assistant":
            continue
        for x in reversed(content):
            if not (isinstance(x, dict) and x.get("type") == "tool_use") or x.get("id") in done:
                continue
            inp = x.get("input") if isinstance(x.get("input"), dict) else {}
            if x.get("name") == "AskUserQuestion":
                qs = inp.get("questions") or []
                q = qs[0] if qs else {}
                return {"kind": "question", "text": q.get("question") or "", "multi": bool(q.get("multiSelect")), "more": max(0, len(qs) - 1),
                        "options": [{"label": o.get("label", ""), "desc": o.get("description", "")} for o in (q.get("options") or [])][:6]}
            name = x.get("name", "")
            cmd = inp.get("command") if isinstance(inp.get("command"), str) else label(name, inp, cwd)
            return {"kind": "permission", "tool": short(name), "text": inp.get("description") or f"Allow {short(name)}?", "cmd": (cmd or "")[:400]}
        return None
    return None


def overview(spec):
    res = {}
    for item in spec.split(","):
        pid, _, ids = item.partition(":")
        if not pid:
            continue
        try:
            s = json.load(open(os.path.join(CLAUDE, "sessions", f"{pid}.json")))
        except Exception:
            continue
        sid = s.get("sessionId")
        found = glob.glob(os.path.join(CLAUDE, "projects", "*", f"{sid}.jsonl"))
        s["transcript"] = found[0] if found else None
        s["base"] = found[0][:-6] if found else None
        cwd = s.get("cwd")
        tl = tail_lines(s["transcript"], 256 * 1024) if s.get("transcript") else []
        subs = []
        for x in subagents(s, None):
            subs.append({k: x[k] for k in ("id", "title", "type", "finished", "end", "step")})
        shells = []
        for x in ids.split("+"):
            if x:
                info = find_shell(s, x)
                info["url"] = shell_url(info.get("path"))
                info.pop("path", None)
                shells.append(info)
        res[pid] = {"name": s.get("name"), "cwd": cwd, "step": last_step(tl, cwd), "ask": pending(tl, cwd), "subs": subs, "shells": shells,
                    "model": model_info(tl, s.get("transcript"))}
    out(res)


def front(path):
    """A command or skill file's frontmatter name and description."""
    name = desc = None
    try:
        with open(path, errors="ignore") as f:
            head = f.read(4096)
    except OSError:
        return None, None
    if head.startswith("---"):
        for line in head.split("\n")[1:]:
            if line.strip() == "---":
                break
            k, _, v = line.partition(":")
            v = v.strip().strip('"').strip("'")
            if k.strip() == "name":
                name = v
            elif k.strip() == "description":
                desc = v
    return name, desc


def commands(cwd):
    """Slash commands this agent knows besides the built-in ones: commands and
    skills of the user, of the project and of enabled plugins."""
    out, seen = [], set()

    def add(name, desc, kind):
        if name and name not in seen:
            seen.add(name)
            out.append({"name": name, "desc": (desc or "")[:160], "kind": kind})

    def cmd_dir(base, prefix, kind):
        for path in sorted(glob.glob(os.path.join(base, "**", "*.md"), recursive=True)):
            rel = os.path.relpath(path, base)[:-3].replace(os.sep, ":")
            add(prefix + rel, front(path)[1], kind)

    def skill_dir(base, prefix, kind):
        for path in sorted(glob.glob(os.path.join(base, "*", "SKILL.md"))):
            name, desc = front(path)
            add(prefix + (name or os.path.basename(os.path.dirname(path))), desc, kind)

    for root, kind in ((os.path.join(cwd or "", ".claude"), "project"), (CLAUDE, "user")):
        if cwd or kind == "user":
            cmd_dir(os.path.join(root, "commands"), "", kind)
            skill_dir(os.path.join(root, "skills"), "", kind)
    for d in sorted(glob.glob(os.path.join(CLAUDE, "skills", "synced", "*"))):
        skill_dir(d, "anthropic-skills:", "skill")
    try:
        enabled = json.load(open(os.path.join(CLAUDE, "settings.json"))).get("enabledPlugins") or {}
        installed = json.load(open(os.path.join(CLAUDE, "plugins", "installed_plugins.json"))).get("plugins") or {}
    except Exception:
        enabled, installed = {}, {}
    for key, on in enabled.items():
        if not on:
            continue
        here = [e for e in installed.get(key, []) if e.get("scope") == "user" or e.get("projectPath") == cwd]
        if not here:
            continue
        path, plugin = here[-1].get("installPath") or "", key.split("@")[0]
        cmd_dir(os.path.join(path, "commands"), plugin + ":", "plugin")
        skill_dir(os.path.join(path, "skills"), plugin + ":", "plugin")
    out.sort(key=lambda x: x["name"])
    return out


def main():
    if sys.argv[1] == "commands":
        out(commands(sys.argv[2] if len(sys.argv) > 2 else ""))
        return
    if sys.argv[1] == "many":
        overview(sys.argv[2] if len(sys.argv) > 2 else "")
    mode, pid = sys.argv[1], sys.argv[2]
    arg = sys.argv[3] if len(sys.argv) > 3 else ""
    s = session(pid)
    cwd = s.get("cwd")
    if mode == "summary":
        tl = tail_lines(s["transcript"], 256 * 1024) if s.get("transcript") else []
        out({"session": {k: s.get(k) for k in ("sessionId", "name", "cwd", "startedAt", "status", "updatedAt")},
             "main": {"step": last_step(tl, cwd), "tokens": usage(tl)},
             "subs": subagents(s, None),
             "shells": [find_shell(s, x) for x in arg.split(",") if x]})
    if mode == "steps":
        if arg == "main":
            path, size = s.get("transcript"), 3 * 1024 * 1024
        else:
            path, size = os.path.join(s.get("base") or "", "subagents", f"agent-{arg}.jsonl"), 4 * 1024 * 1024
        try:
            known, size_now = sys.argv[4] if len(sys.argv) > 4 else "", str(os.path.getsize(path))
        except OSError:
            out({"steps": [], "tokens": 0, "size": "0"})
        if known == size_now:
            out({"same": True})
        lines = tail_lines(path, size)
        out({"steps": parse(lines, cwd, arg == "main"), "tokens": usage(lines), "size": size_now})
    if mode == "shell":
        info = find_shell(s, arg)
        log = []
        if info.get("path"):
            try:
                with open(info["path"], "rb") as f:
                    f.seek(0, 2)
                    end = f.tell()
                    f.seek(max(0, end - 24 * 1024))
                    log = f.read().decode("utf-8", "replace").split("\n")
                    if end > 24 * 1024:
                        log = log[1:]
            except OSError:
                pass
        info["log"] = [l[:400] for l in log[-300:]]
        out(info)
    out({"error": "mode"})


main()
