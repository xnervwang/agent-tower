// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Every mark of a page that is drawn by its fill alone, and how it shows once the system's colours are forced, for the
 * window steps that emulate forced colours. A mark is an element, or its ::before or ::after, that holds no words of
 * its own, is no larger than 48px either way (a line may be as long as it likes, at most 3px thick), is laid out and in
 * sight, and is drawn by a fill: a background colour that shows on the page, a gradient, or a fill cut out by a mask; a
 * round or square button of a question (a radio or a checkbox) counts too. And every small SVG's shapes, by their
 * stroke and fill. With colours forced the browser paints a fill in the page's ground and drops a gradient, unless the
 * mark takes forced-color-adjust: none and a system colour of its own, as the Claude Code panel's marks do. An element
 * that holds other elements is not a mark (an icon button's fill may go; its icon is a mark of its own).
 *
 *   mark()          in the page, colours not forced yet: tags each mark (data-fsw) and returns them,
 *                   [{ id, what, pseudo, ink, image, mask, edge, opacity }]
 *   read()          in the page, colours forced: the same marks as they are drawn now, and the system colours,
 *                   { marks: [...], system: { Canvas, CanvasText, ... } }
 *   untag()         in the page: takes the tags off
 *   offenders(before, after)
 *                   the marks that showed and no longer do ('gone': no fill, gradient or edge left; 'unfilled': its
 *                   edge left but the fill or the gradient inside it gone), that keep a colour of their own that reads
 *                   at less than 3 to 1 on the page's ground ('faint colour'; an SVG by the best of its colours), or that
 *                   are faded under half their strength while they were not ('faint'): [{ what, pseudo, why, before, after }]
 */

/* In the page. */
function mark() {
  const MAX = 48;
  const out = [];
  const alpha = (c) => { const m = /rgba?\(([^)]+)\)/.exec(c || ''); if (!m) return c === 'transparent' ? 0 : 1; const p = m[1].split(/[ ,/]+/).filter(Boolean); return p.length > 3 ? Number(p[3]) : 1; };
  const name = (e) => {
    const c = e.getAttribute('class');
    const cls = c ? c.trim().split(/\s+/).filter(Boolean).slice(0, 3).join('.') : '';
    return `${e.tagName.toLowerCase()}${e.id ? '#' + e.id : ''}${cls ? '.' + cls : ''}`;
  };
  /* The element, and the nearest one above it with an id or a class. */
  const what = (e) => {
    let up = e.parentElement;
    for (let i = 0; up && i < 4 && !up.id && !up.getAttribute('class'); i++) up = up.parentElement;
    return `${name(e)}${up && up !== document.body ? ' in ' + name(up) : ''}`;
  };
  const faded = (e) => { let o = 1; for (let n = e; n && n.nodeType === 1; n = n.parentElement) o *= Number(getComputedStyle(n).opacity); return Math.round(o * 100) / 100; };
  const seen = (e) => { const s = getComputedStyle(e); return e.getClientRects().length > 0 && s.visibility === 'visible' && s.display !== 'none'; };
  const ground = (() => { const p = document.createElement('i'); p.style.cssText = 'position:absolute;width:0;height:0;background-color:var(--page-bg, Canvas)'; document.body.append(p); const v = getComputedStyle(p).backgroundColor; p.remove(); return v; })();
  let n = 0;
  for (const e of document.body.querySelectorAll('*')) {
    if (e.closest('svg') && e.tagName.toLowerCase() !== 'svg') continue;
    if (!seen(e)) continue;
    const tag = e.tagName.toLowerCase();
    const box = e.getBoundingClientRect();
    if (box.bottom < 0 || box.top > innerHeight || box.right < 0 || box.left > innerWidth) continue;
    const parts = [];
    const own = [...e.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim());
    const choice = tag === 'input' && /^(radio|checkbox)$/.test(e.type);
    if (tag === 'svg') {
      if (box.width <= MAX && box.height <= MAX) {
        const shapes = [...e.querySelectorAll('path, circle, rect, line, polyline, polygon, ellipse')];
        const inks = shapes.map((s) => { const c = getComputedStyle(s); return { stroke: c.stroke, fill: c.fill, width: c.strokeWidth }; })
          .filter((c) => (c.stroke && c.stroke !== 'none' && alpha(c.stroke) > 0.15) || (c.fill && c.fill !== 'none' && alpha(c.fill) > 0.15));
        if (inks.length) parts.push({ pseudo: '', svg: true, inks });
      }
    } else if (!/^(textarea|select|img|video|canvas|iframe|button|summary)$/.test(tag) && !(tag === 'input' && !choice)
      && (choice || (!own && !e.textContent.trim() && !e.children.length))) {
      if (box.width > 0 && box.height > 0 && ((box.width <= MAX && box.height <= MAX) || box.width <= 3 || box.height <= 3)) parts.push({ pseudo: '' });
    }
    for (const pseudo of ['::before', '::after']) {
      const c = getComputedStyle(e, pseudo);
      if (c.content === 'none' || c.content === 'normal' || c.display === 'none' || c.visibility !== 'visible') continue;
      if (!/^("")?$|^none$|^url\(/.test(c.content.replace(/\s*\/\s*""$/, '')) && c.content !== '""') continue;
      const w = parseFloat(c.width), h = parseFloat(c.height);
      if (!(w > 0) || !(h > 0)) continue;
      if (!((w <= MAX && h <= MAX) || w <= 3 || h <= 3)) continue;
      parts.push({ pseudo });
    }
    for (const p of parts) {
      const c = getComputedStyle(e, p.pseudo || null);
      const edgeW = ['Top', 'Right', 'Bottom', 'Left'].reduce((s, k) => s + (c[`border${k}Style`] !== 'none' ? parseFloat(c[`border${k}Width`]) || 0 : 0), 0);
      const r = {
        id: String(n), what: what(e), pseudo: p.pseudo, svg: !!p.svg, inks: p.inks || null,
        ink: c.backgroundColor, image: c.backgroundImage === 'none' ? false : /gradient\(/.test(c.backgroundImage) ? 'gradient' : 'url', mask: (c.maskImage || c.webkitMaskImage || 'none') !== 'none',
        edge: edgeW > 0 && alpha(c.borderTopColor) > 0.15 ? c.borderTopColor : '', opacity: faded(e) * Number(c.opacity),
      };
      const shows = r.svg || r.image || r.mask || (alpha(r.ink) > 0.15 && r.ink !== ground) || r.edge || choice;
      if (!shows || r.opacity < 0.05) continue;
      e.setAttribute('data-fsw', (e.getAttribute('data-fsw') ? e.getAttribute('data-fsw') + ' ' : '') + n + (p.pseudo || ''));
      r.key = n + (p.pseudo || '');
      out.push(r);
      n += 1;
    }
  }
  return out;
}

/* In the page, colours forced. */
function read() {
  const SYSTEM = ['Canvas', 'CanvasText', 'LinkText', 'VisitedText', 'ActiveText', 'ButtonFace', 'ButtonText', 'ButtonBorder', 'Field', 'FieldText',
    'Highlight', 'HighlightText', 'SelectedItem', 'SelectedItemText', 'Mark', 'MarkText', 'GrayText', 'AccentColor', 'AccentColorText'];
  const probe = document.createElement('i');
  probe.style.cssText = 'position:absolute;width:0;height:0;forced-color-adjust:none';
  document.body.append(probe);
  const system = {};
  for (const s of SYSTEM) { probe.style.color = ''; probe.style.color = s; system[s] = getComputedStyle(probe).color; }
  probe.remove();
  /* How a colour reads on the page's ground: its contrast with Canvas, the colour painted over Canvas where it is
     see-through. */
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgbOf = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = system.Canvas; cx.fillRect(0, 0, 1, 1); cx.fillStyle = system.Canvas; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); return [...cx.getImageData(0, 0, 1, 1).data].slice(0, 3); };
  const lum = (c) => c.map((v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }).reduce((t, v, i) => t + v * [0.2126, 0.7152, 0.0722][i], 0);
  const ground = lum(rgbOf(system.Canvas));
  const ratio = (c) => { if (!c || c === 'none') return 0; const l = lum(rgbOf(c)); const [x, y] = [l, ground].sort((m, n) => n - m); return Math.round(((x + 0.05) / (y + 0.05)) * 100) / 100; };
  const faded = (e) => { let o = 1; for (let n = e; n && n.nodeType === 1; n = n.parentElement) o *= Number(getComputedStyle(n).opacity); return Math.round(o * 100) / 100; };
  const alpha = (c) => { const m = /rgba?\(([^)]+)\)/.exec(c || ''); if (!m) return c === 'transparent' ? 0 : 1; const p = m[1].split(/[ ,/]+/).filter(Boolean); return p.length > 3 ? Number(p[3]) : 1; };
  const marks = [];
  for (const e of document.querySelectorAll('[data-fsw]')) {
    const seen = e.getClientRects().length > 0 && getComputedStyle(e).visibility === 'visible';
    for (const key of e.getAttribute('data-fsw').split(' ')) {
      const pseudo = key.replace(/^\d+/, '');
      const c = getComputedStyle(e, pseudo || null);
      const edgeW = ['Top', 'Right', 'Bottom', 'Left'].reduce((s, k) => s + (c[`border${k}Style`] !== 'none' ? parseFloat(c[`border${k}Width`]) || 0 : 0), 0);
      const inks = e.tagName.toLowerCase() === 'svg' ? [...e.querySelectorAll('path, circle, rect, line, polyline, polygon, ellipse')]
        .map((s) => { const x = getComputedStyle(s); return { stroke: x.stroke, fill: x.fill, width: x.strokeWidth }; })
        .filter((x) => (x.stroke && x.stroke !== 'none' && alpha(x.stroke) > 0.15) || (x.fill && x.fill !== 'none' && alpha(x.fill) > 0.15)) : null;
      const best = inks ? Math.max(0, ...inks.map((x) => Math.max(ratio(x.stroke), ratio(x.fill)))) : ratio(c.backgroundColor);
      /* What the mark is drawn on: the fill of the nearest box under it that has one (the element itself under its
         ::before or ::after), or the page's ground. */
      let under = system.Canvas;
      for (let n = pseudo ? e : e.parentElement; n && n.nodeType === 1; n = n.parentElement) {
        const bg = getComputedStyle(n).backgroundColor;
        if (alpha(bg) > 0.15) { under = bg; break; }
      }
      marks.push({ key, seen, best, under, ink: c.backgroundColor, image: c.backgroundImage === 'none' ? false : /gradient\(/.test(c.backgroundImage) ? 'gradient' : 'url', mask: (c.maskImage || c.webkitMaskImage || 'none') !== 'none',
        adjust: c.forcedColorAdjust, edge: edgeW > 0 && alpha(c.borderTopColor) > 0.15 ? c.borderTopColor : '', inks, opacity: faded(e) * Number(c.opacity) });
    }
  }
  return { marks, system };
}

