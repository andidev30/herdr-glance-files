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
