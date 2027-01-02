// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The search field of Codex Settings' MCP servers and Plugins (media/codex-settings.js keepSearchRow): a section drawn
 * again keeps the field being typed in, and the row it is in, where they are, so that the browser's history of the
 * typing that Undo and Redo go through stays with the field. Drawn as a letter is typed, a part drawn as the one in its
 * place already is stays that one, so that a letter that changes nothing the section shows changes no node of the page
 * and the letters typed stay one step of that history; a part that changed is the new one. Drawn for any other
 * reason, the row's tabs and every part are the new ones. A drawing of another search, or with none, is put in as it is.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const S = require('../../media/codex-settings.js');

const PAGE = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'codex-settings.js'), 'utf8');

/* The few DOM calls keepSearchRow makes, on a tree that counts how often each node is taken out of its parent and put
   into one. */
class Node {
  constructor(cls = '', tag = 'div', text = '') {
    this.cls = cls.split(' ').filter(Boolean);
    this.tagName = tag.toUpperCase();
    this.text = text;
    this.kids = [];
    this.parent = null;
    this.dataset = {};
    this.value = '';
    this.out = 0;
    this.in = 0;
  }
  get classList() { return { contains: (c) => this.cls.includes(c) }; }
  get children() { return this.kids.slice(); }
  get childNodes() { return this.kids.slice(); }
  get firstChild() { return this.kids[0] || null; }
  get nextSibling() { return this.parent ? this.parent.kids[this.parent.kids.indexOf(this) + 1] || null : null; }
  detach() { if (!this.parent) return; this.parent.kids.splice(this.parent.kids.indexOf(this), 1); this.parent = null; this.out++; }
  insertBefore(n, ref) {
    n.detach();
    this.kids.splice(ref ? this.kids.indexOf(ref) : this.kids.length, 0, n);
    n.parent = this;
    n.in++;
    return n;
  }
  append(...ns) { for (const n of ns) this.insertBefore(n, null); }
  remove() { this.detach(); }
  replaceWith(n) { const p = this.parent; const next = this.nextSibling; this.detach(); p.insertBefore(n, next); }
  isEqualNode(o) {
    return !!o && o.tagName === this.tagName && o.text === this.text && o.cls.join(' ') === this.cls.join(' ')
      && JSON.stringify(o.dataset) === JSON.stringify(this.dataset) && o.kids.length === this.kids.length && this.kids.every((k, i) => k.isEqualNode(o.kids[i]));
  }
  all() { return this.kids.flatMap((k) => [k, ...k.all()]); }
  querySelector(sel) {
    if (sel === '.tabs') return this.all().find((n) => n.cls.includes('tabs')) || null;
    if (sel === '.search input') return this.all().find((n) => n.tagName === 'INPUT' && n.parent && n.parent.cls.includes('search')) || null;
    throw new Error(`no such selector here: ${sel}`);
  }
}
/* A section's search row as tabsRow draws it: the tabs, then the field in its label. */
function row(search, tabs = 'MCPs 2') {
  const r = new Node('tabs-row');
  r.dataset.search = search;
  const find = new Node('search', 'label');
  find.append(new Node('', 'input'));
  r.append(new Node('tabs', 'div', tabs), find);
  return r;
}
/* `main` holding `nodes`, with the counts of their moves started afresh. */
function shown(nodes) {
  const main = new Node('main', 'main');
  main.append(...nodes);
  for (const n of [main, ...main.all()]) { n.out = 0; n.in = 0; }
  return main;
}
const moves = (main) => [main, ...main.all()].reduce((n, x) => n + x.out + x.in, 0);

