// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/* The Claude Code page follows the official panel's design for plan comments. A numbered pill follows the commented
   text. If the text ends mid-word, the pill goes at the end of the word. The pill reads as a single image. The card
   lists comments without a visible title, using numbered pills and curly quotation marks. When the plan has
   comments, "Tell Claude what to do instead" is the second answer button. The plan tab follows the panel's heading
   and text size, with an "Add comment" button and an orange plan icon (media/plan-notes.js, media/chat.js
   paintPlanNotes, media/chat.css, media/plan-preview.css, src/host/plan-preview.js). */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const PN = require('../../media/plan-notes.js');
const { PlanPreview } = require('../../src/host/plan-preview');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = chatText.script();
const CSS = chatText.style();
const NOTES = fs.readFileSync(path.join(ROOT, 'media', 'plan-notes.js'), 'utf8');
const TAB_CSS = fs.readFileSync(path.join(ROOT, 'media', 'plan-preview.css'), 'utf8');

/* A stand-in for a range end: one text node holding `text`, the range ending `at` characters into it. */
const endIn = (text, at) => ({ endContainer: { nodeType: 3, nodeValue: text }, endOffset: at });

test("when a comment ends inside a word, its number goes after the end of that word, up to 20 letters on in the same text", () => {
  const line = 'Add a simple hello() function in a new file';
  assert.equal(PN.wordRest(endIn(line, line.indexOf('function') + 3)), 5, 'fun|ction runs on to function');
  assert.equal(PN.wordRest(endIn('read the exporter and', 'read the expo'.length)), 4);
  assert.equal(PN.wordRest(endIn(line, line.indexOf('function') + 8)), 0, 'a whole word stays');
  assert.equal(PN.wordRest(endIn(line, 4)), 0, 'nor after a space');
  assert.equal(PN.wordRest(endIn(`ab${'c'.repeat(25)} d`, 2)), 0, 'a word going on for more than 20 letters stays cut');
  assert.equal(PN.wordRest(endIn('café au lait', 3)), 1, 'accented letters are letters');
  assert.equal(PN.wordRest({ endContainer: { nodeType: 1 }, endOffset: 0 }), 0, 'an end between elements stays');
  assert.match(NOTES, /const mark = body\.ownerDocument\.createElement\('span'\);\n\s*mark\.className = 'plan-note-mark';\n\s*mark\.textContent = String\(i \+ 1\);\n\s*mark\.setAttribute\('role', 'img'\);\n\s*mark\.setAttribute\('aria-label', `Comment \$\{i \+ 1\}\$\{words \? ` on \$\{words\}` : ''\}`\);/,
    'pills numbered from 1, read out as "Comment 1 on" their text, not a raised ① inside the word');
  assert.match(NOTES, /return r \? \{ start: n\.start, end: n\.end \+ wordRest\(r\) \} : null;/, 'its words lit to the end of the word too');
  assert.match(NOTES, /for \(const s of \[\.\.\.body\.querySelectorAll\('\.plan-note-mark'\)\]\) s\.remove\(\);/);
});

/* Just enough of a document for cardList. */
function fakeDoc() {
  const make = (tag) => {
    const e = { tagName: tag.toUpperCase(), className: '', textContent: '', title: '', type: '', attrs: {}, dataset: {}, children: [], listeners: {} };
    e.setAttribute = (k, v) => { e.attrs[k] = String(v); };
    e.getAttribute = (k) => (k in e.attrs ? e.attrs[k] : null);
    e.append = (...kids) => { e.children.push(...kids); };
    e.addEventListener = (type, fn) => { e.listeners[type] = fn; };
    return e;
  };
  return { createElement: make };
}
const textOf = (e) => (typeof e === 'string' ? e : e.textContent + e.children.map(textOf).join(''));

