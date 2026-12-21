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
 * Each conversation is a compact card (media/graph-cards.js): its agent's mark, its title, where it is, its status dot,
 * and small badges, "waits on you n" and "?: n" for rows waiting on a conversation they do not name. The card's border
 * is the accent for this window, plain for another window, dashed for Agent Tower's background process and dotted for
 * a conversation nothing has open. A line is a wait, with the number of rows on it; red when two conversations wait on
 * each other; dashed and quiet from a supervisor to what it manages, dotted to what it only observes.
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
  /* The cards' size, media/graph-cards.js CARD_W and CARD_H. */
  const W = 216;
  const H = 44;
  const GAP = 22;
  const OTHERS = 'others';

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
   * when it is drawn. `aspect`, the view's height over its width, makes the ring as tall as the view is: a wide view
   * gets a flat ring, a tall one a round ring, so the graph fills it when it is fitted.
   */
  function layout(m, { aspect = 0.6 } = {}) {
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
    let rx = halfW + W + 40, ry = Math.max(halfH + H + 44, (halfW + W + 40) * Math.min(1.2, Math.max(0.35, aspect)));
    const per = ring.length * (W * 0.9 + GAP);
    const perimeter = (a, b) => Math.PI * (3 * (a + b) - Math.sqrt((3 * a + b) * (a + 3 * b)));
    while (ring.length && perimeter(rx, ry) < per) { rx *= 1.1; ry *= 1.1; }
    const one = onEllipse(ring, rx, ry, inner);
    for (const [k, p] of one.at) at.set(k, p);
    let outerR = { rx: one.rx, ry: one.ry };
    const outer = (m.outer || []).map((n) => ({ key: n.key, title: n.title || '' })).sort((a, b) => a.title.localeCompare(b.title));
    if (outer.length) {
      /* The folded ones, when shown, go just outside the ring, each in the middle of the widest gap left between the
         ring's boxes, so they stay near the centre and fill the room the ring leaves. */
      const inAngles = [...anglesOf(ring).values()].map((a) => ((a % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)).sort((a, b) => a - b);
      const gaps = inAngles.length ? inAngles.map((a, i) => ({ from: a, size: ((inAngles[(i + 1) % inAngles.length] - a + 2 * Math.PI) % (2 * Math.PI)) || 2 * Math.PI }))
        : [{ from: -Math.PI / 2, size: 2 * Math.PI }];
      const spots = [];
      for (let i = 0; i < outer.length; i++) {
        gaps.sort((a, b) => b.size - a.size);
        const g = gaps.shift();
        spots.push(g.from + g.size / 2);
        gaps.push({ from: g.from, size: g.size / 2 }, { from: g.from + g.size / 2, size: g.size / 2 });
      }
      spots.sort((a, b) => a - b);
      /* As much further out across as down, in the ring's own proportions, so the whole keeps the view's shape. */
      let orx = Math.max(one.rx + W * 0.55, one.rx * 1.22), ory = Math.max(one.ry + H * 0.9, one.ry * 1.3);
      for (let tries = 0; tries < 30; tries++) {
        const placed = outer.map((n, i) => [n.key, { x: Math.cos(spots[i]) * orx, y: Math.sin(spots[i]) * ory }]);
        const others = [...at.values()];
        const clash = placed.some(([, p], i) => others.some((q) => overlaps(p, q, GAP)) || placed.some(([, q], j) => j !== i && overlaps(p, q)));
        if (!clash || tries === 29) { for (const [k, p] of placed) at.set(k, p); break; }
        orx *= 1.08; ory *= 1.08;
      }
      outerR = { rx: orx, ry: ory };
    }
    if (m.others && m.others.count > 0) {
      const ox = ring.length ? outerR.rx * 0.8 + W * 0.45 : halfW + W + 60;
      const oy = ring.length ? outerR.ry * 0.8 + H * 0.8 : halfH + H + 40;
      at.set(OTHERS, { x: ox, y: oy });
    }
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const p of at.values()) { x0 = Math.min(x0, p.x - W / 2); y0 = Math.min(y0, p.y - H / 2); x1 = Math.max(x1, p.x + W / 2); y1 = Math.max(y1, p.y + H / 2); }
    if (!at.size) { x0 = -W; y0 = -H; x1 = W; y1 = H; }
    return { at, bounds: { x: x0 - 24, y: y0 - 24, w: x1 - x0 + 48, h: y1 - y0 + 48 } };
  }

  const api = { layout, sideOf, anglesOf, W, H, OTHERS };
  const doc = root && root.document;
  if (!doc || !doc.getElementById('graph')) return api;

  /* ---------- the page ---------- */
  const GC = root.GraphCards;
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
  const legendBox = $('legend');
  const legendItems = (m) => {
    const kinds = new Set((m.edges || []).map((e) => (e.kind === 'manage' ? (e.lead ? 'manage' : 'observe') : e.mutual ? 'mutual' : 'wait')));
    const nodes = [...(m.center || []), ...(m.ring || []), ...(m.outer || [])];
    const places = new Set(nodes.map((n) => (n.where && n.where.kind) || 'none'));
    const L = words.legendItems || {};
    return [
      ...['here', 'window', 'background', 'none'].filter((k) => places.has(k)).map((k) => ({ kind: k, text: L[k] || k })),
      ...(nodes.some((n) => n.waitsUser > 0) ? [{ kind: 'youBadge', text: L.you || 'waits on you' }] : []),
      ...['wait', 'mutual', 'manage', 'observe'].filter((k) => kinds.has(k)).map((k) => ({ kind: k, text: L[k] || k })),
      ...(nodes.some((n) => n.waitsUnknown > 0) ? [{ kind: 'text', text: L.unknown || '?: n' }] : []),
    ];
  };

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

  const placeWords = (n) => {
    const w = n.where || {};
    if (w.kind === 'here') return words.here;
    if (w.kind === 'window') return w.label ? fmt(words.windowNamed, w.label) : words.window;
    if (w.kind === 'background') return words.background;
    return words.none;
  };
  /* A card's second line: where it is and how many rows are under way; for this window's own, whose border says where
     it is, the rows alone. */
  const shortPlace = (n) => {
    const w = n.where || {};
    if (w.kind === 'window') return w.label || words.window;
    if (w.kind === 'background') return words.backgroundShort;
    return placeWords(n);
  };
  const metaOf = (n) => {
    const doing = n.doing > 0 ? fmt(words.doingN, n.doing) : '';
    if (n.where && n.where.kind === 'here') return doing || placeWords(n);
    const dot = ' \u00b7 ';
    return [[placeWords(n), doing].filter(Boolean).join(dot), [shortPlace(n), doing].filter(Boolean).join(dot), shortPlace(n)];
  };
  const byKey = new Map();

  function drawNode(g, n, p) {
    const badges = [];
    if (n.waitsUser > 0) badges.push({ kind: 'you', text: `${words.waitsYou} ${n.waitsUser}` });
    if (n.waitsUnknown > 0) badges.push({ kind: 'unknown', text: `?: ${n.waitsUnknown}` });
    const card = GC.card(g, { x: p.x, y: p.y, w: W, h: H, title: n.title || n.sessionId.slice(0, 8), meta: metaOf(n), engine: n.sourceId,
      dot: n.dot || '', badges, place: (n.where && n.where.kind) || 'none', steward: !!n.supervisor, key: n.key,
      cls: selected === n.key ? 'gc-selected' : '',
      tip: [n.title, placeWords(n), n.last ? `${words.last}: ${n.last}` : ''].filter(Boolean).join('\n') });
    card.addEventListener('click', (e) => { e.stopPropagation(); select(n.key); });
    card.addEventListener('dblclick', (e) => { e.stopPropagation(); open(n, 'open'); });
    card.addEventListener('keydown', (e) => { if (e.key === 'Enter') open(n, 'open'); if (e.key === ' ') { e.preventDefault(); select(n.key); } });
  }

  function drawOthers(g, p) {
    const text = fmt(model.others.waitsUser ? words.others : words.othersNoYou, model.others.count, model.others.waitsUser);
    const chip = GC.chip(g, { x: p.x, y: p.y, text, kind: 'more', w: W, tip: words.showAll });
    chip.addEventListener('click', (e) => { e.stopPropagation(); $('all').checked = true; tellOptions(); });
  }

  function paint() {
    if (!model) return;
    if (doc.hidden) { pending = model; return; }
    byKey.clear();
    for (const n of [...(model.center || []), ...(model.ring || []), ...(model.outer || [])]) byKey.set(n.key, n);
    const sr = stage.getBoundingClientRect();
    const { at, bounds } = layout(model, { aspect: sr.width > 0 ? sr.height / sr.width : 0.6 });
    svg.replaceChildren();
    GC.defs(svg);
    const world = el('g', { id: 'world' }, svg);
    const lines = el('g', { class: 'edges' }, world);
    const boxes = el('g', { class: 'boxes' }, world);
    /* The counts above the cards, so that a line passing behind a card keeps its number in sight. */
    const labels = el('g', { class: 'labels' }, world);
    const box = (k) => { const p = at.get(k); return p ? { x: p.x, y: p.y, w: W, h: k === OTHERS ? 22 : H } : null; };
    /* Every line keeps off the cards it does not join. */
    const avoid = [...at.keys()].map(box);
    /* A supervisor's lines into the folded box add nothing the box does not say, and would cross the whole graph. */
    const waitPairs = new Set((model.edges || []).filter((e) => e.kind === 'wait').flatMap((e) => [`${e.from}\u0000${e.to}`, `${e.to}\u0000${e.from}`]));
    /* A supervisor that also waits on a conversation it manages is joined to it by the wait alone: two lines between
       one pair of cards would run side by side and tangle. */
    const drawnEdges = (model.edges || []).filter((e) => at.has(e.from) && at.has(e.to) && !(e.kind === 'manage' && (e.from === OTHERS || e.to === OTHERS))
      && !(e.kind === 'manage' && waitPairs.has(`${e.from}\u0000${e.to}`)));
    /* The lines that meet a card spread along its side, in the order of where their other ends are, so that none
       share a point. */
    const spread = new Map();
    /* How far each line's handle reaches out of a card it leaves or enters: of the lines on one side of a card that
       go up, the one to the highest card turns first; of those that go down, the one to the lowest; so a bunch of
       lines fans out without crossing. */
    const reach = new Map();
    for (const k of at.keys()) {
      const here = at.get(k);
      const mine = drawnEdges.filter((e) => !e.mutual && (e.from === k || e.to === k));
      const other = (e) => at.get(e.from === k ? e.to : e.from);
      mine.sort((x, y) => other(x).y - other(y).y || other(x).x - other(y).x);
      const step = Math.min(9, (H - 16) / Math.max(1, mine.length - 1));
      mine.forEach((e, i) => spread.set(`${k}\u0000${model.edges.indexOf(e)}`, mine.length > 1 ? (i - (mine.length - 1) / 2) * step : 0));
      for (const dir of [-1, 1]) {
        const side = mine.filter((e) => (other(e).x >= here.x) === (dir > 0));
        const up = side.filter((e) => other(e).y < here.y - H / 2).sort((x, y) => other(x).y - other(y).y);
        const down = side.filter((e) => other(e).y > here.y + H / 2).sort((x, y) => other(y).y - other(x).y);
        for (const group of [up, down]) group.forEach((e, r) => reach.set(`${k}\u0000${model.edges.indexOf(e)}`, 0.5 + 0.35 * r));
      }
    }
    /* A pair that waits on each other shares one route, its two lines drawn apart on either side of it. */
    const pairs = new Map();
    for (const e of drawnEdges) {
      if (!e.mutual) continue;
      const id = [e.from, e.to].sort().join('\u0000');
      if (!pairs.has(id)) {
        const [x, y] = [e.from, e.to].sort();
        const [there, back] = GC.pair(box(x), box(y), 8, avoid);
        pairs.set(id, { [`${x}\u0000${y}`]: there, [`${y}\u0000${x}`]: back });
      }
    }
    for (const e of drawnEdges) {
      const a = box(e.from), b = box(e.to);
      if (!a || !b) continue;
      const i = model.edges.indexOf(e);
      const kind = e.kind === 'manage' ? (e.lead ? 'manage' : 'observe') : e.mutual ? 'mutual' : 'wait';
      const geometry = e.mutual ? pairs.get([e.from, e.to].sort().join('\u0000'))[`${e.from}\u0000${e.to}`] : null;
      GC.edge(lines, e.kind === 'wait' ? labels : null, { from: a, to: b, kind, label: e.kind === 'wait' ? e.count : '', geometry,
        offset: { from: spread.get(`${e.from}\u0000${i}`) || 0, to: spread.get(`${e.to}\u0000${i}`) || 0 },
        reach: { from: reach.get(`${e.from}\u0000${i}`) || 1, to: reach.get(`${e.to}\u0000${i}`) || 1 },
        labelAt: 0.75, fromKey: e.from, toKey: e.to, avoid,
        tip: (e.rows || []).map((r) => `${r.number}. ${r.title}`).join('\n') });
    }
    for (const [k, p] of at) {
      if (k === OTHERS) { drawOthers(boxes, p); continue; }
      const n = byKey.get(k);
      if (n) drawNode(boxes, n, p);
    }
    svg.dataset.bounds = JSON.stringify(bounds);
    $('empty').hidden = at.size > 0;
    $('empty').textContent = words.empty || '';
    GC.legend(legendBox, legendItems(model));
    if (model.more > 0) legendBox.append(html('span', 'gc-legend-item', fmt(words.more, model.more)));
    if (!fitted) fit(bounds);
    apply();
    if (selected && byKey.has(selected)) showPop(selected); else hidePop();
  }

  /* The whole graph centred and filling the view, up to MAX_ZOOM times its size. */
  const MAX_ZOOM = 1.6;
  function fit(bounds) {
    const r = stage.getBoundingClientRect();
    const k = Math.min(MAX_ZOOM, Math.max(0.35, Math.min(r.width / bounds.w, r.height / bounds.h)));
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
    for (const b of svg.querySelectorAll('.gc-card')) b.classList.toggle('gc-selected', b.dataset.key === selected);
    for (const p of svg.querySelectorAll('.gc-edge')) p.classList.toggle('gc-dim', !!selected && p.dataset.from !== selected && p.dataset.to !== selected);
    if (selected) showPop(selected); else hidePop();
  }
  function hidePop() { pop.hidden = true; pop.replaceChildren(); }
  function showPop(key) {
    const n = byKey.get(key);
    const g = svg.querySelector(`.gc-card[data-key="${CSS.escape(key)}"]`);
    if (!n || !g) { hidePop(); return; }
    pop.replaceChildren();
    const top = html('div', 'pop-head');
    top.append(html('span', `pop-mark pop-mark-${GC.ENGINES[n.sourceId] || 'other'}`), html('span', 'pop-title', n.title || n.sessionId));
    pop.append(top);
    pop.append(html('div', 'pop-place', [placeWords(n), n.supervisor ? words.supervisor : ''].filter(Boolean).join(' \u00b7 ')));
    const row = (label, text, cls = '') => { const d = html('div', 'pop-row'); d.append(html('span', 'pop-label', label), html('span', `pop-text ${cls}`, text)); pop.append(d); };
    row(words.last, n.last || '\u2014');
    const waits = [];
    if (n.waitsUser) waits.push(`${words.you} \u00b7 ${n.waitsUser}`);
    for (const e of model.edges || []) if (e.kind === 'wait' && e.from === key) {
      const t = e.to === OTHERS ? fmt(words.othersNoYou, model.others.count, 0) : ((byKey.get(e.to) || {}).title || e.to);
      /* One line for each: a long title is cut. */
      waits.push(`${GC.fit(t, 190, '12px ' + (getComputedStyle(doc.body).fontFamily || 'sans-serif'))} \u00b7 ${e.count}`);
    }
    if (n.waitsUnknown) waits.push(`${words.unnamed} \u00b7 ${n.waitsUnknown}`);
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
    /* Beside the card, where it covers no other card: right, left, below, above, each slid along to stay in the
       view; the first that covers none, else the one that covers least. */
    const r = g.getBoundingClientRect(), s = stage.getBoundingClientRect();
    const pw = pop.offsetWidth || 320, ph = pop.offsetHeight || 180;
    const cards = [...svg.querySelectorAll('.gc-card, .gc-chip')].filter((c) => c !== g).map((c) => c.getBoundingClientRect())
      .map((b) => ({ x: b.left - s.left, y: b.top - s.top, w: b.width, h: b.height }));
    const me = { x: r.left - s.left, y: r.top - s.top, w: r.width, h: r.height };
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    const inView = (x, y) => ({ x: clamp(x, 6, Math.max(6, s.width - pw - 6)), y: clamp(y, 6, Math.max(6, s.height - ph - 6)) });
    const xs = [me.x + me.w + 10, me.x - pw - 10, me.x, me.x + me.w - pw];
    const ys = [me.y, me.y + me.h - ph, me.y + me.h + 10, me.y - ph - 10];
    const meets = (p, b) => p.x < b.x + b.w && p.x + pw > b.x && p.y < b.y + b.h && p.y + ph > b.y;
    const tries = xs.flatMap((x) => ys.map((y) => inView(x, y))).filter((p) => !meets(p, me));
    if (!tries.length) tries.push(inView(me.x + me.w + 10, me.y));
    const covered = (p) => cards.reduce((sum, b) => sum + Math.max(0, Math.min(p.x + pw, b.x + b.w) - Math.max(p.x, b.x)) * Math.max(0, Math.min(p.y + ph, b.y + b.h) - Math.max(p.y, b.y)), 0);
    const best = tries.map((p) => ({ p, c: covered(p) })).reduce((a, b) => (b.c < a.c ? b : a));
    pop.style.left = `${best.p.x}px`;
    pop.style.top = `${best.p.y}px`;
  }
  function open(n, type) { vscode.postMessage({ type, sourceId: n.sourceId, sessionId: n.sessionId, title: n.title || '' }); }

  stage.addEventListener('click', (e) => { if (!pop.contains(e.target)) { if (selected) select(selected); } });
  doc.addEventListener('keydown', (e) => { if (e.key === 'Escape' && selected) select(selected); });
  let drag = null;
  svg.addEventListener('pointerdown', (e) => { if (e.target.closest && e.target.closest('.gc-card, .gc-chip')) return; drag = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y }; svg.setPointerCapture(e.pointerId); });
  svg.addEventListener('pointermove', (e) => { if (!drag) return; view.x = drag.vx + e.clientX - drag.x; view.y = drag.vy + e.clientY - drag.y; apply(); });
  svg.addEventListener('pointerup', () => { drag = null; });
  svg.addEventListener('wheel', (e) => {
    e.preventDefault();
    const s = stage.getBoundingClientRect();
    const mx = e.clientX - s.left, my = e.clientY - s.top;
    const k = Math.min(2.5, Math.max(0.2, view.k * Math.exp(-e.deltaY * 0.0015)));
    view = { k, x: mx - ((mx - view.x) * k) / view.k, y: my - ((my - view.y) * k) / view.k };
    apply();
  }, { passive: false });
  /* A new size of the view lays the ring out again for its shape, and fits it. */
  root.addEventListener('resize', () => { fitted = false; paint(); });
  doc.addEventListener('visibilitychange', () => { if (!doc.hidden && pending) { model = pending; pending = null; paint(); } });

  root.addEventListener('message', (ev) => {
    const msg = ev.data;
    if (!msg || msg.type !== 'graph') return;
    const first = !model;
    model = msg.model;
    if (msg.opts) { $('all').checked = msg.opts.all === true; $('manage').checked = msg.opts.manage !== false; }
    const t = new Date(msg.at || Date.now());
    $('updated').textContent = `${words.updated} ${t.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
    if (first) fitted = false;
    paint();
  });
  vscode.postMessage({ type: 'ready' });
  if (state.all === true || state.manage === false) tellOptions();
  return api;
}));
