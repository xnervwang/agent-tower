// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A file's call row on a Claude Code page names the file and then, in grey, its folder (media/chat.js, media/tool-file-row.js),
 * as the Claude Code panel's new look takes both from the call's file_path however long it is. The page splits a row
 * only while the row's words start with the file's path, so a path longer than 200 characters, the cut of other words
 * (view-model oneLine), has to stay whole in them. Here with each kind of absolute path the program may give: a POSIX
 * one, a Windows one with a drive and backslashes, one with a drive and forward slashes, and a share's.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('../../src/ui/view-model');
const P = require('../../media/chat.js');
const FR = require('../../media/tool-file-row.js');

const NAME = 'notes.toml';

/* An absolute path of exactly `n` characters from `root`, its folders joined by `sep`, ending in NAME. */
function pathOf(root, sep, n) {
  const tail = `${sep}${NAME}`;
  let body = '';
  for (let i = 0; ; i++) {
    const rem = n - root.length - tail.length - body.length;
    if (rem <= 0) break;
    /* Too little room for a separator and a folder: the last folder's name takes it. */
    if (body && rem <= sep.length) { body += 'x'.repeat(rem); break; }
    const room = rem - (body ? sep.length : 0);
    body += (body ? sep : '') + `folder-${i}-of-the-monthly-expense-reports`.slice(0, Math.min(40, room));
  }
  return `${root}${body}${tail}`;
}

const KINDS = [
  { kind: 'a POSIX path', root: '/home/someone/', sep: '/' },
  { kind: 'a Windows path with backslashes', root: 'C:\\Users\\someone\\', sep: '\\' },
  { kind: 'a Windows path with forward slashes', root: 'C:/Users/someone/', sep: '/' },
  { kind: 'a share\'s path', root: '\\\\fileserver\\team-share\\', sep: '\\' },
];

const call = (s) => s.items.find((i) => i.kind === 'tool');
const after = (name, input) => vm.reduceAll([
  { type: 'ui.agent', engine: 'claude' },
  { type: 'turnStart', turnId: 't1', at: 1000 },
  { type: 'toolCall', id: 'c1', name, input, at: 1001 },
], vm.initialState(), 1001);

/* The file's name and folder the page puts on a row, as media/chat.js splits them: from the file's own path, while the
   row's words start with it. Null when the row would show its words whole. */
function split(item) {
  const where = item.file && item.file.path ? item.file.path : '';
  const said = item.summary || '';
  return where && said.startsWith(where) ? { ...P.pathParts(where), rest: said.slice(where.length) } : null;
}

test('the paths here are longer than the 200 characters other words are cut at', () => {
  for (const { kind, root, sep } of KINDS) {
    for (const n of [201, 260, 600]) {
      const p = pathOf(root, sep, n);
      assert.equal(p.length, n, `${kind} of ${n} characters`);
      assert.ok(p.startsWith(root) && p.endsWith(`${sep}${NAME}`), kind);
    }
  }
});

test('a Read, an Edit and a Write of a file whose path is longer than 200 characters keep the whole path as the row\'s words, with either slash', () => {
  for (const { kind, root, sep } of KINDS) {
    const file = pathOf(root, sep, 260);
    for (const [name, input] of [
      ['Read', { file_path: file }],
      ['Read', { file_path: file, offset: 40, limit: 20 }],
      ['Edit', { file_path: file, old_string: 'a', new_string: 'b', replace_all: false }],
      ['Write', { file_path: file, content: 'title = "notes"\n' }],
    ]) {
      const it = call(after(name, input));
      assert.equal(it.summary, file, `${kind}: ${name}'s words`);
      assert.equal(it.file.path, file, `${kind}: ${name}'s file`);
      assert.ok(!it.summary.endsWith('…'), `${kind}: ${name}'s words are not cut`);
    }
  }
});

test('such a row names the file and then its folder, split at the last slash of either kind', () => {
  for (const { kind, root, sep } of KINDS) {
    const file = pathOf(root, sep, 260);
    const parts = split(call(after('Read', { file_path: file })));
    assert.ok(parts, `${kind}: the row is split`);
    assert.equal(parts.name, NAME, `${kind}: the file's name, whole`);
    assert.equal(parts.dir, file.slice(0, -(sep.length + NAME.length)), `${kind}: its folder, whole`);
    assert.equal(parts.rest, '', `${kind}: nothing after the name`);
  }
});