test("the card lists the comments as in the panel's new look: no title, numbered pills, curly quotes and an X for each", () => {
  const removed = [];
  const notes = [{ id: 'n1', selectedText: 'read the expo', comment: 'Name the columns' }, { id: 'n2', selectedText: 'x'.repeat(90), comment: 'Shorter' }];
  const box = PN.cardList(fakeDoc(), notes, (n) => removed.push(n.id));
  assert.equal(box.className, 'plan-notes numbered');
  const [list] = box.children;
  assert.deepEqual([list.getAttribute('role'), list.getAttribute('aria-label'), 'numbered' in list.dataset], ['group', 'Comments (2)', true], 'read as "Comments (2)"');
  assert.ok(!JSON.stringify(box, (k, v) => (k === 'listeners' ? undefined : v)).includes('plan-notes-title'), 'with no title shown');
  const rows = list.children;
  assert.equal(rows.length, 2);
  const [body, x] = rows[0].children;
  const [n, quote, said] = body.children;
  assert.deepEqual([n.className, n.textContent], ['plan-note-n', '1']);
  assert.equal(quote.textContent, '“read the expo”', 'in curly quotation marks, as selected');
  assert.equal(quote.title, '', 'a whole quote has no tooltip');
  assert.equal(said.textContent, 'Name the columns');
  assert.deepEqual([x.className, x.title, x.getAttribute('aria-label'), x.children[0].className], ['plan-note-remove', 'Remove comment', 'Remove comment 1', 'codicon codicon-close']);
  const cut = rows[1].children[0].children[1];
  assert.equal(cut.textContent, `“${'x'.repeat(80)}…”`, 'cut at 80 characters');
  assert.equal(cut.title, 'x'.repeat(90), 'the whole of it in the tooltip');
  assert.equal(rows[1].children[0].children[0].textContent, '2');
  rows[1].children[1].listeners.click({ stopPropagation() {} });
  assert.deepEqual(removed, ['n2']);
  assert.equal(textOf(rows[0]).includes('①'), false);
});

