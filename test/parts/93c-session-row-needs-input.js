// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A row waiting for the user that is not the current one says Needs input where its time goes, as the Claude Code
 * panel's session row does (src/page/session-row.js, src/page/session-row.css).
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
  eq(typeof R, 'object', 'session-row.js gives the page its row maker');
  const paint = R.createRowPainter({ ...R.kit(document), themeColor: () => '', setLogo() {}, term: () => '', restricted: () => false, sig: () => '' });
  const r = paint.makeRow();
  const meta = r.children.find((c) => c.className === 'sl-meta');
  const kids = meta.children.map((c) => c.className);
  const pill = meta.children.find((c) => c.className === 'sl-needs');
  const row = (needs) => ({ key: 'k', s: 'codex', id: 'a', title: 'A', time: '1m', dot: needs ? 'red' : '', needs, badges: [] });
  paint.fillRow(r, row(true), 'ungrouped');
  const waiting = r.classList.contains('sl-needs-input');
  paint.fillRow(r, row(false), 'ungrouped');
  eq([!!pill && pill.textContent, kids.indexOf('sl-needs') === kids.indexOf('sl-time') + 1, waiting, r.classList.contains('sl-needs-input')],
    ['Needs input', true, true, false],
    'each row has a Needs input pill right after its time, and the row is marked while it waits for the user, and only then');
  const css = fs.readFileSync(path.join(root, 'src', 'page', 'session-row.css'), 'utf8');
  const rule = (sel) => { const at = css.indexOf(`\n${sel} {`); return at < 0 ? '' : css.slice(at + sel.length + 3, css.indexOf('}', at)); };
  eq([/display: none/.test(rule('.sl-needs')), /display: inline-block/.test(rule('.sl-row.sl-needs-input:not(.sl-current) .sl-needs')),
    /display: none/.test(rule('.sl-row.sl-needs-input:not(.sl-current) .sl-time')), /border-radius: 1em/.test(rule('.sl-needs'))], [true, true, true, true],
    'the pill shows, in place of the time, only on a waiting row that is not the current one; it is a rounded pill');
  eq(/\.sl-row\.sl-needs-input:hover \.sl-needs, \.sl-row\.sl-needs-input\.sl-hl \.sl-needs,[^{]*\{ display: none; \}/.test(css), true,
    'the hover buttons take its place as they take the time\'s');
};
