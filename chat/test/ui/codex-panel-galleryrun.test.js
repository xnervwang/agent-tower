// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The images a Codex turn looks at from one code-mode script stay one gallery on the Codex page while the turn runs,
 * as Codex's page keeps them: one row, "Viewed N images" with its chevron, the images under it, and no row of each
 * image's own. The app-server's notifications of such a turn (test/fake-codex/gallery-run.js) go, in the order it
 * sends them, through the engine's live mapper and the view model, and the page is posted what changed as the panel
 * posts it (view-model changedItems), in the updates the notifications' times make: the turn's start, each look, and
 * the usage sent as the script ends, each further apart than the panel waits to post. The page draws an update as
 * chat.js draws one: a row new or changed is drawn again over its own classes (chat.js fill), then painted by the
 * Codex page (paintTool); the log is painted again (paintTimeline) only when chat.js's sideChanged says so.
 *
 * As the script ends, its usage gives the looks it made their figures (view-model 'usage', the turn's sinceUsage):
 * their rows change and are drawn again, and nothing new comes into the log, until the reply does.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('../../src/ui/view-model.js');
const CT = require('../../media/codex-timeline.js');
const P = require('../../media/chat.js');
const { createLiveMapper } = require('../../../src/engines/codex/mapper.js');
const { lookTurn, REPLY } = require('../../../test/fake-codex/gallery-run.js');

/* A small stand-in for the elements the page draws: children, classes, attributes and the text in them. */
function fakeEl(tag = 'div') {
  return {
    tagName: String(tag).toUpperCase(), children: [], parent: null, className: '', dataset: {}, attrs: {}, listeners: {}, hidden: false, title: '', _text: '',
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
}
const el = (tag, cls, text) => { const e = fakeEl(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

/*
 * A Codex conversation running the turn of `looks` looks: the engine's mapper over the view model, and the page the
 * panel posts its changes to. `post()` posts what changed since the last post, as one update the page draws.
 */
function conversation(looks) {
  let state = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'codex' });
  let posted = null;
  let clock = 1000;
  const mapper = createLiveMapper((ev) => { state = vm.reduce(state, ev, clock); }, { now: () => clock });
  const log = el('div', 'log');
  log.root = true;
  const rows = new Map();
  const page = CT.create({ el, icon: (n) => el('span', `codicon codicon-${n}`), entries: () => [...rows.values()], head: () => vm.head(state), now: () => clock, clock: () => clock });
  /* A row as chat.js makes one: a call's with its head, an image's with its box, its picture there. */
  const make = (it) => {
    const r = { el: el('div', it.kind) };
    if (it.kind === 'tool') {
      r.head = el('div', 'tool-head'); r.name = el('span', 'tool-name'); r.summary = el('span', 'tool-summary'); r.dir = el('span', 'dir'); r.dir.hidden = true;
      r.head.append(r.name, r.summary, r.dir); r.el.append(r.head);
      if (it.name === 'read') { r.madeBox = el('div', 'md tool-image'); r.el.append(r.madeBox); }
    }
    log.append(r.el);
    return r;
  };
  /* chat.js's fill of a row: a call's row is drawn over its own classes, as chat.js writes its className, its head
     saying whether the row is open (entry.open), then the Codex page paints it. */
  const fill = (r, it) => {
    if (it.kind !== 'tool') { r.el.className = it.kind; return; }
    r.el.className = `tool tl state-${it.state}`;
    r.head.setAttribute('aria-expanded', r.open ? 'true' : 'false');
    page.paintTool(r, it);
  };
  const post = () => {
    let side = false;
    for (const it of vm.changedItems(posted, state)) {
      let r = rows.get(it.id);
      const prev = r ? r.item : null;
      if (!r) { r = make(it); rows.set(it.id, r); }
      r.item = it;
      fill(r, it);
      if (P.sideChanged(prev, it, undefined, undefined)) side = true;
    }
    posted = state;
    if (side) page.paintTimeline();
  };
  const feed = (list) => { for (const [m, p] of list) { clock += 1; mapper.handle(m, p); } post(); };
  const turn = lookTurn({ threadId: 'thr-look', turnId: 'tl1', image: '/w/screenshot.png', looks, now: () => clock });
  state = vm.reduce(state, { type: 'userMessage', text: 'Look at the screenshot.', at: clock }, clock);
  post();
  return { rows, log, state: () => state, turn, feed, page };
}

/* What the log shows of the looks: the rows a look's image is in, each as it stands. */
function looksShown(c) {
  return [...c.rows.values()].filter((r) => r.item.kind === 'tool' && r.item.name === 'read').map((r) => ({
    words: r.name.textContent,
    gallery: r.el.classList.contains('cx-gallery'),
    open: r.el.classList.contains('cx-gallery-open'),
    away: r.el.classList.contains('cx-gallery-more'),
    expanded: r.head.getAttribute('aria-expanded'),
    images: r.cxStrip ? r.cxStrip.children.length : 0,
  }));
}
/* The rows that stand in the log as rows: all but those put away into the gallery. */
const standing = (shown) => shown.filter((s) => !s.away);

for (const looks of [2, 3]) {
  test(`${looks} images looked at from one script stay one row, Viewed ${looks} images with its chevron, from the script's end to the reply, as Codex's page keeps them`, () => {
    const c = conversation(looks);
    c.feed(c.turn.started);
    const lookParts = c.turn.ran.filter(([m]) => m.startsWith('item/'));
    for (let i = 0; i < lookParts.length; i += 2) c.feed(lookParts.slice(i, i + 2));
    assert.deepEqual(standing(looksShown(c)), [{ words: `Viewed ${looks} images`, gallery: true, open: true, away: false, expanded: 'true', images: looks }], 'once the last image has come, one gallery row');
    assert.equal(vm.head(c.state()).status, 'working');
    /* The script ends: the usage of the call that ran it comes, and the reply has not. */
    c.feed(c.turn.ran.slice(lookParts.length));
    assert.ok(c.state().items.filter((it) => it.kind === 'tool').every((it) => it.callFigures), 'the looks have taken the figures of the call that made them');
    assert.equal(c.state().items.filter((it) => it.kind === 'text').length, 1, 'and the reply has not come');
    assert.deepEqual(standing(looksShown(c)), [{ words: `Viewed ${looks} images`, gallery: true, open: true, away: false, expanded: 'true', images: looks }],
      'as the script ends, still one row: its words, its chevron (cx-gallery, cx-gallery-open) and its images, the other looks put away');
    assert.equal(standing(looksShown(c)).filter((s) => s.words === 'Viewed an image').length, 0, 'no look stands as a row of its own');
    /* The reply. */
    c.feed(c.turn.answered);
    assert.ok(c.state().items.some((it) => it.kind === 'text' && it.text === REPLY));
    assert.deepEqual(standing(looksShown(c)), [{ words: `Viewed ${looks} images`, gallery: true, open: true, away: false, expanded: 'true', images: looks }], 'and so once the reply has come');
  });
}

test("one image looked at from a script keeps its row's chevron as the script ends, as Codex's page keeps it", () => {
  const c = conversation(1);
  c.feed(c.turn.started);
  c.feed(c.turn.ran.filter(([m]) => m.startsWith('item/')));
  assert.deepEqual(looksShown(c), [{ words: 'Viewed an image', gallery: true, open: true, away: false, expanded: 'true', images: 1 }]);
  c.feed(c.turn.ran.filter(([m]) => !m.startsWith('item/')));
  assert.deepEqual(looksShown(c), [{ words: 'Viewed an image', gallery: true, open: true, away: false, expanded: 'true', images: 1 }], 'its row is still a gallery, open, its chevron there');
  c.feed(c.turn.answered);
  assert.deepEqual(looksShown(c), [{ words: 'Viewed an image', gallery: true, open: true, away: false, expanded: 'true', images: 1 }]);
});

test('a gallery folded before the script ends stays folded as it ends: still the gallery row, its chevron folded', () => {
  const c = conversation(2);
  c.feed(c.turn.started);
  c.feed(c.turn.ran.filter(([m]) => m.startsWith('item/')));
  const first = [...c.rows.values()].find((r) => r.el.classList.contains('cx-gallery'));
  first.head.listeners.click[0]({ stopPropagation: () => {} });
  assert.deepEqual(standing(looksShown(c)), [{ words: 'Viewed 2 images', gallery: true, open: false, away: false, expanded: 'false', images: 2 }], 'folded by a click');
  c.feed(c.turn.ran.filter(([m]) => !m.startsWith('item/')));
  assert.deepEqual(standing(looksShown(c)), [{ words: 'Viewed 2 images', gallery: true, open: false, away: false, expanded: 'false', images: 2 }], 'as the script ends, still the folded gallery');
  assert.equal(first.head.getAttribute('aria-expanded'), 'false');
});
