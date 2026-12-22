// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The agent map as a view of the conversation page, in the place of the conversation, which one click turns to and
 * back from (chat.js setMapView): the message box stays under it, so the user can still write to this conversation, and
 * the requests waiting in the conversation are counted in a line at its top whose Answer goes back to the first of them.
 *
 * The picture is laid out by media/agent-map-graph.js and drawn as SVG with media/graph-cards.js: compact cards for
 * conversations and for the work this one started, chips for its rows and for what is no conversation, thin lines with
 * small arrow heads, a small heading over each section, and a legend of the kinds of line on it. Each card and chip
 * takes a click: chat.js's `pick(info, id)` gets what it stands for. The picture is drawn at its own size, made smaller
 * to fit the view's width down to MIN_SCALE and scrolled past that, and drawn again only while the view shows and only
 * when what it shows changed.
 *
 * The view's own buttons are a column at the right of the picture, halfway down it: Back to conversation, which calls
 * back(); List, which calls list(); and Dependencies, which calls graph() and opens the dependency graph on this
 * conversation. The column is beside the canvas rather than over it, so the picture is laid out in the width left
 * (widthFor of the canvas's width) and no card, line or scroll bar runs under a button; SIDE_ROOM is its width. In a
 * view narrower than SIDE_MIN, where that room would leave the picture's two columns too little, the three go to the
 * right end of the bar at the top, as the page's smaller buttons, onto a line of their own in the bar where it has no
 * room for them beside the title and Show ended; the canvas then has the view's whole width.
 *
 * create({ middle, pick, answer, back, list, graph }) puts the view in `middle` (#middle) and returns { el,
 * update(data), show(on), shown(), select(id), light(id), asks(n) }; `data` is { map, links, linksOff, me, lang, now,
 * listable }, see agent-map-graph.js build; `listable` shows List, and `linksOff`, in a window that gives no links and
 * so has no dependency graph, hides Dependencies.
 */
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ChatMapView = api;
}(typeof self !== 'undefined' ? self : this, (root) => {
  const PAINT_MS = 150;
  const MIN_SCALE = 0.75;
  /* The width of the column of the view's buttons beside the canvas (agent-map-view.css .mv-side), and the narrowest
     view that has it: the picture's two columns made smaller to MIN_SCALE take about 405px. */
  const SIDE_ROOM = 44;
  const SIDE_MIN = 480;
  /* The room kept for the canvas's scroll bar down its side, which a picture taller than the view brings. */
  const SCROLL_ROOM = 10;
  /* The widest picture that fits a canvas `clientWidth` wide made smaller down to MIN_SCALE, with room for that scroll
     bar: the layout widens a gap for a count no further than this. */
  const widthFor = (clientWidth) => Math.max(0, clientWidth - 2 - SCROLL_ROOM) / MIN_SCALE;
  const NS = 'http://www.w3.org/2000/svg';
  const WORDS = Object.freeze({
    en: Object.freeze({
      title: 'Agent map', back: 'Back to conversation', ended: 'Show ended',
      list: 'List', listTip: 'Everything this conversation started, as a list, with its Stop buttons',
      graph: 'Dependencies', graphTip: 'Open the dependency graph with this conversation selected in it',
      noLinks: 'Links to other conversations are not available in this window.', answer: 'Answer',
      asks: (n) => `${n} ${n === 1 ? 'request waits' : 'requests wait'} for your answer in the conversation.`,
    }),
    zh: Object.freeze({
      title: 'Agent map', back: '回到对话', ended: '显示已结束', noLinks: '这个窗口拿不到和别的对话的关系。', answer: '去回答',
      list: '列表', listTip: '本对话起的全部东西，列成表，带停止按钮',
      graph: '依赖图', graphTip: '打开依赖图，并选中这个对话',
      asks: (n) => `对话里有 ${n} 个请求在等你回答。`,
    }),
  });
  const wordsOf = (lang) => (/^zh/i.test(String(lang || '')) ? WORDS.zh : WORDS.en);

  function create({ middle, pick, answer, back, list, graph }) {
    const doc = root.document;
    const G = root.ChatMapGraph;
    const GC = root.GraphCards;
    const el = (tag, cls, text) => { const n = doc.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
    const svgEl = (name, attrs, parent) => {
      const e = doc.createElementNS(NS, name);
      for (const [k, v] of Object.entries(attrs || {})) if (v !== undefined && v !== null) e.setAttribute(k, String(v));
      if (parent) parent.append(e);
      return e;
    };
    const view = el('section');
    view.id = 'mapView';
    view.hidden = true;
    const headEl = el('div', 'mv-head');
    const title = el('span', 'mv-title');
    const allBox = el('label', 'mv-all');
    const all = el('input');
    all.type = 'checkbox';
    const allWords = el('span');
    allBox.append(all, allWords);
    headEl.append(title, el('span', 'mv-spacer'), allBox);
    /* The column of the view's buttons, each a mark with its words as its name and its hover. */
    const sideBtn = (cls, mark) => {
      const b = el('button', `mv-side-btn ${cls}`);
      b.type = 'button';
      const i = el('i', `codicon codicon-${mark}`);
      i.setAttribute('aria-hidden', 'true');
      b.append(i);
      return b;
    };
    const side = el('div', 'mv-side');
    side.setAttribute('role', 'group');
    const backBtn = sideBtn('mv-back', 'arrow-left');
    /* The map's list, as the dialog the pill opened before the view: everything started here, each with its buttons. */
    const listBtn = sideBtn('mv-list', 'list-unordered');
    listBtn.hidden = true;
    /* The dependency graph, with this conversation's card selected in the middle of it, in the mark of the graph's
       button in the editor's title bar. */
    const graphBtn = sideBtn('mv-graph', 'type-hierarchy');
    graphBtn.hidden = true;
    side.append(backBtn, listBtn, graphBtn);
    const asksEl = el('div', 'mv-asks');
    asksEl.hidden = true;
    asksEl.setAttribute('role', 'status');
    const asksText = el('span', 'mv-asks-words');
    const answerBtn = el('button', 'mv-answer');
    answerBtn.type = 'button';
    asksEl.append(asksText, answerBtn);
    const note = el('div', 'mv-note');
    note.hidden = true;
    const canvas = el('div', 'mv-canvas');
    canvas.tabIndex = -1;
    const legend = el('div', 'mv-legend');
    const body = el('div', 'mv-body');
    body.append(canvas, side);
    view.append(headEl, asksEl, note, body, legend);
    middle.append(view);

    let data = { map: null, links: null, linksOff: false, me: {}, lang: 'en', now: 0 };
    let on = false;
    let timer = 0;
    let drawnSig = '';
    let built = null;
    let lit = '';
    let asksN = 0;
    let narrow = false;

    function words() {
      const W = wordsOf(data.lang);
      view.setAttribute('aria-label', W.title);
      title.textContent = W.title;
      allWords.textContent = W.ended;
      side.setAttribute('aria-label', W.title);
      for (const [b, name, tip] of [[backBtn, W.back, W.back], [listBtn, W.list, W.listTip], [graphBtn, W.graph, W.graphTip]]) {
        b.setAttribute('aria-label', name);
        b.title = tip;
      }
      listBtn.hidden = !data.listable;
      graphBtn.hidden = !!data.linksOff;
      answerBtn.textContent = W.answer;
      if (asksN) asksText.textContent = W.asks(asksN);
      note.textContent = data.linksOff ? W.noLinks : '';
      note.hidden = !data.linksOff;
      return W;
    }
    /* While the page is out of sight (its tab behind another) nothing is drawn; what changed meanwhile is drawn when it
       comes back. */
    let stale = false;
    function schedule() {
      if (!on || timer) return;
      if (doc.visibilityState === 'hidden') { stale = true; return; }
      timer = setTimeout(() => { timer = 0; paint(); }, PAINT_MS);
    }
    doc.addEventListener('visibilitychange', () => { if (doc.visibilityState !== 'hidden' && stale) { stale = false; schedule(); } });
    /* The picture's size in the view: its own, made smaller to fit the view's width down to MIN_SCALE. */
    function size(svg) {
      if (!built || !svg) return;
      const room = Math.max(0, canvas.clientWidth - 2);
      const scale = room > 0 && built.width > room ? Math.max(MIN_SCALE, room / built.width) : 1;
      const w = String(Math.round(built.width * scale)), h = String(Math.round(built.height * scale));
      if (svg.getAttribute('width') !== w) svg.setAttribute('width', w);
      if (svg.getAttribute('height') !== h) svg.setAttribute('height', h);
    }
    function paint() {
      if (!on || !G || !GC) return;
      words();
      const room = canvas.clientWidth;
      const input = { map: data.map, links: data.links, me: data.me || {}, showAll: all.checked, lang: data.lang, now: data.now || Date.now(),
        ...(room > 0 ? { maxWidth: widthFor(room) } : {}) };
      let next = G.build(input);
      /* Three columns that would not fit even made smaller become two: this conversation's and the rest. */
      narrow = room > 0 && next.width * MIN_SCALE > room && next.headings.some((h) => h.col === 'left');
      if (narrow) next = G.build({ ...input, narrow: true });
      const sig = JSON.stringify([next.width, next.height, next.headings, next.cards, next.chips, next.edges, next.curves, lit]);
      if (sig === drawnSig && canvas.querySelector('svg')) return;
      drawnSig = sig;
      built = next;
      const keep = { left: canvas.scrollLeft, top: canvas.scrollTop };
      const svg = svgEl('svg', { class: 'am-svg', viewBox: `0 0 ${next.width} ${next.height}`, role: 'group' });
      GC.defs(svg);
      const lines = svgEl('g', { class: 'am-lines' }, svg);
      const things = svgEl('g', { class: 'am-things' }, svg);
      const counts = svgEl('g', { class: 'am-counts' }, svg);
      for (const h of next.headings) { const t = svgEl('text', { x: h.x, y: h.y, class: 'am-head' }, things); t.textContent = h.text; }
      /* The lines go along the routes the layout gave, in graph-cards.css's kinds of line with its heads; a count sits
         halfway in a small pill, as GraphCards.edge puts one. */
      for (const e of next.edges) {
        /* Under each line a band of the page's ground, so that where a line crosses one drawn before it, that one
           breaks for it, as a crossing in a schematic does. */
        svgEl('path', { d: e.d, class: 'am-halo' }, lines);
        /* A timer's line has no head: it is the dotted line of something that comes back on its own. */
        const line = svgEl('path', { d: e.d, class: `gc-edge gc-${e.kind}${e.cls ? ` ${e.cls}` : ''}`, 'marker-end': e.cls === 'am-timer' ? null : `url(#gc-head-${e.kind})`,
          ...(e.both ? { 'marker-start': `url(#gc-head-${e.kind})` } : {}), 'data-from': e.from, 'data-to': e.to }, lines);
        if (e.tip) svgEl('title', {}, line).textContent = e.tip;
        /* Where a row's stub joins a bus, a small dot of the line's colour. */
        for (const j of e.joins || []) svgEl('circle', { cx: j.x, cy: j.y, r: 1.8, class: `am-join gc-${e.kind}` }, lines);
        if (e.label) {
          const w = String(e.label).length * 6 + 8;
          const g = svgEl('g', { class: `gc-count gc-${e.kind}`, transform: `translate(${e.mid.x.toFixed(1)},${e.mid.y.toFixed(1)})` }, counts);
          svgEl('rect', { x: -w / 2, y: -7, width: w, height: 14, rx: 7 }, g);
          svgEl('text', { x: 0, y: 3.5, 'text-anchor': 'middle' }, g).textContent = String(e.label);
          if (e.tip) svgEl('title', {}, g).textContent = e.tip;
        }
      }
      /* A row waiting on another row: a small curve at the chips' left. */
      for (const c of next.curves) {
        const a = next.boxes[c.from], b = next.boxes[c.to];
        const x = a.x - a.w / 2 - 1, out = x - 9;
        svgEl('path', { d: `M${x},${a.y} C${out},${a.y} ${out},${b.y} ${x},${b.y}`, class: 'gc-edge gc-row am-row-curve', 'marker-end': 'url(#gc-head-row)' }, lines);
      }
      for (const c of next.cards) {
        const info = next.nodes[c.id] || {};
        const g = GC.card(things, { ...c, key: c.id, tip: info.tip || c.title });
        if (c.cls) for (const k of String(c.cls).split(' ')) g.classList.add(k);
        if (c.id === lit) g.classList.add('gc-selected');
        g.setAttribute('aria-label', info.tip || c.title || '');
      }
      for (const c of next.chips) {
        const info = next.nodes[c.id] || {};
        const g = GC.chip(things, { ...c, key: c.id, tip: info.tip || c.text });
        if (c.cls) g.classList.add(c.cls);
        if (c.id === lit) g.classList.add('gc-selected');
        g.setAttribute('aria-label', info.tip || c.text || '');
        /* A row reads as a line of a list: its state's dot at the left, its words after it. */
        if (c.kind === 'row') {
          const t = g.querySelector('.gc-chip-text');
          const fam = root.getComputedStyle(doc.body).fontFamily || 'sans-serif';
          if (t) { t.setAttribute('x', '20'); t.setAttribute('text-anchor', 'start'); t.textContent = GC.fit(c.text, c.w - 28, `400 11px ${fam}`); }
          svgEl('circle', { cx: 10, cy: 11, r: 3, class: 'am-row-dot' }, g);
        }
      }
      const first = !canvas.querySelector('svg');
      canvas.replaceChildren(svg);
      size(svg);
      canvas.scrollLeft = keep.left;
      canvas.scrollTop = keep.top;
      /* A picture wider than the view starts with this conversation's card in the middle of it. */
      if (first && canvas.scrollWidth > canvas.clientWidth) {
        const me = next.boxes[next.meId];
        const scale = Number(svg.getAttribute('width')) / next.width;
        if (me) canvas.scrollLeft = Math.max(0, me.x * scale - canvas.clientWidth / 2);
      }
      GC.legend(legend, next.legend.map((x) => (x.kind === 'timer' ? { kind: 'row', text: x.text } : x)));
      next.legend.forEach((x, i) => {
        if (x.kind !== 'timer') return;
        const line = legend.children[i] && legend.children[i].querySelector('path.gc-edge');
        if (line) { line.classList.add('am-timer'); line.removeAttribute('marker-end'); }
      });
      legend.hidden = !next.legend.length;
    }
    function itemOf(target) {
      const g = target && target.closest ? target.closest('[data-key]') : null;
      return g && canvas.contains(g) ? g : null;
    }
    function choose(g, e) {
      const id = g.dataset.key;
      const info = built && built.nodes[id];
      if (!info) return;
      if (e) e.stopPropagation();
      if (info.kind === 'ended') { all.checked = !all.checked; paint(); return; }
      if (typeof pick === 'function') pick(info, id);
    }
    canvas.addEventListener('click', (e) => { const g = itemOf(e.target); if (g) choose(g, e); });
    canvas.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      const g = itemOf(e.target);
      if (!g) return;
      e.preventDefault();
      choose(g, e);
    });
    /* A line's ends light up with the card under the pointer: the other lines fade. */
    canvas.addEventListener('pointerover', (e) => {
      const g = itemOf(e.target);
      const key = g ? g.dataset.key : '';
      for (const p of canvas.querySelectorAll('.am-lines .gc-edge[data-from]')) {
        p.classList.toggle('gc-dim', !!key && p.dataset.from !== key && p.dataset.to !== key);
      }
    });
    canvas.addEventListener('pointerleave', () => { for (const p of canvas.querySelectorAll('.gc-edge.gc-dim')) p.classList.remove('gc-dim'); });
    all.addEventListener('change', () => paint());
    backBtn.addEventListener('click', () => { if (typeof back === 'function') back(); });
    listBtn.addEventListener('click', (e) => { e.stopPropagation(); if (typeof list === 'function') list(); });
    graphBtn.addEventListener('click', (e) => { e.stopPropagation(); if (typeof graph === 'function') graph(); });
    answerBtn.addEventListener('click', () => { if (typeof answer === 'function') answer(); });
    /* A new width sizes the picture again, and lays it out again when it crosses the width that takes two columns. */
    /* In the next frame, not in the observer's own call: sizing the picture can change the view's scroll bars and so its
       size, which in the same call the browser reports as a loop it could not finish. */
    let sizing = 0;
    if (typeof root.ResizeObserver === 'function') {
      new root.ResizeObserver(() => {
        if (!on || sizing) return;
        sizing = root.requestAnimationFrame(() => { sizing = 0; placeSide(); resized(); });
      }).observe(canvas);
    }
    /* The view's buttons beside the canvas in a view SIDE_MIN wide or wider, else at the right end of the bar at the top. */
    function placeSide() {
      const up = view.clientWidth > 0 && view.clientWidth < SIDE_MIN;
      const into = up ? headEl : body;
      if (side.parentNode !== into) into.append(side);
      side.classList.toggle('mv-side-up', up);
    }
    function resized() {
      if (!on || !built) return;
      const room = canvas.clientWidth;
      const wide = G.build({ map: data.map, links: data.links, me: data.me || {}, showAll: all.checked, lang: data.lang, now: data.now || Date.now(),
        ...(room > 0 ? { maxWidth: widthFor(room) } : {}) });
      const want = room > 0 && wide.width * MIN_SCALE > room && wide.headings.some((h) => h.col === 'left');
      if (want !== narrow) paint(); else size(canvas.querySelector('svg'));
    }
    words();

    return {
      el: view,
      update(next) {
        data = Object.assign({}, data, next || {});
        listBtn.hidden = !data.listable;
        graphBtn.hidden = !!data.linksOff;
        schedule();
      },
      show(next) {
        on = !!next;
        view.hidden = !on;
        if (!on) { clearTimeout(timer); timer = 0; return; }
        placeSide();
        paint();
      },
      shown: () => on,
      /* Lights card or chip `id` alone, '' for none: the item whose details show beside the picture. */
      select(id) {
        lit = id || '';
        for (const g of canvas.querySelectorAll('[data-key]')) g.classList.toggle('gc-selected', g.dataset.key === lit);
      },
      /* Lights card or chip `id` (a plan row picked), the one lit before going dark. */
      light(id) {
        lit = lit === id ? '' : id;
        for (const g of canvas.querySelectorAll('[data-key]')) g.classList.toggle('gc-selected', g.dataset.key === lit);
      },
      /* How many requests wait in the conversation, which the line at the top says. */
      asks(n) {
        asksN = Number(n) > 0 ? Number(n) : 0;
        asksEl.hidden = !asksN;
        if (asksN) { const w = wordsOf(data.lang).asks(asksN); if (asksText.textContent !== w) asksText.textContent = w; }
      },
    };
  }

  return { create, WORDS, PAINT_MS, MIN_SCALE, SCROLL_ROOM, SIDE_ROOM, SIDE_MIN, widthFor };
}));
