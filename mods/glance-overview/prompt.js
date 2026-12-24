// Reads the choice prompt at the bottom of a Claude Code screen (`hc read`): a
// question from AskUserQuestion (one tab per question, then Submit) or a
// permission prompt. Claude Code doesn't write a pending question to its
// transcript, so the screen is the only place that shows it as it is now:
// which question, which boxes are ticked, where the cursor is.
//
// Returns null when no prompt is showing, otherwise
//   { tabs: [{ label, done }], body: [lines], items: [{ label, desc, checked, chosen, kind, value, enter }], cursor, review }
// kind is "option", "other" or "next" (the Next / Submit line under ticked boxes).
// "other" takes typed words: a question's last choice ("Type something else",
// or the words given before: value) or a permission's "No, and tell Claude…"
// (enter: it opens a box first). checked is null for a plain choice; chosen
// marks the answer given before, when you go back to a question.

const RULE = /^\s*[─━-]{20,}\s*$/;
const HINT = /(to navigate|to cancel|to select|to toggle)/i;
const ITEM = /^\s*(❯\s*)?(\d+)\.\s+(?:\[([ ✔✓x×])\]\s+)?(.*?)\s*$/;
const NEXT = /^\s*(❯\s*)?(Next|Submit)\s*$/;

export function readPrompt(text) {
  const lines = String(text || "").split("\n").map(l => l.replace(/\s+$/, ""));
  let end = lines.length - 1;
  while (end >= 0 && !lines[end].trim()) end--;
  if (end < 0 || !HINT.test(lines[end])) return null;
  let start = end - 1;
  while (start >= 0 && !RULE.test(lines[start])) start--;
  const block = lines.slice(start + 1, end);
  const tabs = [], body = [], items = [];
  let cursor = 0, descIndent = null;
  for (const line of block) {
    if (!line.trim()) continue;
    const tabLine = !items.length && !body.length && /^\s*Ask(\s{2,}|\s·\s)/.test(line);
    if (tabLine) {
      const rest = line.trim().replace(/^Ask\s*(·\s*)?/, "");
      for (const t of rest.split(/\s{2,}/).filter(Boolean)) {
        const done = /[✔✓]\s*$/.test(t);
        tabs.push({ label: t.replace(/\s*[✔✓]\s*$/, ""), done });
      }
      continue;
    }
    const m = line.match(ITEM);
    if (m) {
      if (m[1]) cursor = items.length;
      // Words sent from a terminal come wrapped in <hc from="…">.
      let label = m[4].replace(/<hc from="[^"]*">|<\/hc>/g, "");
      const chosen = m[3] == null && /\s[✔✓]$/.test(label);
      if (chosen) label = label.replace(/\s+[✔✓]$/, "");
      const tell = /tell Claude what to do/i.test(label);
      items.push({ label, desc: "", checked: m[3] == null ? null : m[3] !== " ", chosen, kind: tell ? "other" : "option", enter: tell });
      descIndent = null;
      continue;
    }
    const n = line.match(NEXT);
    if (n && items.length) {
      if (n[1]) cursor = items.length;
      items.push({ label: n[2], desc: "", checked: null, kind: "next" });
      continue;
    }
    if (items.length) {
      // A description sits under its option, indented further.
      const indent = line.length - line.trimStart().length;
      if (descIndent == null) descIndent = indent;
      const last = items[items.length - 1];
      if (indent >= descIndent && last.kind !== "next") { last.desc = last.desc ? `${last.desc} ${line.trim()}` : line.trim(); continue; }
    }
    body.push(line.trim());
  }
  if (!items.length) return null;
  const review = items.some(x => x.label === "Submit answers");
  if (tabs.length && !review) {
    const opts = items.filter(x => x.kind !== "next"), last = opts[opts.length - 1];
    last.kind = "other";
    if (!/^Type something else$/i.test(last.label)) last.value = last.label;
  }
  return { tabs, body: body.map(l => l.replace(/\\"/g, '"').replace(/<hc from="[^"]*">|<\/hc>/g, "")), items, cursor, review };
}

// The keys that move the cursor from where it is to item i.
export function moveTo(p, i) {
  const d = i - p.cursor;
  return Array(Math.abs(d)).fill(d > 0 ? "down" : "up");
}

// A dialog that a slash command opened (/mcp, /plugin, /model…). Claude Code draws it under a
// ▔ line in place of its input box, and still reports itself as idle (or working), so the
// screen is the only sign. From the bottom up: the ▔ line comes before any input box
// (a ─ line, then ❯), so a ▔ line quoted further up in the conversation doesn't count.
export function dialogOpen(text) {
  const lines = String(text || "").split("\n");
  for (let i = lines.length - 1; i >= 0; i--) {
    if (/▔{20,}/.test(lines[i])) return true;
    if (/^\s*[❯!]/.test(lines[i]) && /─{20,}/.test(lines[i - 1] ?? "")) return false;
  }
  return false;
}

// The line Claude Code shows over its input box while it works, "✻ Forming… (17s · ↓ 1.7k tokens)":
// { glyph, text, detail }, or null. The lowest such line counts, and a finished turn's ("✻ Churned
// for 5s · done") ends the search, so one quoted further up doesn't.
export function statusLine(text) {
  const lines = String(text || "").split("\n");
  for (let i = lines.length - 1; i >= 0; i--) {
    const m = /^\s{0,2}([·✢✳✶✻✽*]) (\S.*)$/.exec(lines[i]);
    if (!m) continue;
    const now = /^([^(]{1,80}…)\s*(?:\((.*?)\)?)?\s*$/.exec(m[2]);
    return now ? { glyph: m[1], text: now[1], detail: now[2] ?? "" } : null;
  }
  return null;
}

// Claude Code's input box is showing with nothing typed in it (its grey "Try …" example is nothing).
export function inputEmpty(text) {
  const lines = String(text || "").split("\n");
  for (let i = lines.length - 1; i > 0; i--) if (/^\s*❯/.test(lines[i]) && /─{20,}/.test(lines[i - 1])) return /^\s*❯\s*(Try ".*)?$/.test(lines[i]);
  return false;
}
