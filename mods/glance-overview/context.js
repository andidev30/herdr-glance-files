// What fills an agent's context, as Claude's own Context popover: the bar in its colors, and a card
// with every category. The numbers come from probe.py's context mode (estimates; the total is real).
import { div, svg } from "gpui-kit";
import { Popover } from "gpui-base";

const REST = "#8b929b", BUFFER = "#4a5160";
const PARTS = [
  ["messages", "Messages", "#5b9dff"], ["mcp", "MCP tools", "#e0733d"], ["tools", "System tools", "#45b08c"], ["system", "System prompt", "#d9a43a"],
  ["skills", "Skills", REST], ["instructions", "MCP server instructions", REST], ["memory", "Memory files", REST], ["agents", "Custom agents", REST],
];
const LISTS = [["mcp", "MCP tools"], ["memory", "Memory files"], ["agents", "Custom agents"], ["skills", "Skills"],
  ["deferred", "MCP tools (deferred)"], ["later", "System tools (deferred)"]];
const icon = open => `mods/${open ? "glance-agents/chevron-down" : "glance-overview/chevron-right"}.svg`;

export const short = n => { const v = n >= 1e6 ? n / 1e6 : n / 1000; return n < 1000 ? String(n) : `${v.toFixed(1).replace(/\.0$/, "")}${n >= 1e6 ? "M" : "k"}`; };
const share = (n, of) => `${(n / of * 100).toFixed(1)}%`;

// The categories now, biggest first. What the agent added since they were read counts as messages.
function parts(m, data) {
  if (!data?.parts) return null;
  const fixed = PARTS.filter(([id]) => id !== "messages").reduce((n, [id]) => n + (data.parts[id] ?? 0), 0);
  return PARTS.map(([id, label, color]) => ({ id, label, color, n: id === "messages" ? Math.max(0, m.ctx - fixed) : data.parts[id] ?? 0 }))
    .filter(p => p.n > 0).sort((a, b) => (a.color === REST) - (b.color === REST) || b.n - a.n);
}

// Until the categories are known, one block in `tone`. The gray ones share a block, as in Claude.
export function contextTrack(id, m, data, tone, C) {
  const list = parts(m, data), pct = n => Math.min(100, n / m.window * 100);
  const blocks = !list ? [[tone, m.ctx]] : [
    ...list.filter(p => p.color !== REST).map(p => [p.color, p.n]),
    [REST, list.filter(p => p.color === REST).reduce((n, p) => n + p.n, 0)],
    [BUFFER, data.auto ? Math.min(data.buffer, Math.max(0, m.window - m.ctx)) : 0],
  ].filter(([, n]) => n > 0);
  return div().id(id).flex_none().w_full().h(8).p(1).flex().gap(1).bg(C.field).border_1().border_color(C.line2).overflow_hidden()
    .children(blocks.map(([color, n], i) => div().id(`${id}-${i}`).h_full().min_w(2).w(`${pct(n)}%`).bg(color)));
}