test('such a folder from the root is written whole, breaking after each slash that ends a folder\'s name', () => {
  for (const { kind, root, sep } of KINDS) {
    const file = pathOf(root, sep, 300);
    const parts = split(call(after('Edit', { file_path: file, old_string: 'a', new_string: 'b' })));
    assert.ok(FR.isWhole(file, file), `${kind}: a path from the root is written whole`);
    const doc = makeDoc();
    const dir = doc.createElement('span');
    const words = FR.folderBox(dir, doc);
    FR.paintFolder(dir, words, parts.dir, true);
    assert.equal(words.textContent, parts.dir, `${kind}: the folder's words are the whole folder`);
    assert.equal(dir.title, parts.dir, `${kind}: its hover is the folder`);
    assert.ok(dir.hasAttribute('data-whole'), `${kind}: marked as written from the root`);
    const breaks = words.kids.filter((k) => k.tagName === 'WBR').length;
    assert.equal(breaks, parts.dir.split(/[\\/]+/).filter(Boolean).length - 1, `${kind}: a break after each folder's slash`);
  }
});

test('up to the longest path a file may have the row is split; past it the call names no file and its words are cut', () => {
  for (const { kind, root, sep } of KINDS) {
    const longest = pathOf(root, sep, 1024);
    assert.equal(split(call(after('Read', { file_path: longest }))).name, NAME, `${kind}: 1024 characters`);
    const past = pathOf(root, sep, 1025);
    const it = call(after('Read', { file_path: past }));
    assert.equal(it.file, undefined, `${kind}: 1025 characters name no file`);
    assert.equal(split(it), null, `${kind}: and the row is not split`);
  }
});

/* Just enough of a document for the module: elements that move between parents, with text, a title and attributes. */
function makeDoc() {
  const doc = {};
  const node = (tag) => {
    const n = { tagName: tag, ownerDocument: doc, parent: null, kids: [], attrs: {}, _text: '' };
    const detach = (k) => { if (k.parent) k.parent.kids.splice(k.parent.kids.indexOf(k), 1); k.parent = null; };
    Object.defineProperty(n, 'textContent', {
      get() { return n._text + n.kids.map((k) => k.textContent).join(''); },
      set(v) { for (const k of [...n.kids]) detach(k); n._text = String(v); },
    });
    Object.defineProperty(n, 'title', {
      get() { return n.attrs.title || ''; },
      set(v) { n.attrs.title = String(v); },
    });
    const asNode = (c) => (typeof c === 'string' ? Object.assign(node('#text'), { _text: c }) : c);
    n.append = (...cs) => { for (const c of cs.map(asNode)) { detach(c); c.parent = n; n.kids.push(c); } };
    n.replaceChildren = (...cs) => { for (const k of [...n.kids]) detach(k); n._text = ''; n.append(...cs); };
    n.setAttribute = (k, v) => { n.attrs[k] = String(v); };
    n.getAttribute = (k) => (k in n.attrs ? n.attrs[k] : null);
    n.removeAttribute = (k) => { delete n.attrs[k]; };
    n.hasAttribute = (k) => k in n.attrs;
    n.toggleAttribute = (k, on) => { if (on) n.attrs[k] = ''; else delete n.attrs[k]; return !!on; };
    return n;
  };
  doc.createElement = (tag) => node(tag.toUpperCase());
  return doc;
}

test('such a row\'s file name has no hover, as on the panel: its folder gives the rest of the path, however long', () => {
  const FL = require('../../media/claude-file-name-link.js');
  for (const { kind, root, sep } of KINDS) {
    const file = pathOf(root, sep, 260);
    for (const [name, input] of [
      ['Read', { file_path: file }],
      ['Edit', { file_path: file, old_string: 'a', new_string: 'b', replace_all: false }],
      ['Write', { file_path: file, content: 'title = "notes"\n' }],
    ]) {
      const it = call(after(name, input));
      assert.equal(FL.tipOf('Claude Code', name, it.file, false), '', `${kind}: ${name}'s file name has no hover`);
      assert.equal(split(it).dir, file.slice(0, -(sep.length + NAME.length)), `${kind}: ${name}'s folder holds the rest of the path`);
    }
  }
});