test('in the new look the page lists comments this way, and with comments the "Tell Claude what to do instead" box is answer 2', () => {
  assert.match(PAGE, /entry\.notesBox\.classList\.toggle\('numbered', NEW_LOOK\);\n\s*if \(NEW_LOOK\) entry\.notesBox\.replaceChildren\(\.\.\.PN\.cardList\(document, notes, \(n\) => noteRemove\(entry\.item\.requestId, n\.id\)\)\.childNodes\);/);
  assert.match(PAGE, /planDenyKey\(entry, notes\.length > 0\);/);
  assert.match(PAGE, /if \(commented\) \{\n\s*if \(!\('keyBeforeNotes' in entry\)\) entry\.keyBeforeNotes = entry\.denyKey;\n\s*entry\.denyKey = '2';/,
    'set to 2 when there are comments, each time the card is drawn, after commandKeys has numbered the answers');
  assert.match(PAGE, /const shown = entry\.denyKey \|\| '4';\n\s*if \(key && key\.textContent !== shown\) key\.textContent = shown;/, 'and back to 4 without');
  assert.match(PAGE, /if \(entry && entry\.denyKey === '2' && \/\^\[2-4\]\$\/\.test\(e\.key\)\) \{ if \(e\.key === '2' && !entry\.denyBox\.hidden && !entry\.denyBox\.disabled\) \{ e\.preventDefault\(\); entry\.denyBox\.focus\(\); \} return; \}/,
    '2 takes the focus to the box, 3 and 4 answer nothing');
});

test('with comments No says "Esc to send comments" while the focus is in the box, as the panel\'s new look words it, since Esc then sends them', () => {
  assert.match(PAGE, /const no = entry\.decide\.find\(\(b\) => b\.dataset\.decision === 'deny'\);\n\s*if \(no\) no\.toggleAttribute\('data-sends-comments', notes\.length > 0\);/,
    'the card marks its No while it has comments, and clears the mark without them');
  assert.match(PAGE, /const message = denies && !entry\.denyBox\.hidden \? P\.planFeedback\(words, notes\) : '';/, 'a denial with comments sends them');
  const LOOK = fs.readFileSync(path.join(ROOT, 'media', 'claude-look.css'), 'utf8');
  assert.match(rule(LOOK, 'body[data-look="panel"] .permission:not(.settled) .perm-actions:has(> .perm-deny-row:focus-within) > button[data-esc="Esc"][data-sends-comments]::after'),
    /content: "Esc to send comments";/);
  const plain = LOOK.indexOf('\nbody[data-look="panel"] .permission:not(.settled) .perm-actions:has(> .perm-deny-row:focus-within) > button[data-esc="Esc"]::after {');
  const sends = LOOK.indexOf('\nbody[data-look="panel"] .permission:not(.settled) .perm-actions:has(> .perm-deny-row:focus-within) > button[data-esc="Esc"][data-sends-comments]::after {');
  assert.ok(plain >= 0 && sends > plain, 'after "Esc to cancel", which it overrides');
});

/* All the declarations of `selector`'s rule in `css`. */
function rule(css, selector) {
  const at = css.indexOf(`\n${selector} {\n`);
  assert.ok(at >= 0, `a rule for ${selector}`);
  return css.slice(at, css.indexOf('\n}', at));
}

test('the pills, the list and the Add comment button look as they do in the panel', () => {
  const mark = rule(CSS, '.plan-note-mark');
  for (const d of ['display: inline;', 'margin: 0 2px 0 4px;', 'padding: 0.1em 0.42em;', 'border-radius: 0.75em;', 'background: var(--vscode-textLink-foreground);',
    'color: var(--vscode-editor-background);', 'font: 600 calc(var(--vscode-chat-font-size, 13px) * 0.85) / 1 var(--at-page-font);', 'vertical-align: 0.08em;', 'user-select: none;']) {
    assert.ok(mark.includes(d), `the mark: ${d}`);
  }
  assert.ok(!/line-height: 0;/.test(mark), 'not a raised character');
  assert.match(rule(CSS, 'body.vscode-high-contrast .plan-note-mark'), /background: var\(--at-main-button-fill\);\n\s*box-shadow: inset 0 0 0 1px var\(--vscode-contrastBorder\);/);
  const n = rule(CSS, '.plan-notes.numbered .plan-note-n');
  for (const d of ['position: absolute;', 'min-width: 1.5em;', 'padding-inline: 0.3em;', 'border-radius: 0.75em;', 'background: var(--vscode-textLink-foreground);', 'font-weight: 600;', 'line-height: 1.5;']) {
    assert.ok(n.includes(d), `the card's number: ${d}`);
  }
  assert.match(rule(CSS, '.plan-notes.numbered .plan-note'), /padding-left: 0;\n\s*border-left: none;/, 'no line down the comment');
  assert.match(rule(CSS, '.plan-notes.numbered .plan-note-body'), /padding-left: 2em;\n\s*color: var\(--at-ink-read\);/);
  assert.match(rule(CSS, '.plan-notes.numbered .plan-note-quote'), /color: var\(--at-ink-quiet\);[\s\S]*font-size: 0\.95em;\n\s*font-style: normal;/, 'the quote not italic');
  const btn = rule(CSS, 'body[data-look="panel"] .plan-note-btn');
  for (const d of ['padding: 4px 12px;', 'border: 1px solid transparent;', 'border-radius: 6px;', 'background: var(--at-main-button-fill);',
    'font: 600 var(--vscode-chat-font-size, 13px) / 1.4 var(--at-page-font);', 'white-space: nowrap;']) {
    assert.ok(btn.includes(d), `the Add comment button: ${d}`);
  }
  assert.match(rule(CSS, 'body.vscode-high-contrast[data-look="panel"] .plan-note-btn'), /border-color: var\(--vscode-contrastBorder\);\n\s*box-shadow: none;/);
});

test("the plan's tab: a head line over a hairline, its words 1px over the chat text", () => {
  const banner = rule(TAB_CSS, '#banner');
  for (const d of ['padding: 8px 0;', 'border: none;', 'border-bottom: 1px solid var(--at-hairline);', 'background: none;', 'font-size: var(--vscode-chat-font-size, 13px);']) {
    assert.ok(banner.includes(d), `the banner: ${d}`);
  }
  assert.ok(!/editorWidget-background/.test(banner), 'not a widget box');
  assert.match(rule(TAB_CSS, '#banner .banner-hint'), /display: inline-block;\n\s*color: var\(--at-ink-quiet\);\n\s*font-size: calc\(var\(--vscode-chat-font-size, 13px\) \* 12 \/ 13\);/);
  assert.match(rule(TAB_CSS, '#content'), /font-size: calc\(var\(--vscode-chat-font-size, 13px\) \+ 1px\);/);
});

test("a Claude Code plan's tab has Claude Code's orange plan icon, and another agent's plan tab has none", () => {
  const vscode = createFakeVscode();
  vscode.ViewColumn = { Beside: -2 };
  const tabs = [];
  vscode.window.createWebviewPanel = () => { const p = createFakePanel(); p.reveal = () => {}; tabs.push(p); return p; };
  const tab = new PlanPreview({ vscode, extensionUri: Uri.file(ROOT) });
  tab.show('r1', '# A plan\n');
  assert.equal(tabs.length, 1);
  const icon = tabs[0].iconPath;
  assert.ok(icon && /images\/tabs\/claude-plan\.svg$/.test(icon.path || icon.fsPath || String(icon)), `the icon: ${icon && (icon.path || icon.fsPath)}`);
  tab.view('Some plan', { untitled: 'Another agent’s plan' });
  assert.equal(tabs[0].iconPath, undefined, "another agent's plan keeps VS Code's");
  const svg = fs.readFileSync(path.join(ROOT, 'images', 'tabs', 'claude-plan.svg'), 'utf8');
  assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="2 2 16 16" fill="none" stroke="#d97757" stroke-width="1\.25"/);
  assert.match(fs.readFileSync(path.join(ROOT, '..', 'ThirdPartyNotices.txt'), 'utf8'), /chat\/images\/tabs\/claude-plan\.svg/, 'its source in the notices');
});
