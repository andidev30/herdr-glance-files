# Glance agents probe: reads one Claude Code session from disk and prints JSON.
# Runs on the machine where Claude runs (herdr passes it as `python3 -c`), read-only.
#   summary <pid> <shell ids,>   the session, its subagents and the given background shells
#   steps   <pid> <main|agentId> one agent's timeline
#   context <pid>                what fills the main agent's context, as /context
#   shell   <pid> <shellId>      a background shell's command and the end of its output
#   many    <pid:shellId+shellId,...>  a short summary of several sessions at once (the overview)
import functools, glob, html, json, os, re, sys
from datetime import datetime

HOME = os.path.expanduser("~")
CLAUDE = os.environ.get("CLAUDE_CONFIG_DIR") or os.path.join(HOME, ".claude")
MAX_STEPS = 300
MAX_TEXT = 20000   # of one message; the panels fold long ones themselves
# Colors and links in what a terminal was sent.
ANSI = re.compile(r"\x1b(?:\[[0-?]*[ -/]*[@-~]|\][^\x07\x1b]*(?:\x07|\x1b\\))")


def out(v):
    sys.stdout.write(json.dumps(v, separators=(",", ":")))
    sys.exit(0)


def ms(ts):
    try:
        return int(datetime.fromisoformat(ts.replace("Z", "+00:00")).timestamp() * 1000)
    except Exception:
        return None