function untag() {
  for (const e of document.querySelectorAll('[data-fsw]')) e.removeAttribute('data-fsw');
  for (const e of document.querySelectorAll('[data-fs-sample]')) e.remove();
}

/* In the page: rows and parts that are not on a page at rest, added to the log and the body with the classes the
   page's script gives them, so that their marks are swept too: a running call, one waiting for you, a command left
   running, one that failed and one stopped, Compacting, a todo in progress and one done, a question's checked box and
   picked option, a switch that is on and the working line's dots. untag() takes them away. */
function samples() {
  const log = document.getElementById('log');
  const add = (parent, html) => { const t = document.createElement('div'); t.innerHTML = html; const e = t.firstElementChild; e.setAttribute('data-fs-sample', ''); parent.appendChild(e); return e; };
  if (log) {
    for (const cls of ['state-running', 'state-running waiting', 'state-done bg-runs', 'state-error', 'state-done', 'interrupted-row']) {
      add(log, `<div class="tool tl ${cls}"><div class="tool-head"><span class="tool-name">Bash</span><span class="tool-summary">List the files</span></div></div>`);
    }
    add(log, '<div class="compaction status-running"><div class="compaction-line"><span class="compaction-label">Compacting</span></div></div>');
    add(log, '<div class="todo-list"><div class="todo-in_progress"><span class="codicon codicon-circle"></span><span>Doing</span></div><div class="todo-completed"><span class="codicon codicon-pass"></span><span>Done</span></div></div>');
    add(log, '<div class="question"><div class="q-field"><label class="q-option"><input type="checkbox" checked><span>One</span></label><label class="q-option"><input type="radio" checked><span>Two</span></label><label class="q-option"><input type="radio"><span>Three</span></label></div></div>');
  }
  add(document.body, '<span class="switch-track on" style="position:fixed;left:4px;top:40px"><span class="switch-thumb"></span></span>');
  const status = document.getElementById('status');
  if (status) add(status, '<span class="st-dots"><i></i><i></i><i></i></span>');
}