function card(m, data, more, tone, C, PIX, onMore) {
  const list = parts(m, data);
  const row = (id, color, label, n, right) => div().id(`ctx-${id}`).flex().items_center().gap(10).py(3)
    .child(div().flex_none().size(9).bg(color))
    .child(div().flex_1().min_w(0).truncate().text_color(C.ink2).child(label))
    .child(div().flex_none().text_color(C.muted).child(n))
    .child(div().flex_none().w(48).text_right().text_color(C.ink).child(right));
  const item = (id, name, n) => {
    const [, server, tool] = /^mcp__(.+?)__(.+)$/.exec(name) ?? [];
    return div().id(id).flex().items_center().gap(10).py(2).pl(19).text_size(11).text_color(C.muted)
      .child(div().flex_1().min_w(0).truncate().child(tool ? `${tool} · ${server}` : name.replace(/^\/(Users|home)\/[^/]+/, "~")))
      .when(n != null, el => el.child(div().flex_none().child(n)));
  };
  const free = Math.max(0, m.window - m.ctx - (data?.buffer ?? 0));
  return div().id("ctx-card").mt(6).w(360).max_h(560).overflow_y_scroll().p(14).flex().flex_col().bg(C.head).border_2().border_color(C.line2).text_size(12).text_color(C.ink)
    .child(div().font_family(PIX).font_weight(700).text_size(12).text_color("#fff1dc").child("Context"))
    .child(div().flex().items_center().justify_between().pt(10).pb(6)
      .child(div().text_color(tone).child(`${Math.round(m.ctx / m.window * 100)}% used`))
      .child(div().text_color(C.muted).child(`${short(m.ctx)} / ${short(m.window)}`)))
    .when(Boolean(m.about), el => el.child(div().pb(6).text_size(11).text_color(C.muted).whitespace_normal().child("Just compacted: an estimate until its next reply.")))
    .child(contextTrack("ctx-card-track", m, data, tone, C))
    .when(Boolean(list), el => el
      .child(div().flex().items_center().justify_between().pt(10).pb(8)
        .child(div().text_color(C.ink2).child("Auto-compact at")).child(div().child(data.auto ? short(m.window) : "Off")))
      .children(list.map(p => row(p.id, p.color, p.label, short(p.n), share(p.n, m.window))))
      .child(div().flex_none().h(8))
      .when(data.buffer > 0, el => el.child(row("buffer", BUFFER, "Autocompact buffer", short(data.buffer), share(data.buffer, m.window))))
      .child(row("free", C.line, "Free space", short(free), share(free, m.window)))
      .child(div().flex_none().h(8))
      .children(LISTS.filter(([id]) => data.lists?.[id]?.length).map(([id, label]) => {
        const rows = data.lists[id], open = more.has(id), count = id === "deferred" ? rows.reduce((n, [, v]) => n + v, 0) : rows.length;
        return div().id(`ctx-list-${id}`).flex().flex_col()
          .child(div().id(`ctx-more-${id}`).flex().items_center().gap(8).py(3).cursor_pointer().hover(s => s.bg("#ffffff0d")).on_click((_e, cx) => onMore(id, cx))
            .child(svg(icon(open)).size(11).flex_none().text_color(C.muted))
            .child(div().flex_1().min_w(0).truncate().text_color(C.ink2).child(label))
            .child(div().flex_none().text_color(C.muted).child(String(count))))
          .when(open, el => el.children(rows.map(([name, n], i) => item(`ctx-${id}-${i}`, name, n == null ? null : id === "deferred" ? `${n} tool${n > 1 ? "s" : ""}` : short(n)))));
      }))
      .child(div().pt(8).text_size(11).text_color(C.muted).whitespace_normal().child("Categories are estimates. Deferred tools take no room until they're loaded.")))
    .when(!list, el => el.child(div().pt(10).text_color(C.muted).whitespace_normal()
      .child(data ? "This session doesn't record what fills it: that needs a newer Claude Code." : "Reading what fills it…")));
}

// `state`: { open, more, onOpen(open, cx), onMore(id, cx) }.
export function contextMeter(m, data, tone, state, C, PIX) {
  return Popover.new("ctx-pop").anchor("top_right").open(state.open).on_open_change(state.onOpen)
    .trigger(div().id("ctx-meter").w_full().flex().items_center().gap(8).cursor_pointer().hover(s => s.opacity(0.85))
      .child(div().flex_1().min_w(0).child(contextTrack("ctx-track", m, data, tone, C)))
      .child(div().flex_none().text_color(tone === C.green ? C.muted : tone).child(`${m.about ? "~" : ""}${Math.min(100, Math.round(m.ctx / m.window * 100))}% · ${Math.round(m.ctx / 1000)}k / ${short(m.window)}`)))
    .content(state.open ? card(m, data, state.more, tone, C, PIX, state.onMore) : div());
}