def prose(s):
    """A message in full. One past MAX_TEXT says how much is missing, so a cut never looks like the end."""
    s = s.strip()
    return s if len(s) <= MAX_TEXT else f"{s[:MAX_TEXT].rstrip()}…\n\n({len(s) - MAX_TEXT:,} more characters: see the terminal)"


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
        lines = "\n".join(x for x in (so, se) if x).split("\n") if (so or se) else []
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
    steps, pending, own, queue, taken, was = [], {}, None, [], {}, ""
    for d in lines:
        t = d.get("type")
        # The context was compacted: by /compact, whose own output follows, or by itself.
        if t == "system" and d.get("subtype") == "compact_boundary":
            m = d.get("compactMetadata") or {}
            was = f", was {round(m['preTokens'] / 1000)}k tokens" if m.get("preTokens") else ""
            if m.get("trigger") == "auto":
                steps.append({"id": d.get("uuid"), "tool": "Cmd", "text": f"Compacted by itself{was}", "at": ms(d.get("timestamp", "")) or 0})
            continue
        # A message sent while it works waits in a queue. Taken up during the turn, it's written as an
        # attachment, not as a user message. Notes from Claude Code itself go the same way, in tags.
        if t == "queue-operation":
            text = d.get("content") or ""
            if d.get("operation") == "enqueue":
                queue.append((d.get("timestamp", ""), text))
            elif d.get("operation") == "dequeue":
                queue = queue[1:]
            elif d.get("operation") == "remove" and text:
                hit = next((q for q in queue if q[1] == text), None)
                queue = [q for q in queue if q is not hit]
                if hit:
                    taken[text] = hit[0]   # its attachment's own time is a few ms off
            else:
                queue = []
            continue
        if t == "attachment":
            a = d.get("attachment") or {}
            kind = (a.get("origin") or {}).get("kind", "human")
            if a.get("type") == "queued_command" and not a.get("isMeta") and a.get("commandMode", "prompt") == "prompt" and (kind == "human" or not main and kind != "peer"):
                p = a.get("prompt")
                s = (p if isinstance(p, str) else result_text(p) or "[image]").strip()
                if s and not s.startswith("<"):
                    stamp = taken.pop(p if isinstance(p, str) else "", None) or a.get("timestamp") or d.get("timestamp", "")
                    steps.append({"id": f"q-{stamp}", "tool": "Task", "text": prose(s), "at": ms(stamp) or 0, "from": "From you" if main else None})
            continue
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
                        steps.append({"id": d.get("uuid"), "tool": "Task", "text": prose(m.group(1).strip() + " " + (g.group(1) if g else "")), "at": at, "from": "From you" if main else None})
                    continue
                # A shell command you typed with !, and its output (escaped, unlike the command).
                m = re.match(r"<bash-input>(.*)</bash-input>$", s, re.S)
                if m:
                    cmd = m.group(1).strip()
                    own = {"id": d.get("uuid"), "name": "Bash", "tool": "Bash", "text": "! " + label("Bash", {"command": cmd}, lc), "at": at, "running": True, "own": True}
                    if "\n" in cmd:
                        own["cmd"] = cmd[:2000]
                    steps.append(own)
                    continue
                if s.startswith(("<bash-stdout>", "<bash-stderr>")):
                    if own:
                        std = {k: html.unescape(ANSI.sub("", v)) for k, v in re.findall(r"<bash-(stdout|stderr)>(.*?)</bash-\1>", s, re.S)}
                        if std.get("stdout") == "(Bash completed with no output)":
                            std["stdout"] = ""
                        own["running"] = False
                        finish(own, std, "", False)
                        own = None
                    continue
                o = re.search(r"<local-command-std(?:out|err)>(.*?)</local-command-std(?:out|err)>", s, re.S)
                if o or d.get("rowSource") == "local":
                    s = ANSI.sub("", o.group(1) if o else s).strip()
                    s = re.sub(r"^Compacted \(ctrl\+o[^)]*\)", lambda _: "Compacted" + was, s)
                    if s:
                        steps.append({"id": d.get("uuid"), "tool": "Cmd", "text": prose(s), "at": at})
                    continue
                if s and not s.startswith(("<", "Caveat:", "This session is being continued")):
                    steps.append({"id": d.get("uuid"), "tool": "Task", "text": prose(s), "at": at, "from": "From you" if main else None})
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
                        steps.append({"id": d.get("uuid"), "tool": "Task", "text": prose(s), "at": at, "from": "From you" if main else None})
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
                    st["text"] = prose(inp.get("message") or "")
                    st["running"] = False
                steps.append(st)
                pending[x.get("id")] = st
            elif k == "thinking" and (x.get("thinking") or "").strip():
                steps.append({"id": f'{d.get("uuid")}-{i}', "tool": "Think", "text": prose(x["thinking"]), "at": at})
            elif k == "text" and (x.get("text") or "").strip():
                steps.append({"id": f'{d.get("uuid")}-{i}', "tool": "Say", "text": prose(x["text"]), "at": at})
    # Stopped before it wrote its output: it's over once something came after it.
    for s in steps[:-1]:
        if s.get("own") and s["running"]:
            s["running"], s["res"] = False, "stopped"
    # Still waiting: it takes them up after the step it's on. One older than your last message was
    # delivered or taken back.
    last = max((s["at"] for s in steps if s["tool"] == "Task"), default=0)
    for stamp, text in queue:
        if main and text.strip() and not text.lstrip().startswith("<") and (ms(stamp) or 0) >= last:
            steps.append({"id": f"q-{stamp}", "tool": "Task", "text": prose(text), "at": ms(stamp) or 0, "from": "From you · waits for the step it's on"})
    for s in steps:
        s.pop("cwd", None)
        s.pop("name", None)
        if s.get("running") and s.get("cmd"):
            s["out"] = ["$ " + l for l in s["cmd"].split("\n")[:6]]
        s.pop("cmd", None)
    return steps[-MAX_STEPS:]


def reply_size(d):
    """What the agent held after this reply, or 0 when the line isn't one that says so (an API error
    counts nothing)."""
    m = (d.get("message") or {}) if d.get("type") == "assistant" else {}
    u = m.get("usage") if m.get("model") not in (None, "<synthetic>") else None
    return sum(u.get(k) or 0 for k in ("input_tokens", "output_tokens", "cache_read_input_tokens", "cache_creation_input_tokens")) if u else 0


def with_reply(lines, path):
    """These last lines, or as many more as it takes to have a reply among them. The first request
    after compacting alone can write over a megabyte."""
    for mb in (1, 4, 16):
        if not path or any(map(reply_size, lines)):
            break
        lines = tail_lines(path, mb * 1024 * 1024)
    return lines


def compacted(lines, path):
    """What the agent holds when it compacted after its last reply, or None. The next reply says it
    exactly. Until then: what's left of the conversation, which Claude Code notes, and what every
    request carries besides it, estimated."""
    for d in reversed(lines):
        if reply_size(d):
            return None
        if d.get("type") == "system" and d.get("subtype") == "compact_boundary":
            left = (d.get("compactMetadata") or {}).get("postTokens")
            p = context_parts(path) if left and path else None
            model = next((x["message"]["model"] for x in reversed(lines) if reply_size(x)), "")
            return left + sum(fixed_parts(p, model)[0].values()) if p else left
    return None


