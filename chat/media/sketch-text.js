// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Sketch editor's words: how a text's lines are laid out in its box, where a new box goes, how much of what is
 * typed fits on the canvas, and the field the words are typed in over the canvas, as Codex's Sketch has them. The editor
 * loads this file with its others the first time Sketch opens (chat/src/ui/page-files.js SKETCH).
 *
 * A text is laid out at 24 pixels and made as large as its size from there, its box's width made as much smaller, so
 * that its lines break at the same places at every size; the field it is typed in is drawn the same way, so the words
 * it shows break where the drawing's do. The lines break where a hidden copy of the words breaks on the page, white
 * space kept and a word too long for a line broken inside, read letter by letter (grapheme by grapheme) with a Range;
 * without a page, at the widths the canvas measures, or rough ones. A box is 8 pixels larger than its words on every
 * side, each line 1.25 times the size high; it is as wide as it was made and as high as its lines.
 *
 * What is typed into a box is taken as far as it fits on the canvas below the box's top; the rest of it is left out,
 * and an edit that fits nothing more of it is undone in the field. A shorter text always fits. While an input method
 * composes, what it shows is taken whole, and once it is done the whole is made to fit again.
 *
 * In the field Enter starts a new line, Ctrl+Enter (Cmd+Enter on a Mac) puts the words on the canvas, and so does the
 * field losing the focus, but to a control marked data-sketch-keep-text (the width slider, the colours), which the
 * focus comes back from once a pointer has used it. Its Undo is its own (media/sketch-ui.js leaves it the keys); Esc
 * is the editor's (sketch-ui.js dismiss), which puts the words on the canvas too. Cut, copy and paste are the field's
 * own, as VS Code gives them to the page.
 *
 *   layouter({ page, family })            the measurer of a page's words in font `family`, the page's own
 *   lines(text, width, size, L)           a text's lines in a box `width` wide
 *   newBox(point, surface, size, scale)   the box a click at `point` makes
 *   place(draft, L)                       a text's box made wide enough, as high as its lines, inside the canvas
 *   fit({ candidate, current, … }, L)     as much of `candidate` as fits
 *   overlay({ page, host, … })            the field over the canvas
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ChatSketchText = api;
}(typeof self !== 'undefined' ? self : this, () => {
  const SIZE = Object.freeze({ min: 8, max: 128, size: 24 });
  /* The room round a text's words in its box, a line's height to its size, the size lines are laid out at, and the width
     of a new box, as Codex's Sketch has them. */
  const PADDING = 8;
  const LINE = 1.25;
  const BASE = 24;
  const FIRST_WIDTH = 240;

  const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);
  const finite = (v, d) => (Number.isFinite(v) ? v : d);
  const sizeOf = (size) => (Number.isFinite(size) && size > 0 ? size : SIZE.size);
  const lineHeight = (size) => LINE * sizeOf(size);
  const normal = (t) => String(t == null ? '' : t).replace(/\r\n?/g, '\n');
  let segmenter = null;
  /* What a reader takes as one letter each: an accented letter, an emoji with its modifiers. */
  function graphemes(text) {
    if (typeof Intl === 'object' && Intl && typeof Intl.Segmenter === 'function') {
      segmenter = segmenter || new Intl.Segmenter(undefined, { granularity: 'grapheme' });
      return Array.from(segmenter.segment(text), (s) => s.segment);
    }
    return Array.from(text);
  }
  const unseen = (g) => /^[\p{Cc}\p{Cf}\p{Default_Ignorable_Code_Point}]+$/u.test(g);
  /* The width of the words between a box's edges, `width` the box's, at least an eighth of its padding. */
  const inner = (width) => Math.max(finite(width, PADDING / 8) - 2 * PADDING, PADDING / 8);
  /* A box's height for `n` lines of `size`. */
  const boxHeight = (n, size) => Math.max(n, 1) * lineHeight(size) + 2 * PADDING;
  /* The width a line is laid out in at BASE for words `width` wide at `size`. */
  const atBase = (width, size) => Math.round((width / (sizeOf(size) / BASE)) * 1e6) / 1e6;

  /* A rough width of `text` at `size` where nothing on a page can measure it, by the kind of each letter. */
  function roughWidth(text, size) {
    let w = 0;
    for (const g of graphemes(text)) {
      if (unseen(g)) continue;
      if (/^\s+$/u.test(g)) w += 0.32 * size;
      else if (/^[ilI.,'!|]$/u.test(g)) w += 0.28 * size;
      else if (/^[MW@#%&]$/u.test(g)) w += 0.82 * size;
      else if (/[^\u0020-\u007e]/u.test(g)) w += size;
      else w += 0.56 * size;
    }
    return w;
  }
  /*
   * A paragraph broken into lines no wider than `width` as `measure` (a string's width) gives them: after the last
   * white space or hyphen that fits, or inside a word that does not fit a line on its own; the white space a line ends
   * with is left off it and the next starts after it.
   */
  function wrapParagraph(text, width, measure) {
    const gs = graphemes(text);
    if (!gs.length) return [''];
    const out = [];
    let at = 0;
    while (at < gs.length) {
      let end = at, soft = -1;
      for (let i = at + 1; i <= gs.length && !(measure(gs.slice(at, i).join('')) > width); i++) {
        end = i;
        const g = gs[i - 1];
        if (/\s/u.test(g) || g === '-') soft = i;
      }
      if (end === at) end = at + 1;
      const cut = end < gs.length && soft > at ? soft : end;
      out.push(gs.slice(at, cut).join('').trimEnd());
      at = cut;
      while (at < gs.length && /\s/u.test(gs[at])) at += 1;
    }
    return out;
  }

  /*
   * The measurer of words on page `page` in font `family`: where the page can lay them out, a hidden copy of them in a
   * box of the width (as Codex's Sketch does), else the canvas's widths, else rough ones. Lines are kept for the last
   * 128 texts and widths asked for.
   */
  function layouter({ page = typeof document !== 'undefined' ? document : null, family = 'sans-serif' } = {}) {
    const kept = new Map();
    const keep = (k, v) => { kept.set(k, v); if (kept.size > 128) kept.delete(kept.keys().next().value); return v; };
    let ctx = null;
    let tried = false;
    let copy = null;
    const font = (size) => `${sizeOf(size)}px ${family}`;
    function canvasWidth() {
      if (!tried) {
        tried = true;
        try { ctx = page && typeof page.createElement === 'function' ? page.createElement('canvas').getContext('2d') : null; } catch (_) { ctx = null; }
        if (ctx) ctx.font = font(BASE);
      }
      return ctx ? (t) => ctx.measureText(t).width : null;
    }
    /* `text`'s width at BASE. */
    const measure = (text) => { const m = canvasWidth(); return m ? m(text) : roughWidth(text, BASE); };
    /* The hidden copy, made once, in the page's body. */
    function copyOf() {
      if (copy && copy.isConnected) return copy;
      if (!page || !page.body || typeof page.createRange !== 'function') return null;
      copy = page.createElement('div');
      copy.setAttribute('aria-hidden', 'true');
      copy.dataset.sketchTextMeasure = '';
      Object.assign(copy.style, { position: 'fixed', left: '-100000px', top: '0', visibility: 'hidden', pointerEvents: 'none', margin: '0', padding: '0',
        border: '0', boxSizing: 'content-box', whiteSpace: 'pre-wrap', overflowWrap: 'break-word', wordBreak: 'normal', textAlign: 'left',
        direction: 'ltr', letterSpacing: '0px', wordSpacing: '0px', fontKerning: 'normal', fontFeatureSettings: 'normal', fontSynthesis: 'none',
        fontVariantLigatures: 'normal', fontFamily: family, fontSize: `${BASE}px`, lineHeight: `${lineHeight(BASE)}px` });
      page.body.append(copy);
      return copy;
    }
    /* A paragraph's lines in the hidden copy, `width` wide: a new line where a letter's top moves down; null where the
       copy cannot be read. */
    function onPage(text, width) {
      const el = copyOf();
      if (!el) return null;
      if (!text.length) return [''];
      el.style.width = `${width}px`;
      el.textContent = text;
      const node = el.firstChild;
      if (!node || node.nodeType !== 3) return null;
      const out = [];
      let start = 0, at = 0, top = null;
      const range = page.createRange();
      try {
        for (const g of graphemes(text)) {
          const end = at + g.length;
          range.setStart(node, at);
          range.setEnd(node, end);
          const r = range.getClientRects().item(0);
          if (!r || !(r.height > 0)) {
            if (/\s/u.test(g) && top != null) { at = end; continue; }
            return null;
          }
          if (top != null && Math.abs(r.top - top) > 0.5) {
            out.push(text.slice(start, at).trimEnd());
            if (/\s/u.test(g)) { start = end; top = null; at = end; continue; }
            start = at;
          }
          top = r.top;
          at = end;
        }
      } catch (_) { return null; } finally { if (typeof range.detach === 'function') range.detach(); }
      out.push(text.slice(start).trimEnd());
      return out;
    }
    /* The lines of `text` in a box `boxWidth` wide at `size`. */
    function linesOf(text, boxWidth, size) {
      const w = atBase(inner(boxWidth), size);
      const t = normal(text);
      const k = `${w}\u0000${t}`;
      if (kept.has(k)) return kept.get(k);
      const out = [];
      for (const para of t.split('\n')) {
        const got = onPage(para, w);
        out.push(...(got || wrapParagraph(para, w, measure)));
      }
      return keep(k, Object.freeze(out.length ? out : ['']));
    }
    /* The narrowest a box of `text` at `size` can be: its widest letter and its padding. */
    function narrowest(text, size) {
      let most = 0;
      for (const g of new Set(graphemes(normal(text)))) {
        if (unseen(g) || g === '\n') continue;
        const w = measure(g);
        if (Number.isFinite(w)) most = Math.max(most, w);
      }
      if (!most) most = BASE;
      return Math.ceil(most * 64) / 64 * (sizeOf(size) / BASE) + 2 * PADDING;
    }
    /* The ascent and descent of the font at BASE, for where a line's words sit in it. */
    function metrics() {
      const m = canvasWidth() ? ctx.measureText('Mg') : null;
      const ascent = m && Number.isFinite(m.fontBoundingBoxAscent) ? m.fontBoundingBoxAscent : m && Number.isFinite(m.actualBoundingBoxAscent) ? m.actualBoundingBoxAscent : 0.8 * BASE;
      const descent = m && Number.isFinite(m.fontBoundingBoxDescent) ? m.fontBoundingBoxDescent : m && Number.isFinite(m.actualBoundingBoxDescent) ? m.actualBoundingBoxDescent : 0.2 * BASE;
      return { ascent, descent };
    }
    function dispose() { if (copy) copy.remove(); copy = null; kept.clear(); ctx = null; tried = false; }
    return { family, font, measure, lines: linesOf, narrowest, metrics, dispose };
  }
  /* The measurer used where none is given: rough widths, no page. */
  const rough = () => layouter({ page: null });

  const lines = (text, width, size, L = rough()) => L.lines(text, width, size);

  /*
   * The box a click at `point` makes on `surface` (the canvas, its units) for words of `size`, as Codex's Sketch places
   * it: 240 wide or as much as there is to the canvas's right edge, starting just left of the click (moved left where
   * there is not room for one letter), its first line's middle at the click, held inside the canvas. `scale` is how many
   * screen pixels a unit is.
   */
  function newBox(point, surface, size, scale = 1) {
    const s = sizeOf(size), k = Number.isFinite(scale) && scale > 0 ? scale : 1;
    const least = s + 2 * PADDING;
    const W = Math.max(finite(surface && surface.width, 0), least), H = Math.max(finite(surface && surface.height, 0), 0);
    const left = Math.max(clamp(finite(point.x, 0), 0, W) - PADDING - 1 / k, 0);
    const room = W - left;
    const width = Math.min(Math.max(FIRST_WIDTH, least), Math.max(room, least));
    const height = lineHeight(s) + 2 * PADDING;
    return { x: room >= least ? left : Math.max(W - width, 0), y: clamp(finite(point.y, 0) - PADDING - lineHeight(s) / 2, 0, Math.max(H - height, 0)), width, height };
  }
  /* How high a box can be on the canvas from its top. */
  const below = (draft) => Math.max((draft.surface ? draft.surface.y + draft.surface.height : Infinity) - draft.bounds.y, 1);
  /*
   * A text's box (`draft`: { text, bounds, style: { size }, surface }) made wide enough for its widest letter, no wider
   * than the canvas and moved left to stay on it, and as high as its lines, no higher than the canvas below its top.
   */
  function place(draft, L = rough()) {
    const size = sizeOf(draft.style.size);
    const s = draft.surface;
    let width = Math.max(draft.bounds.width, L.narrowest(draft.text, size));
    let x = draft.bounds.x;
    if (s) {
      width = Math.min(width, Math.max(s.width, 2 * PADDING));
      x = clamp(x, s.x, s.x + s.width - width);
    }
    const n = L.lines(draft.text, width, size).length;
    return { x, y: draft.bounds.y, width, height: Math.min(boxHeight(n, size), below(draft)) };
  }
  /* Whether `text` fits `draft`'s box on the canvas: its lines no higher than the room below the box's top, or no more
     lines than `current` has where it is shorter. */
  function fits(text, current, draft, L) {
    if (text === current) return true;
    const size = sizeOf(draft.style.size);
    const width = Math.max(draft.bounds.width, L.narrowest(text, size));
    const n = L.lines(text, width, size).length;
    if (boxHeight(n, size) <= below(draft)) return true;
    if (text.length >= current.length) return false;
    return n <= L.lines(current, width, size).length;
  }
  /* As much of `candidate` as fits, `current` the text before it: all of it, or `current` with as much of what was added
     after it as fits, or `current` where the change was not an addition at its end. */
  function fit({ candidate, current, draft }, L = rough()) {
    const c = normal(candidate), was = normal(current);
    if (fits(c, was, draft, L)) return c;
    if (!c.startsWith(was)) return was;
    const added = graphemes(c.slice(was.length));
    let lo = 0, hi = added.length;
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) / 2);
      if (fits(was + added.slice(0, mid).join(''), was, draft, L)) lo = mid; else hi = mid - 1;
    }
    return was + added.slice(0, lo).join('');
  }

  /*
   * The field over the canvas that words are typed in: in `host` (the canvas's element, its units `scale` screen
   * pixels), at a draft's box, its words at BASE made as large as the draft's size. `onText(value, { whole })` takes what
   * is typed and gives what it kept (whole: while an input method composes, everything); `onDone({ focusCanvas })` puts
   * the words on the canvas. Returns { field, update(draft, scale), focus(), destroy() }.
   */
  function overlay({ page = document, win = typeof window !== 'undefined' ? window : null, host, family = 'sans-serif', label = 'Sketch canvas',
    onText = (v) => v, onDone = () => {}, keepFocus = '[data-sketch-keep-text]' }) {
    const box = page.createElement('div');
    box.className = 'sketch-text-edit';
    const field = page.createElement('textarea');
    field.className = 'sketch-text-field';
    field.setAttribute('aria-label', label);
    field.setAttribute('aria-multiline', 'true');
    field.setAttribute('autocapitalize', 'sentences');
    field.setAttribute('autocorrect', 'on');
    field.spellcheck = false;
    field.wrap = 'soft';
    box.append(field);
    host.append(box);
    let composing = false;
    let kept = '';
    let before = null;
    let ended = false;
    const selection = () => { const n = field.value.length; return { start: finite(field.selectionStart, n), end: finite(field.selectionEnd, n) }; };
    /* The field put back to `text`, its caret at the end where the text grew past `was`, else where it was before. */
    function putBack(text, was) {
      field.value = text;
      const n = text.length;
      const at = text.startsWith(was) && n > was.length ? { start: n, end: n } : before || { start: n, end: n };
      const s = clamp(at.start, 0, n);
      try { field.setSelectionRange(s, clamp(at.end, s, n)); } catch (_) { /* the field is not in the page */ }
    }
    field.addEventListener('beforeinput', () => { before = selection(); });
    field.addEventListener('compositionstart', () => { composing = true; });
    field.addEventListener('compositionend', () => {
      composing = false;
      const was = kept;
      const got = onText(field.value, { whole: false });
      if (got !== field.value) putBack(got, was);
      kept = got;
      before = null;
    });
    field.addEventListener('input', () => {
      if (composing) { onText(field.value, { whole: true }); return; }
      const was = kept;
      const got = onText(field.value, { whole: false });
      if (got !== field.value) putBack(got, was);
      kept = got;
      before = null;
    });
    field.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== 'Escape') return;
      e.stopPropagation();
      if (composing || e.isComposing) return;
      if (e.key === 'Escape' || e.metaKey || e.ctrlKey) { e.preventDefault(); done(true); }
    });
    field.addEventListener('blur', (e) => {
      if (ended) return;
      const to = e.relatedTarget;
      if (to && typeof to.closest === 'function' && to.closest(keepFocus)) {
        /* A control the words stay open for: the focus comes back once a pointer has used it, not from the keyboard. */
        if (win && typeof win.requestAnimationFrame === 'function' && !(typeof to.matches === 'function' && to.matches('input[type="color"]'))) {
          win.requestAnimationFrame(() => {
            if (ended || page.activeElement !== to) return;
            if (typeof to.matches === 'function' && to.matches(':focus-visible')) return;
            field.focus({ preventScroll: true });
          });
        }
        return;
      }
      done(false);
    });
    function done(focusCanvas) { if (!ended) onDone({ focusCanvas }); }
    /* The field at `draft`'s box and in its style, `scale` screen pixels a unit. */
    function update(draft, scale = 1) {
      const size = sizeOf(draft.style.size), k = size / BASE, b = draft.bounds;
      Object.assign(box.style, { left: `${b.x * scale}px`, top: `${b.y * scale}px`, width: `${b.width}px`, height: `${b.height}px`, transform: `scale(${scale})` });
      Object.assign(field.style, { left: `${PADDING}px`, top: `${PADDING}px`, width: `${atBase(inner(b.width), size)}px`,
        height: `${Math.max(b.height - 2 * PADDING, 0) / k}px`, transform: `scale(${k})`, fontFamily: family, fontSize: `${BASE}px`,
        lineHeight: `${lineHeight(BASE)}px`, color: draft.style.color, caretColor: draft.style.color });
      if (!composing && field.value !== draft.text) { field.value = draft.text; kept = draft.text; }
    }
    function focus(all = false) {
      field.focus({ preventScroll: true });
      const n = field.value.length;
      try { field.setSelectionRange(all ? 0 : n, n); } catch (_) { /* the field is not in the page */ }
    }
    function destroy() { ended = true; box.remove(); }
    return { field, box, update, focus, destroy, isComposing: () => composing };
  }

  return { SIZE, PADDING, LINE, BASE, FIRST_WIDTH, lineHeight, graphemes, roughWidth, wrapParagraph, layouter, rough, lines, boxHeight, newBox, place, fits, fit, overlay };
}));