/* The colours of a system colour list as a set, and whether `c` is one of them (or no colour at all). */
function offenders(before, after) {
  if (!Array.isArray(before) || !after || !Array.isArray(after.marks)) return [{ what: 'the page', why: 'not read' }];
  const sys = new Set(Object.values(after.system || {}));
  const canvas = (after.system || {}).Canvas;
  const alpha = (c) => { const m = /rgba?\(([^)]+)\)/.exec(c || ''); if (!m) return c === 'transparent' ? 0 : 1; const p = m[1].split(/[ ,/]+/).filter(Boolean); return p.length > 3 ? Number(p[3]) : 1; };
  /* A fill that shows: not see-through, and not the colour of what it is drawn on. */
  const filled = (c, under = canvas) => alpha(c) > 0.15 && c !== under;
  const now = new Map(after.marks.map((m) => [m.key, m]));
  const out = [];
  for (const b of before) {
    const a = now.get(b.key);
    if (!a || !a.seen) continue;
    const say = (why) => out.push({ what: b.what, pseudo: b.pseudo, why, before: { ink: b.ink, image: b.image, mask: b.mask, edge: b.edge, inks: b.inks, opacity: b.opacity },
      after: { ink: a.ink, image: a.image, mask: a.mask, edge: a.edge, adjust: a.adjust, inks: a.inks, opacity: a.opacity } });
    if (b.svg) {
      /* An SVG keeps its own colours (forced-color-adjust: preserve-parent-color), which may not read on the ground. */
      if (!(a.inks || []).length) say('gone');
      else if (a.best < 3) say(`faint colour, ${a.best} to 1 at best`);
    } else {
      /* A fill the browser keeps: a system colour, or any colour under forced-color-adjust: none. */
      const fillKept = filled(a.ink, a.under) && (a.adjust === 'none' || sys.has(a.ink));
      /* An image of a url the browser keeps; a gradient only under forced-color-adjust: none. */
      const imageKept = (b.image === 'url' && !!a.image) || (!!a.image && a.adjust === 'none');
      const edgeKept = !!a.edge && a.edge !== canvas;
      const drewFill = b.image || b.mask || filled(b.ink);
      if (drewFill && !fillKept && !imageKept) say(edgeKept ? 'unfilled' : 'gone');
      else if (a.adjust === 'none' && filled(a.ink) && !sys.has(a.ink) && a.best < 3) say(`faint colour, ${a.best} to 1`);
    }
    if (b.opacity >= 0.5 && a.opacity < 0.5) say('faint');
  }
  return out;
}