def usage(lines, path=None):
    """Context size after the last reply: what the agent holds now."""
    lines = with_reply(lines, path)
    return compacted(lines, path) or next(filter(None, map(reply_size, reversed(lines))), 0)


def tokens(value):
    """A size as Claude Code's settings hold it: 200000, "200000", "500k" or "1M"."""
    m = re.fullmatch(r"\s*(\d+(?:\.\d+)?)\s*([kKmM]?)\s*", str(value))
    return int(float(m.group(1)) * {"": 1, "k": 1000, "m": 1_000_000}[m.group(2).lower()]) if m else None


def context_windows(model, ctx, version, settings):
    """(where the session compacts itself, the model's whole window), in tokens, by
    code.claude.com/docs/en/model-config. /context counts against the first."""
    env = settings.get("env") or {}
    m = re.search(r"claude-(opus|sonnet|haiku|fable|mythos)-(\d+)(?:-(\d{1,2})(?!\d))?", model)
    if m:
        # 1M by default from these versions on; Opus and Sonnet 4.6 only as model[1m].
        family, v = m.group(1), (int(m.group(2)), int(m.group(3) or 0))
        native = v >= {"opus": (4, 7), "sonnet": (5, 0), "haiku": (5, 5)}.get(family, (0, 0))
        wide = native or (v == (4, 6) and "[1m]" in str(settings.get("model") or ""))
    else:
        native, wide = False, not re.search(r"claude-\d", model)
    if str(env.get("CLAUDE_CODE_DISABLE_1M_CONTEXT") or "0").lower() not in ("0", "false"):
        native = wide = False
    full = 1_000_000 if wide or ctx > 200_000 else 200_000
    per_model = (settings.get("modelSettings") or {}).get(model) or {}
    size = next((n for n in map(tokens, (env.get("CLAUDE_CODE_AUTO_COMPACT_WINDOW"), per_model.get("autoCompactWindow"),
                                         settings.get("autoCompactWindow"))) if n), None)
    if size is None and native and version >= (2, 1, 334):
        size = 400_000
    size = min(max(size, 100_000), full) if size else full
    # Past it already: Claude Code raised this conversation's window.
    return (size if ctx <= size else full), full


def model_info(lines, path=None):
    """The model of the last reply, its context now (tokens sent with it plus its
    reply), the size it compacts at (window) and the model's whole window (max). Just
    compacted, the size is an estimate until its next reply (about)."""
    lines = with_reply(lines, path)
    now = compacted(lines, path)
    for d in reversed(lines):
        ctx = reply_size(d)
        if not ctx:
            continue
        m, ctx = d["message"], now or ctx
        try:
            settings = json.load(open(os.path.join(CLAUDE, "settings.json")))
        except Exception:
            settings = {}
        version = tuple(int(n) for n in re.findall(r"\d+", str(d.get("version") or "999"))[:3])
        window, full = context_windows(m["model"], ctx, version, settings if isinstance(settings, dict) else {})
        return {"model": m["model"], "ctx": ctx, "window": window, "max": full, **({"about": True} if now else {})}
    return None


# Characters per token in what a session sends, measured against /context's own numbers
# (Claude Code 2.1.357, Opus 5.6). Older models' tokenizer makes about a quarter fewer.
PROSE, SERVER_TEXT, MEMORY, TOOL_JSON, MCP_JSON = 3.0, 3.2, 2.5, 2.8, 2.55
CONTEXT_MARKS = [b'"%s"' % t for t in (b"prompt_snapshot", b"skill_listing", b"mcp_instructions_delta", b"agent_listing_delta",
                                       b"deferred_tools_delta", b"deferred_tools_record", b"instructions", b"api-request-shape", b"compact_boundary")]


