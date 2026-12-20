// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex page's request card for a file change, drawn the way the other pages draw theirs with the Claude Code
 * panel's new look:
 *
 *   - the change's box on the card (claude-look.css .perm-diff, the left edges and text fills of its lines in
 *     claude-card-diff.css), held in the card together with the row under the box (claude-box-cap.css, chat.js
 *     ClaudeBoxCap.paint), and the panel's green and red set on the card for the box (claude-look.css --cc-diff-*,
 *     claude-error-ink.css);
 *   - for a change of one file, the line under the question with the file's folder and the counts of lines added and
 *     removed (chat.js OCFILE and paintOcFileLine, claude-look.css .cc-file-line and .cc-file-effect,
 *     claude-file-named.css);
 *   - the marks and line numbers of its change (claude-diff-colors.css), through selector items for the Codex card
 *     added to the rules that the other pages' cards share with their call rows (.tool-diff.cc-row);
 *   - the card narrowed on a low view (claude-view-under.css).
 *
 * On Claude Code and OpenCode pages each rule keeps its specificity: `[data-agent]` weighs the same as
 * `[data-look="panel"]`, and each item for a Codex page is an extra entry in a selector list, of the same weight
 * as the item beside it. A call's row on a Codex page (.tool-diff.cc-row) keeps its own rules.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const RC = require('../../media/claude-request-card.js');
const { el, fakeDocument } = require('./codex-fake-page');
const chatText = require('./page-text');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const read = (name) => fs.readFileSync(path.join(MEDIA, name), 'utf8');
const PAGE = chatText.script();
const NOT_CODEX = '[data-look="panel"]';
const CODEX = '[data-look="codex"]';
/* Whether selector `s` is an item for a Codex page alone. */
const codexItem = (s) => s.includes(CODEX) && !s.includes(NOT_CODEX);
/* The selectors of a rule's head, split at its commas outside brackets. */
function split(head) {
  const out = [];
  let depth = 0, from = 0;
  for (let i = 0; i < head.length; i++) {
    if (head[i] === '(' || head[i] === '[') depth++;
    else if (head[i] === ')' || head[i] === ']') depth--;
    else if (head[i] === ',' && !depth) { out.push(head.slice(from, i)); from = i + 1; }
  }
  out.push(head.slice(from));
  return out.map((x) => x.replace(/\s+/g, ' ').trim());
}

/* Every style rule in a sheet, including those inside @media and @supports, as its selectors and its declarations. */
function rules(css) {
  const out = [];
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const walk = (s) => {
    let i = 0;
    while (i < s.length) {
      const open = s.indexOf('{', i);
      if (open < 0) break;
      const head = s.slice(i, open).trim();
      let depth = 1, j = open + 1;
      while (j < s.length && depth) { if (s[j] === '{') depth++; else if (s[j] === '}') depth--; j++; }
      const body = s.slice(open + 1, j - 1);
      if (head.startsWith('@')) walk(body);
      else out.push({ sels: split(head), body });
      i = j;
    }
  };
  walk(text);
  return out;
}
const ruleOf = (css, sel) => rules(css).find((r) => r.sels.includes(sel));

/* A selector's weight [ids, classes and attributes and pseudo-classes, types], :is(), :not() and :has() weighing as
   their heaviest argument and :where() as nothing; enough for the selectors of these sheets. */
