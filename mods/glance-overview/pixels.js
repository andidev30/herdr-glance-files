// Pixel art drawn with plain divs: people at desks, and a few small props.
import { div } from "gpui-kit";

const SKIN = ["#f6d3b3", "#eab98f", "#c98c5e", "#9a6340", "#6e4429"];
const HAIRC = ["#2b1d14", "#5a3720", "#c9893b", "#e8d27a", "#1b1d22", "#a33b2b", "#d9d9de", "#6b4bb0"];
const TOPS = ["#d97757", "#5b8def", "#4fb286", "#b65ad6", "#e06c75", "#3fa7a0", "#e5a54b", "#59606b"];
const HAIRS = ["short", "long", "bun", "cap", "beanie", "curly", "bald", "side"];
const EXTRAS = ["glasses", "headphones", "none", "beard", "glasses", "none", "headphones", "blush"];
const TOPKIND = ["tee", "hoodie", "shirt", "tee", "sweater", "hoodie"];
const PROPS = ["mug", "plant", "none", "mug", "duck", "none", "plant"];

export const seatOf = id => { let h = 7; for (const c of String(id)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h % 997; };
export const shirtOf = i => TOPS[(i * 7 + 3) % TOPS.length];

/** A person at a desk with a monitor, 24×24 cells. state: working | needs | idle. */
export function person(i, state) {
  const skin = SKIN[(i * 3 + 1) % SKIN.length], hc = HAIRC[(i * 5 + 2) % HAIRC.length], top = shirtOf(i);
  const hair = HAIRS[i % HAIRS.length], extra = EXTRAS[(i * 3) % EXTRAS.length], kind = TOPKIND[(i * 5) % TOPKIND.length], prop = PROPS[(i * 2 + 1) % PROPS.length];
  const px = [], R = (x, y, w, h, f) => px.push([x, y, w, h, f]);
  const shade = "#00000030", dark = "#1b1d22";
  R(3, 9, 10, 7, "#3a3f47"); R(4, 10, 8, 5, "#4a505c");
  R(4, 10, 8, 6, top); R(3, 11, 1, 4, top); R(12, 11, 1, 4, top);
  if (kind === "hoodie") { R(5, 10, 6, 1, shade); R(6, 11, 1, 3, "#f1ede4"); R(9, 11, 1, 3, "#f1ede4"); }
  if (kind === "shirt") { R(7, 10, 2, 1, "#f1ede4"); R(7, 11, 2, 4, "#2b2f36"); }
  if (kind === "sweater") { R(4, 13, 8, 1, shade); R(6, 10, 4, 1, "#f1ede4"); }
  if (kind === "tee") R(7, 10, 2, 1, skin);
  R(7, 9, 2, 1, skin); R(5, 3, 6, 6, skin); R(4, 5, 1, 2, skin); R(11, 5, 1, 2, skin);
  R(6, 5, 1, 1, dark); R(9, 5, 1, 1, dark);
  if (state === "needs") R(7, 7, 1, 1, "#5a1f1f"); else R(7, 7, 2, 1, "#b5544a");
  if (extra === "glasses") { R(5, 5, 3, 1, dark); R(8, 5, 3, 1, dark); R(6, 5, 1, 1, "#9cc6ff"); R(9, 5, 1, 1, "#9cc6ff"); }
  if (extra === "blush") { R(5, 6, 1, 1, "#ef8f8f"); R(10, 6, 1, 1, "#ef8f8f"); }
  if (extra === "beard") { R(5, 7, 1, 2, hc); R(10, 7, 1, 2, hc); R(6, 8, 4, 1, hc); }
  if (hair === "short") { R(5, 2, 6, 2, hc); R(4, 3, 1, 2, hc); R(11, 3, 1, 2, hc); }
  if (hair === "side") { R(5, 2, 6, 1, hc); R(4, 3, 4, 1, hc); R(4, 4, 1, 2, hc); R(11, 3, 1, 1, hc); }
  if (hair === "long") { R(5, 2, 6, 2, hc); R(4, 3, 1, 7, hc); R(11, 3, 1, 7, hc); R(3, 6, 1, 4, hc); R(12, 6, 1, 4, hc); }
  if (hair === "bun") { R(5, 2, 6, 2, hc); R(4, 3, 1, 2, hc); R(11, 3, 1, 2, hc); R(7, 0, 2, 2, hc); }
  if (hair === "curly") { R(4, 1, 8, 3, hc); R(3, 2, 1, 4, hc); R(12, 2, 1, 4, hc); R(5, 0, 2, 1, hc); R(9, 0, 2, 1, hc); }
  if (hair === "cap") { R(4, 1, 8, 2, top); R(11, 3, 3, 1, top); R(4, 3, 1, 2, hc); R(7, 1, 2, 1, "#ffffff60"); }
  if (hair === "beanie") { R(4, 1, 8, 3, "#2b4c7e"); R(4, 3, 8, 1, "#3d64a0"); R(7, 0, 2, 1, "#e06c75"); }
  if (hair === "bald") R(6, 3, 2, 1, "#ffffff50");
  if (extra === "headphones") { R(4, 1, 8, 1, dark); R(3, 4, 2, 3, dark); R(11, 4, 2, 3, dark); R(3, 5, 1, 1, "#e5a54b"); }
  R(0, 16, 24, 2, "#b07a45"); R(1, 18, 22, 6, "#8b5a2b"); R(3, 19, 6, 1, "#c9a36b"); R(15, 19, 6, 1, "#c9a36b");
  R(5, 15, 7, 1, "#c9ced5"); R(4, 15, 2, 1, skin); R(11, 15, 2, 1, skin);
  R(14, 6, 9, 7, "#3a3f47"); R(17, 13, 3, 2, "#3a3f47"); R(16, 15, 5, 1, "#2b2f36");
  R(15, 7, 7, 5, state === "needs" ? "#1a2c46" : state === "idle" ? "#1b1e22" : "#0f1a14");
  if (state === "needs") { R(17, 8, 3, 1, "#9cc6ff"); R(19, 9, 1, 1, "#9cc6ff"); R(18, 10, 1, 1, "#9cc6ff"); }
  else if (state !== "idle") { R(16, 8, 3, 1, "#5fd17a"); R(16, 9, 5, 1, "#9cc6ff"); R(17, 10, 3, 1, "#e5a54b"); }
  if (prop === "mug") { R(1, 13, 2, 3, "#e8e2d6"); R(3, 14, 1, 1, "#e8e2d6"); R(1, 13, 2, 1, "#6b3f2a"); }
  if (prop === "plant") { R(1, 14, 2, 2, "#b5544a"); R(0, 11, 2, 2, "#4fb286"); R(2, 12, 2, 2, "#3e9a70"); R(1, 10, 1, 2, "#4fb286"); }
  if (prop === "duck") { R(1, 14, 3, 2, "#ffd23f"); R(2, 13, 2, 1, "#ffd23f"); R(4, 14, 1, 1, "#f28c38"); R(3, 13, 1, 1, dark); }
  return px;
}

export const TERMINAL = [[0, 1, 12, 8, "#4a505c"], [1, 2, 10, 6, "#0c1a10"], [2, 3, 5, 1, "#5fd17a"], [2, 5, 3, 1, "#5fd17a"], [6, 5, 1, 1, "#e6e8eb"], [4, 9, 4, 1, "#2b2f36"], [3, 10, 6, 2, "#4a505c"]];
export const MOON = [[3, 0, 5, 1, "#f3ead2"], [1, 1, 9, 2, "#f3ead2"], [0, 3, 11, 5, "#f3ead2"], [1, 8, 9, 2, "#f3ead2"], [3, 10, 5, 1, "#f3ead2"], [3, 3, 2, 2, "#d9cfb4"], [7, 6, 2, 1, "#d9cfb4"]];
export const antenna = light => [[1, 2, 1, 6, "#596070"], [0, 4, 3, 1, "#596070"], [1, 0, 2, 2, light]];
export const avatar = i => person(i, "working").filter(([, y]) => y < 16);

/** Draws a list of [x, y, w, h, color] cells at `cell` px each. */
export function pixels(id, cells, cell, cols, rows) {
  return div().id(id).relative().flex_none().w(cols * cell).h(rows * cell)
    .children(cells.map(([x, y, w, h, f], i) => div().id(`${id}-${i}`).absolute().left(x * cell).top(y * cell).w(w * cell).h(h * cell).bg(f)));
}
