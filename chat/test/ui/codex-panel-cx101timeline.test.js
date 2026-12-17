// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex page draws these rows and cards of its log as Codex's own page draws them:
 *
 *   the change card's Undo     while a press is under way, Codex's spinner in place of its arrow: a ring at 30% under
 *                              an arc, 14px, turning once in 2 s in 60 steps, still where motion is reduced
 *                              (media/codex-timeline.css, over the codicon media/codex-undo.js puts there)
 *   View changes               under the pointer, the theme's colour of a list row under the pointer, its 8% edge kept;
 *                              the only ring round it is the keyboard's focus ring every page has (media/chat.css)
 *   a blocked turn's           the status line while they are made starts with Codex's hand, 16px, 8px before the
 *   suggestions                words; each suggestion with Codex's arrow curving round to the right, in its 20px frame
 *                              (media/codex-timeline.js paintRecourse)
 *   automatic review           how many actions it denied, beside Worked for, after Codex's shield with a prompt in it,
 *                              16px (media/codex-composer.js foldRow)
 *   Hook feedback              a link: a click opens the Codex settings at Hooks (codexHooksSettings, which the host's
 *                              part of the page answers, src/host/codex-hooks.js), its dim words with no line under
 *                              them, a ring round it only from the keyboard's focus
 *
 * Each icon is held as Codex's frame, its paths' count and a digest of its paths (test/vscode/chat/lib/cx-icons.js,
 * which the window steps read the page against too).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const CT = require('../../media/codex-timeline.js');
const CU = require('../../media/codex-undo.js');
const { createCodexHooks } = require('../../src/host/codex-hooks.js');
const { OFFICIAL, drawing, digest, maskSvg, against } = require('../../../test/vscode/chat/lib/cx-icons.js');

