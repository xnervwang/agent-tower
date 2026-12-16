// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The chat page's anchors (CSS anchor positioning) in the page's own style sheets. A name given to a part that every
 * row of the log has would be looked up among all the rows' whenever the log is laid out, which in a long conversation
 * takes the page minutes or forever, so such a name is kept to its row: the rule that names the part is inside
 * @supports (anchor-scope: all), beside a rule there whose anchor-scope lists the name. A name given to a part the
 * page has once (a selector that ends in an element with an id, or in a child of one) needs no scope.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { STYLES } = require('../../src/ui/page-files');

const ROOT = path.join(__dirname, '..', '..');
const SCOPED = '@supports (anchor-scope: all)';

/* Each style rule of `css`: its selector list, its declarations and the preludes of the blocks around it. */
function nested(css) {
  const flat = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const out = [];
  const stack = [];
  let buf = '';
  for (const c of flat) {
    if (c === '{') { stack.push(buf.trim().replace(/\s+/g, ' ')); buf = ''; }
    else if (c === '}') {
      const prelude = stack.pop();
      if (buf.trim() && prelude !== undefined && !prelude.startsWith('@')) {
        const decls = {};
        for (const d of buf.split(';')) { const i = d.indexOf(':'); if (i > 0) decls[d.slice(0, i).trim()] = d.slice(i + 1).trim(); }
        out.push({ selector: prelude, decls, around: stack.slice() });
      }
      buf = '';
    } else buf += c;
  }
  return out;
}
/* Whether every selector of list `s` names a part the page has once: its last compound has an id, or it is a child
   (>) of one that has. */
function once(s) {
  return s.split(/,(?![^(]*\))/).every((one) => {
    const parts = one.trim().split(/\s*>\s*|\s+/);
    const last = parts[parts.length - 1];
    const before = parts[parts.length - 2] || '';
    return /#[\w-]/.test(last) || (/>\s*[^>]*$/.test(one) && /#[\w-]/.test(before));
  });
}

const sheets = STYLES.filter((e) => e[0] === 'media').map((e) => e[1]);

test('every anchor name the page\'s sheets give a part of each row is kept to the row, and given only where it can be', () => {
  let seen = 0;
  for (const file of sheets) {
    const all = nested(fs.readFileSync(path.join(ROOT, 'media', file), 'utf8'));
    for (const r of all.filter((x) => x.decls['anchor-name'])) {
      seen++;
      if (once(r.selector)) continue;
      assert.ok(r.around.includes(SCOPED), `${file}: ${r.selector} names ${r.decls['anchor-name']} outside ${SCOPED}`);
      const names = r.decls['anchor-name'].split(',').map((n) => n.trim());
      const scopes = all.filter((x) => x.decls['anchor-scope'] && x.around.includes(SCOPED))
        .flatMap((x) => x.decls['anchor-scope'].split(',').map((n) => n.trim()));
      for (const n of names) assert.ok(scopes.includes(n) || scopes.includes('all'), `${file}: ${n} (${r.selector}) is in no anchor-scope`);
    }
  }
  assert.ok(seen > 0, 'the sheets name anchors');
});

test('a Claude Code or OpenCode page\'s call row keeps the names of its end, its name and its folder to itself', () => {
  const all = nested(fs.readFileSync(path.join(ROOT, 'media', 'claude-row-look.css'), 'utf8'));
  const scope = all.find((r) => r.selector === 'body:not([data-agent="Codex"]) .tool-head' && r.decls['anchor-scope']);
  assert.ok(scope, 'a scope on the row');
  assert.deepEqual(scope.around, [SCOPED]);
  assert.deepEqual(scope.decls['anchor-scope'].split(',').map((n) => n.trim()).sort(), ['--row-end', '--row-folder', '--row-name']);
  const named = all.filter((r) => r.decls['anchor-name']).map((r) => r.decls['anchor-name']).sort();
  assert.deepEqual(named, ['--row-end', '--row-folder', '--row-name']);
});
