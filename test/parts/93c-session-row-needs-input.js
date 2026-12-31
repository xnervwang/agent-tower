// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A row waiting for the user that is not the current one says Needs input where its time goes, as the Claude Code
 * panel's session row does (src/page/session-row.js, src/page/session-row.css); and the row's name for a screen reader
 * starts with what it is doing, Needs input for one waiting for the user, as that panel's row's name does.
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
  /* The time and the pill share one place at the row's end. */
  const end = meta.children.find((c) => c.className === 'sl-end') || { children: [] };
  const kids = end.children.map((c) => c.className);
  const pill = end.children.find((c) => c.className === 'sl-needs');
  const row = (needs) => ({ key: 'k', s: 'codex', id: 'a', title: 'A', time: '1m', dot: needs ? 'red' : '', needs, badges: [] });
  paint.fillRow(r, row(true), 'ungrouped');
  const waiting = r.classList.contains('sl-needs-input');
  const waitingName = r.getAttribute('aria-label');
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

  /* The row's name: what it is doing, then its title, the worktree it is in and its time, joined by commas. */
  eq([waitingName, r.getAttribute('aria-label')], ['Needs input, A, 1m', 'A, 1m'], 'a row says Needs input first while it waits for the user, and only then');
  const named = (fields) => {
    const x = paint.makeRow();
    paint.fillRow(x, { key: 'k', s: 'codex', id: 'a', title: 'Fix the parser', time: '3m', dot: '', badges: [], ...fields }, 'ungrouped');
    return x.getAttribute('aria-label');
  };
  eq([named({ dot: 'red', needs: true, here: true, stripe: 'here' }), named({ dot: 'green', needs: true, runs: true, unread: true })],
    ['Needs input, Fix the parser, 3m', 'Needs input, Fix the parser, 3m'], 'Needs input comes before running and unread');
  eq([named({ dot: 'green', runs: true, here: true, stripe: 'here' }),
    named({ dot: 'greenRing', runs: true, elsewhere: true, stripe: 'elsewhere', away: 'window' }),
    named({ dot: 'green', runs: true, elsewhere: true, stripe: 'elsewhere', away: 'terminal' }),
    named({ dot: 'green', runs: true, elsewhere: true, stripe: 'elsewhere', away: 'background' }),
    named({ dot: 'greenRing', runs: true, stripe: 'live' }), named({ runs: true, stripe: 'closed', unread: true })],
  ['Working in this window, Fix the parser, 3m', 'Working in another VS Code window, Fix the parser, 3m',
    'Working in a terminal or another program, Fix the parser, 3m', 'Working in the Agent Tower background process, Fix the parser, 3m',
    'Working in the background, Fix the parser, 3m', 'Working, Fix the parser, 3m'],
  'a running row says Working and where it runs, as the row\'s stripe and the icon at its end say it; running comes before unread');
  eq([named({ unread: true, here: true, stripe: 'here' }), named({ here: true, stripe: 'here' }), named({ elsewhere: true, stripe: 'elsewhere', away: 'window' }),
    named({ stripe: 'live' }), named({}), named({ stripe: 'closed' })],
  ['Unread, Fix the parser, 3m', 'Open in this window, Fix the parser, 3m', 'Open in another VS Code window, Fix the parser, 3m',
    'Open in the background, Fix the parser, 3m', 'Fix the parser, 3m', 'Fix the parser, 3m'],
  'one with a reply not read says Unread; one open but idle says where it is open; a closed idle one starts with its title');
  eq([named({ worktree: 'feature-x' }), named({ time: '' }), named({ title: 'Plan (fork #2)', time: '23d left', due: true })],
    ['Fix the parser, feature-x, 3m', 'Fix the parser', 'Plan (fork #2), 23d left'], 'the worktree goes after the title; a row with no time ends with its title');
  const acts = meta.children.find((c) => c.className === 'sl-actions').children;
  eq(acts.map((b) => [b.dataset.act, b.getAttribute('aria-label'), b.getAttribute('title')]),
    [['pin', 'Pin', undefined], ['unpin', 'Unpin', undefined], ['rename', 'Rename', undefined], ['archive', 'Archive', undefined], ['unarchive', 'Unarchive', undefined]],
    'the row\'s buttons keep their own names, and no title of the browser\'s');

  /* In the Conversations view a name on an element with no role may not be read: each section's rows are a list and
     each row an item of it, the Account & usage section's lines no list. */
  const listPage = fs.readFileSync(path.join(root, 'src', 'page', 'session-list-page.js'), 'utf8');
  eq([/const list = el\('div', 'sl-list'\);\n\s*list\.setAttribute\('role', 'list'\);/.test(listPage),
    /account\._p\.list\.className = 'sl-accounts';\n\s*account\._p\.list\.removeAttribute\('role'\);/.test(listPage),
    /if \(!r\) \{ r = makeRow\(\); r\.setAttribute\('role', 'listitem'\);/.test(listPage), (listPage.match(/makeRow\(\)/g) || []).length],
  [true, true, true, 1], 'the Conversations view makes each section\'s rows a list of listitems, and Account & usage no list');
};
