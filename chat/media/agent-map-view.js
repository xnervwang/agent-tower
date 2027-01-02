// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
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
 * The map shows as the picture or as tables (media/agent-map-tables.js): the same sections, one table each, a row for
 * each card or chip, with the buttons of its item (`actions`, the page's Stop, Stop agent and Show in conversation; an
 * Open of the view's own for another conversation). A click on a row, or Enter or Space on it, does what a click on
 * its card does (`pick`). Show ended works on both.
 *
 * The view's own buttons are a column over the right end of the picture, where the conversation's rail stands: at the
 * left of the scroll bar, which runs down the view's right edge as the log's does, its middle at the rail's (railMiddle,
 * the rail hidden but laid out while the view shows) as far as SIDE_EDGE clear of the bar at the top and of the view's
 * foot leaves it (sideMiddle): Back to
 * conversation, which calls back(); the switch between the picture and the tables, two cells in one frame, the picture's over the tables', the
 * one showing pressed in the colour the pill under the message box has while the view shows, which calls mode(m) with 'graph' or 'table' as it changes; and
 * Dependencies, which calls graph() and opens the dependency graph on this conversation. The canvas keeps the
 * column's room, SIDE_ROOM, at its right inside it, so the picture is laid out in the width left (widthFor of the
 * canvas's width less its padding) and no card or line runs under a button. In a view narrower than SIDE_MIN of a page
 * that draws its rail at rest (restingRail) the column stands at the rail's place over the picture's right edge, the
 * canvas keeping no room for it (the tables still do). Only in such a view of a page that draws no rail at rest, where
 * the column would have no rail's place to stand in, do they go to the right end
 * of the bar at the top, as the page's smaller buttons, the switch's cells side by side, onto a line of their own in
 * the bar where it has no room for them beside the title and Show ended; the canvas then has the view's whole width.
 * Where the buttons go follows the view's width and the rail, whether the view shows the picture or the tables.
 *
 * create({ middle, pick, answer, back, graph, mode, actions, numbers, facts }) puts the view in `middle` (#middle) and returns
 * { el, update(data), show(on), shown(), select(id), light(id), asks(n), mode(), setMode(m) }; `data` is { map, links,
 * linksOff, me, lang, now }, see agent-map-graph.js build; `linksOff`, in a window that gives no links and so has no
 * dependency graph, hides Dependencies. actions(info) gives the buttons of a table row's item, numbers(info) how long
 * a subagent or background work has run and its tokens, facts(info) background work's process id and start time
 * ({ pid, started }); setMode(m) shows 'graph' or 'table' without calling mode().
 */
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ChatMapView = api;
}(typeof self !== 'undefined' ? self : this, (root) => {
  const PAINT_MS = 150;
  /* How long the pointer stays on an item of the picture, or off every item, before the lines light for it; and how
     often, while they are lit, the view checks the pointer is still over the picture. */
  const HOVER_MS = 120;
  const LIT_CHECK_MS = 400;
  const MIN_SCALE = 0.75;
  /* The room the canvas keeps at its right for the column of the view's buttons (agent-map-view.css .mv-side), and the
     narrowest view that has the column there on a page that draws no rail at rest: the picture's two columns made
     smaller to MIN_SCALE take about 405px. */
  const SIDE_ROOM = 44;
  const SIDE_MIN = 480;
  /* What the column keeps clear of the bar at the top and of the view's foot, as the rail keeps 4px clear of the log's
     top: in a view too short for it to stand at the rail's middle (a request in the message box's place makes the bar
     under the view tall), it stands as near to it as that leaves. */
  const SIDE_EDGE = 4;
  /* The room kept for the canvas's scroll bar down its side, which a picture taller than the view brings. */
  const SCROLL_ROOM = 10;
  /* The widest picture that fits a canvas `clientWidth` wide made smaller down to MIN_SCALE, with room for that scroll
     bar: the layout widens a gap for a count no further than this. */
  const widthFor = (clientWidth) => Math.max(0, clientWidth - 2 - SCROLL_ROOM) / MIN_SCALE;
  const NS = 'http://www.w3.org/2000/svg';
  const WORDS = Object.freeze({
    en: Object.freeze({
      title: 'Agent map', back: 'Back to conversation', ended: 'Show ended',
      graphMode: 'Graph', tableMode: 'Table', modes: 'Graph or table',
      open: 'Open', openTip: 'Open this conversation',
      graph: 'Dependencies', graphTip: 'Open the dependency graph with this conversation selected in it',
      noLinks: 'Links to other conversations are not available in this window.', answer: 'Answer',
      asks: (n) => `${n} ${n === 1 ? 'request waits' : 'requests wait'} for your answer in the conversation.`,
      endedTip: (n) => `Also shows the subagents and tasks that ended, at most ${n}`, ran: (t) => `Ran ${t}`,
    }),
    zh: Object.freeze({
      title: 'Agent map', back: '回到对话', ended: '显示已结束', noLinks: '这个窗口拿不到和别的对话的关系。', answer: '去回答',
      graphMode: '图', tableMode: '表格', modes: '图或表格', open: '打开', openTip: '打开这个对话',
      graph: '依赖图', graphTip: '打开依赖图，并选中这个对话',
      asks: (n) => `对话里有 ${n} 个请求在等你回答。`,
      endedTip: (n) => `也显示已结束的子 agent 和任务，最多 ${n} 个`, ran: (t) => `已跑 ${t}`,
    }),
    'zh-tw': Object.freeze({
      title: 'Agent map', back: '回到對話', ended: '顯示已結束', noLinks: '這個視窗拿不到和別的對話的關係。', answer: '去回答',
      graphMode: '圖', tableMode: '表格', modes: '圖或表格', open: '打開', openTip: '打開這個對話',
      graph: '依賴圖', graphTip: '打開依賴圖，並選取這個對話',
      asks: (n) => `對話裡有 ${n} 個請求在等你回答。`,
      endedTip: (n) => `也顯示已結束的子代理和任務，最多 ${n} 個`, ran: (t) => `已執行 ${t}`,
    }),
  });
  /* The words for `lang`, the plan bar's language (chat.js planLanguage): Traditional Chinese for Taiwan, Hong Kong,
     Macau and zh-Hant as the plan bar tells them apart, Simplified for any other Chinese, English otherwise. */
  const wordsOf = (lang) => (/^zh[-_](tw|hk|mo|hant)\b/i.test(String(lang || '')) ? WORDS['zh-tw'] : /^zh/i.test(String(lang || '')) ? WORDS.zh : WORDS.en);

  function create({ middle, pick, answer, back, graph, mode: onMode, actions, numbers, facts }) {
    const doc = root.document;
    const G = root.ChatMapGraph;
    const GC = root.GraphCards;
    const T = root.ChatMapTables;
    /* A card or chip drawn again in place (media/keep-drawn.js), which the page loads before this file and node gets by
       require(). */
    const KD = root.KeepDrawn || (typeof module === 'object' && module.exports && typeof require === 'function' ? require('./keep-drawn.js') : null);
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
    /* The picture or the tables: two cells in one frame, each pressed while it shows. */
    const modes = el('div', 'mv-mode');
    modes.setAttribute('role', 'group');
    const modeCell = (cls, mark) => { const b = sideBtn(`mv-mode-cell ${cls}`, mark); b.classList.remove('mv-side-btn'); b.setAttribute('aria-pressed', 'false'); return b; };
    const graphCell = modeCell('mv-mode-graph', 'circuit-board');
    const tableCell = modeCell('mv-mode-table', 'list-unordered');
    modes.append(graphCell, tableCell);
    /* The dependency graph, with this conversation's card selected in the middle of it, in the mark of the graph's
       button in the editor's title bar. */
    const graphBtn = sideBtn('mv-graph', 'type-hierarchy');
    graphBtn.hidden = true;
    side.append(backBtn, modes, graphBtn);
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
    /* The tables, in the picture's place while they show. */
    const tablesEl = el('div', 'mv-tables');
    tablesEl.hidden = true;
    const legend = el('div', 'mv-legend');
    const body = el('div', 'mv-body');
    body.append(canvas, tablesEl, side);
    view.append(headEl, asksEl, note, body, legend);
    middle.append(view);

    let data = { map: null, links: null, linksOff: false, me: {}, lang: 'en', now: 0 };
    let on = false;
    let timer = 0;
    let built = null;
    let lit = '';
    let asksN = 0;
    let narrow = false;
    let shows = 'graph';
    /* `hidden` set only where it changes: the view is fed again with each map the page gets. */
    const hide = (n, v) => { if (n.hidden !== v) n.hidden = v; };

    /* The view's own words, written again only when the language, the links or the count of requests changed. */
    let wordsKey = '';
    function words() {
      const W = wordsOf(data.lang);
      const key = JSON.stringify([data.lang, !!data.linksOff, asksN]);
      if (key === wordsKey) return W;
      wordsKey = key;
      view.setAttribute('aria-label', W.title);
      title.textContent = W.title;
      allWords.textContent = W.ended;
      allBox.title = W.endedTip(G && G.MAX_ENDED ? G.MAX_ENDED : 20);
      side.setAttribute('aria-label', W.title);
      modes.setAttribute('aria-label', W.modes);
      for (const [b, name, tip] of [[backBtn, W.back, W.back], [graphCell, W.graphMode, W.graphMode], [tableCell, W.tableMode, W.tableMode], [graphBtn, W.graph, W.graphTip]]) {
        b.setAttribute('aria-label', name);
        b.title = tip;
      }
      hide(graphBtn, !!data.linksOff);
      answerBtn.textContent = W.answer;
      if (asksN) asksText.textContent = W.asks(asksN);
      note.textContent = data.linksOff ? W.noLinks : '';
      hide(note, !data.linksOff);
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
    /* The canvas's width for the picture: its own, less the room it keeps for the column of buttons over it. */
    function canvasRoom() {
      const cs = typeof root.getComputedStyle === 'function' ? root.getComputedStyle(canvas) : null;
      const pad = cs ? (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0) : 0;
      return Math.max(0, canvas.clientWidth - pad);
    }
    /* The picture's size in the view: its own, made smaller to fit the view's width down to MIN_SCALE. */
    function size(svg) {
      if (!built || !svg) return;
      const room = Math.max(0, canvasRoom() - 2);
      const scale = room > 0 && built.width > room ? Math.max(MIN_SCALE, room / built.width) : 1;
      const w = String(Math.round(built.width * scale)), h = String(Math.round(built.height * scale));
      if (svg.getAttribute('width') !== w) svg.setAttribute('width', w);
      if (svg.getAttribute('height') !== h) svg.setAttribute('height', h);
    }
    /* The hover of item `info` (agent-map-graph.js gives its words), with how long a subagent or background work has
       run and a subagent's tokens, as the page counts them (numbers). */
    function tipOf(info, fallback = '') {
      const nums = (info.kind === 'sub' || info.kind === 'work') && typeof numbers === 'function' ? (numbers(info) || []) : [];
      return [info.tip || fallback, nums[0] ? wordsOf(data.lang).ran(nums[0]) : '', nums[1] || ''].filter(Boolean).join('\n');
    }
    /* A card or chip of the picture, `c` as the layout gives it, drawn into `parent`; returns its <g>. */
    function drawItem(parent, c, chip, next) {
      const info = next.nodes[c.id] || {};
      const tip = tipOf(info, chip ? c.text : c.title);
      drawnTips.set(c.id, tip);
      if (!chip) {
        const g = GC.card(parent, { ...c, key: c.id, tip });
        if (c.cls) for (const k of String(c.cls).split(' ')) g.classList.add(k);
        if (c.id === lit) g.classList.add('gc-selected');
        g.setAttribute('aria-label', tip);
        return g;
      }
      const g = GC.chip(parent, { ...c, key: c.id, tip });
      if (c.cls) g.classList.add(c.cls);
      if (c.id === lit) g.classList.add('gc-selected');
      g.setAttribute('aria-label', tip);
      /* A row reads as a line of a list: its state's dot at the left, its words after it. */
      if (c.kind === 'row') {
        const t = g.querySelector('.gc-chip-text');
        const fam = root.getComputedStyle(doc.body).fontFamily || 'sans-serif';
        if (t) { t.setAttribute('x', '20'); t.setAttribute('text-anchor', 'start'); t.textContent = GC.fit(c.text, c.w - 28, `400 11px ${fam}`); }
        svgEl('circle', { cx: 10, cy: 11, r: 3, class: 'am-row-dot' }, g);
      }
      return g;
    }
    /* What the picture on the canvas was drawn from: its layout (the boxes, headings and lines), and each card's and
       chip's words. A picture whose layout is the one drawn has only the cards and chips whose words changed drawn
       again, each into the card or chip it shows, and the rest of it left as it is: a subagent's age going from 2m to
       3m changes the words on that card, and the card under the pointer stays the node it was. */
    let drawnLayout = '';
    const drawnItems = new Map();
    let legendSig = '';
    /* The hovers are not part of either: a hover that changed, as a card's "2m ago" does, is written again on the element
       it is on (GC.tip), the element left in place, so that a tip on screen shows the new words. */
    const drawnTips = new Map();
    /* The picture's hovers other than its cards' and chips', each { el, tip }: its headings, lines (and the band under
       each), counts and curves, in their order. */
    let drawnHovers = [];
    const bare = (list) => (list || []).map(({ tip, countTip, ...rest }) => rest);
    const layoutOf = (next) => JSON.stringify([next.width, next.height, bare(next.headings), bare(next.edges), bare(next.curves),
      [...next.cards, ...next.chips].map((c) => [c.id, c.x, c.y, c.w, c.h])]);
    /* The hovers of the picture's other parts, in the order of drawnHovers. */
    const hoversOf = (next) => [...next.headings.map((h) => h.tip), ...next.edges.flatMap((e) => [e.tip, e.tip, ...(e.label ? [e.countTip || e.tip] : [])]),
      ...next.curves.map((c) => c.tip)].map((t) => t || '');
    /* The item lit (select, light) is not part of it: those set its class themselves. */
    const itemSigOf = (next, c) => JSON.stringify(c);
    function paintLegend(next) {
      const sig = JSON.stringify(next.legend);
      if (sig !== legendSig || !legend.firstChild) {
        legendSig = sig;
        GC.legend(legend, next.legend.map((x) => (x.kind === 'timer' ? { kind: 'row', text: x.text } : x)));
        next.legend.forEach((x, i) => {
          if (x.kind !== 'timer') return;
          const line = legend.children[i] && legend.children[i].querySelector('path.gc-edge');
          if (line) { line.classList.add('am-timer'); line.removeAttribute('marker-end'); }
        });
      }
      hide(legend, !next.legend.length);
    }
    function paint() {
      if (!on || !G || !GC) return;
      words();
      hide(canvas, shows === 'table');
      hide(tablesEl, shows !== 'table');
      if (shows === 'table') { paintTables(); return; }
      const room = canvasRoom();
      const input = { map: data.map, links: data.links, me: data.me || {}, showAll: all.checked, lang: data.lang, now: data.now || Date.now(),
        ...(room > 0 ? { maxWidth: widthFor(room) } : {}) };
      let next = G.build(input);
      /* Three columns that would not fit even made smaller become two: this conversation's and the rest. */
      narrow = room > 0 && next.width * MIN_SCALE > room && next.headings.some((h) => h.col === 'left');
      if (narrow) next = G.build({ ...input, narrow: true });
      const layout = layoutOf(next);
      const drawn = canvas.querySelector('svg');
      if (drawn && layout === drawnLayout) {
        built = next;
        /* A light left on with the pointer gone (its leaving not told, as when the view was hidden under it) goes. */
        if (hovered && !pointerOver()) { clearTimeout(hoverTimer); hoverTimer = 0; pointer = null; lightLines(''); }
        const holder = svgEl('g', {});
        for (const [c, chip] of [...next.cards.map((x) => [x, false]), ...next.chips.map((x) => [x, true])]) {
          const sig = itemSigOf(next, c);
          const old = drawn.querySelector(`.am-things [data-key="${c.id}"]`);
          if (drawnItems.get(c.id) === sig && old) {
            const tip = tipOf(next.nodes[c.id] || {}, chip ? c.text : c.title);
            if (drawnTips.get(c.id) !== tip) { GC.tip(old, tip); old.setAttribute('aria-label', tip); drawnTips.set(c.id, tip); }
            continue;
          }
          const g = drawItem(holder, c, chip, next);
          /* Its words written into the card where it is (keep-drawn.js): a running subagent's card changes with the map,
             and a press on it, the card taken out and another put in, would give no click. */
          if (old && KD) KD.keepNode(old, g); else if (old) old.replaceWith(g); else g.remove();
          drawnItems.set(c.id, sig);
        }
        hoversOf(next).forEach((tip, i) => { const h = drawnHovers[i]; if (h && h.tip !== tip) { GC.tip(h.el, tip); h.tip = tip; } });
        paintLegend(next);
        return;
      }
      drawnLayout = layout;
      drawnItems.clear();
      drawnTips.clear();
      built = next;
      const keep = { left: canvas.scrollLeft, top: canvas.scrollTop };
      const svg = svgEl('svg', { class: 'am-svg', viewBox: `0 0 ${next.width} ${next.height}`, role: 'group' });
      GC.defs(svg);
      const lines = svgEl('g', { class: 'am-lines' }, svg);
      const things = svgEl('g', { class: 'am-things' }, svg);
      const counts = svgEl('g', { class: 'am-counts' }, svg);
      /* Each part's hover as GC.tip writes it, kept with the part for the next map (drawnHovers). */
      drawnHovers = [];
      const hover = (el, tip) => { if (tip) GC.tip(el, tip); drawnHovers.push({ el, tip: tip || '' }); };
      /* A heading's hover is on a group round its words, so that an SVG <title> (on a page that keeps the browser's
         tooltips) is not part of them. */
      for (const h of next.headings) {
        const hg = svgEl('g', { class: 'am-head-g' }, things);
        svgEl('text', { x: h.x, y: h.y, class: 'am-head' }, hg).textContent = h.text;
        hover(hg, h.tip);
      }
      /* The lines go along the routes the layout gave, in graph-cards.css's kinds of line with its heads; a count sits
         halfway in a small pill, as GraphCards.edge puts one. */
      for (const e of next.edges) {
        /* Under each line a band of the page's ground, so that where a line crosses one drawn before it, that one
           breaks for it, as a crossing in a schematic does. It has the line's hover too: a line 1 px wide is hard to
           put the pointer on. */
        hover(svgEl('path', { d: e.d, class: 'am-halo' }, lines), e.tip);
        /* A timer's line has no head: it is the dotted line of something that comes back on its own. */
        const line = svgEl('path', { d: e.d, class: `gc-edge gc-${e.kind}${e.cls ? ` ${e.cls}` : ''}`, 'marker-end': e.cls === 'am-timer' ? null : `url(#gc-head-${e.kind})`,
          ...(e.both ? { 'marker-start': `url(#gc-head-${e.kind})` } : {}), 'data-from': e.from, 'data-to': e.to }, lines);
        hover(line, e.tip);
        /* Where a row's stub joins a bus, a small dot of the line's colour. */
        for (const j of e.joins || []) svgEl('circle', { cx: j.x, cy: j.y, r: 1.8, class: `am-join gc-${e.kind}` }, lines);
        if (e.label) {
          const w = String(e.label).length * 6 + 8;
          const g = svgEl('g', { class: `gc-count gc-${e.kind}`, transform: `translate(${e.mid.x.toFixed(1)},${e.mid.y.toFixed(1)})` }, counts);
          svgEl('rect', { x: -w / 2, y: -7, width: w, height: 14, rx: 7 }, g);
          svgEl('text', { x: 0, y: 3.5, 'text-anchor': 'middle' }, g).textContent = String(e.label);
          hover(g, e.countTip || e.tip);
        }
      }
      /* A row waiting on another row: a small curve at the chips' left. */
      for (const c of next.curves) {
        const a = next.boxes[c.from], b = next.boxes[c.to];
        const x = a.x - a.w / 2 - 1, out = x - 9;
        hover(svgEl('path', { d: `M${x},${a.y} C${out},${a.y} ${out},${b.y} ${x},${b.y}`, class: 'gc-edge gc-row am-row-curve', 'marker-end': 'url(#gc-head-row)' }, lines), c.tip);
      }
      for (const c of next.cards) { drawItem(things, c, false, next); drawnItems.set(c.id, itemSigOf(next, c)); }
      for (const c of next.chips) { drawItem(things, c, true, next); drawnItems.set(c.id, itemSigOf(next, c)); }
      const first = !canvas.querySelector('svg');
      canvas.replaceChildren(svg);
      size(svg);
      canvas.scrollLeft = keep.left;
      canvas.scrollTop = keep.top;
      /* A picture wider than the view starts with this conversation's card in the middle of it. */
      if (first && canvas.scrollWidth > canvas.clientWidth) {
        const me = next.boxes[next.meId];
        const scale = Number(svg.getAttribute('width')) / next.width;
        if (me) canvas.scrollLeft = Math.max(0, me.x * scale - canvasRoom() / 2);
      }
      /* The new picture's lines lit for the item the pointer is on, at once, as the old picture's were. */
      clearTimeout(hoverTimer);
      hoverTimer = 0;
      const over = pointerOver();
      const under = over && pointer && typeof doc.elementFromPoint === 'function' ? itemOf(doc.elementFromPoint(pointer.x, pointer.y)) : undefined;
      lightLines(!over ? '' : under === undefined ? (hovered && next.nodes[hovered] ? hovered : '') : under && canvas.contains(under) ? under.dataset.key : '');
      paintLegend(next);
    }
    /* The tables of the map as it is (agent-map-tables.js), in the picture's place, the item lit (select, light) kept
       lit. Tables with the rows and columns of those drawn have only the words and buttons that changed written again,
       each in its cell: a running time that changes every second changes its cell, and the row under the pointer, its
       focus and its tip stay. Other tables are drawn anew. */
    let tablesShape = '';
    /* Each row drawn, by its id: { tr, tds (by column), cells (the words written), tips (the hovers written), acts (what
       its buttons were), label }. */
    const drawnRows = new Map();
    /* What a row's buttons say and do, to tell whether they changed. */
    const buttonsOf = (list) => list.map((b) => (typeof b.outerHTML === 'string' ? b.outerHTML
      : [b.tagName, b.className, b.textContent, b.getAttribute('title'), !!b.disabled, b.getAttribute('aria-disabled')].join('\u0001'))).join('\u0002');
    const rowClass = (r) => `mv-row${r.ended ? ' am-ended' : ''}${r.id === lit ? ' gc-selected' : ''}`;
    const rowLabel = (r) => [r.cells.name, r.cells.state].filter(Boolean).join(', ');
    /* A cell's hover: the facts of its item's card on its name, what agent-map-tables.js says beyond a cell's words on
       the others, else the cell's own words, which the page's tip shows only while they are cut. */
    const cellTip = (r, k) => (k === 'name' ? tipOf(r.info || {}, r.cells.name) : (r.tips && r.tips[k]) || r.cells[k] || '');
    const writeCell = (td, v) => { td.textContent = v; };
    const writeTip = (td, v) => { if (v) td.title = v; else td.removeAttribute('title'); };
    /* The room a column of the tables needs to show its words: the name and the details most, a time or a number less;
       the buttons as wide as Stop agent, or as two buttons. */
    const COL_ROOM = { name: 160, details: 160, pid: 64, started: 104, state: 96, waits: 96, rows: 96, count: 76, ran: 76, tokens: 104, acts: 88, actsWide: 210 };
    function paintTables() {
      hide(legend, true);
      const next = G.build({ map: data.map, links: data.links, me: data.me || {}, showAll: all.checked, lang: data.lang, now: data.now || Date.now() });
      const list = T ? T.tables(next, { lang: data.lang, numbers: typeof numbers === 'function' ? numbers : null, facts: typeof facts === 'function' ? facts : null }) : [];
      built = next;
      const W = wordsOf(data.lang);
      /* Each table's rows' buttons first: the column for them goes where no row has one, and is as wide as the most a row
         has. */
      const laid = list.map((t) => {
        const acts = t.rows.map((r) => {
          const info = r.info || {};
          const out = [];
          const opens = info.kind === 'conv' || ((info.kind === 'sub' || info.kind === 'work') && info.sourceId && info.sessionId);
          if (opens) { const b = el('button', 'map-act mv-open', W.open); b.type = 'button'; b.title = W.openTip; out.push(b); }
          const more = typeof actions === 'function' ? actions(info) : null;
          for (const b of Array.isArray(more) ? more : []) if (b) out.push(b);
          return out;
        });
        const most = Math.max(0, ...acts.map((a) => a.length));
        return { t, acts, most, columns: t.columns.filter((c) => c.key !== 'acts' || most > 0) };
      });
      const shape = JSON.stringify([data.lang, laid.map(({ t, most, columns }) => [t.key, t.title, columns.map((c) => [c.key, c.text, c.tip]), most > 1, t.rows.map((r) => r.id)])]);
      if (shape === tablesShape && tablesEl.firstChild) {
        for (const { t, acts, columns } of laid) {
          t.rows.forEach((r, i) => {
            const d = drawnRows.get(r.id);
            if (!d) return;
            const cls = rowClass(r);
            if (d.tr.className !== cls) d.tr.className = cls;
            const label = rowLabel(r);
            if (d.label !== label) { d.tr.setAttribute('aria-label', label); d.label = label; }
            for (const c of columns) {
              const td = d.tds[c.key];
              if (!td) continue;
              if (c.key === 'acts') {
                const sig = buttonsOf(acts[i]);
                if (sig !== d.acts) { td.replaceChildren(...acts[i]); d.acts = sig; }
                continue;
              }
              const v = r.cells[c.key] || '';
              if (v !== d.cells[c.key]) { writeCell(td, v); d.cells[c.key] = v; }
              const tip = cellTip(r, c.key);
              if (tip !== d.tips[c.key]) { writeTip(td, tip); d.tips[c.key] = tip; }
            }
          });
        }
        return;
      }
      tablesShape = shape;
      drawnLayout = '';
      drawnRows.clear();
      const keep = tablesEl.scrollTop;
      const parts = [];
      for (const { t, acts, most, columns } of laid) {
        const sec = el('section', 'mv-table-sec');
        sec.dataset.table = t.key;
        const head = el('h3', 'mv-table-head', t.title);
        head.append(el('span', 'mv-table-count', String(t.count)));
        const table = el('table', `mv-table${most > 1 ? ' mv-acts-wide' : ''}`);
        /* At least as wide as its columns need to show their words (COL_ROOM): narrower than that, the table scrolls
           sideways in the view rather than squeeze a column to nothing. */
        table.style.minWidth = `${columns.reduce((n, c) => n + (c.key === 'acts' && most > 1 ? COL_ROOM.actsWide : COL_ROOM[c.key] || 80), 0)}px`;
        const thead = el('thead');
        const hr = el('tr');
        /* A header's hover: what its column counts, for Count, Rows and Time; else its own words, shown while cut. */
        for (const c of columns) { const th = el('th', `mv-col-${c.key}`, c.text); th.scope = 'col'; writeTip(th, c.tip || c.text); hr.append(th); }
        thead.append(hr);
        const tbody = el('tbody');
        t.rows.forEach((r, i) => {
          const d = { tr: el('tr', rowClass(r)), tds: {}, cells: {}, tips: {}, acts: '', label: rowLabel(r) };
          d.tr.dataset.key = r.id;
          d.tr.tabIndex = 0;
          d.tr.setAttribute('aria-label', d.label);
          for (const c of columns) {
            const td = el('td', `mv-col-${c.key}`);
            if (c.key === 'acts') { td.append(...acts[i]); d.acts = buttonsOf(acts[i]); } else {
              d.cells[c.key] = r.cells[c.key] || '';
              writeCell(td, d.cells[c.key]);
              d.tips[c.key] = cellTip(r, c.key);
              writeTip(td, d.tips[c.key]);
            }
            d.tds[c.key] = td;
            d.tr.append(td);
          }
          drawnRows.set(r.id, d);
          tbody.append(d.tr);
        });
        table.append(thead, tbody);
        sec.append(head, table);
        parts.push(sec);
      }
      if (!parts.length) parts.push(el('p', 'mv-tables-empty', T ? T.wordsOf(data.lang).empty : ''));
      tablesEl.replaceChildren(...parts);
      tablesEl.scrollTop = keep;
    }
    function itemOf(target) {
      const g = target && target.closest ? target.closest('[data-key]') : null;
      return g && (canvas.contains(g) || tablesEl.contains(g)) ? g : null;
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
    /* A row: its Open opens the conversation, a click elsewhere on it picks it as its card does; the page's buttons in
       it (Stop, Show in conversation) are the page's to take (chat.js). */
    tablesEl.addEventListener('click', (e) => {
      const g = itemOf(e.target);
      if (!g) return;
      const b = e.target.closest('button');
      if (b && !b.classList.contains('mv-open')) return;
      choose(g, e);
    });
    tablesEl.addEventListener('keydown', (e) => {
      if ((e.key !== 'Enter' && e.key !== ' ') || !e.target.matches || !e.target.matches('tr.mv-row')) return;
      e.preventDefault();
      choose(e.target, e);
    });
    /* A line's ends light up with the card or chip the pointer rests on, the other lines faded. The light moves HOVER_MS
       after the pointer comes onto another item, or into the room between them, and not if the pointer is back on the
       lit one by then: the pointer passing over the gap between two cards, or over a card on its way to another, fades
       no line out and in again. */
    let hovered = '';
    let hoverTimer = 0;
    /* Where the pointer is over the canvas, for the item under it once the picture is drawn anew. */
    let pointer = null;
    /* While lines are lit, whether the pointer is still over the canvas, every LIT_CHECK_MS: a page in a frame of the
       window is not told when the pointer goes straight out of the frame from over the canvas. */
    let litCheck = 0;
    function lightLines(key) {
      hovered = key || '';
      for (const p of canvas.querySelectorAll('.am-lines .gc-edge[data-from]')) {
        p.classList.toggle('gc-dim', !!hovered && p.dataset.from !== hovered && p.dataset.to !== hovered);
      }
      clearInterval(litCheck);
      litCheck = hovered ? setInterval(() => { if (!on || !pointerOver()) leftPage(); }, LIT_CHECK_MS) : 0;
      /* Under Node, where the tests load the view, the check keeps no process alive. */
      if (litCheck && typeof litCheck.unref === 'function') litCheck.unref();
    }
    /* The pointer off the page, or the window left: every line lit again, at once. */
    function leftPage() {
      clearTimeout(hoverTimer);
      hoverTimer = 0;
      pointer = null;
      if (hovered) lightLines('');
    }
    /* Whether the pointer is over the canvas now: the light is the item's under the pointer, never one it has left. */
    const pointerOver = () => {
      try { return typeof canvas.matches !== 'function' || canvas.matches(':hover'); } catch (_) { return true; }
    };
    function hoverTo(key) {
      clearTimeout(hoverTimer);
      hoverTimer = 0;
      if (key === hovered) return;
      hoverTimer = setTimeout(() => { hoverTimer = 0; lightLines(key && pointerOver() ? key : ''); }, HOVER_MS);
    }
    canvas.addEventListener('pointerover', (e) => {
      pointer = { x: e.clientX, y: e.clientY };
      const g = itemOf(e.target);
      hoverTo(g && canvas.contains(g) ? g.dataset.key : '');
    });
    canvas.addEventListener('pointermove', (e) => { pointer = { x: e.clientX, y: e.clientY }; });
    canvas.addEventListener('pointerleave', () => { pointer = null; hoverTo(''); });
    /* Leaving the page by any way it is told of: out of the document (no element entered), the document's leave, the
       window's focus going. */
    doc.addEventListener('pointerout', (e) => { if (e && !e.relatedTarget) leftPage(); });
    if (doc.documentElement && typeof doc.documentElement.addEventListener === 'function') doc.documentElement.addEventListener('pointerleave', leftPage);
    if (typeof root.addEventListener === 'function') root.addEventListener('blur', leftPage);
    all.addEventListener('change', () => paint());
    backBtn.addEventListener('click', () => { if (typeof back === 'function') back(); });
    /* The picture or the tables, the cell showing pressed. */
    function setMode(m, tell) {
      const next = m === 'table' ? 'table' : 'graph';
      graphCell.setAttribute('aria-pressed', next === 'graph' ? 'true' : 'false');
      tableCell.setAttribute('aria-pressed', next === 'table' ? 'true' : 'false');
      if (next === shows) return;
      shows = next;
      drawnLayout = '';
      tablesShape = '';
      if (on) paint();
      if (tell && typeof onMode === 'function') onMode(next);
    }
    graphCell.addEventListener('click', (e) => { e.stopPropagation(); setMode('graph', true); });
    tableCell.addEventListener('click', (e) => { e.stopPropagation(); setMode('table', true); });
    graphCell.setAttribute('aria-pressed', 'true');
    graphBtn.addEventListener('click', (e) => { e.stopPropagation(); if (typeof graph === 'function') graph(); });
    answerBtn.addEventListener('click', () => { if (typeof answer === 'function') answer(); });
    /* A new width sizes the picture again, and lays it out again when it crosses the width that takes two columns. */
    /* In the next frame, not in the observer's own call: sizing the picture can change the view's scroll bars and so its
       size, which in the same call the browser reports as a loop it could not finish. */
    /* Only a new width lays anything out: placeSide() reads the view's width, resized() and size() the canvas's, while the
       view's height follows the message box under it, a line at a time as one types. */
    let sizing = 0, seenCanvas = -1, seenView = -1;
    if (typeof root.ResizeObserver === 'function') {
      const sizes = new root.ResizeObserver(() => {
        if (!on || sizing) return;
        sizing = root.requestAnimationFrame(() => {
          sizing = 0;
          /* The rail moves with the view's height, which follows the message box: the column follows it each time. */
          placeSide();
          const w = canvas.clientWidth, vw = view.clientWidth;
          if (w === seenCanvas && vw === seenView) return;
          seenCanvas = w;
          seenView = vw;
          resized();
        });
      });
      /* The view's own width too: the canvas is out of sight while the tables show, and its size then tells nothing. The
         column's height, which Dependencies shown or hidden changes, sets how near the bar at the top it may stand. */
      sizes.observe(canvas);
      sizes.observe(view);
      sizes.observe(side);
    }
    /* The rail moves without the view changing size too, as an open request lifts it (rail-over.js sets its style): the
       column follows it. */
    const railEl = doc && typeof doc.getElementById === 'function' ? doc.getElementById('rail') : null;
    if (railEl && typeof root.MutationObserver === 'function') {
      new root.MutationObserver(() => { if (on) placeSide(); }).observe(railEl, { attributes: true, attributeFilter: ['style', 'class', 'hidden'] });
    }
    /* The column's middle last given it (--mv-side-mid), '' for none. */
    let sideMid = '';
    /* The conversation's rail (#rail) where the page draws it at rest, else null: a page that draws no rail, a rail
       hidden for want of room over an open request (rail-over.js rail-by), and the rail of a page of the panel's look
       400px wide or narrower, drawn only while it is in use (rail-peek.js RAIL_NARROW, claude-row-look.css). The rail
       is hidden while the view shows (agent-map-view.css) but keeps its place. */
    function restingRail() {
      const rail = doc && typeof doc.getElementById === 'function' ? doc.getElementById('rail') : null;
      if (!rail || typeof rail.getClientRects !== 'function' || !rail.getClientRects().length) return null;
      if (rail.classList && rail.classList.contains('rail-by')) return null;
      const peek = root.RailPeek && root.RailPeek.RAIL_NARROW;
      const look = doc.body && doc.body.dataset ? doc.body.dataset.look : '';
      if (peek && look === 'panel' && typeof root.matchMedia === 'function' && root.matchMedia(peek).matches) return null;
      return rail;
    }
    /* The middle of the resting rail from the top of the view's box `v`, or null where there is none. */
    function railMiddle(v) {
      const rail = restingRail();
      if (!rail) return null;
      const r = rail.getBoundingClientRect();
      return r.height > 0 ? r.top + r.height / 2 - v.top : null;
    }
    /* The column's middle from the view's top: the rail's, kept SIDE_EDGE clear of the bar at the top and of the view's
       foot; halfway down the room under that bar on a page with no rail shown, or where the room is too low for the
       column and those edges. Null where the view is not laid out. */
    function sideMiddle() {
      if (typeof view.getBoundingClientRect !== 'function') return null;
      const v = view.getBoundingClientRect();
      if (!(v.height > 0)) return null;
      const under = headEl.getBoundingClientRect().bottom - v.top;
      const half = side.getBoundingClientRect().height / 2;
      const centre = (under + v.height) / 2;
      const mid = railMiddle(v);
      const lo = under + SIDE_EDGE + half, hi = v.height - SIDE_EDGE - half;
      return mid === null || lo > hi ? centre : Math.min(Math.max(mid, lo), hi);
    }
    /* The view's buttons over the canvas's right end, where the rail stands, wherever the page draws its rail at rest
       or the view is SIDE_MIN wide or wider; else, in a narrower view of a page that shows no rail, at the right end of
       the bar at the top. In a view narrower than SIDE_MIN the column stands over the picture's right edge
       (mv-side-over), the canvas keeping no room for it: with that room the picture's two columns would not fit the
       canvas even made smaller to MIN_SCALE, and would run under the buttons all the same. */
    function placeSide() {
      const up = view.clientWidth > 0 && view.clientWidth < SIDE_MIN && !restingRail();
      const into = up ? headEl : body;
      if (side.parentNode !== into) into.append(side);
      side.classList.toggle('mv-side-up', up);
      if (view.classList) {
        view.classList.toggle('mv-side-right', !up);
        view.classList.toggle('mv-side-over', !up && view.clientWidth < SIDE_MIN);
      }
      const mid = up ? null : sideMiddle();
      const at = mid === null ? '' : `${Math.round(mid * 10) / 10}px`;
      if (at === sideMid || !side.style || typeof side.style.setProperty !== 'function') return;
      sideMid = at;
      if (at) side.style.setProperty('--mv-side-mid', at);
      else if (typeof side.style.removeProperty === 'function') side.style.removeProperty('--mv-side-mid');
    }
    function resized() {
      if (!on || !built || shows === 'table') return;
      const room = canvasRoom();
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
        hide(graphBtn, !!data.linksOff);
        schedule();
      },
      show(next) {
        on = !!next;
        view.hidden = !on;
        /* Hidden, it lights nothing: shown again, the pointer may be anywhere. */
        if (!on) { clearTimeout(timer); timer = 0; clearTimeout(hoverTimer); hoverTimer = 0; pointer = null; lightLines(''); return; }
        placeSide();
        paint();
      },
      shown: () => on,
      /* Lights card or chip `id` alone, '' for none: the item whose details show beside the picture. */
      select(id) {
        lit = id || '';
        for (const g of view.querySelectorAll('.mv-canvas [data-key], .mv-tables [data-key]')) g.classList.toggle('gc-selected', g.dataset.key === lit);
      },
      /* Lights card or chip `id` (a plan row picked), the one lit before going dark. */
      light(id) {
        lit = lit === id ? '' : id;
        for (const g of view.querySelectorAll('.mv-canvas [data-key], .mv-tables [data-key]')) g.classList.toggle('gc-selected', g.dataset.key === lit);
      },
      /* Which the view shows, 'graph' or 'table', and to show one without telling mode(). */
      mode: () => shows,
      setMode(m) { setMode(m, false); },
      /* The tables' element, whose buttons of the page's own chat.js takes clicks on. */
      tables: tablesEl,
      /* How many requests wait in the conversation, which the line at the top says. */
      asks(n) {
        asksN = Number(n) > 0 ? Number(n) : 0;
        asksEl.hidden = !asksN;
        if (asksN) { const w = wordsOf(data.lang).asks(asksN); if (asksText.textContent !== w) asksText.textContent = w; }
      },
    };
  }

  return { create, WORDS, wordsOf, PAINT_MS, HOVER_MS, LIT_CHECK_MS, MIN_SCALE, SCROLL_ROOM, SIDE_ROOM, SIDE_MIN, SIDE_EDGE, widthFor };
}));