@functools.lru_cache(maxsize=1)
def context_parts(path):
    """What the main agent's requests carry besides the conversation, as its transcript
    records it. Claude Code records all of it again after compacting, some with the next request:
    until then, that's as it was before."""
    def fresh():
        return {"system": 0, "tools": {}, "extra": {}, "skills": {}, "instructions": {}, "agents": {}, "memory": {}, "deferred": set()}

    def size(tool):
        return len(json.dumps({k: tool.get(k) for k in ("name", "description", "input_schema")}, ensure_ascii=False, separators=(",", ":")))

    p, old, seen = fresh(), None, False
    with open(path, "rb") as f:
        for raw in f:
            if not any(m in raw for m in CONTEXT_MARKS):
                continue
            try:
                d = json.loads(raw)
            except ValueError:
                continue
            if d.get("isSidechain"):
                continue
            if d.get("type") == "system" and d.get("subtype") == "compact_boundary":
                old, p = p, fresh()
            if d.get("type") == "api-request-shape" and not p["tools"]:
                p["tools"] = {t["name"]: size(t) for t in (d.get("shape") or {}).get("tools") or [] if t.get("name")}
            a = d.get("attachment") if d.get("type") == "attachment" else None
            kind = a.get("type") if isinstance(a, dict) else None
            if kind == "prompt_snapshot":
                seen = True
                p["system"] = sum(map(len, a.get("systemPrompt") or [])) + len(a.get("cliPrefix") or "")
                if a.get("tools"):
                    p["tools"] = {t["name"]: size(t.get("schema") or t) for t in a["tools"]}
            elif kind == "skill_listing":
                if a.get("isInitial"):
                    p["skills"] = {}
                names, text = a.get("names") or [], "\n" + (a.get("content") or "")
                at = sorted((m.start(), n) for m, n in ((re.search(rf"\n- {re.escape(n)}(?=[:\s]|$)", text), n) for n in names) if m)
                for (i, n), (end, _) in zip(at, at[1:] + [(len(text), "")]):
                    p["skills"][n] = end - i
            elif kind == "mcp_instructions_delta":
                p["instructions"].update(zip(a.get("addedNames") or [], map(len, a.get("addedBlocks") or [])))
                for n in a.get("removedNames") or []:
                    p["instructions"].pop(n, None)
            elif kind == "agent_listing_delta":
                own = set(a.get("builtInTypes") or [])
                p["agents"].update((n, len(l)) for n, l in zip(a.get("addedTypes") or [], a.get("addedLines") or []) if n not in own)
                for n in a.get("removedTypes") or []:
                    p["agents"].pop(n, None)
            elif kind == "deferred_tools_delta":
                p["deferred"] |= set(a.get("addedNames") or [])
                p["deferred"] -= set(a.get("removedNames") or [])
                p["extra"].update((x["name"], size(x.get("definition") or x)) for x in a.get("surfacedDefinitions") or [])
            elif kind == "deferred_tools_record":
                p["extra"].update((x["name"], size(x)) for x in a.get("entries") or [] if x.get("name"))
            elif kind == "instructions":
                p["memory"] = {x.get("path") or "?": len(x.get("content") or "") for x in a.get("files") or []}
    if old and not p["system"]:
        p.update({k: p[k] or old[k] for k in ("system", "tools", "memory", "skills", "instructions", "agents")})
    return p if seen else None


def fixed_parts(p, model):
    """(tokens by category but Messages, the lists behind them, the loaded tools), estimated."""
    m = re.search(r"claude-(?:opus|sonnet|haiku|fable|mythos)-(\d+)(?:-(\d{1,2})(?!\d))?", model)
    old = bool(m) and (int(m.group(1)), int(m.group(2) or 0)) < ((4, 7) if "opus" in model else (5, 0))
    est = lambda chars, per: round(chars / per * (0.75 if old else 1))
    is_mcp = lambda n: n.startswith("mcp__")
    tools = {**p["extra"], **p["tools"]}
    rows = lambda d, per: sorted(([n, est(c, per)] for n, c in d.items()), key=lambda x: -x[1])
    lists = {"mcp": rows({n: c for n, c in tools.items() if is_mcp(n)}, MCP_JSON), "memory": rows(p["memory"], MEMORY),
             "agents": rows(p["agents"], PROSE), "skills": rows(p["skills"], PROSE)}
    total = lambda rows: sum(n for _, n in rows)
    parts = {"mcp": total(lists["mcp"]), "tools": est(sum(c for n, c in tools.items() if not is_mcp(n)), TOOL_JSON), "system": est(p["system"], PROSE),
             "skills": total(lists["skills"]), "instructions": est(sum(p["instructions"].values()), SERVER_TEXT), "memory": total(lists["memory"]), "agents": total(lists["agents"])}
    return parts, lists, tools