const ROOT = path.join(__dirname, '..', '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const TL = read('media', 'codex-timeline.css');
const TLJS = read('media', 'codex-timeline.js');
const CXJS = read('media', 'codex-composer.js');
const CHAT = read('media', 'chat.css');
const CARD = 'body.cx-tl #log .changes-card';

function isOfficial(svg, key, what) {
  const d = drawing(svg);
  const want = OFFICIAL[key];
  assert.equal(d.viewBox, want.viewBox, `${what}: Codex's frame`);
  assert.equal(d.paths.length, want.paths, `${what}: Codex's paths`);
  assert.ok(d.paths.every(([p]) => typeof p === 'string' && p.length > 20), `${what}: each path has its data`);
  assert.equal(digest(d.paths), want.digest, `${what}: the paths Codex's page draws`);
  assert.equal(against(svg, key).same, true);
  return d;
}

const quoted = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/* The declarations of each rule whose selector list is `sel`, in the order they stand. */
function rules(css, sel) {
  return [...String(css || '').matchAll(new RegExp(`(?:^|\\n)[ \\t]*${quoted(sel)} \\{\\n([^}]*)\\}`, 'g'))].map((m) => m[1]);
}
const rule = (css, sel) => rules(css, sel)[0] || null;
function value(body, prop) {
  const all = body ? [...body.matchAll(new RegExp(`(?:^|[\\s;])${quoted(prop)}:\\s*([^;\\n]+);`, 'g'))] : [];
  return all.length ? all[all.length - 1][1].trim() : null;
}
/* The markup a constant of a source holds, its pieces joined. */
function constant(src, name) {
  const m = new RegExp(`const ${name} = ((?:'[^']*'(?:\\s*\\+\\s*)?)+);`).exec(src);
  assert.ok(m, `${name} in its source`);
  return [...m[1].matchAll(/'([^']*)'/g)].map((x) => x[1]).join('');
}

/* ---- a page of elements enough for the timeline's part ---- */

function fakeEl(tag = 'div') {
  const e = {
    tagName: String(tag).toUpperCase(), children: [], parent: null, className: '', dataset: {}, attrs: {}, listeners: {}, hidden: false, title: '', _text: '', tabIndex: -1, innerHTML: '',
    get textContent() { return this._text + this.children.map((c) => c.textContent).join(''); },
    set textContent(t) { this._text = String(t); this.children = []; },
    get parentNode() { return this.parent; },
    get isConnected() { let n = this; while (n.parent) n = n.parent; return n.root === true; },
    get classList() {
      const self = this;
      const list = () => self.className.split(/\s+/).filter(Boolean);
      return {
        add: (...c) => { self.className = [...new Set([...list(), ...c])].join(' '); },
        remove: (...c) => { self.className = list().filter((x) => !c.includes(x)).join(' '); },
        toggle: (c, on) => { const has = list().includes(c); const want = on === undefined ? !has : !!on; if (want !== has) self.classList[want ? 'add' : 'remove'](c); return want; },
        contains: (c) => list().includes(c),
      };
    },
    get firstElementChild() { return this.children[0] || null; },
    get nextElementSibling() { if (!this.parent) return null; const i = this.parent.children.indexOf(this); return this.parent.children[i + 1] || null; },
    get previousElementSibling() { if (!this.parent) return null; const i = this.parent.children.indexOf(this); return i > 0 ? this.parent.children[i - 1] : null; },
    append(...kids) { for (const k of kids) { if (k.parent) k.remove(); k.parent = this; this.children.push(k); } },
    prepend(k) { if (k.parent) k.remove(); k.parent = this; this.children.unshift(k); },
    replaceChildren(...kids) { for (const k of this.children) k.parent = null; this.children = []; this.append(...kids); },
    before(k) { if (!this.parent) return; if (k.parent) k.remove(); k.parent = this.parent; this.parent.children.splice(this.parent.children.indexOf(this), 0, k); },
    after(k) { if (!this.parent) return; if (k.parent) k.remove(); k.parent = this.parent; this.parent.children.splice(this.parent.children.indexOf(this) + 1, 0, k); },
    remove() { if (this.parent) { this.parent.children = this.parent.children.filter((c) => c !== this); this.parent = null; } },
    setAttribute(k, v) { this.attrs[k] = String(v); },
    getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; },
    removeAttribute(k) { delete this.attrs[k]; },
    addEventListener(t, fn) { (this.listeners[t] = this.listeners[t] || []).push(fn); },
  };
  return e;
}
const el = (tag, cls, text) => { const e = fakeEl(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const icon = (n) => el('span', `codicon codicon-${n}`);
const findIn = (node, re) => { if (re.test(node.className)) return node; for (const c of node.children) { const f = findIn(c, re); if (f) return f; } return null; };
const allIn = (node, re, out = []) => { if (re.test(node.className)) out.push(node); for (const c of node.children) allIn(c, re, out); return out; };
/* An event `type` on `node` alone: whether a listener stopped it, and whether one kept its default. */
const fire = (node, type) => {
  const seen = { stopped: false, prevented: false };
  const ev = { type, target: node, stopPropagation() { seen.stopped = true; }, preventDefault() { seen.prevented = true; } };
  for (const fn of node.listeners[type] || []) fn(ev);
  return seen;
};
const page = (entries) => {
  const posted = [];
  const log = el('div', 'log');
  log.root = true;
  for (const e of entries()) log.append(e.el);
  const p = CT.create({ el, icon, entries, head: () => null, now: () => 5000, api: { postMessage: (m) => posted.push(m) } });
  return { p, posted, log };
};
/* An other row as chat.js builds one: its head with its words, and its body with the detail. */
function otherRow(item) {
  const r = { item, el: el('div', 'tool other tl'), head: el('div', 'tool-head'), name: el('span', 'tool-name'), summary: el('span', 'tool-summary') };
  r.head.append(r.name, r.summary);
  r.bodyBox = el('div', 'tool-body');
  r.detailBox = el('div', 'tool-in other-detail');
  r.bodyBox.append(r.detailBox);
  r.el.append(r.head, r.bodyBox);
  return r;
}
const recourseItem = (recourse, state) => ({ kind: 'other', otherKind: 'safetyRecourse', id: `rec-${recourse.status}`, turn: 't2', state, at: 1000,
  detail: JSON.stringify({ turnId: 't2', recourse }) });

/* ---- the change card ---- */

test("Undo's icon while a press is under way is Codex's spinner, 14px, turning once in 2 s in 60 steps, still where motion is reduced", () => {
  const b = CU.buttonOf(true, true, { action: 'undo', check: { action: 'undo', ok: true }, pending: true });
  assert.deepEqual([b.icon, b.spin], ['loading', true], 'the button has the codicon the spinner is drawn over, marked to spin');
  const before = rule(TL, `${CARD} .changes-undo .codicon-loading::before`);
  assert.ok(before, 'a rule drawing over the codicon');
  assert.equal(value(before, 'content'), "''");
  assert.equal(value(before, 'display'), 'block');
  assert.equal(value(before, 'width'), '14px');
  assert.equal(value(before, 'height'), '14px');
  assert.equal(value(before, 'background-color'), 'currentColor');
  for (const prop of ['mask', '-webkit-mask']) {
    const svg = maskSvg(value(before, prop));
    isOfficial(svg, 'spinner', `the spinner (${prop})`);
    assert.match(svg, /<path opacity='\.3' d='/, 'its ring drawn at 30%, under the arc');
    assert.match(value(before, prop), /\) center \/ 14px 14px no-repeat$/);
  }
  const [spin, ...rest] = rules(TL, `${CARD} .changes-undo .codicon-loading.codicon-modifier-spin`);
  assert.equal(value(spin, 'animation'), 'codicon-spin 2s steps(60, end) infinite', 'once round in 2 s, in 60 steps');
  /* The codicons' sheet gives codicon-loading its own time and easing with !important, which only !important beats. */
  const CODICONS = fs.readFileSync(require.resolve('@vscode/codicons/dist/codicon.css'), 'utf8');
  assert.match(CODICONS, /\.codicon-loading \{\s*animation-duration: 1s !important;\s*animation-timing-function: [^;]+ !important/, 'what the codicons\' sheet gives the spinner');
  assert.equal(value(spin, 'animation-duration'), '2s !important');
  assert.equal(value(spin, 'animation-timing-function'), 'steps(60, end) !important');
  assert.deepEqual(rest.map((r) => value(r, 'animation')), ['none'], 'still where motion is reduced');
  assert.match(TL, /@media \(prefers-reduced-motion: reduce\) \{\n\s+body\.cx-tl #log \.changes-card \.changes-undo \.codicon-loading\.codicon-modifier-spin \{\n\s+animation: none;/);
  assert.equal(value(rule(TL, `body.vscode-reduce-motion.cx-tl #log .changes-card .changes-undo .codicon-loading.codicon-modifier-spin`), 'animation'), 'none',
    'nor where VS Code reduces motion');
});

test("View changes under the pointer has the theme's colour of a list row under the pointer, its edge kept, and no ring of its own", () => {
  const hover = rules(TL, `${CARD} .changes-view:hover`);
  assert.equal(hover.length, 1);
  assert.equal(value(hover[0], 'background'), 'var(--vscode-list-hoverBackground)', 'as Codex\'s panel takes it in VS Code, in every theme');
  assert.equal(value(hover[0], 'border-color'), 'color-mix(in srgb, var(--vscode-foreground) 8%, transparent)');
  assert.equal(rule(TL, 'body.vscode-light.cx-tl #log .changes-card .changes-view:hover'), null, 'no fill of its own for light themes');
  assert.doesNotMatch(TL, /\.changes-view(?::[\w-]+)*\s*(?:,[^{]*)?\{[^}]*\boutline\b/, 'nothing of the card rings it');
  assert.match(CHAT, /button:focus-visible, select:focus-visible, summary:focus-visible, input:focus-visible \{\n\s+outline: var\(--at-focus-outline, 1px solid var\(--vscode-focusBorder\)\);\n\s+outline-offset: 1px;/,
    'the ring round it is every page\'s ring of the keyboard\'s focus');
});

/* ---- a blocked turn's suggestions ---- */

test("a blocked turn's status line starts with Codex's hand, 16px, 8px before the words", () => {
  isOfficial(constant(TLJS, 'RECOURSE_HAND_SVG'), 'hand', 'the hand');
  assert.deepEqual([drawing(constant(TLJS, 'RECOURSE_HAND_SVG')).width, drawing(constant(TLJS, 'RECOURSE_HAND_SVG')).height], ['16', '16']);
  const row = otherRow(recourseItem({ domain: 'bio', schemaVersion: 1, status: 'loading' }, 'running'));
  const { p } = page(() => [row]);
  p.paintOther(row, row.item);
  const line = findIn(row.el, /\bcx-recourse-loading\b/);
  assert.ok(line, 'the status line');
  const mark = line.firstElementChild;
  assert.equal(mark.className, 'cx-recourse-mark', 'Codex\'s hand first');
  assert.equal(mark.getAttribute('aria-hidden'), 'true');
  assert.equal(mark.innerHTML, constant(TLJS, 'RECOURSE_HAND_SVG'));
  assert.equal(allIn(line, /\bcodicon\b/).length, 0, 'no codicon in it');
  assert.equal(line.textContent, 'I can’t help with this request. Preparing alternative suggestions…');
  assert.equal(value(rule(TL, '.cx-recourse-loading'), 'gap'), '8px');
  const box = rule(TL, '.cx-recourse-mark');
  assert.deepEqual([value(box, 'width'), value(box, 'height'), value(box, 'flex')], ['16px', '16px', 'none']);
  assert.equal(rule(TL, '.cx-recourse-loading .codicon'), null);
});

test("each suggestion starts with Codex's arrow curving round to the right, in its 20px frame, moving 2px on under the pointer", () => {
  isOfficial(constant(TLJS, 'RECOURSE_ARROW_SVG'), 'recourseArrow', 'the arrow');
  assert.deepEqual([drawing(constant(TLJS, 'RECOURSE_ARROW_SVG')).width, drawing(constant(TLJS, 'RECOURSE_ARROW_SVG')).height], ['20', '20']);
  const row = otherRow(recourseItem({ domain: 'bio', schemaVersion: 1, status: 'result', topic: 'biological_agent_growth_or_production', source: 'user_request',
    suggestions: [{ label: 'Explain lab biosafety levels', promptText: 'Give me an overview of biosafety levels.' }, { label: 'Point me to safety resources', promptText: 'Where can I learn about lab safety?' }] }, 'done'));
  const { p } = page(() => [row]);
  p.paintOther(row, row.item);
  const choices = allIn(row.el, /\bcx-recourse-choice\b/);
  assert.equal(choices.length, 2);
  for (const c of choices) {
    const arrow = c.firstElementChild;
    assert.equal(arrow.className, 'cx-recourse-arrow');
    assert.equal(arrow.innerHTML, constant(TLJS, 'RECOURSE_ARROW_SVG'));
    assert.equal(allIn(c, /\bcodicon\b/).length, 0, 'no codicon in it');
  }
  assert.ok(rule(TL, '.cx-recourse-arrow svg'), 'the arrow\'s own rule');
  assert.equal(value(rule(TL, '.cx-recourse-choice:not([aria-disabled="true"]):hover .cx-recourse-arrow svg'), 'transform'), 'translateX(2px)');
  assert.equal(value(rule(TL, '.cx-recourse-arrow'), 'width'), '1.5rem');
  assert.equal(rule(TL, '.cx-recourse-arrow .codicon'), null);
  assert.doesNotMatch(TLJS, /icon\('arrow-right'\)\);\n\s+const label = el\('span', 'cx-recourse-label'\)/);
  assert.doesNotMatch(TLJS, /line\.append\(icon\('circle-slash'\)/);
});

/* ---- automatic review's denied actions ---- */

test("how many actions automatic review denied comes after Codex's shield with a prompt in it, 16px", () => {
  const svg = constant(CXJS, 'DENIED_SVG');
  isOfficial(svg, 'denied', 'the shield');
  assert.deepEqual([drawing(svg).width, drawing(svg).height], ['16', '16']);
  assert.match(CXJS, /const shield = el\('span', 'cx-worked-mark'\);\n\s+shield\.setAttribute\('aria-hidden', 'true'\);\n\s+shield\.innerHTML = DENIED_SVG;\n\s+r\.denied\.append\(shield, r\.deniedWords\);/);
  assert.doesNotMatch(CXJS, /r\.denied\.append\(icon\('circle-slash'\)/);
  const box = rule(TL, '.cx-worked-mark');
  assert.deepEqual([value(box, 'width'), value(box, 'height'), value(box, 'flex')], ['16px', '16px', 'none']);
  assert.equal(value(rule(TL, '.cx-worked-mark svg'), 'display'), 'block');
});

/* ---- Hook feedback ---- */

test('Hook feedback is a link that opens the Codex settings at Hooks, and only that', () => {
  const body = el('div', 'aside-text', 'Update the plan.');
  const entry = { el: el('details', 'reasoning aside tl'), body, item: { kind: 'aside', id: 'a1', label: 'Hook feedback', text: 'Update the plan.' } };
  entry.el.append(el('summary'), body);
  const { p, posted } = page(() => [entry]);
  p.paintTimeline();
  const link = findIn(entry.el, /\bcx-hook-link\b/);
  assert.ok(link, 'Hook feedback');
  assert.equal(link.tagName, 'A', 'a link, as on Codex\'s page');
  assert.equal(link.getAttribute('href'), '#', 'one the keys can reach');
  assert.equal(link.textContent, 'Hook feedback');
  assert.ok(findIn(link, /\bcx-hook-anchor\b/), 'its hook icon in it');
  const folded = entry.el.classList.contains('cx-folded');
  const before = posted.length;
  const seen = fire(link, 'click');
  assert.deepEqual(posted.slice(before), [{ type: 'codexHooksSettings' }], 'the page asks for the hooks\' settings');
  assert.deepEqual(seen, { stopped: true, prevented: true }, 'and the click goes no further: not to the feedback, which would fold, nor to the log, which opens links');
  assert.equal(entry.el.classList.contains('cx-folded'), folded);
});

test('the host answers it by opening the Codex settings at Hooks for the page\'s conversation', async () => {
  const ran = [];
  const vscode = { commands: { executeCommand: (...a) => { ran.push(a); return Promise.resolve(); } } };
  const part = createCodexHooks({ conversation: { id: 'thr-1', cwd: '/w' }, engine: () => null, post() {}, vscode });
  assert.equal(part.onMessage({ type: 'codexHooksSettings' }), true);
  await Promise.resolve();
  assert.equal(ran.length, 1);
  assert.match(ran[0][0], /\.openCodexSettings$/);
  assert.deepEqual(ran[0][1], { sessionId: 'thr-1', section: 'hooks' });
});

test('as a link it keeps its dim words with no line under them, lit under the pointer, ringed only by the keyboard\'s focus', () => {
  const link = rule(TL, '.cx-hook-link');
  assert.deepEqual([value(link, 'color'), value(link, 'text-decoration'), value(link, 'cursor')], ['inherit', 'none', 'pointer']);
  const hover = rule(TL, '.cx-hook-link:hover');
  assert.deepEqual([value(hover, 'color'), value(hover, 'text-decoration')], ['var(--vscode-foreground)', 'none']);
  assert.equal(value(rule(TL, '.cx-hook-link:focus'), 'outline'), 'none', 'a click leaves no ring');
  const ring = rule(TL, '.cx-hook-link:focus-visible');
  assert.deepEqual([value(ring, 'outline'), value(ring, 'outline-offset')], ['1px solid var(--vscode-focusBorder)', '1px']);
  assert.ok(TL.indexOf('.cx-hook-link:focus {') < TL.indexOf('.cx-hook-link:focus-visible {'), 'the keyboard\'s ring after, so that it wins');
});