function weight(sel) {
  const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  const more = (a, b) => (a[0] - b[0] || a[1] - b[1] || a[2] - b[2]) >= 0;
  let w = [0, 0, 0];
  let s = sel.replace(/::-?[\w-]+/g, (m) => { w = add(w, [0, 0, 1]); return ''; });
  for (;;) {
    const m = /:(is|not|has|where)\(/.exec(s);
    if (!m) break;
    let depth = 1, j = m.index + m[0].length;
    while (j < s.length && depth) { if (s[j] === '(') depth++; else if (s[j] === ')') depth--; j++; }
    const inner = s.slice(m.index + m[0].length, j - 1);
    if (m[1] !== 'where') {
      const args = split(inner).map((a) => weight(a.replace(/^[>+~]\s*/, '')));
      w = add(w, args.reduce((a, b) => (more(a, b) ? a : b)));
    }
    s = s.slice(0, m.index) + ' ' + s.slice(j);
  }
  s = s.replace(/\[[^\]]*\]/g, () => { w = add(w, [0, 1, 0]); return ' '; });
  s = s.replace(/#[\w-]+/g, () => { w = add(w, [1, 0, 0]); return ' '; });
  s = s.replace(/\.[\w-]+/g, () => { w = add(w, [0, 1, 0]); return ' '; });
  s = s.replace(/:[\w-]+/g, () => { w = add(w, [0, 1, 0]); return ' '; });
  for (const t of s.split(/[\s>+~]+/)) if (/^[a-z]/i.test(t)) w = add(w, [0, 0, 1]);
  return w;
}

test('claude-look.css applies the file line, its counts and the change box on every page', () => {
  const look = read('claude-look.css');
  const parts = rules(look).flatMap((r) => r.sels).filter((s) => /\.cc-file-(line|effect)|\.perm-diff/.test(s));
  assert.ok(parts.length >= 13, 'the rules are there');
  assert.deepEqual(parts.filter((s) => s.includes(NOT_CODEX)), [], 'none of them leaves a Codex page out');
  for (const s of parts) assert.match(s, /^body(\.[\w-]+)*\[data-agent\] \.permission:not\(\.settled\) /, s);
  const box = ruleOf(look, 'body[data-agent] .permission:not(.settled) .perm-diff');
  assert.match(box.body, /border-radius:\s*8px/);
  assert.match(box.body, /background:\s*var\(--cc-card-well\) border-box/);
  assert.ok(ruleOf(look, 'body.vscode-high-contrast[data-agent] .permission:not(.settled) .perm-diff'), 'its contrast edge');
  assert.ok(ruleOf(look, 'body[data-agent] .permission:not(.settled) .cc-file-line'), 'the folder line');
  assert.ok(ruleOf(look, 'body.vscode-dark[data-agent] .permission:not(.settled) .cc-file-effect .n-del'), 'the counts lifted in a dark theme');
});

test('a Codex page\'s request card gets the panel\'s green and red, with the rules ranked against each other as on the other pages', () => {
  const look = read('claude-look.css');
  const pairs = [
    ['body[data-look="codex"] .permission', 'body[data-look="panel"]', '--cc-added-text'],
    ['body.vscode-dark[data-look="codex"] .permission', 'body.vscode-dark[data-look="panel"]', '--cc-removed-text'],
    ['body.vscode-light[data-look="codex"] .permission', 'body.vscode-light[data-look="panel"]', '--cc-added-text'],
    ['body[data-ground="editor"][data-look="codex"] .permission', 'body[data-ground="editor"][data-look="panel"]', '--cc-diff-del'],
    ['body.vscode-high-contrast:not(.vscode-high-contrast-light)[data-look="codex"] .permission', 'body.vscode-high-contrast:not(.vscode-high-contrast-light)[data-look="panel"]', '--cc-removed-text'],
  ];
  const held = pairs.map(([codex, other, prop]) => {
    const r = rules(look).find((x) => x.sels.includes(other) && x.body.includes(prop + ':'));
    assert.ok(r, `${other} sets ${prop}`);
    assert.ok(r.sels.includes(codex), `${codex} beside it`);
    return [weight(codex), weight(other)];
  });
  /* Each later rule of the five outweighs or ties an earlier one on a Codex card as it does on another page's body. */
  const cmp = (a, b) => Math.sign(a[0] - b[0] || a[1] - b[1] || a[2] - b[2]);
  for (let i = 0; i < held.length; i++) for (let j = i + 1; j < held.length; j++) {
    assert.equal(cmp(held[j][0], held[i][0]), cmp(held[j][1], held[i][1]), `rules ${i} and ${j}`);
  }
  const ink = read('claude-error-ink.css');
  for (const sel of ['body[data-look="codex"] .permission', 'body.vscode-dark[data-look="codex"] .permission', 'body.vscode-light[data-look="codex"] .permission',
    'body.vscode-high-contrast-light[data-look="codex"] .permission', 'body.vscode-high-contrast:not(.vscode-high-contrast-light)[data-look="codex"] .permission']) {
    const r = ruleOf(ink, sel);
    assert.ok(r && /--cc-error(-text)?:/.test(r.body), `the error ink on ${sel}`);
  }
  assert.ok(!rules(ink).some((r) => r.sels.some((s) => codexItem(s) && s.includes('.turn-error'))), 'a Codex page\'s failed turn keeps its own');
});

test('claude-card-diff.css draws the lines of a request card\'s change box on a Codex page, but not its call rows', () => {
  const css = read('claude-card-diff.css');
  const codex = rules(css).flatMap((r) => r.sels.filter(codexItem).map((s) => ({ s, r })));
  assert.ok(codex.length >= 10, 'the Codex items are there');
  for (const { s, r } of codex) {
    assert.ok(s.includes('.perm-diff'), `${s} is a request card's`);
    assert.ok(!s.includes('.cc-row') && !/\.tool-diff\b/.test(s), `${s} is not a call row's`);
    /* This Codex item weighs the same as the other pages' item it pairs with in the same rule; the Codex items and the
       other pages' items are in the same order. */
    const other = r.sels.filter((x) => x.includes(NOT_CODEX))[r.sels.filter(codexItem).indexOf(s)];
    assert.ok(other, `${s} sits beside the other pages' item`);
    assert.deepEqual(weight(s), weight(other), s);
  }
  assert.ok(ruleOf(css, 'body[data-agent] .perm-diff > .diff-rows > .diff-row:is(.d-add, .d-del, .d-ctx)'), 'the lines 10px in');
  assert.ok(ruleOf(css, 'body.vscode-dark[data-agent] .permission .perm-diff .diff-row:is(.d-add, .d-del, .d-ctx)'), 'the lines lifted in a dark theme');
  assert.ok(ruleOf(css, 'body[data-look="panel"] .md pre code'), 'the rule for reply code leaves a Codex page out');
});

test('claude-diff-colors.css draws the marks and line numbers of a request card\'s change on a Codex page, but not its call rows', () => {
  const css = read('claude-diff-colors.css');
  const all = rules(css);
  const codex = all.flatMap((r) => r.sels.filter((x) => x.includes(CODEX) && !x.includes(NOT_CODEX)).map((s) => ({ s, r })));
  assert.ok(codex.length >= 6, 'the Codex items are there');
  for (const { s, r } of codex) {
    assert.ok(/\.perm-diff\b/.test(s) && !/\.tool-diff\b|\.tool-state|\.focus-line/.test(s), `${s} is a request card's`);
    const other = r.sels.filter((x) => x.includes(NOT_CODEX))[r.sels.filter((x) => x.includes(CODEX) && !x.includes(NOT_CODEX)).indexOf(s)];
    assert.ok(other, `${s} sits beside the other pages' item`);
    assert.deepEqual(weight(s), weight(other), s);
  }
  for (const sel of ['body.vscode-dark[data-agent] .permission .perm-diff:not(.not-applied) .d-add .diff-sign', 'body.vscode-light[data-agent] .permission .perm-diff:not(.not-applied) .d-del .diff-sign',
    'body[data-agent] .permission .perm-diff.not-applied :is(.d-add, .d-del) .diff-sign', 'body[data-agent] .permission .perm-diff :is(.d-add, .d-del) .diff-n']) {
    assert.ok(ruleOf(css, sel), `${sel} on every page's card`);
  }
  assert.ok(!all.some((r) => r.sels.some((x) => x.includes(CODEX) && !x.includes(NOT_CODEX) && /\.tool-state|\.focus-line/.test(x))), 'no Codex item touches a call row\'s .tool-state or .focus-line');
});

test('claude-box-cap.css, claude-view-under.css and claude-file-named.css apply on every page', () => {
  for (const sheet of ['claude-box-cap.css', 'claude-view-under.css', 'claude-file-named.css']) {
    const all = rules(read(sheet)).flatMap((r) => r.sels);
    assert.ok(all.length > 0, sheet);
    assert.deepEqual(all.filter((s) => s.includes('Codex')), [], `${sheet} leaves no page out`);
    for (const s of all) assert.match(s, /^body(\.[\w-]+|:not\(\.[\w-]+\))*\[data-agent\]( |$)/, `${sheet}: ${s}`);
  }
  const cap = read('claude-box-cap.css');
  assert.match(ruleOf(cap, 'body[data-agent] .permission:not(.settled) > .perm-diff').body, /max-height:\s*calc\(min\(var\(--view, 100vh\) \* \.4/);
  assert.ok(ruleOf(cap, 'body[data-agent] .permission:not(.settled):not(.folded) > .box-row'), 'the row under the box');
  const under = read('claude-view-under.css');
  assert.ok(ruleOf(under, 'body[data-agent] .permission:not(.settled)[data-view-under~="600"]'), 'the card narrowed under 600');
  assert.ok(ruleOf(under, 'body[data-agent] .permission:not(.settled)[data-view-under~="400"] > .perm-diff'), 'its change box under 400');
});

test('chat.js holds a Codex page\'s change box in its card and draws the card\'s file line', () => {
  assert.match(PAGE, /\n\s*if \(window\.ClaudeBoxCap\) window\.ClaudeBoxCap\.paint\(entry\.el, document\);/, 'the box is held in its card on every page');
  assert.doesNotMatch(PAGE, /LOOK === 'panel' && window\.ClaudeBoxCap\) window\.ClaudeBoxCap\.paint/);
  assert.match(PAGE, /const OCFILE = \(CAPS\.has\('acpRequests'\) \|\| AGENT === 'Codex'\) && window\.ClaudeRequestCard \? window\.ClaudeRequestCard : null;/);
  assert.match(PAGE, /const cxFileAsks = hook\('fileLineAsks'\);\n\s*if \(OCFILE\) paintOcFileLine\(entry, \(NEW_LOOK \|\| \(cxFileAsks \? cxFileAsks\(\) : false\)\) && !decided \? req : \{\}, change\);\n\s*else paintFileCard\(entry, file\);/,
    'NEW_LOOK is off on a Codex page, yet its card gets the file line');
  /* A Claude Code page uses its own painter (RC.fileCard). */
  assert.match(PAGE, /const RC = AGENT === 'Claude Code' && window\.ClaudeRequestCard \? window\.ClaudeRequestCard : null;/);
});

/* Runs chat.js paintOcFileLine from the page's own source with stand-in elements, for a conversation in /w. */
function painter() {
  const a = PAGE.indexOf('  function paintOcFileLine(entry, req, change) {');
  const b = PAGE.indexOf('\n  }\n', a) + 4;
  assert.ok(a > 0 && b > a, 'the page has paintOcFileLine');
  const document = { ...fakeDocument(), createElement: (t) => el(t), defaultView: null };
  const inFolder = (p) => (p.startsWith('/w/') ? p.slice(3) : p);
  return new Function('el', 'document', 'OCFILE', 'inFolder', 'winCwds', `${PAGE.slice(a, b)}\nreturn paintOcFileLine;`)(el, document, RC, inFolder, []);
}

test('a Codex change of one file has the folder line with the counts of lines added and removed; a change of several files has none', () => {
  const paint = painter();
  const card = () => { const entry = { cardDiff: el('div') }; el('div').append(entry.cardDiff); return entry; };
  const change = { rows: [{ k: '-', t: 'a', o: 1 }, { k: '+', t: 'b', n: 1 }, { k: '+', t: 'c', n: 2 }], added: 2, removed: 1 };
  const one = card();
  paint(one, { kind: 'edit', tool: 'apply_patch', path: '/w/src/lib/card.js', summary: 'Edit /w/src/lib/card.js', files: [{ path: '/w/src/lib/card.js' }] }, change);
  assert.equal(one.fileLine.hidden, false, 'the line is drawn');
  assert.equal(one.fileDir.textContent, 'src/lib', 'the folder at the left');
  assert.equal(one.fileDir.title, '/w/src/lib/card.js', 'its hover is the whole path');
  assert.deepEqual(one.fileEffect.children.filter((c) => c.className).map((c) => [c.className, c.textContent]), [['n-add', '+2'], ['n-del', '\u22121']],
    'the counts in the panel\'s green and red, a minus sign before the lines removed');
  paint(one, {}, null);
  assert.equal(one.fileLine.hidden, true, 'none once the request is answered');
  const many = card();
  paint(many, { kind: 'edit', tool: 'apply_patch', path: '/w/a.js', summary: 'Edit /w/a.js, /w/b.js', files: [{ path: '/w/a.js' }, { path: '/w/b.js' }] }, change);
  assert.equal(many.fileLine, undefined, 'a change of several files has no folder line: its box names each file');
  const command = card();
  paint(command, { kind: 'command', command: 'ls' }, null);
  assert.equal(command.fileLine, undefined, 'a command has no such line');
});

test('a change box that Codex hides in the everyday detail mode releases the row it held under it', () => {
  const timeline = read('codex-timeline.js');
  const at = timeline.indexOf('    function paintPermission(entry, item) {');
  const body = timeline.slice(at, timeline.indexOf('\n    }\n', at));
  assert.match(body, /if \(entry\.cardDiff && asks\.edit\) \{\n\s*entry\.cardDiff\.hidden = true;[\s\S]*?if \(cap && entry\.el\.ownerDocument\) cap\.paint\(entry\.el, entry\.el\.ownerDocument\);\n\s*\}/);
  /* That paint releases the hidden box and removes its row (claude-box-cap.js paint, releaseBox). */
  const cap = read('claude-box-cap.js');
  /* The other pages hold a box of fields the same way as the change box. */
  assert.match(cap, /const list = box && !box\.hidden \? box\.querySelector\(':scope > \.diff-rows'\) : null;\n[\s\S]{0,300}?const shown = list \? box : [^;\n]+;\n\s*if \(shown !== s\.box\) \{ releaseBox\(s\);/);
  assert.match(cap, /function releaseBox\(s\) \{[\s\S]*?s\.row\.remove\(\);/);
  /* chat.js holds the box (ClaudeBoxCap.paint) before Codex's painter paints the request (CT.paintItem). */
  assert.ok(PAGE.indexOf('if (window.ClaudeBoxCap) window.ClaudeBoxCap.paint(entry.el, document);') < PAGE.indexOf('    if (CT) CT.paintItem(entry, item);'));
});

test('Codex\'s sheets and timeline draw no change box on the request card', () => {
  for (const sheet of fs.readdirSync(MEDIA).filter((f) => /^codex-.*\.css$/.test(f))) {
    const css = read(sheet).replace(/\/\*[\s\S]*?\*\//g, '');
    assert.doesNotMatch(css, /\.perm-diff|\.cc-file-(line|effect|dir)|\.box-row|data-view-under/, `${sheet} leaves the card's box to the shared rules`);
  }
  const timeline = read('codex-timeline.js');
  assert.doesNotMatch(timeline, /cc-file-line|box-row|data-view-under/, 'the timeline draws no file line or box row of its own');
});
