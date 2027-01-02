// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Compact cards and thin lines drawn as SVG, shared by the chat page's agent map view (media/agent-map-view.js) and the
 * dependency graph tab (src/page/dep-graph-page.js); their look is media/graph-cards.css.
 *
 * A card is a small rounded box: the agent's mark (its colour, its letter) and the title on the first line; where it is
 * and what it is doing, smaller, on the second; a status dot at the top right; small badges ("waits on you 2", "?: 1")
 * at the right of the second line, the last of them, at the card's bottom right, two sheets of paper and a count where
 * the conversation's changes overlap others' (src/supervisors/overlap-marks.js). A line is 1 px with a small arrow
 * head, its kind told by its colour and dash; a
 * count sits on it in a small pill. The legend shows a sample of each kind of line beside its words.
 *
 *   GraphCards.defs(svg)                       the arrow heads, once per svg
 *   GraphCards.card(parent, spec)              a card centred at spec.x, spec.y; returns its <g>
 *       spec: { x, y, w = CARD_W, h = CARD_H, title, meta, engine, dot, badges, place, steward, key, cls, tip }
 *       meta     the second line, or several ways of saying it, longest first: the first that fits whole is drawn
 *       engine   a source id or an engine id ('claude-code', 'claude', 'codex', 'opencode', 'antigravity'), or a
 *                short mark of its own for things that are no conversation ({ mark: 'S', tone: 'sub' })
 *       dot      'working' | 'needs' | 'background' | 'idle' | ''
 *       badges   [{ kind: 'you' | 'unknown' | 'count' | 'same' | 'ended' | 'overlap', text, tip? }], `tip` a badge's own hover;
 *                'same' is the ×n of subagents of one title in one row, 'count' any other count;
 *                an 'overlap' badge has the two sheets before its count (OVERLAP_ICON) and goes last
 *       place    'here' | 'window' | 'background' | 'none' | 'thing': the border (accent, plain, dashed, dimmed)
 *       steward  a small crown before the title
 *   GraphCards.chip(parent, spec)              a one-line pill ({ x, y, text, kind: 'you' | 'unknown' | 'more' | 'row' |
 *                                              'other', w?, key?, tip? }) for a target that is no card
 *   GraphCards.edge(parent, labels, spec)      a line from box spec.from to box spec.to ({ x, y, w, h } each), kind
 *                                              'wait' | 'mutual' | 'you' | 'manage' | 'observe' | 'start' | 'relay' |
 *                                              'row'; `label` a count; `bend`, `offset`; `avoid` the other boxes
 *                                              it must not cross (it then picks its sides and bend to pass
 *                                              them); `reach` { from, to } how far each end's handle reaches;
 *                                              `geometry` a path from GraphCards.pair instead; returns its <path>
 *   GraphCards.pair(a, b, gap, avoid, offset)          the two lines of a pair of boxes that wait on each other, as two
 *   GraphCards.crossings(c, lines)             how many of the cubics `lines` cubic `c` crosses
 *   GraphCards.countSpot(p, w, boxes)          where a count `w` wide goes along path `p` so it lies on none of `boxes`
 *                                              parallel paths [there, back] for edge()'s `geometry`
 *   GraphCards.legend(el, items)               items [{ kind, text }], kind an edge kind, 'here' | 'window' |
 *                                              'background' | 'none' for a card border, 'youBadge', or 'text' for
 *                                              words alone
 *   GraphCards.fit(text, width, font)          `text` cut with an ellipsis to fit `width` px
 *   GraphCards.overlapLines(marks, w)          the hover of an 'overlap' badge as lines, one fact a line: what the
 *                                              count counts, then each other conversation (the first OVERLAP_CONVS) by
 *                                              title, where it is and its paths (the first OVERLAP_FILES, then how
 *                                              many more); `marks` [{ title, kind, files, n, both, root, branch }]
 *                                              (src/supervisors/overlap-marks.js), `w` the templates of
 *                                              src/supervisors/overlap-text.js, {n} and {y} filled here
 *   GraphCards.overlapWhere(mark, w)           the line of those that says where the other conversation is
 *   GraphCards.tip(node, words)                gives `node` its hover: its title where the page draws its own tips
 *                                              (claude-page-tip.js), else an SVG <title> in it; '' takes it away. A
 *                                              card's, chip's, line's and count's `tip` (a count's own `countTip`) is
 *                                              given so
 *
 * Plain functions, no state but a canvas to measure text with; exported for node too, where only the arithmetic works.
 */
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.GraphCards = api;
}(typeof self !== 'undefined' ? self : this, (root) => {
  const NS = 'http://www.w3.org/2000/svg';
  const CARD_W = 216;
  const CARD_H = 44;
  const ENGINES = { 'claude-code': 'claude', claude: 'claude', codex: 'codex', opencode: 'opencode', 'opencode-plus': 'opencode', antigravity: 'antigravity' };
  const LETTER = { claude: 'C', codex: 'X', opencode: 'O', antigravity: 'A' };
  const KINDS = ['wait', 'mutual', 'you', 'manage', 'observe', 'start', 'relay', 'row'];
  const doc = root && root.document;

  let ctx = null;
  const fontOf = (size, weight = 400) => {
    const fam = doc ? (root.getComputedStyle(doc.body).fontFamily || 'sans-serif') : 'sans-serif';
    return `${weight} ${size}px ${fam}`;
  };
  const widthOf = (text, font) => {
    if (!doc) return String(text).length * 6.5;
    if (!ctx) ctx = doc.createElement('canvas').getContext('2d');
    ctx.font = font;
    return ctx.measureText(text).width;
  };
  function fit(text, width, font) {
    const s = String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
    if (widthOf(s, font) <= width) return s;
    const chars = [...s];
    let lo = 0, hi = chars.length;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (widthOf(chars.slice(0, mid).join('').trimEnd() + '\u2026', font) <= width) lo = mid; else hi = mid - 1; }
    return chars.slice(0, lo).join('').trimEnd() + '\u2026';
  }

  const el = (name, attrs, parent) => {
    const e = doc.createElementNS(NS, name);
    for (const [k, v] of Object.entries(attrs || {})) if (v !== undefined && v !== null) e.setAttribute(k, String(v));
    if (parent) parent.append(e);
    return e;
  };
  const text = (parent, attrs, words) => { const t = el('text', attrs, parent); t.textContent = words; return t; };

  /* Whether the page draws its own tips: claude-page-tip.js takes the title of the element under the pointer, but not
     on a Codex page, which keeps the browser's. */
  const pageTips = () => !!(root && root.ClaudePageTip) && !!doc && !(doc.body && doc.body.dataset && doc.body.dataset.look === 'codex');
  /* Gives `node` the hover `words`, or none for '': its title where the page draws its own tips, else an SVG <title>
     inside it, which the browser shows. */
  function tip(node, words) {
    const w = words == null ? '' : String(words);
    if (pageTips()) {
      if (w) node.setAttribute('title', w); else node.removeAttribute('title');
      return;
    }
    let t = [...node.childNodes].find((c) => c.nodeType === 1 && String(c.tagName).toLowerCase() === 'title') || null;
    if (!w) { if (t) t.remove(); return; }
    if (!t) t = el('title', {}, node);
    t.textContent = w;
  }

  const OVERLAP_CONVS = 4;
  const OVERLAP_FILES = 5;
  const fillIn = (t, n, y) => String(t || '').replace('{n}', String(n)).replace('{y}', String(y));
  const overlapWhere = (m, w) => (m.kind === 'tree' ? fillIn(w.overlapTree, m.root) : m.branch ? fillIn(w.overlapBranch, m.branch, m.root) : fillIn(w.overlapWorktree, m.root));
  function overlapLines(marks, w) {
    const list = Array.isArray(marks) ? marks : [];
    if (!list.length) return [];
    const out = [list.length === 1 ? w.overlapHeadOne : fillIn(w.overlapHead, list.length)];
    for (const m of list.slice(0, OVERLAP_CONVS)) {
      const files = Array.isArray(m.files) ? m.files : [];
      out.push('', m.title || w.overlapUntitled, overlapWhere(m, w), m.both === false ? w.overlapTheirs : w.overlapBoth);
      for (const f of files.slice(0, OVERLAP_FILES)) out.push(`  ${f}`);
      const n = Math.max(Number(m.n) || 0, files.length);
      if (n > OVERLAP_FILES) out.push(`  ${fillIn(w.overlapMore, n - OVERLAP_FILES)}`);
    }
    if (list.length > OVERLAP_CONVS) out.push('', fillIn(w.overlapMoreConvs, list.length - OVERLAP_CONVS));
    return out;
  }

  function defs(svg) {
    if (svg.querySelector('defs.gc-defs')) return;
    const d = el('defs', { class: 'gc-defs' }, null);
    svg.insertBefore(d, svg.firstChild);
    for (const kind of KINDS) {
      const m = el('marker', { id: `gc-head-${kind}`, viewBox: '0 0 8 8', refX: 7, refY: 4, markerWidth: 6, markerHeight: 6,
        markerUnits: 'userSpaceOnUse', orient: 'auto-start-reverse' }, d);
      el('path', { d: 'M0,0.6 L7.4,4 L0,7.4 z', class: `gc-head gc-${kind}` }, m);
    }
  }

  /* The agent's mark: a rounded square in its colour with its letter, or a neutral one with `mark`. */
  function mark(g, x, y, engine) {
    const e = typeof engine === 'object' && engine ? engine : { engine: ENGINES[engine] || '' };
    const tone = e.tone || e.engine || 'other';
    el('rect', { x, y, width: 14, height: 14, rx: 4, class: `gc-mark gc-mark-${tone}` }, g);
    text(g, { x: x + 7, y: y + 10.5, 'text-anchor': 'middle', class: 'gc-mark-letter' }, e.mark || LETTER[e.engine] || '·');
  }
  /* Two sheets of paper, one over the other, 9 px square: the overlap badge's mark, as the Supervisor panel draws it
     (src/supervisors/view.js SHEETS); and the room it takes before the count. */
  const OVERLAP_ICON = 'M3.2 0.6h3.4l1.9 1.9v4.6H3.2Z M1 2.4v6.3h5';
  const OVERLAP_W = 11;
  /* A small crown, for a supervisor. */
  const crown = (g, x, y) => el('path', { class: 'gc-crown', d: `M${x},${y + 8} L${x + 1},${y + 2} L${x + 3.6},${y + 5} L${x + 5.5},${y} L${x + 7.4},${y + 5} L${x + 10},${y + 2} L${x + 11},${y + 8} Z` }, g);

  function card(parent, spec) {
    const w = spec.w || CARD_W, h = spec.h || CARD_H;
    const x0 = spec.x - w / 2, y0 = spec.y - h / 2;
    const place = spec.place || 'none';
    const g = el('g', { class: ['gc-card', `gc-at-${place}`, spec.cls || ''].filter(Boolean).join(' '), transform: `translate(${x0.toFixed(1)},${y0.toFixed(1)})`,
      tabindex: 0, role: 'button', ...(spec.key ? { 'data-key': spec.key } : {}) }, parent);
    el('rect', { class: 'gc-frame', width: w, height: h, rx: 6 }, g);
    mark(g, 9, 8, spec.engine);
    let tx = 29;
    if (spec.steward) { crown(g, tx, 10); tx += 15; }
    const dotRoom = spec.dot ? 16 : 8;
    text(g, { x: tx, y: 19, class: 'gc-title' }, fit(spec.title || '', w - tx - dotRoom, fontOf(12, 600)));
    if (spec.dot) el('circle', { cx: w - 10, cy: 14, r: 3.5, class: `gc-dot gc-dot-${spec.dot}` }, g);
    /* The badges from the right of the second line, then the line's words in the room they leave. */
    let bx = w - 8;
    const bfont = fontOf(10, 600);
    const badges = (spec.badges || []).filter((b) => b.kind !== 'overlap').concat((spec.badges || []).filter((b) => b.kind === 'overlap'));
    for (const b of badges.reverse()) {
      const icon = b.kind === 'overlap' ? OVERLAP_W : 0;
      const bw = Math.ceil(widthOf(b.text, bfont)) + 10 + icon;
      bx -= bw;
      /* A badge with a hover of its own is a group, the hover on it (tip()), so that it shows over the card's. */
      const at = b.tip ? el('g', { class: `gc-badge-g gc-badge-g-${b.kind}` }, g) : g;
      el('rect', { x: bx, y: h - 17, width: bw, height: 13, rx: 6.5, class: `gc-badge gc-badge-${b.kind}` }, at);
      if (icon) el('path', { d: OVERLAP_ICON, transform: `translate(${bx + 4},${h - 15})`, class: 'gc-badge-icon' }, at);
      text(at, { x: bx + icon + (bw - icon) / 2 - (icon ? 1 : 0), y: h - 7.5, 'text-anchor': 'middle', class: `gc-badge-text gc-badge-${b.kind}` }, b.text);
      if (b.tip) tip(at, b.tip);
      bx -= 4;
    }
    /* Too little room for the words leaves them out rather than showing a stub of them. */
    const room = bx - 33;
    /* `meta` may be several ways of saying the same, longest first: the first that fits whole is drawn. */
    const ways = (Array.isArray(spec.meta) ? spec.meta : [spec.meta || '']).filter(Boolean);
    const whole = ways.find((m) => widthOf(m, fontOf(11)) <= room);
    const meta = room < 56 ? '' : whole || fit(ways[ways.length - 1] || '', room, fontOf(11));
    if (meta && !/^.{0,3}…$/.test(meta)) text(g, { x: 29, y: h - 8, class: 'gc-meta' }, meta);
    if (spec.tip) tip(g, spec.tip);
    return g;
  }

  function chip(parent, spec) {
    const font = fontOf(11, 600);
    const w = spec.w || Math.ceil(widthOf(spec.text, font)) + 18;
    const h = 22;
    const g = el('g', { class: `gc-chip gc-chip-${spec.kind || 'other'}`, transform: `translate(${(spec.x - w / 2).toFixed(1)},${(spec.y - h / 2).toFixed(1)})`,
      tabindex: 0, role: 'button', ...(spec.key ? { 'data-key': spec.key } : {}) }, parent);
    el('rect', { class: 'gc-frame', width: w, height: h, rx: 11 }, g);
    text(g, { x: w / 2, y: 15, 'text-anchor': 'middle', class: 'gc-chip-text' }, fit(spec.text, w - 14, font));
    if (spec.tip) tip(g, spec.tip);
    g.dataset.w = String(w);
    return g;
  }

  /* Where a line from box `a` to box `b` leaves `a`: the middle of its left or right side ('x') or of its top or bottom
     ('y') facing `b`; `side` 'auto' takes left or right when the boxes do not overlap across. `offset` moves it along
     that side. */
  function anchor(a, b, offset = 0, side = 'auto') {
    const dx = b.x - a.x, dy = b.y - a.y;
    /* 'l' and 'r': the left or the right side whichever way `b` lies, for a line that goes round. */
    if (side === 'l' || side === 'r') return { x: a.x + (side === 'l' ? -1 : 1) * (a.w / 2 + 1), y: a.y + offset, side: 'x' };
    const s = side === 'auto' ? (Math.abs(dx) >= (a.w + b.w) / 2 * 0.75 ? 'x' : 'y') : side;
    if (s === 'x') return { x: a.x + Math.sign(dx || 1) * (a.w / 2 + 1), y: a.y + offset, side: 'x' };
    return { x: a.x + offset, y: a.y + Math.sign(dy || 1) * (a.h / 2 + 1), side: 'y' };
  }
  /* A cubic between two anchors whose handles leave each box straight out of its side; `offset` moves both ends
     along their sides, or each by its own with { from, to }; `bend` moves both handles that far to the left of the
     line from start to end (negative: to the right). */
  function cubic(a, b, offset, bend, sa, sb, reach = null) {
    const oa = typeof offset === 'object' && offset ? +offset.from || 0 : +offset || 0;
    const ob = typeof offset === 'object' && offset ? +offset.to || 0 : +offset || 0;
    const p0 = anchor(a, b, oa, sa), p3 = anchor(b, a, ob, sb);
    const len = Math.hypot(p3.x - p0.x, p3.y - p0.y) || 1;
    const k = Math.max(36, Math.min(160, len * 0.45));
    /* `reach` { from, to } scales how far each end's handle reaches: lines of one bunch that turn at different
       distances from their card do not cross. */
    const out = (p, from, f) => (p.side === 'x' ? { x: p.x + Math.sign(p.x - from.x) * k * f, y: p.y } : { x: p.x, y: p.y + Math.sign(p.y - from.y) * k * f });
    const c1 = out(p0, a, reach && reach.from > 0 ? reach.from : 1), c2 = out(p3, b, reach && reach.to > 0 ? reach.to : 1);
    if (bend) {
      const nx = -(p3.y - p0.y) / len, ny = (p3.x - p0.x) / len;
      c1.x += nx * bend; c1.y += ny * bend; c2.x += nx * bend; c2.y += ny * bend;
    }
    return { p0, c1, c2, p3 };
  }
  const pointAt = (c, t) => {
    const u = 1 - t;
    return { x: u * u * u * c.p0.x + 3 * u * u * t * c.c1.x + 3 * u * t * t * c.c2.x + t * t * t * c.p3.x,
      y: u * u * u * c.p0.y + 3 * u * u * t * c.c1.y + 3 * u * t * t * c.c2.y + t * t * t * c.p3.y };
  };
  /* How many points along cubic `c` fall inside one of `boxes` (each { x, y, w, h }, centred), with `pad` of room. */
  function hits(c, boxes, pad = 6) {
    let n = 0;
    for (let i = 1; i < 32; i++) {
      const p = pointAt(c, i / 32);
      for (const r of boxes) if (Math.abs(p.x - r.x) < r.w / 2 + pad && Math.abs(p.y - r.y) < r.h / 2 + pad) { n++; break; }
    }
    return n;
  }
  /* The candidates a line tries, in order: the sides it would take, then each pair of sides, then those bent more and
     more to either hand. */
  const SIDES = [['auto', 'auto'], ['x', 'x'], ['y', 'y'], ['x', 'y'], ['y', 'x'], ['l', 'l'], ['r', 'r']];
  const BENDS = [0, 50, -50, 110, -110, 180, -180];
  /* A path from box `a` to box `b`: { d, mid } with the count's place `labelAt` along it. With `avoid` (boxes other
     than `a` and `b`), the first candidate that passes none of them, else the one that passes the fewest. */
  function path(a, b, offset = 0, bend = 0, labelAt = 0.5, avoid = null, reach = null, lines = null) {
    const chosen = route(a, b, offset, bend, avoid, reach, lines);
    return draw(chosen, labelAt);
  }
  /* How many of `lines` (cubics) cubic `c` crosses, each counted once. */
  const polyOf = (c) => Array.from({ length: 17 }, (_, i) => pointAt(c, i / 16));
  const side = (a, b, p) => Math.sign((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x));
  function crossings(c, lines) {
    const P = polyOf(c);
    let n = 0;
    for (const l of lines || []) {
      const Q = polyOf(l);
      let hit = false;
      for (let i = 1; i < P.length && !hit; i++) {
        for (let j = 1; j < Q.length; j++) {
          if (side(P[i - 1], P[i], Q[j - 1]) * side(P[i - 1], P[i], Q[j]) < 0 && side(Q[j - 1], Q[j], P[i - 1]) * side(Q[j - 1], Q[j], P[i]) < 0) { hit = true; break; }
        }
      }
      if (hit) n++;
    }
    return n;
  }
  const fmt1 = (v) => v.toFixed(1);
  const draw = (c, labelAt = 0.5) => ({ d: `M${fmt1(c.p0.x)},${fmt1(c.p0.y)} C${fmt1(c.c1.x)},${fmt1(c.c1.y)} ${fmt1(c.c2.x)},${fmt1(c.c2.y)} ${fmt1(c.p3.x)},${fmt1(c.p3.y)}`, mid: pointAt(c, labelAt), c });
  /* The cubic from box `a` to box `b` that passes none of `avoid`, or the fewest of them. */
  /* With `lines` (cubics already drawn), of the candidates that pass the fewest boxes the one that crosses the fewest of
     those lines. */
  function route(a, b, offset = 0, bend = 0, avoid = null, reach = null, lines = null) {
    let best = cubic(a, b, offset, bend, 'auto', 'auto', reach);
    const others = (avoid || []).filter((r) => !(Math.abs(r.x - a.x) < 0.5 && Math.abs(r.y - a.y) < 0.5) && !(Math.abs(r.x - b.x) < 0.5 && Math.abs(r.y - b.y) < 0.5));
    const crossed = (c) => (lines && lines.length ? crossings(c, lines) : 0);
    if (others.length || (lines && lines.length)) {
      let fewest = hits(best, others), fewestX = crossed(best);
      for (const bd of BENDS) {
        if (!fewest && !fewestX) break;
        for (const [sa, sb] of SIDES) {
          const c = cubic(a, b, offset, bend + bd, sa, sb, reach);
          const n = hits(c, others);
          if (n > fewest) continue;
          const x = crossed(c);
          if (n < fewest || x < fewestX) { best = c; fewest = n; fewestX = x; }
          if (!fewest && !fewestX) break;
        }
      }
    }
    return best;
  }
  /* The two lines of a pair that waits on each other: one route, from `a` to `b` and back, moved `gap` apart to
     either side of it, so they run as two parallel curves that never cross. Each end stays on its card's side;
     `offset` { from, to } moves the route's ends along their sides, as for one line. */
  function pair(a, b, gap = 8, avoid = null, offset = 0) {
    const c = route(a, b, offset, 0, avoid);
    const len = Math.hypot(c.p3.x - c.p0.x, c.p3.y - c.p0.y) || 1;
    const n = { x: -(c.p3.y - c.p0.y) / len, y: (c.p3.x - c.p0.x) / len };
    const end = (p, d) => (p.side === 'x' ? { x: p.x, y: p.y + n.y * d, side: 'x' } : { x: p.x + n.x * d, y: p.y, side: 'y' });
    const mv = (p, d) => ({ x: p.x + n.x * d, y: p.y + n.y * d });
    const there = { p0: end(c.p0, gap), c1: mv(c.c1, gap), c2: mv(c.c2, gap), p3: end(c.p3, gap) };
    const back = { p0: end(c.p3, -gap), c1: mv(c.c2, -gap), c2: mv(c.c1, -gap), p3: end(c.p0, -gap) };
    /* Each count a third of the way along its own line, so the two counts are apart. */
    return [draw(there, 0.34), draw(back, 0.34)];
  }

  /* Where a line's count goes: its own place along the line unless that lies on one of `boxes` (any card, its two ends'
     included), else the first place along the line, from the middle outwards, where a count `w` wide lies on none. */
  const COUNT_AT = [0.5, 0.6, 0.4, 0.68, 0.32, 0.76, 0.24, 0.84, 0.16];
  function countSpot(p, w, boxes) {
    const free = (m) => !boxes.some((r) => r && Math.abs(m.x - r.x) < r.w / 2 + w / 2 + 2 && Math.abs(m.y - r.y) < r.h / 2 + 7 + 2);
    /* On a short line the count goes in its middle, clear of the arrow at its end. */
    if (p.c && Math.hypot(p.c.p3.x - p.c.p0.x, p.c.p3.y - p.c.p0.y) < 90) { const m = pointAt(p.c, 0.5); if (free(m)) return m; }
    if (free(p.mid) || !p.c) return p.mid;
    for (const t of COUNT_AT) { const m = pointAt(p.c, t); if (free(m)) return m; }
    /* A line too short for its count, between two cards close together: the nearest free place around its middle. */
    const c = pointAt(p.c, 0.5);
    for (let r = 6; r <= 72; r += 6) {
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * 2 * Math.PI, m = { x: c.x + r * Math.cos(a), y: c.y + r * Math.sin(a) };
        if (free(m)) return m;
      }
    }
    return p.mid;
  }
  function edge(parent, labels, spec) {
    const kind = KINDS.includes(spec.kind) ? spec.kind : 'wait';
    /* The two lines of a pair, offset apart, each carry their count nearer their own start, so the two are apart. */
    const p = spec.geometry || path(spec.from, spec.to, spec.offset || 0, spec.bend || 0, spec.labelAt || (typeof spec.offset === 'number' && spec.offset ? 0.34 : 0.5),
      spec.avoid || null, spec.reach || null);
    const line = el('path', { d: p.d, class: `gc-edge gc-${kind}`, 'marker-end': `url(#gc-head-${kind})`,
      ...(spec.fromKey ? { 'data-from': spec.fromKey } : {}), ...(spec.toKey ? { 'data-to': spec.toKey } : {}) }, parent);
    if (spec.tip) tip(line, spec.tip);
    if (spec.label !== undefined && spec.label !== '' && labels) {
      const s = String(spec.label);
      const w = Math.ceil(widthOf(s, fontOf(10, 600))) + 8;
      const mid = spec.avoid && spec.avoid.length ? countSpot(p, w, spec.avoid) : p.mid;
      const g = el('g', { class: `gc-count gc-${kind}`, transform: `translate(${mid.x.toFixed(1)},${mid.y.toFixed(1)})`,
        ...(spec.fromKey ? { 'data-from': spec.fromKey } : {}), ...(spec.toKey ? { 'data-to': spec.toKey } : {}) }, labels);
      el('rect', { x: -w / 2, y: -7, width: w, height: 14, rx: 7 }, g);
      text(g, { x: 0, y: 3.5, 'text-anchor': 'middle' }, s);
      if (spec.countTip || spec.tip) tip(g, spec.countTip || spec.tip);
    }
    return line;
  }

  /* A legend: for each item a small sample, a line of that kind or a card's border, and its words. */
  function legend(box, items) {
    box.replaceChildren();
    for (const it of items || []) {
      const span = doc.createElement('span');
      span.className = 'gc-legend-item';
      if (it.kind === 'text') { span.textContent = it.text; box.append(span); continue; }
      const svg = el('svg', { width: 26, height: 12, viewBox: '0 0 26 12', class: 'gc-legend-sample' });
      if (['here', 'window', 'background', 'none'].includes(it.kind)) {
        const g = el('g', { class: `gc-card gc-at-${it.kind}` }, svg);
        el('rect', { class: 'gc-frame', x: 3, y: 1, width: 20, height: 10, rx: 3 }, g);
      } else if (it.kind === 'youBadge') {
        el('rect', { x: 3, y: 1.5, width: 20, height: 9, rx: 4.5, class: 'gc-badge gc-badge-you' }, svg);
      } else {
        defs(svg);
        el('path', { d: 'M1,6 L22,6', class: `gc-edge gc-${it.kind}`, 'marker-end': `url(#gc-head-${it.kind})` }, svg);
      }
      span.append(svg, doc.createTextNode(it.text));
      box.append(span);
    }
  }

  return { CARD_W, CARD_H, KINDS, ENGINES, defs, card, chip, edge, legend, fit, tip, anchor, path, pair, hits, cubic, countSpot, crossings,
    overlapLines, overlapWhere, OVERLAP_CONVS, OVERLAP_FILES };
}));
