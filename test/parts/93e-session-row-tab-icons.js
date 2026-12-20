// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A session list row whose source gives an icon for each state (rowIcons, docs/protocol.md) draws the icon of its
 * state and of whether its conversation is started, which shows both, in place of its logo and the dot the list puts
 * over the logo (src/page/session-row.js rowLogo); a row of a source that gives none draws its logo and its dot, as
 * before. A source's rowIcons are taken only when its four started states have a file; each of the three not started
 * that it leaves out takes the started one's (src/sources.js rowIconsOf).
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
    rowLogo: (img, s, dot, open) => { if (s !== 'tower') return false; img.setAttribute('src', `tab:${STATE[dot]}${open ? '' : ':closed'}`); drawn.push(['tab', dot]); return true; } });
  const fill = (s, dot, open = true) => {
    const r = paint.makeRow();
    paint.fillRow(r, { key: `${s}${dot}${open}`, s, id: 'a', title: 'A', time: '1m', dot, open, badges: [] }, 'ungrouped');
    const logo = r.children.find((c) => c.className === 'sl-logo');
    const img = logo.children.find((c) => c.className === 'sl-logo-img');
    const dotEl = logo.children.find((c) => /^sl-dot/.test(c.className));
    return [img.getAttribute('src'), dotEl.className, r.dataset.dot];
  };
  eq(['', 'green', 'red', 'greenRing'].map((d) => fill('tower', d)),
    [['tab:stopped', 'sl-dot d-none', 'none'], ['tab:working', 'sl-dot d-none', 'green'], ['tab:waiting', 'sl-dot d-none', 'red'], ['tab:background', 'sl-dot d-none', 'greenRing']],
    'a row of a source with an icon for each state draws the icon of its state and no dot of its own; the row still says its state');
  eq(['', 'red'].map((d) => fill('tower', d, false)[0]), ['tab:stopped:closed', 'tab:waiting:closed'], 'and is told whether its conversation is started');
  eq(['', 'green', 'red'].map((d) => fill('plain', d)),
    [['logo:plain', 'sl-dot d-none', 'none'], ['logo:plain', 'sl-dot d-green', 'green'], ['logo:plain', 'sl-dot d-red', 'red']],
    'a row of a source with none draws its logo and its dot');
  eq(drawn.filter(([k]) => k === 'logo').every(([, s]) => s === 'plain'), true, 'the logo is not drawn under a state icon');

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
};
