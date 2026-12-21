// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A reply's Mermaid block drawn as its diagram, as the Claude Code panel draws one. The block keeps its copy button,
 * which copies the code, and gains two tools left of it: Show source, which shows the code in place of the picture
 * (Show diagram brings the picture back), and Open diagram in editor, which opens the picture in an editor tab of its
 * own (the page sends 'openDiagram' { svg, name, width, height }; src/host/diagram-tab.js opens it). "Drawing
 * diagram…" holds the place until the picture is ready. A block longer than MAX_CHARS characters or MAX_LINES lines,
 * one mermaid cannot read or draw, and every block while mermaid did not load show their code under "This diagram
 * couldn’t be drawn. Showing its source." A flowchart drawn left to right that does not fit a narrow panel is drawn
 * again top to bottom when that one fits, with "Drawn top to bottom to fit the panel" under it.
 *
 * Mermaid is the tiny build of @mermaid-js/tiny. The page loads it the first time it draws such a block, from the
 * address that this file's own script tag names in data-library (src/ui/chat-panel.js); with no address there the
 * page leaves Mermaid blocks as code. Mermaid runs at its strict security level, and its SVG is shown as an image (an
 * <img> of a data: address), which runs no script and fetches nothing. A diagram takes the colours of the code block
 * and the font of the reply when it is drawn, and is drawn again when the theme changes. Pictures are kept by their
 * code and colours, so a reply drawn again as it streams shows them at once.
 *
 * chat.js calls decorate(box, { icon, post, grew }) for each code block of language mermaid it draws (renderMarkdown):
 * `box` is the block's div.code holding its pre and copy button, `icon(name)` makes a codicon, `post(msg)` sends to the
 * extension and `grew()` is called each time the block may have changed its height (its picture shown and loaded, its
 * source or its note shown), so that a log scrolled to its end stays at its end. A block still being written has no
 * language yet, so it stays code until it is closed or the turn ends.
 */
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ChatMermaid = api;
}(typeof self !== 'undefined' ? self : this, (root) => {
  const MAX_CHARS = 20000;
  const MAX_LINES = 500;
  /* A picture whose SVG is longer than this is not shown. */
  const MAX_SVG = 4 * 1024 * 1024;
  /* A picture wider than its block is drawn smaller, down to this share of its width; past that the block scrolls. */
  const SHRINK = 0.7;
  /* A block narrower than NARROW pixels, in a window at least TALL_WINDOW high, draws a left-to-right flowchart that
     does not fit top to bottom, unless the flowchart is wider than TURN_MAX. */
  const NARROW = 570;
  const TALL_WINDOW = 400;
  const TURN_MAX = 3000;
  /* The width mermaid lays a diagram out in: the block's, between these. Charts that fill the width (FILLS_WIDTH) are
     drawn again when the block's width changes by a step of WIDTH_STEP. */
  const LAYOUT_MIN = 240;
  const LAYOUT_MAX = 720;
  const WIDTH_STEP = 60;
  const FILLS_WIDTH = new Set(['gantt', 'pie', 'quadrantChart', 'sankey', 'sankey-beta', 'xychart', 'xychart-beta']);
  /* The pictures kept, by the characters of their code and SVG together. */
  const KEEP_CHARS = 8 * 1024 * 1024;
  const LOAD_MS = 20000;
  /* A drawing that has not finished after this long counts as one mermaid could not draw. */
  const DRAW_MS = 15000;
  /* After mermaid failed to load, it is not asked for again for this long. */
  const RETRY_MS = 30000;
  const WORDS = Object.freeze({
    waiting: 'Drawing diagram…',
    undrawable: 'This diagram couldn’t be drawn. Showing its source.',
    turned: 'Drawn top to bottom to fit the panel',
    showSource: 'Show source',
    showDiagram: 'Show diagram',
    open: 'Open diagram in editor',
  });
  /* The name of a picture's editor tab, by the type mermaid gives the diagram. */
  const NAMES = Object.freeze({
    'flowchart-v2': 'Flowchart', flowchart: 'Flowchart', 'flowchart-elk': 'Flowchart', graph: 'Flowchart',
    sequence: 'Sequence diagram', classDiagram: 'Class diagram', class: 'Class diagram', stateDiagram: 'State diagram',
    state: 'State diagram', er: 'Entity relationship diagram', gantt: 'Gantt chart', pie: 'Pie chart', gitGraph: 'Git graph',
    timeline: 'Timeline', journey: 'User journey', quadrantChart: 'Quadrant chart', xychart: 'XY chart',
    requirement: 'Requirement diagram', c4: 'C4 diagram', sankey: 'Sankey diagram', block: 'Block diagram',
    kanban: 'Kanban board', packet: 'Packet diagram', radar: 'Radar chart', treemap: 'Treemap',
  });
  const DEFAULT_NAME = 'Diagram';
  /* What draw() settles with besides a picture: the code could not be drawn, or mermaid did not load. */
  const UNDRAWABLE = 'undrawable';
  const UNLOADED = 'unloaded';

  const linesOf = (code) => String(code).split(/\r\n?|\n/);
  const tooLong = (code) => String(code || '').length > MAX_CHARS || linesOf(code || '').length > MAX_LINES;
  const nameOf = (type) => NAMES[String(type || '')] || DEFAULT_NAME;

  /* The line of `code` that names its diagram and that line's index, past a front matter block (between two lines of
     ---), blank lines, %% comments and %%{ }%% directives; null when there is none. */
  function headerOf(code) {
    const lines = linesOf(code);
    let i = 0;
    while (i < lines.length && !lines[i].trim()) i++;
    if (i < lines.length && /^---\s*$/.test(lines[i].trim())) {
      let end = i + 1;
      while (end < lines.length && !/^---\s*$/.test(lines[end].trim())) end++;
      if (end >= lines.length) return null;
      i = end + 1;
    }
    for (; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line) continue;
      if (line.startsWith('%%{')) {
        while (i < lines.length && !lines[i].includes('}%%')) i++;
        continue;
      }
      if (line.startsWith('%%')) continue;
      return { lines, index: i, line: lines[i] };
    }
    return null;
  }
  /* The first word of the line that names the diagram ("flowchart", "gantt"…), or ''. */
  function kindOf(code) {
    const h = headerOf(code);
    return h ? (/^\s*([\w-]+)/.exec(h.line) || [])[1] || '' : '';
  }
  /* `code` with its flowchart drawn top to bottom, when it is a flowchart or graph drawn left to right or right to
     left; else null. */
  function turnedCode(code) {
    const h = headerOf(code);
    const m = h && /^(\s*(?:flowchart|graph)[ \t]+)(?:LR|RL)(?![\w-])/.exec(h.line);
    if (!m) return null;
    const lines = h.lines.slice();
    lines[h.index] = `${m[1]}TB${h.line.slice(m[0].length)}`;
    return lines.join('\n');
  }

  /* A CSS colour as { r, g, b, a } (channels 0-255, alpha 0-1): #rgb, #rgba, #rrggbb, #rrggbbaa, rgb() or rgba(), with
     commas or spaces; else null. */
  function parseColor(text) {
    const s = String(text || '').trim().toLowerCase();
    let m = /^#([0-9a-f]+)$/.exec(s);
    if (m) {
      let h = m[1];
      if (h.length === 3 || h.length === 4) h = [...h].map((c) => c + c).join('');
      if (h.length !== 6 && h.length !== 8) return null;
      const n = (k) => parseInt(h.slice(k, k + 2), 16);
      return { r: n(0), g: n(2), b: n(4), a: h.length === 8 ? n(6) / 255 : 1 };
    }
    m = /^rgba?\(\s*([\d.]+)\s*[,\s]\s*([\d.]+)\s*[,\s]\s*([\d.]+)\s*(?:[,/]\s*([\d.]+)(%?)\s*)?\)$/.exec(s);
    if (!m) return null;
    const ch = (v) => Math.max(0, Math.min(255, Math.round(parseFloat(v))));
    const a = m[4] === undefined ? 1 : parseFloat(m[4]) / (m[5] ? 100 : 1);
    return { r: ch(m[1]), g: ch(m[2]), b: ch(m[3]), a: Number.isFinite(a) ? Math.max(0, Math.min(1, a)) : 1 };
  }
  /* `top` laid over the opaque `under` at `share` of its own opacity, as #rrggbb. */
  function blend(top, under, share = 1) {
    const a = top.a * share;
    const ch = (k) => Math.round(top[k] * a + under[k] * (1 - a)).toString(16).padStart(2, '0');
    return `#${ch('r')}${ch('g')}${ch('b')}`;
  }

  /*
   * Mermaid's theme for a block, from CSS colours: `ground` the block's fill, laid over `page` (the page's background)
   * when it lets that through; `text` its text; `series` the theme's chart colours; `font` and `size` the reply's
   * font; `dark` and `contrast` the kind of theme. Lines are the text at 60% over the fill and shapes are filled with
   * it at 9% (4% for the second level), the charts' slices at 30%; a high contrast theme draws full lines and no fill.
   * Shapes cast no shadow: mermaid's is a light grey that glows on a dark theme.
   * Returns { key, dark, vars }: `vars` are mermaid's theme variables, `key` names this look for the kept pictures.
   */
  function lookOf({ ground, page, text, series = [], font = '', size = 13, dark = true, contrast = false } = {}) {
    const base = dark ? { r: 30, g: 30, b: 30, a: 1 } : { r: 255, g: 255, b: 255, a: 1 };
    const under = parseColor(blend(parseColor(page) || base, base));
    const bg = parseColor(blend(parseColor(ground) || under, under));
    const fg = parseColor(text) || (dark ? { r: 204, g: 204, b: 204, a: 1 } : { r: 51, g: 51, b: 51, a: 1 });
    const ink = blend(fg, bg);
    const paper = blend(bg, bg);
    const line = blend(fg, bg, contrast ? 1 : 0.6);
    const fill = contrast ? paper : blend(fg, bg, 0.09);
    const soft = contrast ? paper : blend(fg, bg, 0.04);
    const vars = {
      darkMode: !!dark, background: paper, fontFamily: String(font || 'sans-serif'), fontSize: `${Number(size) > 0 ? Number(size) : 13}px`,
      primaryColor: fill, primaryTextColor: ink, primaryBorderColor: line,
      secondaryColor: soft, secondaryTextColor: ink, secondaryBorderColor: line,
      tertiaryColor: soft, tertiaryTextColor: ink, tertiaryBorderColor: line,
      lineColor: line, textColor: ink, titleColor: ink, nodeTextColor: ink,
      mainBkg: fill, nodeBorder: line, clusterBkg: soft, clusterBorder: line, edgeLabelBackground: paper,
      noteBkgColor: soft, noteTextColor: ink, noteBorderColor: line,
      actorBkg: fill, actorBorder: line, actorTextColor: ink, actorLineColor: line, signalColor: ink, signalTextColor: ink,
      labelBoxBkgColor: fill, labelBoxBorderColor: line, labelTextColor: ink, loopTextColor: ink,
      activationBkgColor: soft, activationBorderColor: line, sequenceNumberColor: paper,
      pieTitleTextColor: ink, pieSectionTextColor: ink, pieLegendTextColor: ink, pieStrokeColor: paper, pieOuterStrokeColor: line,
      dropShadow: 'none',
    };
    series.map(parseColor).filter(Boolean).forEach((c, i) => {
      vars[`pie${i + 1}`] = blend(c, bg, 0.3);
      vars[`cScale${i}`] = blend(c, bg, 0.3);
      vars[`git${i}`] = blend(c, bg);
    });
    return { key: JSON.stringify(vars), dark: !!dark, vars };
  }

  /* The size an SVG is drawn at: its viewBox's, else its width and height when they are plain pixel numbers; rounded
     up; null without either. */
  function naturalSize(viewBox, width, height) {
    const v = String(viewBox || '').trim().split(/[\s,]+/).map(Number);
    let w = v.length === 4 ? v[2] : NaN;
    let h = v.length === 4 ? v[3] : NaN;
    if (!(w > 0 && h > 0)) {
      const px = (s) => (/^\s*\d+(?:\.\d+)?(?:px)?\s*$/.test(String(s || '')) ? parseFloat(s) : NaN);
      w = px(width);
      h = px(height);
    }
    if (!(w > 0 && h > 0) || !Number.isFinite(w) || !Number.isFinite(h)) return null;
    return { width: Math.ceil(w), height: Math.ceil(h) };
  }
  /* The width a picture `width` wide is drawn at in a block with `room` pixels for it: its own when it fits, else the
     room's, but not below SHRINK of its own (the block then scrolls sideways). */
  function shownWidth(width, room) {
    if (!(room > 0) || width <= room) return width;
    return Math.max(Math.round(width * SHRINK), Math.floor(room));
  }
  const fits = (width, room) => !(room > 0) || width * SHRINK <= room;
  /*
   * Which picture a block shows. `first` is the diagram as written ({ width, height }), `turned` the one drawn top to
   * bottom: a picture, UNDRAWABLE, null when none was drawn, or undefined when the code cannot be turned. In a block
   * narrower than NARROW, in a window at least TALL_WINDOW high, where `first` does not fit: `turned` when it fits;
   * and when it is not drawn yet, `draw` asks for it if the first one's height would fit as its width and it is at
   * most TURN_MAX wide. Returns { show: 'first' | 'turned', draw }.
   */
  function choose(first, turned, room, windowHeight) {
    const cramped = room > 0 && room < NARROW && windowHeight >= TALL_WINDOW && !fits(first.width, room);
    if (!cramped || turned === undefined || turned === UNDRAWABLE) return { show: 'first', draw: false };
    if (turned && typeof turned === 'object') return { show: fits(turned.width, room) ? 'turned' : 'first', draw: false };
    return { show: 'first', draw: fits(first.height, room) && first.width <= TURN_MAX };
  }
  /* The width mermaid lays a diagram out in for a block with `room` pixels. */
  const layoutWidth = (room) => (room > 0 ? Math.max(LAYOUT_MIN, Math.min(Math.floor(room), LAYOUT_MAX)) : LAYOUT_MAX);
  /* What a picture is kept under: the look, the layout width when the chart fills it (by steps), and the code. */
  function keyOf(code, look, room) {
    const width = FILLS_WIDTH.has(kindOf(code)) ? Math.round(layoutWidth(room) / WIDTH_STEP) * WIDTH_STEP : '';
    return `${look.key}\u0000${width}\u0000${code}`;
  }
  /* An SVG as a data: address an image takes: the characters a URL would drop or read otherwise are escaped. */
  const dataUrl = (svg) => `data:image/svg+xml;charset=utf-8,${String(svg).replace(/[%#<>"\r\n\t]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0')}`)}`;

  /* ---------- the page ---------- */

  const doc = typeof document !== 'undefined' ? document : null;
  const own = doc && doc.currentScript;
  const LIBRARY = own && own.dataset ? String(own.dataset.library || '') : '';

  /* Pictures (and UNDRAWABLE) by keyOf(), oldest first; drawings under way by the same key. */
  const kept = new Map();
  let keptChars = 0;
  const pending = new Map();
  /* The code of the blocks the user turned to their source, so that a block drawn again stays so. */
  const sourceShown = new Set();
  let queue = Promise.resolve();
  let library = null;
  let failedAt = -Infinity;
  let initialized = '';
  let seq = 0;

  function keep(key, value) {
    const size = (v) => key.length + (v && typeof v === 'object' ? v.svg.length : 0);
    if (kept.has(key)) { keptChars -= size(kept.get(key)); kept.delete(key); }
    kept.set(key, value);
    keptChars += size(value);
    for (const [k, v] of kept) {
      if (keptChars <= KEEP_CHARS || kept.size <= 1) break;
      kept.delete(k);
      keptChars -= size(v);
    }
  }

  const libraryDown = () => Date.now() - failedAt < RETRY_MS;
  /* Mermaid, loaded once by a script tag of the address the page names (the page's policy lets scripts in from the
     extension's files). A load that fails is not tried again for RETRY_MS. */
  function loadLibrary() {
    const ready = () => root.mermaid && typeof root.mermaid.render === 'function' && typeof root.mermaid.parse === 'function';
    if (ready()) return Promise.resolve(root.mermaid);
    if (library) return library;
    if (!LIBRARY || !doc || libraryDown()) return Promise.reject(new Error('mermaid is not there'));
    library = new Promise((resolve, reject) => {
      const tag = doc.createElement('script');
      let timer = 0;
      const fail = (why) => {
        clearTimeout(timer);
        tag.remove();
        library = null;
        failedAt = Date.now();
        reject(new Error(why));
      };
      timer = setTimeout(() => fail('mermaid took too long to load'), LOAD_MS);
      tag.onload = () => { clearTimeout(timer); if (ready()) resolve(root.mermaid); else fail('mermaid did not start'); };
      tag.onerror = () => fail('mermaid did not load');
      tag.src = LIBRARY;
      doc.head.appendChild(tag);
    });
    return library;
  }

  /* The hidden place mermaid lays a diagram out in, `width` pixels wide (mermaid-view.css #diagramStage). */
  function stage(width) {
    let s = doc.getElementById('diagramStage');
    if (!s) {
      s = doc.createElement('div');
      s.id = 'diagramStage';
      s.setAttribute('aria-hidden', 'true');
      doc.body.appendChild(s);
    }
    s.style.width = `${width}px`;
    return s;
  }

  /* Mermaid's SVG as a picture: { svg, url, width, height, name }, its size written on it and its max-width taken off,
     made well-formed XML for an image; null when it has no size or is too long. */
  function pictureOf(svg, type) {
    if (typeof svg !== 'string' || !svg || svg.length > MAX_SVG) return null;
    const t = doc.createElement('template');
    t.innerHTML = svg;
    const el = t.content.querySelector('svg');
    if (!el) return null;
    const size = naturalSize(el.getAttribute('viewBox'), el.getAttribute('width'), el.getAttribute('height'));
    if (!size) return null;
    el.setAttribute('width', String(size.width));
    el.setAttribute('height', String(size.height));
    el.style.removeProperty('max-width');
    const xml = new XMLSerializer().serializeToString(el);
    if (xml.length > MAX_SVG) return null;
    return { svg: xml, url: dataUrl(xml), width: size.width, height: size.height, name: nameOf(type) };
  }

  async function render(mermaid, code, look, room) {
    if (initialized !== look.key) {
      mermaid.initialize({ startOnLoad: false, securityLevel: 'strict', theme: 'base', darkMode: look.dark,
        themeVariables: look.vars, fontFamily: look.vars.fontFamily, suppressErrorRendering: true });
      initialized = look.key;
    }
    const parsed = await mermaid.parse(code, { suppressErrors: true });
    if (!parsed) return null;
    const place = stage(layoutWidth(room));
    let timer = 0;
    const late = new Promise((resolve) => { timer = setTimeout(() => resolve(null), DRAW_MS); });
    try {
      const drawn = await Promise.race([mermaid.render(`agent-tower-diagram-${++seq}`, code, place), late]);
      return drawn && typeof drawn.svg === 'string' ? pictureOf(drawn.svg, parsed.diagramType) : null;
    } finally {
      clearTimeout(timer);
      place.replaceChildren();
    }
  }

  /* The picture of `code` in `look`, kept or drawn: a picture or UNDRAWABLE at once when it is kept, else a promise
     of a picture, UNDRAWABLE or UNLOADED. Drawings run one at a time. */
  function picture(code, look, room) {
    const key = keyOf(code, look, room);
    if (kept.has(key)) return kept.get(key);
    if (pending.has(key)) return pending.get(key);
    const job = queue
      .then(() => loadLibrary().then((m) => render(m, code, look, room).then((p) => p || UNDRAWABLE, () => UNDRAWABLE), () => UNLOADED))
      .then((result) => {
        pending.delete(key);
        if (result !== UNLOADED) keep(key, result);
        return result;
      });
    queue = job.catch(() => {});
    pending.set(key, job);
    return job;
  }

  /* The look of `box`'s diagram: its code block's fill and text colour, the reply's font, the theme's chart colours. */
  let lastLook = { raw: '', look: null };
  function lookFor(box, pre) {
    const css = (el) => root.getComputedStyle(el);
    const block = css(pre);
    const where = css(box);
    const vars = css(doc.documentElement);
    const v = (name) => vars.getPropertyValue(name).trim();
    const cls = doc.body.classList;
    const contrast = cls.contains('vscode-high-contrast') || cls.contains('vscode-high-contrast-light');
    const dark = !cls.contains('vscode-light') && !cls.contains('vscode-high-contrast-light');
    const series = ['blue', 'green', 'yellow', 'orange', 'red', 'purple'].map((c) => v(`--vscode-charts-${c}`));
    const input = { ground: block.backgroundColor, page: css(doc.body).backgroundColor, text: block.color, series,
      font: where.fontFamily, size: parseFloat(where.fontSize) || 13, dark, contrast };
    const raw = JSON.stringify(input);
    if (raw !== lastLook.raw) lastLook = { raw, look: lookOf(input) };
    return lastLook.look;
  }

  /* The pixels a block has for its picture. */
  function roomOf(box) {
    const area = box._diagram && box._diagram.area;
    const el = area && area.clientWidth ? area : box;
    if (!el.clientWidth) return 0;
    const css = root.getComputedStyle(el);
    return el.clientWidth - (parseFloat(css.paddingLeft) || 0) - (parseFloat(css.paddingRight) || 0);
  }

  function button(cls, words, child) {
    const b = doc.createElement('button');
    b.type = 'button';
    b.className = cls;
    b.title = words;
    b.setAttribute('aria-label', words);
    if (child) b.append(child);
    return b;
  }

  /* Draws `box` again: what it shows now, from the kept pictures, or what it waits for. */
  function paint(box) {
    const d = box._diagram;
    if (!d || !box.isConnected) return;
    if (tooLong(d.code) || (libraryDown() && !d.shown)) { show(box, 'failed'); return; }
    const room = roomOf(box);
    const look = lookFor(box, d.pre);
    const first = picture(d.code, look, room);
    const again = (p) => p.then(() => { if (box._diagram === d) paint(box); });
    if (first && typeof first.then === 'function') { show(box, d.shown ? 'picture' : 'waiting', d.shown); again(first); return; }
    if (first === UNDRAWABLE || first === UNLOADED || !first) { show(box, 'failed'); return; }
    if (d.turned === undefined) d.turned = turnedCode(d.code);
    let turned;
    if (d.turned) {
      const key = keyOf(d.turned, look, room);
      turned = kept.has(key) ? kept.get(key) : null;
    }
    const pick = choose(first, turned, room, root.innerHeight || 0);
    if (pick.draw) {
      const t = picture(d.turned, look, room);
      if (t && typeof t.then === 'function') again(t);
    }
    show(box, 'picture', pick.show === 'turned' ? turned : first, pick.show === 'turned');
  }

  /* Puts `box` in `kind` ('waiting', 'picture' or 'failed'), with picture `pic` and, when `turned`, the note saying it
     was drawn top to bottom. Shown with its source when the user turned it so; nothing is changed when nothing
     differs. */
  function show(box, kind, pic, turned) {
    const d = box._diagram;
    const room = roomOf(box);
    const width = pic && typeof pic === 'object' ? shownWidth(pic.width, room) : 0;
    const sig = `${kind}|${pic && pic.url ? pic.url.length : ''}|${pic && pic.url ? pic.url.slice(-64) : ''}|${width}|${turned ? 1 : 0}|${sourceShown.has(d.code) ? 1 : 0}`;
    if (d.sig === sig) return;
    d.sig = sig;
    const failed = kind === 'failed';
    if (pic && typeof pic === 'object') d.shown = pic;
    else if (failed) d.shown = null;
    const source = failed || sourceShown.has(d.code);
    box.dataset.diagram = source ? 'source' : kind;
    d.tools.hidden = failed;
    d.toggle.textContent = source ? WORDS.showDiagram : WORDS.showSource;
    d.toggle.title = d.toggle.textContent;
    d.toggle.setAttribute('aria-label', d.toggle.textContent);
    d.open.setAttribute('aria-disabled', kind === 'picture' && d.shown ? 'false' : 'true');
    if (kind === 'waiting') {
      d.area.replaceChildren(Object.assign(doc.createElement('div'), { className: 'diagram-waiting', textContent: WORDS.waiting }));
    } else if (kind === 'picture' && pic) {
      const img = doc.createElement('img');
      img.className = 'diagram-img';
      img.alt = pic.name;
      img.width = width;
      img.height = Math.max(1, Math.round(pic.height * (width / pic.width)));
      img.addEventListener('error', () => { if (box._diagram === d) { d.sig = ''; show(box, 'failed'); } }, { once: true });
      if (d.grew) img.addEventListener('load', () => { if (box._diagram === d) d.grew(); }, { once: true });
      img.src = pic.url;
      d.area.replaceChildren(img);
    } else d.area.replaceChildren();
    d.note.textContent = failed ? WORDS.undrawable : kind === 'picture' && turned ? WORDS.turned : '';
    d.note.hidden = !d.note.textContent;
    if (d.grew) d.grew();
  }

  /* Every diagram on the page drawn again; one whose colours, width and picture are as they were is left as it is. */
  function repaintAll() {
    for (const box of doc.querySelectorAll('.code[data-diagram]')) if (box._diagram) paint(box);
  }
  /* A change of the log's width draws the diagrams again at the new width. One observer for the page, on the log (the
     blocks are as wide as it is), so that the blocks a reply drawn again throws away are not held. */
  let sizeWatched = false;
  function watchSize() {
    if (sizeWatched || typeof root.ResizeObserver !== 'function') return;
    const log = doc.getElementById('log') || doc.body;
    if (!log) return;
    sizeWatched = true;
    let width = -1;
    let frame = 0;
    new root.ResizeObserver((entries) => {
      const w = Math.round(entries[entries.length - 1].contentRect.width);
      if (w === width) return;
      width = w;
      if (!frame) frame = root.requestAnimationFrame(() => { frame = 0; repaintAll(); });
    }).observe(log);
  }

  /* A theme change (VS Code sets the theme's classes on the body and its colours on the root element) draws every
     diagram on the page again in the new colours; until a new picture is ready the old one stays. */
  let themeWatched = false;
  function watchTheme() {
    if (themeWatched || typeof root.MutationObserver !== 'function') return;
    themeWatched = true;
    let frame = 0;
    const seen = new root.MutationObserver(() => { if (!frame) frame = root.requestAnimationFrame(() => { frame = 0; repaintAll(); }); });
    seen.observe(doc.documentElement, { attributes: true, attributeFilter: ['style', 'class'] });
    seen.observe(doc.body, { attributes: true, attributeFilter: ['class'] });
  }

  /* Draws the Mermaid block `box` (chat.js's div.code) as its diagram; false when the page has no mermaid to draw with
     or the block is not one chat.js drew. */
  function decorate(box, { icon, post, grew } = {}) {
    if (!doc || !LIBRARY || !box || box._diagram) return false;
    const pre = [...box.children].find((c) => c.tagName === 'PRE');
    if (!pre) return false;
    const code = pre.textContent.replace(/\n$/, '');
    const tools = doc.createElement('div');
    tools.className = 'diagram-tools';
    const toggle = button('diagram-toggle', WORDS.showSource);
    toggle.textContent = WORDS.showSource;
    const open = button('diagram-open', WORDS.open, typeof icon === 'function' ? icon('screen-full') : null);
    tools.append(toggle, open);
    const area = doc.createElement('div');
    area.className = 'diagram-picture';
    const note = doc.createElement('div');
    note.className = 'diagram-note';
    note.hidden = true;
    pre.before(area);
    box.append(tools, note);
    const d = { code, pre, tools, toggle, open, area, note, sig: '', shown: null, turned: undefined, grew: typeof grew === 'function' ? grew : null };
    box._diagram = d;
    toggle.addEventListener('click', () => {
      if (sourceShown.has(code)) sourceShown.delete(code); else sourceShown.add(code);
      d.sig = '';
      paint(box);
    });
    open.addEventListener('click', () => {
      const pic = d.shown;
      if (!pic || open.getAttribute('aria-disabled') === 'true' || typeof post !== 'function') return;
      post({ type: 'openDiagram', svg: pic.svg, name: pic.name, width: pic.width, height: pic.height });
    });
    paint(box);
    watchSize();
    watchTheme();
    return true;
  }

  /*
   * The SVG mermaid draws for `code`, as text, to be put in the page itself rather than shown as an image, so that the
   * page can make its parts clickable (media/agent-map-view.js): mermaid's own SVG at its natural size, its max-width
   * taken off, in the theme of the page's own colours (its background, text and font). Resolves to null when mermaid
   * did not load or cannot draw it, or the code is too long; drawings run one at a time with the replies' diagrams.
   */
  function drawSvg(code) {
    if (!doc || tooLong(code)) return Promise.resolve(null);
    const css = (el) => root.getComputedStyle(el);
    const body = css(doc.body);
    const cls = doc.body.classList;
    /* The body's background where it paints one, else the theme's; a theme is dark by that colour when it is known. */
    const painted = (c) => { const p = parseColor(c); return p && p.a > 0 ? c : ''; };
    const vars = css(doc.documentElement);
    const ground = painted(body.backgroundColor) || painted(vars.getPropertyValue('--vscode-sideBar-background').trim())
      || painted(vars.getPropertyValue('--vscode-editor-background').trim());
    const g = parseColor(ground);
    const dark = g ? 0.299 * g.r + 0.587 * g.g + 0.114 * g.b <= 140 : !cls.contains('vscode-light') && !cls.contains('vscode-high-contrast-light');
    const look = lookOf({ ground, page: ground, text: body.color, font: body.fontFamily, size: parseFloat(body.fontSize) || 13, dark,
      contrast: cls.contains('vscode-high-contrast') || cls.contains('vscode-high-contrast-light') });
    const job = queue.then(() => loadLibrary().then(async (mermaid) => {
      if (initialized !== look.key) {
        mermaid.initialize({ startOnLoad: false, securityLevel: 'strict', theme: 'base', darkMode: look.dark,
          themeVariables: look.vars, fontFamily: look.vars.fontFamily, suppressErrorRendering: true });
        initialized = look.key;
      }
      const parsed = await mermaid.parse(code, { suppressErrors: true });
      if (!parsed) return null;
      const place = stage(LAYOUT_MAX);
      let timer = 0;
      const late = new Promise((resolve) => { timer = setTimeout(() => resolve(null), DRAW_MS); });
      try {
        const drawn = await Promise.race([mermaid.render(`agent-tower-map-${++seq}`, code, place), late]);
        if (!drawn || typeof drawn.svg !== 'string' || drawn.svg.length > MAX_SVG) return null;
        const t = doc.createElement('template');
        t.innerHTML = drawn.svg;
        const el = t.content.querySelector('svg');
        if (!el) return null;
        const size = naturalSize(el.getAttribute('viewBox'), el.getAttribute('width'), el.getAttribute('height'));
        if (size) { el.setAttribute('width', String(size.width)); el.setAttribute('height', String(size.height)); }
        el.style.removeProperty('max-width');
        return el.outerHTML;
      } finally {
        clearTimeout(timer);
        place.replaceChildren();
      }
    }, () => null)).catch(() => null);
    queue = job.catch(() => {});
    return job;
  }

  return {
    drawSvg,
    decorate, tooLong, headerOf, kindOf, turnedCode, nameOf, parseColor, blend, lookOf, naturalSize, shownWidth, fits,
    choose, layoutWidth, keyOf, dataUrl, WORDS, NAMES, MAX_CHARS, MAX_LINES, SHRINK, NARROW, TALL_WINDOW, TURN_MAX,
    UNDRAWABLE, LIBRARY,
  };
}));