def compacts_itself(settings):
    env = settings.get("env") or {}
    if any(str(env.get(k) or "0").lower() not in ("0", "false") for k in ("DISABLE_AUTO_COMPACT", "DISABLE_COMPACT")):
        return False
    try:
        old = json.load(open(os.path.expanduser("~/.claude.json"))).get("autoCompactEnabled")
    except Exception:
        old = None
    return settings.get("autoCompactEnabled", old) is not False


def context(path):
    """What fills the context, by /context's categories. The total is what the API counted;
    the parts are estimates from their length, and Messages is the rest, as in /context."""
    info = model_info(tail_lines(path, 256 * 1024), path)
    if not info:
        return {"none": True}
    p = context_parts(path)
    if not p:
        return info
    parts, lists, tools = fixed_parts(p, info["model"])
    parts["messages"] = max(0, info["ctx"] - sum(parts.values()))
    waiting, servers = p["deferred"] - set(tools), {}
    for n in waiting:
        if n.startswith("mcp__"):
            server = n.split("__")[1]
            servers[server] = servers.get(server, 0) + 1
    lists["later"] = sorted([n, None] for n in waiting if not n.startswith("mcp__"))
    lists["deferred"] = sorted(([k, v] for k, v in servers.items()), key=lambda x: (-x[1], x[0]))
    try:
        settings = json.load(open(os.path.join(CLAUDE, "settings.json")))
    except Exception:
        settings = {}
    # Room for the summary: Claude Code compacts this far before the end.
    auto = compacts_itself(settings)
    buffer = min(33_000, max(0, info["window"] - info["ctx"])) if auto else 0
    return {**info, "parts": parts, "auto": auto, "buffer": buffer, "lists": lists}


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


def tail_text(path, n=24 * 1024):
    """The last lines of a file, or None when it can't be read or isn't text."""
    try:
        with open(path, "rb") as f:
            f.seek(0, 2)
            end = f.tell()
            f.seek(max(0, end - n))
            raw = f.read()
    except OSError:
        return None
    if b"\0" in raw:
        return None
    lines = raw.decode("utf-8", "replace").split("\n")
    return lines[1:] if end > n else lines


def redirected(command, cwd, start):
    """The file a shell's command sends its output to ("… > run.log 2>&1"), or None. Only one written
    since the shell started, the latest when there are several."""
    def path(m):
        return next((g for g in m.groups() if g), "")
    word = r"""(?:"([^"]+)"|'([^']+)'|([^\s;&|<>()'"]+))"""
    cd = re.match(r"\s*cd\s+" + word + r"\s*(?:&&|;|\n)", command)
    base = os.path.join(cwd or "/", os.path.expanduser(path(cd))) if cd else cwd or "/"
    found = []
    for m in re.finditer(r"(?<![<>=-])>{1,2}\|?\s*" + word, command):
        p = re.sub(r"^\$(HOME|\{HOME\})(?=/)", "~", path(m))
        p = os.path.join(base, os.path.expanduser(p))
        try:
            if os.path.isfile(p) and os.path.getmtime(p) >= (start or 0) / 1000 - 5:
                found.append((os.path.getmtime(p), p))
        except (OSError, ValueError):
            pass
    return max(found)[1] if found else None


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
             "main": {"step": last_step(tl, cwd), "tokens": usage(tl, s.get("transcript"))},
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
        out({"steps": parse(lines, cwd, arg == "main"), "tokens": usage(lines, path), "size": size_now})
    if mode == "context":
        out(context(s["transcript"]) if s.get("transcript") else {"none": True})
    if mode == "shell":
        info = find_shell(s, arg)
        log = (tail_text(info["path"]) if info.get("path") else None) or []
        # Nothing of its own: its output may go to a file.
        if not any(l.strip() for l in log) and info.get("command"):
            info["file"] = redirected(info["command"], cwd, info["start"])
            log = (tail_text(info["file"]) if info["file"] else None) or []
        info["log"] = [l[:400] for l in log[-300:]]
        out(info)
    out({"error": "mode"})


main()