test('a section drawn again with its search keeps the field being typed in where it is, with the new tabs and parts around it', () => {
  const was = [new Node('head'), row('mcp'), new Node('list')];
  const main = shown(was);
  const kept = was[1];
  const field = kept.querySelector('.search input');
  field.value = 'gam';
  const parts = [new Node('head'), row('mcp'), new Node('list'), new Node('list')];
  const tabs = parts[1].querySelector('.tabs');
  assert.equal(S.keepSearchRow(main, parts, (id) => (id === 'mcp' ? 'gam' : '')), true);
  assert.deepEqual(main.children, [parts[0], kept, parts[2], parts[3]], 'the new head and lists, around the row that was there');
  assert.equal(kept.querySelector('.search input'), field, 'the same field');
  assert.equal(field.out + kept.out + field.parent.out, 0, 'the field and the row it is in were never taken out of the page');
  assert.equal(kept.querySelector('.tabs'), tabs, 'the row has the new tabs');
  assert.equal(field.value, 'gam');
});

test('drawn as a letter is typed, a section that shows what it showed changes no node of the page', () => {
  const was = [new Node('head', 'header', 'MCP servers'), row('mcp'), new Node('group', 'div', 'Servers'), new Node('row', 'div', 'No MCP servers found')];
  const main = shown(was);
  const parts = [new Node('head', 'header', 'MCP servers'), row('mcp'), new Node('group', 'div', 'Servers'), new Node('row', 'div', 'No MCP servers found')];
  assert.equal(S.keepSearchRow(main, parts, () => 'gam', true), true);
  assert.deepEqual(main.children, was, 'every node the one that was there');
  assert.equal(moves(main), 0, 'none taken out or put in');
});

test('drawn as a letter is typed, only the parts that changed are the new ones, the row where it was', () => {
  const was = [new Node('head', 'header', 'MCP servers'), row('mcp'), new Node('row', 'div', 'alpha'), new Node('row', 'div', 'beta')];
  const main = shown(was);
  const parts = [new Node('head', 'header', 'MCP servers'), row('mcp'), new Node('row', 'div', 'alpha'), new Node('row', 'div', 'No MCP servers found')];
  assert.equal(S.keepSearchRow(main, parts, () => 'al', true), true);
  assert.deepEqual(main.children, [was[0], was[1], was[2], parts[3]]);
  assert.equal(was[1].out + was[1].in, 0, 'the row never moved');
  const counted = [new Node('head', 'header', 'MCP servers'), row('mcp', 'MCPs 3'), new Node('row', 'div', 'alpha'), parts[3]];
  const newTabs = counted[1].querySelector('.tabs');
  S.keepSearchRow(main, counted, () => 'al', true);
  assert.equal(main.children[1].querySelector('.tabs'), newTabs, 'tabs that changed are the new ones');
  const drawn = [new Node('head', 'header', 'MCP servers'), row('mcp', 'MCPs 3'), new Node('row', 'div', 'alpha'), new Node('row', 'div', 'No MCP servers found')];
  S.keepSearchRow(main, drawn, () => 'al');
  assert.deepEqual(main.children, [drawn[0], was[1], drawn[2], drawn[3]], 'drawn for another reason, every part the new one');
});

test('the kept field holds the section\'s words when they changed other than by typing', () => {
  const main = shown([row('plugins')]);
  main.children[0].querySelector('.search input').value = 'old';
  assert.equal(S.keepSearchRow(main, [row('plugins')], () => ''), true);
  assert.equal(main.children[0].querySelector('.search input').value, '');
});

test('a drawing of another section\'s search, or with no search, is not kept in', () => {
  const main = shown([new Node('head'), row('mcp')]);
  assert.equal(S.keepSearchRow(main, [new Node('head'), row('plugins')], () => ''), false, 'Plugins after MCP servers');
  assert.equal(S.keepSearchRow(main, [new Node('head'), new Node('form')], () => ''), false, 'a form in place of the list');
  assert.equal(S.keepSearchRow(shown([]), [row('mcp')], () => ''), false, 'nothing drawn yet');
});

test('the page draws through it, and its field\'s typing only draws the section again, as typing', () => {
  assert.match(PAGE, /if \(!keepSearchRow\(main, parts, \(id\) => state\.query\[id\] \|\| '', typing\)\) main\.replaceChildren\(\.\.\.parts\);/);
  assert.match(PAGE, /input\.addEventListener\('input', \(\) => \{ state\.query\[id\] = input\.value; draw\(true\); \}\);/);
  assert.match(PAGE, /r\.dataset\.search = id;/);
});
