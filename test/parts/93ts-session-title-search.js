// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A session row's title as the search is typed (src/page/session-row.js markTitle): once drawn, the title keeps its
 * nodes while the search grows a letter at a time, matched or not, and only their text changes, the match in its mark;
 * a fork's title in its two parts the same. A title that changes is drawn again. The browser ends a run of letters
 * typed in the search box as one step of Undo's history when the page's nodes change, and not when only their text
 * does, so a search typed letter by letter stays one step.
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

module.exports = async ({ eq, root }) => {
  /* A small DOM that tells a change of a node's children from a change of a text node's text. */
  const changes = [];
  class Text {
    constructor(d) { this.nodeType = 3; this.d = String(d); this.parentNode = null; }
    get data() { return this.d; }
    set data(v) { this.d = String(v); changes.push('text'); }
    get textContent() { return this.d; }
  }
  class El {
    constructor(tag) {
      this.nodeType = 1; this.tagName = String(tag).toUpperCase(); this.childNodes = []; this.parentNode = null;
      this.dataset = {}; this.style = {}; this.attrs = {}; this.className = '';
      const set = new Set();
      this.classList = { add: (c) => set.add(c), remove: (c) => set.delete(c), contains: (c) => set.has(c),
        toggle: (c, on) => { if (on === undefined) on = !set.has(c); if (on) set.add(c); else set.delete(c); return on; } };
    }
    get children() { return this.childNodes.filter((n) => n.nodeType === 1); }
    get firstChild() { return this.childNodes[0] || null; }
    append(...k) {
      for (let x of k) {
        if (x == null) continue;
        if (typeof x === 'string') x = new Text(x);
        if (x.parentNode) x.parentNode.childNodes.splice(x.parentNode.childNodes.indexOf(x), 1);
        x.parentNode = this;
        this.childNodes.push(x);
      }
      changes.push('nodes');
    }
    appendChild(x) { this.append(x); return x; }
    replaceChildren(...k) { this.textContent = ''; this.append(...k); }
    contains(n) { for (let a = n; a; a = a.parentNode) if (a === this) return true; return false; }
    get textContent() { return this.childNodes.map((c) => c.textContent).join(''); }
    set textContent(v) {
      for (const c of this.childNodes) c.parentNode = null;
      this.childNodes = v === '' ? [] : [Object.assign(new Text(v), { parentNode: this })];
      changes.push('nodes');
    }
    setAttribute(k, v) { this.attrs[k] = String(v); }
    removeAttribute(k) { delete this.attrs[k]; }
    getAttribute(k) { return this.attrs[k]; }
    addEventListener() {}
  }
  const document = { createElement: (t) => new El(t), createElementNS: (_, t) => new El(t), createTextNode: (t) => new Text(t), getElementById: () => null };
  const page = vm.createContext({ document });
  vm.runInContext(fs.readFileSync(path.join(root, 'src', 'page', 'session-row.js'), 'utf8'), page);
  const R = page.agentTowerSessionRow;

  let q = '';
  const paint = R.createRowPainter({ ...R.kit(document), themeColor: () => '', setLogo() {}, term: () => q, restricted: () => false, sig: () => '' });
  const drawn = (title) => {
    const r = paint.makeRow();
    paint.fillRow(r, { key: title, s: 'plain', id: 'a', title, time: '1m', dot: '', alive: true, badges: [] }, 'ungrouped');
    return r;
  };
  /* The title's words and the words in its marks, after typing each search of `searches`, with the changes made to
     the page's nodes meanwhile. */
  const typed = (r, searches) => searches.map((s) => {
    q = s;
    changes.length = 0;
    paint.markTitle(r);
    const t = r._p.title;
    const all = (n) => (n.childNodes || []).flatMap((c) => [c, ...all(c)]);
    return [t.textContent, all(t).filter((n) => n.tagName === 'MARK').map((m) => m.textContent).join('|'), changes.filter((c) => c === 'nodes').length];
  });

  const plain = drawn('alpha beta');
  eq(typed(plain, ['a', 'al', 'alp', 'alpha b', 'alpha bx', 'alpha b', '']), [
    ['alpha beta', 'a', 0], ['alpha beta', 'al', 0], ['alpha beta', 'alp', 0], ['alpha beta', 'alpha b', 0], ['alpha beta', '', 0],
    ['alpha beta', 'alpha b', 0], ['alpha beta', '', 0]],
  'a search typed a letter at a time, matching the title or not, changes the text of its words and of its mark alone');
  eq(typed(drawn('alpha beta'), ['g', 'ga', 'gam', 'gamm', 'gamma']).map(([, , n]) => n), [0, 0, 0, 0, 0], 'and one that never matches it changes none of its nodes');

  const fork = drawn('alpha beta (fork)');
  eq(typed(fork, ['ta', 'ta (', 'ta (fo', 'fork']), [
    ['alpha beta (fork)', 'ta|', 0], ['alpha beta (fork)', 'ta| (', 0], ['alpha beta (fork)', 'ta| (fo', 0], ['alpha beta (fork)', '|fork', 0]],
  'a fork\'s title in its two parts the same, a match across them marked in each');

  q = 'alp';
  changes.length = 0;
  plain._row.title = 'alpine';
  paint.markTitle(plain);
  eq([plain._p.title.textContent, changes.includes('nodes')], ['alpine', true], 'a title that changed is drawn again');
};