/* In the page, once the colours have been forced or let go: the colour transitions that set off have ended (a switch's
   track eases its fill into the selection colour), two seconds at most. The page's spinners run on and are not waited
   for. */
async function eased() {
  void document.body.offsetHeight;
  const runs = document.getAnimations().filter((a) => a.transitionProperty).map((a) => a.finished.catch(() => null));
  await Promise.race([Promise.all(runs), new Promise((done) => setTimeout(done, 2000))]);
}

/* t: { page, check }, f the page's frame, `where` names the page and its state in the check. Marks the page's marks with
   colours not forced, forces the colours, reads them once their transitions have ended, leaves the colours forced or not
   as they were, and checks that none is lost. The offenders are returned, for a step to record. */
async function sweep(t, f, where) {
  const forced = () => f.evaluate(() => matchMedia('(forced-colors: active)').matches).catch(() => false);
  const settle = async (on) => {
    await f.waitForFunction((x) => matchMedia('(forced-colors: active)').matches === x, on, { timeout: 5000 }).catch(() => {});
    await f.evaluate(eased).catch(() => {});
  };
  const was = await forced();
  if (was) { await t.page.emulateMedia({ forcedColors: 'none' }); await settle(false); }
  const before = await f.evaluate(mark).catch((e) => ({ error: String(e) }));
  await t.page.emulateMedia({ forcedColors: 'active' });
  await settle(true);
  const after = await f.evaluate(read).catch((e) => ({ error: String(e) }));
  if (!was) { await t.page.emulateMedia({ forcedColors: 'none' }); await settle(false); }
  await f.evaluate(untag).catch(() => {});
  const off = Array.isArray(before) ? offenders(before, after) : [{ what: 'the page', why: 'not read', before }];
  /* One line for each, what was drawn before and after: its fill, a gradient (img), a mask, its edge, an SVG's inks. */
  const drawn = (x) => (!x ? '' : [x.ink, x.image ? 'img' : '', x.mask ? 'mask' : '', x.edge ? `edge ${x.edge}` : '', x.adjust === 'none' ? 'adjust none' : '',
    x.inks ? x.inks.map((i) => `stroke ${i.stroke} fill ${i.fill}`).join('; ') : '', x.opacity < 1 ? `opacity ${x.opacity}` : ''].filter(Boolean).join(', '));
  const counted = new Map();
  for (const o of off) { const l = `${o.what}${o.pseudo || ''}: ${o.why} (${drawn(o.before)} -> ${drawn(o.after)})`; counted.set(l, (counted.get(l) || 0) + 1); }
  const lines = [...counted].map(([l, n]) => (n > 1 ? `${n}x ${l}` : l));
  t.check(Array.isArray(before) && before.length > 0 && !off.length,
    `forced colours (${where}): each of the page's ${Array.isArray(before) ? before.length : 0} marks drawn by a fill still shows, in a system colour and at its strength`,
    Array.isArray(before) ? lines : off);
  return lines;
}

module.exports = { mark, read, untag, samples, offenders, sweep };
