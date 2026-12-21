// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The dependency graph tab's page (src/dep-graph-view.js). The model is src/dep-graph.js viewOf: the conversations this
 * window shows go in the middle, those directly connected to them on a ring around it, grouped by how they are
 * connected: their supervisors above, the conversations they wait on to the right, those they manage below, those that
 * wait on them to the left. The rest are one box, "N more", which shows them on an outer ring when clicked.
 *
 * A box is solid for this window, grey for another window, dashed for Agent Tower's background process and dotted for
 * a conversation nothing has open; yellow when it waits on the user, with "waits on you n" and "?: n" for rows waiting on
 * a conversation they do not name. A line is a wait, labelled with the number of rows; red when two conversations wait on
 * each other; thin and dashed from a supervisor to what it manages.
 *
 * A click on a box shows a card beside it: the latest line of its reply, what it waits on and how many sub-agents run in
 * it, with Open conversation and Show agent map; a double click opens it. The wheel zooms, a drag moves the picture.
 * Nothing is drawn while the tab is hidden; the model that came meanwhile is drawn when it shows again.
 *
 * layout() is plain arithmetic and is exported for the tests.
 */
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.DepGraphPage = api;
}(typeof self !== 'undefined' ? self : this, (root) => {
  const W = 200;
  const H = 66;
  const GAP = 36;
  const OTHERS = 'others';
  const ENGINE_CLASS = { 'claude-code': 'claude', codex: 'codex', opencode: 'opencode', 'opencode-plus': 'opencode', antigravity: 'antigravity' };

  /* Which side of the centre a ring node goes on: 0 top (supervisors), 1 right (waited on), 2 bottom (managed and the
     rest), 3 left (waiting on the centre). */
  function sideOf(key, center, edges) {
    let side = 2, weight = -1;
    for (const e of edges) {
      const fromC = center.has(e.from), toC = center.has(e.to);
      if (e.from === key && toC) { const s = e.kind === 'wait' ? 3 : 0; const w = e.kind === 'wait' ? 10 + e.count : 1; if (w > weight) { side = s; weight = w; } }
      if (e.to === key && fromC) { const s = e.kind === 'wait' ? 1 : 2; const w = e.kind === 'wait' ? 10 + e.count : 1; if (w > weight) { side = s; weight = w; } }
    }
    return side;
  }

  const overlaps = (a, b, pad = 8) => Math.abs(a.x - b.x) < W + pad && Math.abs(a.y - b.y) < H + pad;

  /* The angle of each of `list` (sorted by side): each side's boxes spread around its own direction, top, right,
     bottom, left, a step of a full turn over their number apart; when two neighbouring sides would run into each
     other, all of them one after another instead, the largest side kept on its direction. */
  const DIRS = [-Math.PI / 2, 0, Math.PI / 2, Math.PI];
  function anglesOf(list) {
    const n = list.length;
    const step = (2 * Math.PI) / Math.max(n, 4);
    const count = [0, 0, 0, 0];
    for (const x of list) count[x.side]++;
    const out = new Map();
    const fits = count.every((k, s) => (k + count[(s + 1) % 4]) * step / 2 <= Math.PI / 2 + 1e-9);
    if (fits) {
      const seen = [0, 0, 0, 0];
      for (const x of list) out.set(x.key, DIRS[x.side] + (seen[x.side]++ - (count[x.side] - 1) / 2) * step);
      return out;
    }
    const big = count.indexOf(Math.max(...count));
    const before = list.findIndex((x) => x.side === big);
    const start = DIRS[big] - (before + (count[big] - 1) / 2) * step;
    list.forEach((x, i) => out.set(x.key, start + i * step));
    return out;
  }

  /* Points on an ellipse of radii rx, ry for `list`, grown until no two boxes, nor a box and `avoid`, overlap. */
  function onEllipse(list, rx, ry, avoid) {
    if (!list.length) return { at: new Map(), rx, ry };
    const angles = anglesOf(list);
    let at = new Map();
    for (let tries = 0; tries < 40; tries++) {
      at = new Map();
      for (const x of list) { const a = angles.get(x.key); at.set(x.key, { x: Math.cos(a) * rx, y: Math.sin(a) * ry }); }
      const pts = [...at.values()];
      let bad = false;
      for (let i = 0; i < pts.length && !bad; i++) {
        if (avoid.some((b) => overlaps(pts[i], b, GAP))) bad = true;
        for (let j = i + 1; j < pts.length && !bad; j++) if (overlaps(pts[i], pts[j])) bad = true;
      }
      if (!bad) break;
      rx *= 1.12; ry *= 1.12;
    }
    return { at, rx, ry };
  }

  /*
   * Box centres for model `m`: { at: Map key -> { x, y }, bounds: { x, y, w, h } }. The key 'others' is the folded box
   * when it is drawn.
   */
  function layout(m) {
    const at = new Map();
    const center = m.center || [];
    /* The centre is a column, so that the lines to the sides reach each box without crossing another. */
    const cols = Math.max(1, Math.ceil(center.length / 4));
    const rows = Math.max(1, Math.ceil(center.length / cols));
    center.forEach((n, i) => {
      const c = i % cols, r = Math.floor(i / cols);
      at.set(n.key, { x: (c - (cols - 1) / 2) * (W + GAP), y: (r - (rows - 1) / 2) * (H + GAP) });
    });
    const centerKeys = new Set(center.map((n) => n.key));
    const halfW = (cols * (W + GAP)) / 2, halfH = (rows * (H + GAP)) / 2;
    const ring = (m.ring || []).map((n) => ({ key: n.key, side: sideOf(n.key, centerKeys, m.edges || []), title: n.title || '' }));
    ring.sort((a, b) => a.side - b.side || a.title.localeCompare(b.title));
    const inner = [...at.values()];
    let rx = halfW + W + 60, ry = halfH + H + 70;
    const per = ring.length * (W * 0.9 + GAP);
    const perimeter = (a, b) => Math.PI * (3 * (a + b) - Math.sqrt((3 * a + b) * (a + 3 * b)));
    while (ring.length && perimeter(rx, ry) < per) { rx *= 1.1; ry *= 1.1; }
    const one = onEllipse(ring, rx, ry, inner);
    for (const [k, p] of one.at) at.set(k, p);
    let outerR = { rx: one.rx, ry: one.ry };
    const outer = (m.outer || []).map((n) => ({ key: n.key, side: 2, title: n.title || '' })).sort((a, b) => a.title.localeCompare(b.title));
    if (outer.length) {
      let orx = one.rx + W + 120, ory = one.ry + H + 120;
      while (perimeter(orx, ory) < outer.length * (W * 0.9 + GAP)) { orx *= 1.1; ory *= 1.1; }
      const two = onEllipse(outer, orx, ory, [...at.values()]);
      for (const [k, p] of two.at) at.set(k, p);
      outerR = { rx: two.rx, ry: two.ry };
    }
    if (m.others && m.others.count > 0) {
      const ox = ring.length ? outerR.rx * 0.78 + W * 0.6 : halfW + W + 80;
      const oy = ring.length ? outerR.ry * 0.78 + H : halfH + H + 60;
      at.set(OTHERS, { x: ox, y: oy });
    }
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const p of at.values()) { x0 = Math.min(x0, p.x - W / 2); y0 = Math.min(y0, p.y - H / 2); x1 = Math.max(x1, p.x + W / 2); y1 = Math.max(y1, p.y + H / 2); }
    if (!at.size) { x0 = -W; y0 = -H; x1 = W; y1 = H; }
    return { at, bounds: { x: x0 - 40, y: y0 - 40, w: x1 - x0 + 80, h: y1 - y0 + 80 } };
  }

  /* Where a line from the box at `p` to the box at `q` leaves it: the middle of its left or right side when the boxes
     do not overlap across, else of its top or bottom, moved along that side by `offset`. The centre is a column, so a
     line that leaves a centre box sideways passes beside the boxes above and below it rather than through them. */
  function anchor(p, q, offset = 0) {
    const dx = q.x - p.x, dy = q.y - p.y;
    if (Math.abs(dx) >= W * 0.75) return { x: p.x + Math.sign(dx || 1) * (W / 2 + 2), y: p.y + offset, side: 'x' };
    return { x: p.x + offset, y: p.y + Math.sign(dy || 1) * (H / 2 + 2), side: 'y' };
  }
  /* For the tests: where the line from `p` towards `q` leaves the box at `p`. */
  const border = (p, q) => anchor(p, q);

  /* A curved path from box `a` to box `b`: { d, mid }. `offset` moves both ends along their sides, which keeps the two
     lines of a pair that wait on each other apart; `bend` bends it by that share of its length. */
  function curve(a, b, bend, offset = 0) {
    const p0 = anchor(a, b, offset), p2 = anchor(b, a, offset);
    const dx = p2.x - p0.x, dy = p2.y - p0.y;
    const ctrl = { x: (p0.x + p2.x) / 2 - dy * bend, y: (p0.y + p2.y) / 2 + dx * bend };
    const mid = { x: 0.25 * p0.x + 0.5 * ctrl.x + 0.25 * p2.x, y: 0.25 * p0.y + 0.5 * ctrl.y + 0.25 * p2.y };
    return { d: `M${p0.x.toFixed(1)},${p0.y.toFixed(1)} Q${ctrl.x.toFixed(1)},${ctrl.y.toFixed(1)} ${p2.x.toFixed(1)},${p2.y.toFixed(1)}`, mid };
  }

  const api = { layout, border, curve, sideOf, anglesOf, W, H, OTHERS };
  const doc = root && root.document;
  if (!doc || !doc.getElementById('graph')) return api;

  /* ---------- the page ---------- */
  const vscode = typeof root.acquireVsCodeApi === 'function' ? root.acquireVsCodeApi() : { postMessage() {}, getState() { return null; }, setState() {} };
  let words = {};
  try { words = JSON.parse(doc.getElementById('words').textContent || '{}'); } catch (_) { words = {}; }
  const NS = 'http://www.w3.org/2000/svg';
  const $ = (id) => doc.getElementById(id);
  const svg = $('graph');
  const stage = $('stage');
  const pop = $('pop');
  const fmt = (t, n, y) => String(t || '').replace('{n}', String(n)).replace('{y}', String(y));
  const el = (name, attrs = {}, parent = null) => {
    const e = doc.createElementNS(NS, name);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
    if (parent) parent.append(e);
    return e;
  };
  const html = (tag, cls, text) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };

  $('heading').textContent = words.title || '';
  $('allWords').textContent = words.showAll || '';
  $('manageWords').textContent = words.supervisors || '';
  $('fit').textContent = words.fit || 'Fit';
  const legend = $('legend');
  for (const line of words.legend || []) legend.append(html('span', 'legend-item', line));

  let model = null;
  let pending = null;
  let view = { x: 0, y: 0, k: 1 };
  let fitted = false;
  let selected = '';
  const state = vscode.getState() || {};
  $('all').checked = state.all === true;
  $('manage').checked = state.manage !== false;
  const tellOptions = () => {
    vscode.setState({ all: $('all').checked, manage: $('manage').checked });
    vscode.postMessage({ type: 'options', all: $('all').checked, manage: $('manage').checked });
  };
  $('all').addEventListener('change', tellOptions);
  $('manage').addEventListener('change', tellOptions);
  $('fit').addEventListener('click', () => { fitted = false; apply(); });

  /* A title cut to fit `width` pixels in at most `lines` lines, by the page's own font. */
  const measure = doc.createElement('canvas').getContext('2d');
  const fontOf = (size, weight = 400) => `${weight} ${size}px ${getComputedStyle(doc.body).fontFamily || 'sans-serif'}`;
  /* Words of Latin text stay whole; a CJK character is a word of its own. */
  const tokens = (text) => String(text || '').match(/[\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uffef]|[^\s\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uffef]+\s*|\s+/g) || [];
  function wrap(text, width, lines, font) {
    measure.font = font;
    const fit = (t) => measure.measureText(t).width <= width;
    const out = [];
    let line = '';
    const words = tokens(text);
    for (let i = 0; i < words.length; i++) {
      const next = line + words[i];
      if (fit(next.trimEnd())) { line = next; continue; }
      if (out.length === lines - 1 || !line) {
        /* The last line, or a word longer than a line: cut it with an ellipsis. */
        let cut = (line || '') + words.slice(i).join('');
        if (fit(cut.trimEnd())) { out.push(cut.trimEnd()); return out; }
        while (cut && !fit(cut.trimEnd() + '\u2026')) cut = cut.slice(0, -1);
        out.push(cut.trimEnd() + '\u2026');
        return out;
      }
      out.push(line.trimEnd());
      line = words[i].trimStart();
    }
    if (line.trim()) out.push(line.trimEnd());
    return out;
  }
  const placeWords = (n) => {
    const w = n.where || {};
    if (w.kind === 'here') return words.here;
    if (w.kind === 'window') return w.label ? `${words.window} · ${w.label}` : words.window;
    if (w.kind === 'background') return words.background;
    return words.none;
  };
  const byKey = new Map();

  function drawNode(g, n, p) {
    const kind = (n.where && n.where.kind) || 'none';
    const cls = ['box', `at-${kind}`, n.waitsUser > 0 ? 'you' : '', selected === n.key ? 'selected' : '', n.supervisor ? 'steward' : ''].filter(Boolean).join(' ');
    const box = el('g', { class: cls, transform: `translate(${(p.x - W / 2).toFixed(1)},${(p.y - H / 2).toFixed(1)})`, 'data-key': n.key, tabindex: 0 }, g);
    el('rect', { class: 'frame', width: W, height: H, rx: 8 }, box);
    el('rect', { class: `engine ${ENGINE_CLASS[n.sourceId] || 'other'}`, x: 0, y: 6, width: 4, height: H - 12, rx: 2 }, box);
    const lines = wrap(n.title || n.sessionId.slice(0, 8), W - 22, 2, fontOf(12, 600));
    lines.forEach((t, i) => { const tx = el('text', { class: 'title', x: 12, y: 21 + i * 15 }, box); tx.textContent = t; });
    const badges = [];
    if (n.waitsUser > 0) badges.push({ cls: 'b-you', text: `${words.waitsYou} ${n.waitsUser}` });
    if (n.waitsUnknown > 0) badges.push({ cls: 'b-unknown', text: `${words.unknown}: ${n.waitsUnknown}` });
    if (n.supervisor) badges.push({ cls: 'b-steward', text: words.supervisor });
    /* The badges sit on the box's top edge, at its right end, so they take no room from the words. */
    let bx = W - 8;
    measure.font = fontOf(10, 600);
    for (const b of badges.reverse()) {
      const w = Math.ceil(measure.measureText(b.text).width) + 12;
      bx -= w;
      el('rect', { class: `badge ${b.cls}`, x: bx, y: -8, width: w, height: 16, rx: 8 }, box);
      const t = el('text', { class: `badge-text ${b.cls}`, x: bx + w / 2, y: 4, 'text-anchor': 'middle' }, box);
      t.textContent = b.text;
      bx -= 4;
    }
    const placeLine = wrap(placeWords(n), W - 22, 1, fontOf(10));
    const pt = el('text', { class: 'place', x: 12, y: H - 9 }, box);
    pt.textContent = placeLine[0] || '';
    const tip = el('title', {}, box);
    tip.textContent = [n.title, placeWords(n), n.last ? `${words.last}: ${n.last}` : ''].filter(Boolean).join('\n');
    box.addEventListener('click', (e) => { e.stopPropagation(); select(n.key); });
    box.addEventListener('dblclick', (e) => { e.stopPropagation(); open(n, 'open'); });
    box.addEventListener('keydown', (e) => { if (e.key === 'Enter') open(n, 'open'); if (e.key === ' ') { e.preventDefault(); select(n.key); } });
  }

  function drawOthers(g, p) {
    const box = el('g', { class: 'box others', transform: `translate(${(p.x - W / 2).toFixed(1)},${(p.y - H / 2).toFixed(1)})`, tabindex: 0 }, g);
    el('rect', { class: 'frame', width: W, height: H, rx: 8 }, box);
    const t = el('text', { class: 'title', x: W / 2, y: H / 2 + 4, 'text-anchor': 'middle' }, box);
    t.textContent = fmt(model.others.waitsUser ? words.others : words.othersNoYou, model.others.count, model.others.waitsUser);
    box.addEventListener('click', (e) => { e.stopPropagation(); $('all').checked = true; tellOptions(); });
  }

  function paint() {
    if (!model) return;
    if (doc.hidden) { pending = model; return; }
    byKey.clear();
    for (const n of [...(model.center || []), ...(model.ring || []), ...(model.outer || [])]) byKey.set(n.key, n);
    const { at, bounds } = layout(model);
    svg.replaceChildren();
    const defs = el('defs', {}, svg);
    for (const [id, cls] of [['arrow', 'wait'], ['arrowRed', 'mutual'], ['arrowGrey', 'manage']]) {
      const mk = el('marker', { id, viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto-start-reverse' }, defs);
      el('path', { d: 'M0,0 L10,5 L0,10 z', class: `head ${cls}` }, mk);
    }
    const world = el('g', { id: 'world' }, svg);
    const lines = el('g', { class: 'edges' }, world);
    const boxes = el('g', { class: 'boxes' }, world);
    /* The counts above the boxes, so that a line passing behind a box keeps its number in sight. */
    const labels = el('g', { class: 'labels' }, world);
    for (const e of model.edges || []) {
      const a = at.get(e.from), b = at.get(e.to);
      if (!a || !b) continue;
      const cls = e.kind === 'manage' ? `edge manage${e.lead ? ' lead' : ''}` : `edge wait${e.mutual ? ' mutual' : ''}`;
      const c = curve(a, b, e.kind === 'manage' ? 0.03 : 0.06, e.mutual ? (e.from < e.to ? -9 : 9) : 0);
      const path = el('path', { d: c.d, class: cls, 'data-from': e.from, 'data-to': e.to,
        'marker-end': `url(#${e.kind === 'manage' ? 'arrowGrey' : e.mutual ? 'arrowRed' : 'arrow'})` }, lines);
      if (e.kind === 'wait') path.setAttribute('stroke-width', String(Math.min(4, 1.2 + Math.log2(1 + e.count))));
      const tip = el('title', {}, path);
      tip.textContent = (e.rows || []).map((r) => `${r.number}. ${r.title}`).join('\n') || `${e.count}`;
      if (e.kind === 'wait') {
        const lg = el('g', { class: `count${e.mutual ? ' mutual' : ''}`, transform: `translate(${c.mid.x.toFixed(1)},${c.mid.y.toFixed(1)})` }, labels);
        el('rect', { x: -9, y: -8, width: 18, height: 16, rx: 8 }, lg);
        const t = el('text', { x: 0, y: 4, 'text-anchor': 'middle' }, lg);
        t.textContent = String(e.count);
        el('title', {}, lg).textContent = tip.textContent;
      }
    }
    for (const [k, p] of at) {
      if (k === OTHERS) { drawOthers(boxes, p); continue; }
      const n = byKey.get(k);
      if (n) drawNode(boxes, n, p);
    }
    svg.dataset.bounds = JSON.stringify(bounds);
    $('empty').hidden = at.size > 0;
    $('empty').textContent = words.empty || '';
    if (model.more > 0) legend.dataset.more = fmt(words.more, model.more); else delete legend.dataset.more;
    if (!fitted) fit(bounds);
    apply();
    if (selected && byKey.has(selected)) showPop(selected); else hidePop();
  }

  function fit(bounds) {
    const r = stage.getBoundingClientRect();
    const k = Math.min(1.25, Math.max(0.2, Math.min(r.width / bounds.w, r.height / bounds.h)));
    view = { k, x: r.width / 2 - (bounds.x + bounds.w / 2) * k, y: r.height / 2 - (bounds.y + bounds.h / 2) * k };
    fitted = true;
  }
  function apply() {
    if (!fitted && svg.dataset.bounds) fit(JSON.parse(svg.dataset.bounds));
    const w = $('world');
    if (w) w.setAttribute('transform', `translate(${view.x.toFixed(1)},${view.y.toFixed(1)}) scale(${view.k.toFixed(4)})`);
    if (selected) showPop(selected);
  }

  function select(key) {
    selected = selected === key ? '' : key;
    for (const b of svg.querySelectorAll('.box')) b.classList.toggle('selected', b.dataset.key === selected);
    for (const p of svg.querySelectorAll('.edge')) p.classList.toggle('dim', !!selected && p.dataset.from !== selected && p.dataset.to !== selected);
    if (selected) showPop(selected); else hidePop();
  }
  function hidePop() { pop.hidden = true; pop.replaceChildren(); }
  function showPop(key) {
    const n = byKey.get(key);
    const g = svg.querySelector(`.box[data-key="${CSS.escape(key)}"]`);
    if (!n || !g) { hidePop(); return; }
    pop.replaceChildren();
    pop.append(html('div', 'pop-title', n.title || n.sessionId));
    pop.append(html('div', 'pop-place', placeWords(n)));
    const row = (label, text) => { const d = html('div', 'pop-row'); d.append(html('span', 'pop-label', label), html('span', 'pop-text', text)); pop.append(d); };
    row(words.last, n.last || '—');
    const waits = [];
    if (n.waitsUser) waits.push(`${words.you} ${n.waitsUser}`);
    for (const e of model.edges || []) if (e.kind === 'wait' && e.from === key) {
      const t = e.to === OTHERS ? fmt(words.othersNoYou, model.others.count, 0) : ((byKey.get(e.to) || {}).title || e.to);
      waits.push(`${t} ${e.count}`);
    }
    if (n.waitsUnknown) waits.push(`${words.unnamed} ${n.waitsUnknown}`);
    row(words.waitingFor, waits.length ? waits.join('\n') : words.nothing);
    row(words.subagents, Number.isInteger(n.subagents) ? String(n.subagents) : words.unknownCount);
    const doing = (n.rows || []).filter((r) => r.state === 'doing').slice(0, 3).map((r) => `${r.number}. ${r.title}`);
    if (doing.length) row(words.doing, doing.join('\n'));
    const btns = html('div', 'pop-buttons');
    const b1 = html('button', 'primary', words.open);
    const b2 = html('button', 'secondary', words.openMap);
    b1.type = b2.type = 'button';
    b1.addEventListener('click', () => open(n, 'open'));
    b2.addEventListener('click', () => open(n, 'openMap'));
    btns.append(b1, b2);
    pop.append(btns);
    pop.hidden = false;
    const r = g.getBoundingClientRect(), s = stage.getBoundingClientRect();
    const pw = pop.offsetWidth || 280, ph = pop.offsetHeight || 160;
    let left = r.right - s.left + 10;
    if (left + pw > s.width - 6) left = Math.max(6, r.left - s.left - pw - 10);
    const top = Math.min(Math.max(6, r.top - s.top), Math.max(6, s.height - ph - 6));
    pop.style.left = `${left}px`;
    pop.style.top = `${top}px`;
  }
  function open(n, type) { vscode.postMessage({ type, sourceId: n.sourceId, sessionId: n.sessionId, title: n.title || '' }); }

  stage.addEventListener('click', (e) => { if (!pop.contains(e.target)) { if (selected) select(selected); } });
  doc.addEventListener('keydown', (e) => { if (e.key === 'Escape' && selected) select(selected); });
  let drag = null;
  svg.addEventListener('pointerdown', (e) => { if (e.target.closest && e.target.closest('.box')) return; drag = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y }; svg.setPointerCapture(e.pointerId); });
  svg.addEventListener('pointermove', (e) => { if (!drag) return; view.x = drag.vx + e.clientX - drag.x; view.y = drag.vy + e.clientY - drag.y; apply(); });
  svg.addEventListener('pointerup', () => { drag = null; });
  svg.addEventListener('wheel', (e) => {
    e.preventDefault();
    const s = stage.getBoundingClientRect();
    const mx = e.clientX - s.left, my = e.clientY - s.top;
    const k = Math.min(3, Math.max(0.15, view.k * Math.exp(-e.deltaY * 0.0015)));
    view = { k, x: mx - ((mx - view.x) * k) / view.k, y: my - ((my - view.y) * k) / view.k };
    apply();
  }, { passive: false });
  root.addEventListener('resize', () => { fitted = false; apply(); });
  doc.addEventListener('visibilitychange', () => { if (!doc.hidden && pending) { model = pending; pending = null; paint(); } });

  root.addEventListener('message', (ev) => {
    const msg = ev.data;
    if (!msg || msg.type !== 'graph') return;
    const first = !model;
    model = msg.model;
    if (msg.opts) { $('all').checked = msg.opts.all === true; $('manage').checked = msg.opts.manage !== false; }
    const t = new Date(msg.at || Date.now());
    $('updated').textContent = `${words.updated} ${t.toLocaleTimeString()}`;
    if (first) fitted = false;
    paint();
  });
  vscode.postMessage({ type: 'ready' });
  if (state.all === true || state.manage === false) tellOptions();
  return api;
}));
