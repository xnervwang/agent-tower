// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The agent map as a view of the conversation page, in the place of the conversation, which one click turns to and
 * back from (chat.js setMapView): the message box stays under it, so the user can still write to this conversation, and
 * the requests waiting in the conversation are counted in a line at its top whose Answer goes back to the first of them.
 *
 * The picture is the one media/agent-map-graph.js writes, laid out by mermaid (media/mermaid-view.js drawSvg) and put in
 * the page as SVG, so that each node takes a click: chat.js's `pick(info, nodeId)` gets what the node stands for. A
 * node's hover text is its whole title and what it is waiting on. The picture is drawn again only while the view shows
 * and only when its code changed, at most once per PAINT_MS; the colours are the page's: its text and background, the
 * agent's own colour for this conversation, and the theme's chart colours.
 *
 * create({ middle, pick, answer, back }) puts the view in `middle` (#middle) and returns { el, update(data),
 * show(on), shown(), light(nodeId), asks(n) }; `data` is { map, links, linksOff, me }, see agent-map-graph.js build.
 */
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ChatMapView = api;
}(typeof self !== 'undefined' ? self : this, (root) => {
  const PAINT_MS = 300;
  const NS = 'http://www.w3.org/2000/svg';
  /* The agent's own colour, for this conversation's node: in a light theme its deeper shade. */
  const AGENT_COLOUR = {
    'Claude Code': ['--palette-claude-code-orange', '--palette-claude-code-clay'],
    Codex: ['--palette-codex-icon', '--palette-codex-deep'],
    OpenCode: ['--palette-opencode-icon', '--palette-opencode-deep'],
    Antigravity: ['--palette-antigravity-icon', '--palette-antigravity-deep'],
  };
  const WORDS = Object.freeze({
    title: 'Agent map',
    back: 'Back to conversation',
    backTip: 'Show the conversation again (Esc)',
    ended: 'Show ended',
    drawing: 'Drawing the map…',
    undrawable: 'The map could not be drawn.',
    noLinks: 'The links to other conversations are not available in this window.',
    answer: 'Answer',
    legend: 'Solid: started here · thick: supervises · dashed blue: relayed or messaged · dotted orange: waits · red: wait on each other',
  });
  const asksWords = (n) => `${n} ${n === 1 ? 'request waits' : 'requests wait'} for your answer in the conversation.`;

  function create({ middle, pick, answer, back }) {
    const doc = root.document;
    const G = root.ChatMapGraph;
    const M = root.ChatMermaid;
    const el = (tag, cls, text) => { const n = doc.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
    const view = el('section');
    view.id = 'mapView';
    view.hidden = true;
    view.setAttribute('aria-label', WORDS.title);
    const headEl = el('div', 'mv-head');
    const title = el('span', 'mv-title', WORDS.title);
    const allBox = el('label', 'mv-all');
    const all = el('input');
    all.type = 'checkbox';
    allBox.append(all, el('span', '', WORDS.ended));
    const backBtn = el('button', 'mv-back', WORDS.back);
    backBtn.type = 'button';
    backBtn.title = WORDS.backTip;
    headEl.append(title, el('span', 'mv-spacer'), allBox, backBtn);
    const asksEl = el('div', 'mv-asks');
    asksEl.hidden = true;
    asksEl.setAttribute('role', 'status');
    const asksText = el('span', 'mv-asks-words');
    const answerBtn = el('button', 'mv-answer', WORDS.answer);
    answerBtn.type = 'button';
    asksEl.append(asksText, answerBtn);
    const note = el('div', 'mv-note');
    note.hidden = true;
    const canvas = el('div', 'mv-canvas');
    canvas.tabIndex = -1;
    const legend = el('div', 'mv-legend', WORDS.legend);
    view.append(headEl, asksEl, note, canvas, legend);
    middle.append(view);

    let data = { map: null, links: null, linksOff: false, me: {} };
    let on = false;
    let timer = 0;
    let drawnCode = '';
    let wantCode = '';
    let nodes = {};
    let lit = '';
    let centred = false;

    /* The page's colours as #rrggbb, read through a probe and a one-pixel canvas so that any CSS colour the theme gives
       (rgb(), oklab(), a variable's fallback) comes out the same way. */
    const probe = el('span');
    probe.style.display = 'none';
    const cv = doc.createElement('canvas');
    cv.width = 1;
    cv.height = 1;
    const g2 = cv.getContext && cv.getContext('2d', { willReadFrequently: true });
    function hexOf(css, under) {
      if (!g2) return '';
      if (!probe.isConnected) view.append(probe);
      probe.style.color = '';
      probe.style.color = css;
      const c = root.getComputedStyle(probe).color;
      g2.clearRect(0, 0, 1, 1);
      if (under) { g2.fillStyle = under; g2.fillRect(0, 0, 1, 1); }
      g2.fillStyle = c;
      g2.fillRect(0, 0, 1, 1);
      const d = g2.getImageData(0, 0, 1, 1).data;
      return d[3] ? `#${[d[0], d[1], d[2]].map((x) => x.toString(16).padStart(2, '0')).join('')}` : '';
    }
    /* The page's own background: the body's where it paints one, else the theme's. */
    const paperOf = () => hexOf(root.getComputedStyle(doc.body).backgroundColor)
      || hexOf('var(--vscode-sideBar-background, var(--vscode-editor-background, transparent))');
    const lightHex = (hex) => {
      const n = parseInt(String(hex).slice(1), 16);
      return Number.isFinite(n) && (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) > 140;
    };
    function palette() {
      const cls = doc.body.classList;
      const found = paperOf();
      const light = found ? lightHex(found) : cls.contains('vscode-light') || cls.contains('vscode-high-contrast-light');
      const bodyCss = root.getComputedStyle(doc.body);
      const paper = found || (light ? '#ffffff' : '#1e1e1e');
      const ink = hexOf(bodyCss.color) || (light ? '#333333' : '#cccccc');
      const mix = (share) => hexOf(`color-mix(in srgb, ${ink} ${share}%, ${paper})`, paper);
      const names = AGENT_COLOUR[doc.body.dataset.agent] || null;
      const accent = (names && hexOf(`var(${names[light ? 1 : 0]})`)) || hexOf('var(--vscode-focusBorder, #4f8ff7)') || '#4f8ff7';
      const chart = (name, fallback) => hexOf(`var(--vscode-charts-${name}, ${fallback})`) || fallback;
      return {
        accent, ink, paper, soft: mix(8) || paper, line: mix(55) || ink, dim: mix(45) || ink,
        yellow: chart('yellow', '#e5c07b'), red: chart('red', '#e5484d'), wait: chart('orange', '#d18616'),
        green: chart('green', '#3fb950'), blue: chart('blue', '#4f8ff7'),
      };
    }

    const say = (text) => { note.textContent = text || ''; note.hidden = !text; };
    function schedule() {
      if (!on || timer) return;
      timer = setTimeout(() => { timer = 0; paint(); }, PAINT_MS);
    }
    function paint() {
      if (!on || !G) return;
      const built = G.build({ map: data.map, links: data.links, me: data.me || {}, showAll: all.checked, palette: palette() });
      say(data.linksOff ? WORDS.noLinks : '');
      if (built.code === drawnCode && canvas.querySelector('svg')) return;
      wantCode = built.code;
      if (!canvas.querySelector('svg')) canvas.replaceChildren(el('div', 'mv-drawing', WORDS.drawing));
      if (!M || typeof M.drawSvg !== 'function') { canvas.replaceChildren(el('div', 'mv-drawing', WORDS.undrawable)); return; }
      M.drawSvg(built.code).then((svg) => {
        if (wantCode !== built.code) return;
        if (!svg) { canvas.replaceChildren(el('div', 'mv-drawing', WORDS.undrawable)); drawnCode = ''; return; }
        const t = doc.createElement('template');
        t.innerHTML = svg;
        const pic = t.content.querySelector('svg');
        if (!pic) return;
        const keep = { left: canvas.scrollLeft, top: canvas.scrollTop };
        canvas.replaceChildren(pic);
        drawnCode = built.code;
        nodes = built.nodes;
        decorate(pic);
        if (!centred) { centred = true; centre(pic); } else { canvas.scrollLeft = keep.left; canvas.scrollTop = keep.top; }
      });
    }
    /* Each node a button with its hover text. */
    function decorate(pic) {
      for (const g of pic.querySelectorAll('g.node')) {
        const id = G.nodeIdOf(g.id);
        const info = id ? nodes[id] : null;
        if (!info) continue;
        g.dataset.node = id;
        g.setAttribute('tabindex', '0');
        g.setAttribute('role', 'button');
        g.setAttribute('aria-label', info.tip || info.title || info.kind);
        g.classList.add(`mv-${info.kind}`);
        if (id === lit) g.classList.add('mv-lit');
        if (info.tip) {
          const t = doc.createElementNS(NS, 'title');
          t.textContent = info.tip;
          g.prepend(t);
        }
      }
    }
    /* Scrolls this conversation's node to the middle of the view, once after the first drawing. */
    function centre(pic) {
      const me = [...pic.querySelectorAll('g.node')].find((g) => nodes[G.nodeIdOf(g.id)] && nodes[G.nodeIdOf(g.id)].kind === 'me');
      if (!me) return;
      const r = me.getBoundingClientRect(), c = canvas.getBoundingClientRect();
      canvas.scrollLeft += r.left + r.width / 2 - (c.left + c.width / 2);
      canvas.scrollTop += r.top + r.height / 2 - (c.top + c.height / 2);
    }
    function nodeOf(target) {
      const g = target && target.closest ? target.closest('g.node[data-node]') : null;
      return g && canvas.contains(g) ? g : null;
    }
    function choose(g, e) {
      const id = g.dataset.node;
      const info = nodes[id];
      if (!info) return;
      if (info.kind === 'ended') { all.checked = !all.checked; paint(); return; }
      if (e) e.stopPropagation();
      if (typeof pick === 'function') pick(info, id);
    }
    canvas.addEventListener('click', (e) => { const g = nodeOf(e.target); if (g) choose(g, e); });
    canvas.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      const g = nodeOf(e.target);
      if (!g) return;
      e.preventDefault();
      choose(g, e);
    });
    all.addEventListener('change', () => paint());
    backBtn.addEventListener('click', () => { if (typeof back === 'function') back(); });
    answerBtn.addEventListener('click', () => { if (typeof answer === 'function') answer(); });

    return {
      el: view,
      update(next) {
        data = Object.assign({}, data, next || {});
        schedule();
      },
      show(next) {
        on = !!next;
        view.hidden = !on;
        if (!on) { clearTimeout(timer); timer = 0; return; }
        centred = !!canvas.querySelector('svg') && centred;
        paint();
      },
      shown: () => on,
      /* Lights node `id` (a plan row picked), the one lit before going dark. */
      light(id) {
        lit = lit === id ? '' : id;
        for (const g of canvas.querySelectorAll('g.node[data-node]')) g.classList.toggle('mv-lit', g.dataset.node === lit);
      },
      /* How many requests wait in the conversation, which the line at the top says. */
      asks(n) {
        const k = Number(n) > 0 ? Number(n) : 0;
        asksEl.hidden = !k;
        if (k) { const w = asksWords(k); if (asksText.textContent !== w) asksText.textContent = w; }
      },
      /* For the tests: the colours the picture takes now. */
      palette,
    };
  }

  return { create, WORDS, PAINT_MS };
}));
