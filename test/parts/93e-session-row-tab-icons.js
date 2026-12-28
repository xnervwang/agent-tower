// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A session list row whose source gives an icon for each state (rowIcons, docs/protocol.md) draws the icon of its
 * state and of whether its conversation is started, which shows both, in place of its logo and the dot the list puts
 * over the logo (src/page/session-row.js rowLogo); a row of a source that gives none draws its logo and its dot, as
 * before. A source's rowIcons are taken only when its four started states have a file; each of the three not started
 * that it leaves out takes the started one's (src/sources.js rowIconsOf). A supervisor's row draws its source's
 * supervisor icon of its state (the `steward` ones) and no crown; a supervisor's row that draws its logo instead, as the
 * chat pages' history list does, has the supervisor's icon after its title where the crown was (stewardMark).
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

module.exports = async ({ eq, root }) => {
  /* A small DOM, enough for session-row.js to make and fill a row. */
  const mk = (tag) => {
    const n = { tagName: tag, children: [], dataset: {}, style: {}, attrs: {}, _text: '', className: '',
      classList: { set: new Set(), add(c) { this.set.add(c); }, remove(c) { this.set.delete(c); },
        toggle(c, on) { if (on === undefined) on = !this.set.has(c); if (on) this.set.add(c); else this.set.delete(c); return on; },
        contains(c) { return this.set.has(c); } },
      append(...k) { for (const x of k) if (x != null) this.children.push(x); }, appendChild(x) { this.children.push(x); return x; },
      replaceChildren(...k) { this.children = k.filter((x) => x != null); },
      setAttribute(k, v) { this.attrs[k] = String(v); }, removeAttribute(k) { delete this.attrs[k]; }, getAttribute(k) { return this.attrs[k]; },
      addEventListener() {}, get firstChild() { return this.children[0] || null; } };
    Object.defineProperty(n, 'textContent', { get() { return n._text + n.children.map((c) => (typeof c === 'string' ? c : c.textContent)).join(''); },
      set(v) { n._text = String(v); n.children = []; } });
    return n;
  };
  const document = { createElement: mk, createElementNS: (_, tag) => mk(tag), createTextNode: (t) => t, getElementById: () => null };
  const page = vm.createContext({ document });
  vm.runInContext(fs.readFileSync(path.join(root, 'src', 'page', 'session-row.js'), 'utf8'), page);
  const R = page.agentTowerSessionRow;

  /* The page's icons by source: 'tower' gives one for each state, 'plain' none. */
  const STATE = { '': 'stopped', green: 'working', red: 'waiting', greenRing: 'background' };
  const drawn = [];
  const paint = R.createRowPainter({ ...R.kit(document), themeColor: () => '', term: () => '', restricted: () => false, sig: () => '',
    setLogo: (img, s) => { img.setAttribute('src', `logo:${s}`); drawn.push(['logo', s]); },
    rowLogo: (img, s, dot, alive, steward) => {
      if (s !== 'tower') return false;
      img.setAttribute('src', `tab:${steward ? 'steward:' : ''}${STATE[dot]}${alive ? '' : ':closed'}`);
      drawn.push(['tab', dot]);
      return steward ? 'steward' : true;
    } });
  const fill = (s, dot, alive = true, steward = false, painter = paint) => {
    const r = painter.makeRow();
    painter.fillRow(r, { key: `${s}${dot}${alive}${steward}`, s, id: 'a', title: 'A', time: '1m', dot, alive, badges: [], steward }, 'ungrouped');
    const logo = r.children.find((c) => c.className === 'sl-logo');
    const img = logo.children.find((c) => c.className === 'sl-logo-img');
    const dotEl = logo.children.find((c) => /^sl-dot/.test(c.className));
    return [img.getAttribute('src'), dotEl.className, r.dataset.dot];
  };
  eq(['', 'green', 'red', 'greenRing'].map((d) => fill('tower', d)),
    [['tab:stopped', 'sl-dot d-none', 'none'], ['tab:working', 'sl-dot d-none', 'green'], ['tab:waiting', 'sl-dot d-none', 'red'], ['tab:background', 'sl-dot d-none', 'greenRing']],
    'a row of a source with an icon for each state draws the icon of its state and no dot of its own; the row still says its state');
  eq(['', 'red'].map((d) => fill('tower', d, false)[0]), ['tab:stopped:closed', 'tab:waiting:closed'], 'and is told whether its conversation\'s program runs');
  eq(['', 'green', 'red'].map((d) => fill('plain', d)),
    [['logo:plain', 'sl-dot d-none', 'none'], ['logo:plain', 'sl-dot d-green', 'green'], ['logo:plain', 'sl-dot d-red', 'red']],
    'a row of a source with none draws its logo and its dot');
  eq(drawn.filter(([k]) => k === 'logo').every(([, s]) => s === 'plain'), true, 'the logo is not drawn under a state icon');

  /* The marks after a row's title, as [class, src of its image]. */
  const marksOf = (r) => r.children.find((c) => c.className === 'sl-name').children.find((c) => c.className === 'sl-marks').children
    .map((m) => [m.className, ((m.children || []).find((c) => c.tagName === 'img') || { getAttribute: () => '' }).getAttribute('src') || '']);
  const row = (s, dot, alive, steward, painter = paint) => {
    const r = painter.makeRow();
    painter.fillRow(r, { key: `m${s}${dot}${alive}${steward}`, s, id: 'a', title: 'A', time: '1m', dot, alive, badges: [], steward }, 'ungrouped');
    return r;
  };
  eq([fill('tower', '', true, true)[0], fill('tower', 'green', true, true)[0], fill('tower', 'red', false, true)[0]],
    ['tab:steward:stopped', 'tab:steward:working', 'tab:steward:waiting:closed'], "a supervisor's row is told it is one, and draws the supervisor's icon of its state");
  eq(marksOf(row('tower', 'green', true, true)), [], "and no mark after its title: no crown, and no second supervisor's icon");
  const marked = R.createRowPainter({ ...R.kit(document), themeColor: () => '', term: () => '', restricted: () => false, sig: () => '',
    setLogo: (img, s) => img.setAttribute('src', `logo:${s}`),
    stewardMark: (img, s) => { if (s !== 'plain') return false; img.setAttribute('src', `steward:${s}`); return true; } });
  eq([marksOf(row('plain', 'green', true, true, marked)), marksOf(row('plain', 'green', true, false, marked)), marksOf(row('other', '', true, true, marked)),
    marksOf(row('plain', '', true, true))],
  [[['sl-steward', 'steward:plain']], [], [], []],
  "a supervisor's row that draws its logo has its source's supervisor icon after the title, where the crown was; no mark when there is none to draw");
  const SRC = fs.readFileSync(path.join(root, 'src', 'page', 'session-row.js'), 'utf8') + fs.readFileSync(path.join(root, 'src', 'page', 'session-row.css'), 'utf8')
    + fs.readFileSync(path.join(root, 'src', 'page', 'session-list-page.js'), 'utf8');
  eq(/crown/i.test(SRC), false, 'the session list draws no crown');

  const sources = require(path.join(root, 'src', 'sources.js'));
  const uri = (f) => ({ fsPath: f });
  const all = Object.fromEntries(['stopped', 'working', 'waiting', 'background'].map((s) => [s, { light: uri(`/i/${s}-l.svg`), dark: uri(`/i/${s}-d.svg`) }]));
  const missing = Object.assign({}, all, { waiting: null });
  const throws = { get rowIcons() { throw new Error('no'); } };
  eq([sources.rowIconsOf({ rowIcons: all }).working, sources.rowIconsOf({ rowIcons: missing }), sources.rowIconsOf({}), sources.rowIconsOf(throws),
    sources.rowIconsOf({ rowIcons: Object.assign({}, all, { stopped: { dark: uri('/i/s-d.svg') } }) }).stopped],
  [{ light: '/i/working-l.svg', dark: '/i/working-d.svg' }, null, null, null, { light: '/i/s-d.svg', dark: '/i/s-d.svg' }],
  "a source's row icons are its four states' files, one theme's standing for the other's; with a state missing, or none, there are none");
  const closed = { light: uri('/i/closed-l.svg'), dark: uri('/i/closed-d.svg') };
  const given = sources.rowIconsOf({ rowIcons: Object.assign({}, all, { closed }) });
  eq([given.closed, given.closedWorking, given.closedWaiting], [{ light: '/i/closed-l.svg', dark: '/i/closed-d.svg' },
    { light: '/i/working-l.svg', dark: '/i/working-d.svg' }, { light: '/i/waiting-l.svg', dark: '/i/waiting-d.svg' }],
  'an icon of a conversation not started is the one given, or else the started state\'s it stands for');
  const STEWARD = ['stewardStopped', 'stewardWorking', 'stewardWaiting', 'stewardBackground'];
  const stewards = Object.fromEntries(STEWARD.map((s) => [s, { light: uri(`/i/${s}-l.svg`), dark: uri(`/i/${s}-d.svg`) }]));
  const both = sources.rowIconsOf({ rowIcons: Object.assign({}, all, stewards) });
  eq([both.stewardWaiting, both.stewardClosed, both.stewardClosedWaiting, both.waiting],
    [{ light: '/i/stewardWaiting-l.svg', dark: '/i/stewardWaiting-d.svg' }, { light: '/i/stewardStopped-l.svg', dark: '/i/stewardStopped-d.svg' },
      { light: '/i/stewardWaiting-l.svg', dark: '/i/stewardWaiting-d.svg' }, { light: '/i/waiting-l.svg', dark: '/i/waiting-d.svg' }],
    "a supervisor's icon of each state comes too, each of the three not started standing in as the plain ones do");
  eq(sources.ROW_ICON_STATES.length === 7 && sources.STEWARD_ICON_STATES, [...STEWARD, 'stewardClosed', 'stewardClosedWorking', 'stewardClosedWaiting'], "named as logo.js names them");
  const half = sources.rowIconsOf({ rowIcons: Object.assign({}, all, stewards, { stewardWorking: null }) });
  eq([Object.keys(half), Object.keys(sources.rowIconsOf({ rowIcons: all }))], [sources.ROW_ICON_STATES, sources.ROW_ICON_STATES],
    "a source that leaves out one of the four started ones, or gives none, gives no supervisor's icons and keeps its own");
  const logo = require(path.join(root, 'chat', 'src', 'host', 'logo.js'));
  eq(sources.STEWARD_ICON_STATES, logo.STEWARD_STATES, "the core's names are the ones the chat pages draw");
};
