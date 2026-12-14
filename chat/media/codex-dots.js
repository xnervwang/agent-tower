// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The coloured mark Codex's page draws before a sub-agent's name: in the head of the sub-agent's page and on its line in
 * the conversation that started it; the agent map's card has none, as on Codex's. Codex picks it by the sub-agent's
 * thread id, the same id giving the same mark everywhere: a hash of the id (each character's code added to 31 times the
 * sum so far, kept under 2^31 - 1) taken modulo the 28 entries of its list. Each entry is a shape of its own (petals,
 * stars, rings, grids and so on) in one of ten colour families, every part filled with a gradient from the family's
 * lighter to its deeper tone, outlined in white on a light theme and in the family's dark tone on a dark one.
 *
 * Codex draws its entries with pictures of its own; they are not copied here. Each entry is drawn instead from a few
 * plain figures (circles, ellipses, rounded squares, triangles, sectors) laid out as that entry's shape, with the
 * entry's colours and each part's gradient running the way the matching part's runs on Codex's page, so that two
 * sub-agents Codex tells apart by shape are told apart here too. Like Codex's, the drawing is a 16-unit square shown at
 * the dot's size.
 *
 * Loaded as window.CodexDots before codex-chrome.js and codex-timeline.js; the tests require the logic.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.CodexDots = api;
}(typeof self !== 'undefined' ? self : this, () => {
  /* The colour families: the gradient's two tones and the outline on a dark theme. */
  const FAMILIES = Object.freeze({
    apricot: ['#FFB455', '#FF9C2C', '#CE7D32'],
    bloom: ['#F886B7', '#EE569F', '#A92F66'],
    'clear-sky': ['#7CB6FF', '#3689EB', '#13194D'],
    'coral-pop': ['#FF6C6F', '#FA6062', '#891919'],
    lagoon: ['#75D9E9', '#1895AA', '#033F43'],
    'lilac-mist': ['#CDBDEA', '#9E90BF', '#3E214B'],
    seafoam: ['#91E8C7', '#42BA96', '#1A5B40'],
    sprout: ['#A9E597', '#7DCC60', '#11500A'],
    sunbeam: ['#FFE742', '#FFCD0F', '#A07E20'],
    wisteria: ['#B99EF8', '#A47AF5', '#45105B'],
  });

  const r2 = (n) => Math.round(n * 100) / 100;
  /* Figures in the 16-unit square. */
  const C = (cx, cy, r) => ['circle', { cx, cy, r }];
  const E = (cx, cy, rx, ry) => ['ellipse', { cx, cy, rx, ry }];
  const R = (x, y, w, h, rx = 0) => ['rect', { x, y, width: w, height: h, rx }];
  const P = (pts) => ['polygon', { points: pts.map(([x, y]) => `${r2(x)},${r2(y)}`).join(' ') }];
  /* A point at `r` from (cx, cy), `deg` clockwise from straight up. */
  const at = (cx, cy, r, deg) => [r2(cx + r * Math.sin(deg * Math.PI / 180)), r2(cy - r * Math.cos(deg * Math.PI / 180))];
  /* The sector of the circle at (cx, cy) from `a0` to `a1` degrees, clockwise from straight up. */
  const sector = (cx, cy, r, a0, a1) => {
    const [x0, y0] = at(cx, cy, r, a0), [x1, y1] = at(cx, cy, r, a1);
    return ['path', { d: `M${cx} ${cy}L${x0} ${y0}A${r} ${r} 0 0 1 ${x1} ${y1}Z` }];
  };
  /* A ring at (cx, cy) between the radii `inner` and `outer`. */
  const circlePath = (cx, cy, r) => `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;
  const annulus = (cx, cy, inner, outer) => ['path', { d: circlePath(cx, cy, outer) + circlePath(cx, cy, inner), 'fill-rule': 'evenodd' }];
  /* A heart above the middle, its point down at (8, 7.6). */
  const heart = () => ['path', { d: 'M8 7.6L4.1 4A2.25 2.25 0 0 1 8 2.3A2.25 2.25 0 0 1 11.9 4Z' }];
  /* A leaf above the middle, its point up at (8, 0.4). */
  const leaf = () => ['path', { d: 'M8 0.4Q13.8 5.8 8 10Q2.2 5.8 8 0.4Z' }];

  /* A part: its figure, the direction its gradient runs on the page (degrees, 0 left to right, 90 top to bottom), the
     turns it is drawn with ([degrees, about x, about y], applied last to first), its opacity; `line` parts are drawn as
     an outline only. */
  const part = (fig, g, { turn = [], op = 1 } = {}) => ({ fig, g, turn, op });
  const line = (fig, { turn = [] } = {}) => ({ fig, g: null, turn, op: 1, line: true });
  /* `n` parts turned evenly about the middle, the first straight up: `make(k, deg)` gives each. */
  const ring = (n, make, start = 0) => Array.from({ length: n }, (_, k) => make(k, start + k * 360 / n));
  const about = (deg) => [deg, 8, 8];

  /* Codex's 28 entries in its order: the family whose colours each is drawn in, the kind of shape, and its parts. */
  const SHAPES = Object.freeze([
    { family: 'apricot', kind: 'square-pinwheel', parts: () => ring(8, (k, a) => part(R(5.6, 0.8, 6.2, 6.2, 1.2), [135, 180, 225, 270][k % 4], { turn: [about(a)], op: 0.8 })) },
    { family: 'bloom', kind: 'four-circles', parts: () => [[8, 4.3, 90], [11.7, 8, 180], [8, 11.7, 90], [4.3, 8, 180]].map(([x, y, g]) => part(C(x, y, 3.75), g, { op: 0.8 })) },
    { family: 'clear-sky', kind: 'circle-swirl', parts: () => [[5, 5, 90], [11, 5, 180], [11, 11, 270], [5, 11, 0]].map(([x, y, g]) => part(C(x, y, 3.8), g, { op: 0.8 })) },
    { family: 'coral-pop', kind: 'ringed-corners', parts: () => [
      ...[[4.6, 4.6], [11.4, 4.6], [4.6, 11.4], [11.4, 11.4]].map(([x, y]) => part(C(x, y, 3.45), 90, { op: 0.7 })),
      ...[[4.6, 4.6], [11.4, 4.6], [4.6, 11.4], [11.4, 11.4]].map(([x, y]) => line(C(x, y, 1.3))),
      line(R(4.6, 4.6, 6.8, 6.8, 1.2))] },
    { family: 'lagoon', kind: 'quarter-fan', parts: () => [
      part(sector(7.6, 7.6, 5.2, 270, 360), 139, { op: 0.6 }), part(sector(8.4, 8.4, 5.2, 90, 180), 319, { op: 0.6 }),
      part(sector(8.4, 7.6, 6.6, 0, 90), 229), part(sector(7.6, 8.4, 6.6, 180, 270), 49),
      part(sector(8.4, 7.6, 3.4, 0, 90), 229), part(sector(7.6, 8.4, 3.4, 180, 270), 49)] },
    { family: 'lilac-mist', kind: 'ring-cross', parts: () => [part(annulus(8, 8, 3, 6.6), 189), part(R(6.9, 1, 2.2, 14, 1.1), 190, { op: 0.6 }), part(R(1, 6.9, 14, 2.2, 1.1), 280, { op: 0.6 })] },
    { family: 'seafoam', kind: 'nested-circles', parts: () => [part(C(8, 8, 7.1), 49, { op: 0.8 }), part(C(8, 10.3, 4.5), 49, { op: 0.6 }), line(C(8, 12.2, 2.6))] },
    { family: 'sprout', kind: 'triangle-aperture', parts: () => ring(8, (k, a) => part(P([[8.4, 0.2], [12.3, 4.4], [8.4, 6.6]]), 90 + a, { turn: [about(a)], op: k % 2 ? 0.6 : 1 })) },
    { family: 'sunbeam', kind: 'circle-ring', parts: () => ring(8, (k, a) => part(C(8, 3.6, 2.55), [90, 135, 180, 225, 90, 135, 90, 225][k], { turn: [about(a)], op: 0.7 })) },
    { family: 'wisteria', kind: 'diamond-pair', parts: () => [
      part(R(1.55, 4.4, 7.2, 7.2, 1), 225, { turn: [[45, 5.15, 8]], op: 0.6 }), part(R(7.25, 4.4, 7.2, 7.2, 1), 225, { turn: [[45, 10.85, 8]], op: 0.6 }),
      part(C(8, 8, 2.1), 90), part(C(8, 2.3, 1.6), 90), part(C(8, 13.7, 1.6), 90)] },
    { family: 'sunbeam', kind: 'asterisk', parts: () => [0, 45, 90, 135].map((a) => part(R(6.75, 1.2, 2.5, 13.6, 1.25), 90 + a, { turn: [about(a)], op: 0.7 })) },
    { family: 'apricot', kind: 'blade-pinwheel', parts: () => [...ring(4, (k, a) => part(P([[8, 8], [8, 1], [14.2, 6.2]]), 180 + a, { turn: [about(a)], op: 0.8 })), line(C(8, 8, 1.5))] },
    { family: 'coral-pop', kind: 'pill-frame', parts: () => [
      part(R(4.3, 1.3, 7.4, 5.2, 2.6), 90, { op: 0.7 }), part(R(9.5, 4.3, 5.2, 7.4, 2.6), 90, { op: 0.7 }),
      part(R(4.3, 9.5, 7.4, 5.2, 2.6), 90, { op: 0.7 }), part(R(1.3, 4.3, 5.2, 7.4, 2.6), 90, { op: 0.7 }), line(C(8, 8, 3.4))] },
    { family: 'bloom', kind: 'six-petals', parts: () => [...ring(6, (k, a) => part(E(8, 4.1, 2, 3.75), 90 + a, { turn: [about(a)], op: k % 2 ? 0.55 : 0.8 })), part(C(8, 8, 1.7), 90)] },
    { family: 'wisteria', kind: 'compass', parts: () => [
      ...ring(4, (k, a) => part(R(5.65, 1.6, 4.7, 4.7, 1.1), 90 + a, { turn: [about(a), [45, 8, 3.95]], op: 0.6 })),
      ...[[3, 3], [13, 3], [13, 13], [3, 13]].map(([x, y]) => part(C(x, y, 1.35), 90)), part(C(8, 8, 2.3), 90, { op: 0.6 })] },
    { family: 'clear-sky', kind: 'disc-circles', parts: () => [part(C(8, 8, 6.85), 90, { op: 0.8 }),
      ...[[8, 4.9, 180], [11.1, 8, 90], [8, 11.1, 180], [4.9, 8, 90]].map(([x, y, g]) => part(C(x, y, 3.3), g, { op: 0.6 }))] },
    { family: 'seafoam', kind: 'disc-rings', parts: () => [part(C(8, 8, 6.8), 49), part(C(8, 8, 5.2), 139, { op: 0.6 }),
      ...[[8, 6.1], [9.9, 8], [8, 9.9], [6.1, 8]].map(([x, y]) => line(C(x, y, 2.6)))] },
    { family: 'lagoon', kind: 'hourglass', parts: () => [part(P([[2.2, 2], [13.8, 2], [8, 13.4]]), 52, { op: 0.6 }), part(P([[8, 2.6], [13.8, 14], [2.2, 14]]), 232, { op: 0.6 })] },
    { family: 'lilac-mist', kind: 'hash', parts: () => [
      part(R(3.4, 1.6, 2.6, 12.8, 1.3), 81, { op: 0.6 }), part(R(10, 1.6, 2.6, 12.8, 1.3), 261, { op: 0.6 }),
      part(R(1.6, 3.4, 12.8, 2.6, 1.3), 171, { op: 0.6 }), part(R(1.6, 10, 12.8, 2.6, 1.3), 351, { op: 0.6 })] },
    { family: 'apricot', kind: 'eight-point-star', parts: () => [
      ...ring(4, (k, a) => part(P([[8, 0.5], [9.9, 4.6], [8, 6.6], [6.1, 4.6]]), 90 + a, { turn: [about(a)], op: 0.8 })),
      ...ring(4, (k, a) => part(P([[8, 1.7], [9.6, 4.9], [8, 6.8], [6.4, 4.9]]), 90 + a, { turn: [about(a)], op: 0.8 }), 45),
      part(R(5.9, 5.9, 4.2, 4.2, 0.9), 90), part(C(8, 8, 1.6), 90)] },
    { family: 'coral-pop', kind: 'four-hearts', parts: () => [...ring(4, (k, a) => part(heart(), 90 + a, { turn: [about(a)], op: 0.7 })), part(R(6.3, 6.3, 3.4, 3.4, 0.8), 135, { turn: [about(45)] })] },
    { family: 'bloom', kind: 'orbit-petals', parts: () => [
      ...ring(4, (k, a) => part(E(8, 4.3, 2.3, 3.6), 90 + a, { turn: [about(a)], op: k % 2 ? 0.55 : 0.8 }), 45),
      ...ring(4, (k, a) => part(C(8, 1.6, 1.15), 90 + a, { turn: [about(a)], op: 0.8 }))] },
    { family: 'wisteria', kind: 'diamond-lattice', parts: () => [
      ...ring(4, (k, a) => part(R(5.45, 1.95, 5.1, 5.1, 1.1), 90, { turn: [about(a), [45, 8, 4.5]], op: k % 2 ? 0.6 : 0.8 })),
      part(R(6.6, 6.6, 2.8, 2.8, 0.6), 90, { turn: [about(45)], op: 0.8 })] },
    { family: 'clear-sky', kind: 'four-circles-ring', parts: () => [
      ...[[8, 4.7, 180], [11.3, 8, 270], [8, 11.3, 180], [4.7, 8, 270]].map(([x, y, g]) => part(C(x, y, 3.25), g, { op: 0.8 })), part(C(8, 8, 2.3), 270)] },
    { family: 'sprout', kind: 'leaf-spiral', parts: () => ring(10, (k, a) => (k % 2
      ? part(E(8, 4.6, 1.2, 3.3), 303 + a, { turn: [about(a), [28, 8, 4.6]], op: 0.6 })
      : part(E(8, 4.1, 1.3, 3.6), 303 + a, { turn: [about(a), [28, 8, 4.1]], op: 0.6 }))) },
    { family: 'seafoam', kind: 'trefoil', parts: () => [...ring(3, (k, a) => part(leaf(), 39 + a, { turn: [about(a)], op: 0.6 })), part(C(8, 8.6, 2.6), 49)] },
    { family: 'lagoon', kind: 'cross-pills', parts: () => [
      ...ring(4, (k, a) => part(R(6.6, 1, 2.8, 5.6, 1.4), 34 + a, { turn: [about(a)], op: 0.6 })),
      ...ring(4, (k, a) => part(R(6.6, 1.8, 2.8, 4.4, 1.4), 34 + a, { turn: [about(a)], op: 0.6 }), 45),
      part(R(6.2, 6.2, 3.6, 3.6, 0.9), 49, { turn: [about(45)] })] },
    { family: 'lilac-mist', kind: 'grid', parts: () => [
      ...[[4.9, 4.9], [11.1, 4.9], [11.1, 11.1], [4.9, 11.1]].map(([x, y]) => part(R(x - 1.6, y - 1.6, 3.2, 3.2, 0.8), 56, { turn: [[45, x, y]], op: 0.5 })),
      part(R(1.6, 6.1, 12.8, 3.8, 0.9), 101, { op: 0.69 }), part(R(6.1, 1.6, 3.8, 12.8, 1), 191, { op: 0.69 })] },
  ]);
  /* Codex's 28 entries in its order, each by the family whose colours it is drawn in. */
  const ENTRIES = Object.freeze(SHAPES.map((s) => s.family));

  /* The entry Codex gives `seed`: 0 to 27. */
  function dotIndex(seed) {
    const s = String(seed == null ? '' : seed);
    let n = 0;
    for (let i = 0; i < s.length; i++) n = (31 * n + s.charCodeAt(i)) % 0x7fffffff;
    return n % ENTRIES.length;
  }
  /* The dot of `seed`: { index, family, kind, from, to, ring }. */
  function dotOf(seed) {
    const index = dotIndex(seed);
    const { family, kind } = SHAPES[index];
    const [from, to, ring] = FAMILIES[family];
    return { index, family, kind, from, to, ring };
  }
  /* The parts of entry `index` as drawn: { tag, attrs, transform, opacity, line, local } where `local` is the direction
     of the gradient in the part's own frame (its direction on the page less the turns it is drawn with). */
  function dotParts(index) {
    return SHAPES[index].parts().map((p) => {
      const turned = p.turn.reduce((s, [deg]) => s + deg, 0);
      return {
        tag: p.fig[0], attrs: p.fig[1], opacity: p.op, line: !!p.line,
        transform: p.turn.length ? p.turn.map(([deg, x, y]) => `rotate(${r2(deg)} ${x} ${y})`).join(' ') : null,
        local: p.line ? null : ((Math.round(p.g - turned) % 360) + 360) % 360,
      };
    });
  }
  /* The end points of a gradient running `deg` across a part's box, in the box's units. */
  function gradientEnds(deg) {
    const c = Math.cos(deg * Math.PI / 180) / 2, s = Math.sin(deg * Math.PI / 180) / 2;
    return { x1: r2(0.5 - c), y1: r2(0.5 - s), x2: r2(0.5 + c), y2: r2(0.5 + s) };
  }

  let made = 0;
  /* A span drawing the dot of `seed`, `size` pixels across, made with `doc` (the page's document). */
  function dotEl(doc, seed, size = 14) {
    const d = dotOf(seed);
    const e = doc.createElement('span');
    e.className = 'cx-dot';
    e.setAttribute('aria-hidden', 'true');
    e.dataset.dot = String(d.index);
    e.dataset.family = d.family;
    e.dataset.shape = d.kind;
    e.style.setProperty('--cx-dot-ring', d.ring);
    e.style.setProperty('--cx-dot-size', `${size}px`);
    const NS = 'http://www.w3.org/2000/svg';
    const node = (tag, attrs) => { const n = doc.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) if (v != null) n.setAttribute(k, String(v)); return n; };
    const svg = node('svg', { viewBox: '0 0 16 16', width: size, height: size, focusable: 'false', 'stroke-linejoin': 'round' });
    const defs = node('defs', {});
    svg.appendChild(defs);
    /* One gradient for each direction this dot's parts take, its id unique on the page. */
    const id = `cx-dot-${++made}`;
    const grads = new Map();
    const grad = (deg) => {
      if (!grads.has(deg)) {
        const g = node('linearGradient', { id: `${id}-${grads.size}`, ...gradientEnds(deg) });
        g.appendChild(node('stop', { offset: '0', 'stop-color': d.from }));
        g.appendChild(node('stop', { offset: '1', 'stop-color': d.to }));
        defs.appendChild(g);
        grads.set(deg, `${id}-${grads.size}`);
      }
      return grads.get(deg);
    };
    for (const p of dotParts(d.index)) {
      const fill = p.line ? 'none' : `url(#${grad(p.local)})`;
      svg.appendChild(node(p.tag, { ...p.attrs, fill, 'stroke-width': p.line ? 0.8 : 0.5, opacity: p.opacity === 1 ? null : p.opacity, transform: p.transform }));
    }
    e.appendChild(svg);
    return e;
  }

  return { FAMILIES, ENTRIES, SHAPES, dotIndex, dotOf, dotParts, gradientEnds, dotEl };
}));
