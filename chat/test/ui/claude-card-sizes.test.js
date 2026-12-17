// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The sizes and inks of Claude Code's request and question cards as the Claude Code panel's new look draws them
 * (media/chat.css, media/claude-request-card.js folderParts, folderShown and paintFolder and their wiring in
 * media/chat.js paintFileCard). A file's request: the folder line at 12/13 of the chat's text, the folder taking the
 * room the counts leave it and wrapping after a slash, so that an edit's counts stay at the right end of its first line;
 * a long folder cut in its middle to "…" at its slashes, its box four lines high at most with the line above them
 * fading out, and, cut, taking the focus to show the whole folder in that height, scrolling. The question card: its
 * headers at 12/13 of the text and 28px high, the one shown in the strong ink, spaced by the head row's width; each
 * answer 48px high with its description (32px without), its name in a medium weight, its description at .93 of the
 * text, its round button 16px; the main button 28px high in a medium weight, held with a faint fill and no edge; 8px at
 * the card's sides on a page under 400px wide, and 10px above and below while it is not folded.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const RC = require('../../media/claude-request-card.js');
const { el, fakeEl, fire, fakeDocument } = require('./codex-fake-page');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');
/* The chat's text size the measures below are taken at, the usual one. */
const TEXT = 13;

/* The style sheet's rules in order: { media, selector, decl } for each selector of each rule, `media` the condition of
   the @media block it is in ('' for none), `decl` its declarations by property. */
function rulesOf(css) {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const out = [];
  const read = (body, media) => {
    let i = 0;
    while (i < body.length) {
      const open = body.indexOf('{', i);
      if (open < 0) break;
      const head = body.slice(i, open).trim();
      let depth = 1, j = open + 1;
      while (j < body.length && depth) { if (body[j] === '{') depth++; else if (body[j] === '}') depth--; j++; }
      const inner = body.slice(open + 1, j - 1);
      if (head.startsWith('@media')) read(inner, head.replace(/^@media\s*/, ''));
      else if (!head.startsWith('@')) {
        const decl = {};
        for (const part of inner.split(';')) {
          const at = part.indexOf(':');
          if (at > 0) decl[part.slice(0, at).trim()] = part.slice(at + 1).trim();
        }
        for (const selector of head.split(',').map((s) => s.trim().replace(/\s+/g, ' '))) out.push({ media, selector, decl });
      }
      i = j;
    }
  };
  read(text, '');
  return out;
}
const RULES = rulesOf(CSS);
/* The declarations rules with exactly `selector` give, later rules over earlier ones; outside any @media block unless
   `media` names one. */
function declOf(selector, media = '') {
  const got = {};
  for (const r of RULES) if (r.selector === selector && r.media === media) Object.assign(got, r.decl);
  return got;
}
/* A length in px of `value` at the chat's text size: 12px, 1.5 (of `font`), .93em (of `font`), or the calc of the chat's
   size by a fraction. */
function px(value, font = TEXT) {
  const v = String(value || '').trim();
  let m;
  if ((m = /^([\d.]+)px$/.exec(v))) return Number(m[1]);
  if ((m = /^([\d.]+)em$/.exec(v))) return Number(m[1]) * font;
  if ((m = /^([\d.]+)$/.exec(v))) return Number(m[1]) * font;
  if ((m = /^calc\(var\(--vscode-chat-font-size, 13px\) \* (\d+) \/ (\d+)\)$/.exec(v))) return (TEXT * Number(m[1])) / Number(m[2]);
  if (v === 'var(--vscode-chat-font-size, 13px)') return TEXT;
  if ((m = /^calc\(1em \+ (\d+)px\)$/.exec(v))) return font + Number(m[1]);
  throw new Error(`no length for "${v}"`);
}
const sides = (v) => { const p = String(v).split(/\s+/).map((x) => px(x)); return { top: p[0], right: p[1] ?? p[0], bottom: p[2] ?? p[0], left: p[3] ?? p[1] ?? p[0] }; };

/* A document for a folder box: the page part's, with elements to make and no window. */
const docOf = () => ({ ...fakeDocument(), createElement: (t) => fakeEl(t), defaultView: null });
/* What box `box` shows: its pieces, '|' for each place to wrap. */
const piecesOf = (box) => box.children[0].children.map((k) => (k.tagName === 'WBR' ? '|' : k.textContent));

/* The page's text from `from` up to `to`. */
function slice(from, to) {
  const a = PAGE.indexOf(from);
  const b = PAGE.indexOf(to, a + from.length);
  assert.ok(a > 0 && b > a, `the page has ${from.trim().slice(0, 60)}`);
  return PAGE.slice(a, b);
}

test('a folder is cut after each slash or backslash, the places its line may wrap', () => {
  assert.deepEqual(RC.folderParts('/local/runs/project'), ['/', 'local/', 'runs/', 'project']);
  assert.deepEqual(RC.folderParts('cards/a long folder/b'), ['cards/', 'a long folder/', 'b']);
  assert.deepEqual(RC.folderParts('C:\\work\\app'), ['C:\\', 'work\\', 'app']);
  assert.deepEqual(RC.folderParts('cards'), ['cards']);
  assert.deepEqual(RC.folderParts(''), []);
  assert.deepEqual(RC.folderParts(undefined), []);
});

test("the card draws its folder in those pieces with a break between each, its words unchanged, and draws it once", () => {
  const src = slice('  function paintFileCard(entry, file) {', '\n  /* The second answer of Claude Code');
  const document = docOf();
  const put = (node, text) => { if (node.textContent !== text) node.textContent = text; };
  const paint = new Function('el', 'document', 'put', 'RC', 'fill', `${src}\nreturn paintFileCard;`)(el, document, put, RC, () => {});
  const box = el('div');
  const entry = { cardDiff: el('div'), path: el('div'), what: el('div'), item: { request: { path: '/local/runs/project/app.py' } } };
  box.append(entry.cardDiff);
  const file = { folder: '/local/runs/project', effect: '', counts: { added: 1, removed: 1 }, note: '', version: '' };
  paint(entry, file);
  assert.equal(entry.fileDir.children.length, 1);
  assert.equal(entry.fileDir.children[0].className, 'cc-file-words', 'its words are in a span of their own in the box');
  assert.deepEqual(piecesOf(entry.fileDir), ['/', '|', 'local/', '|', 'runs/', '|', 'project']);
  assert.equal(entry.fileDir.textContent, '/local/runs/project', 'the folder reads as it is');
  assert.equal(entry.fileDir.getAttribute('role'), 'note');
  assert.equal(entry.fileDir.getAttribute('aria-label'), '/local/runs/project/app.py', 'it is read out as the whole path, its hover');
  assert.equal(entry.fileEffect.textContent, '+1 −1');
  const first = entry.fileDir.children[0].children[0];
  paint(entry, { ...file });
  assert.equal(entry.fileDir.children[0].children[0], first, 'drawn again with the same folder, the pieces stay as they were');
  paint(entry, { ...file, folder: 'cards' });
  assert.deepEqual(piecesOf(entry.fileDir), ['cards'], 'another folder is drawn afresh');
});

test("the folder line is at 12/13 of the chat's text; its folder shrinks and wraps, so an edit's counts stay at its right end", () => {
  const line = declOf('.cc-file-line');
  assert.equal(px(line['font-size']), 12, 'the line is at 12px for a 13px chat text, as the panel draws it');
  assert.equal(line['flex-wrap'], 'wrap');
  assert.equal(line['line-height'], '1.5', 'folder and counts on lines 1.5 high, the counts level with its first line');
  assert.equal(line['align-items'], undefined, 'the counts at the top of the line, beside the folder\'s first line');
  const dir = declOf('.cc-file-dir');
  assert.equal(dir.flex, '1 1 9em', 'the folder grows into the room left and can shrink below its words');
  assert.equal(dir['min-width'], '0');
  assert.equal(dir['overflow-wrap'], 'anywhere', 'a piece longer than the line still wraps');
  assert.equal(declOf('.cc-file-words')['text-wrap'], 'balance', 'its lines balanced, as the panel wraps a path');
  const effect = declOf('.cc-file-effect');
  assert.equal(effect['margin-left'], 'auto', "the counts sit at the line's right end");
  assert.equal(effect['max-width'], '100%');
  /* Neither an edit's counts nor a write's words take a line of their own: they go under the folder only when they do
     not fit beside it, a write's then starting at the line's left. */
  const below = RULES.filter((r) => /cc-file-effect/.test(r.selector) && r.decl['flex-basis'] === '100%').map((r) => r.selector);
  assert.deepEqual(below, []);
  assert.equal(declOf('.cc-file-line.has-words .cc-file-effect')['margin-left'], '0');
  assert.match(PAGE, /entry\.fileLine\.classList\.toggle\('has-words', !!file\.effect\);/, 'has-words marks a write that says what it does to the file');
});

test('a folder longer than 130 letters keeps its first 50 and last 80, "…" between them taking the names it cuts into', () => {
  assert.equal(RC.folderShown('cards/a/b'), 'cards/a/b', 'a short one is whole');
  const at130 = `${'a/'.repeat(64)}bc`;
  assert.equal(at130.length, 130);
  assert.equal(RC.folderShown(at130), at130, '130 letters are whole');
  const names = Array.from({ length: 12 }, (_, i) => `the_level_${String(i + 1).padStart(2, '0')}_of_it`);
  const long = ['cards', 'deep', ...names].join('/');
  const shown = RC.folderShown(long);
  assert.equal(shown, 'cards/deep/the_level_01_of_it/the_level_02_of_it/…/the_level_09_of_it/the_level_10_of_it/the_level_11_of_it/the_level_12_of_it');
  assert.ok(Array.from(shown).length <= 131, 'no longer than the letters kept and the "…"');
  /* Head and tail as cut at 50 and 80 letters: the "…" grows to the slashes on either side. */
  assert.ok(long.startsWith(shown.slice(0, shown.indexOf('…'))) && long.endsWith(shown.slice(shown.indexOf('…') + 1)));
  const one = 'x'.repeat(200);
  assert.equal(RC.folderShown(one), `${'x'.repeat(50)}…${'x'.repeat(80)}`, 'with no slash to go to, it cuts where it counts');
  assert.equal(RC.folderShown(`C:\\${'name\\'.repeat(40)}end`).includes('\\…\\'), true, 'backslashes too');
  assert.equal(RC.folderWhole('/a…b'), '/a<U+2026>b', 'an ellipsis of its own is written as its code, not taken for the cut');
  assert.equal(RC.folderShown('/a…b'), '/a<U+2026>b');
});

test('a cut folder takes the focus; with it, it shows the whole folder in the height it had and scrolls by a line', () => {
  const doc = docOf();
  const box = el('span', 'cc-file-dir');
  const scrolled = [];
  box.scrollBy = (x, y) => scrolled.push(y);
  const names = Array.from({ length: 12 }, (_, i) => `the_level_${i + 1}_of_it`);
  const long = ['cards', ...names].join('/');
  RC.paintFolder(box, long, doc);
  const shown = RC.folderShown(long);
  assert.equal(box.textContent, shown, 'not focused, it shows the folder cut');
  assert.ok(shown.includes('/…/'));
  assert.equal(box.getAttribute('data-cut'), '', 'cut, it says so');
  assert.equal(box.tabIndex, 0, 'and takes the focus');
  fire(box, 'focus');
  assert.equal(box.textContent, long, 'with the focus it shows the whole folder');
  assert.equal(box.getAttribute('data-open'), '');
  assert.equal(box.style.height, '20px', 'in the height it had');
  assert.equal(piecesOf(box).filter((x) => x === '|').length, long.split('/').length - 1, 'still with a place to wrap after each slash');
  const down = fire(box, 'keydown', { key: 'ArrowDown' });
  const up = fire(box, 'keydown', { key: 'ArrowUp' });
  const other = fire(box, 'keydown', { key: 'a' });
  assert.deepEqual(scrolled, [18, -18], 'Down and Up scroll it by a line');
  assert.ok(down.prevented && up.prevented && !other.prevented, 'other keys are left to the card');
  fire(box, 'blur');
  assert.equal(box.textContent, shown, 'without the focus it is cut again');
  assert.equal(box.getAttribute('data-open'), null);
  assert.equal(box.style.height, '');
  RC.paintFolder(box, 'cards/short', doc);
  assert.equal(box.textContent, 'cards/short');
  assert.equal(box.getAttribute('data-cut'), null, 'a short folder that fits is not cut and does not say so');
});

test("a folder's box shows four lines at most, the three quarters of a line above them fading out, and scrolls once open", () => {
  const dir = declOf('.cc-file-dir');
  assert.equal(dir['--whole'], '6em');
  assert.equal(dir['max-height'], 'calc(var(--whole) + .75em)');
  const size = px(declOf('.cc-file-line')['font-size']);
  assert.equal((6 + 0.75) * size, 81, 'at 12px, 81px: four lines 18px high and three quarters of one');
  assert.equal(6 * size / (1.5 * size), 4);
  assert.equal(dir.overflow, 'hidden');
  assert.equal(dir.display, 'flex');
  assert.equal(dir['align-items'], 'flex-end', 'its last lines show, the folder\'s end');
  assert.equal(dir['mask-image'], 'linear-gradient(to top, black var(--whole), transparent calc(var(--whole) + 1em))');
  const open = declOf('.cc-file-dir[data-open]');
  assert.deepEqual([open['overflow-y'], open['mask-image'], open['align-items']], ['auto', 'none', 'flex-start'], 'open, it scrolls from its start with nothing faded');
  const ring = declOf('.cc-file-dir:focus-visible');
  assert.equal(ring.outline, 'var(--at-focus-outline, 1px solid var(--vscode-focusBorder))');
  assert.equal(ring['margin-left'], '-4px');
  assert.equal(ring['padding-left'], '4px');
  assert.match(PAGE, /RC\.paintFolder\(entry\.fileDir, file\.folder, document\);/, 'the card draws its folder through paintFolder');
  assert.match(PAGE, /RC\.paintFolder\(entry\.fileDir, '', document\);/, 'and stops watching it once the request is answered');
});

const TABS = '.question.cc-ask.cc-tabs';
test("the question card's headers are at 12/13 of the chat's text and 28px high, the one shown in the strong ink", () => {
  const tab = declOf(`${TABS} .q-tab`);
  const size = px(tab['font-size']);
  assert.equal(size, 12);
  const pad = sides(tab.padding);
  const height = pad.top + Number(tab['line-height']) * size + pad.bottom + px(tab['border-bottom'].split(' ')[0]);
  assert.ok(Math.abs(height - 28) <= 0.5, `a header is 28px high with its line: ${height}`);
  assert.equal(tab['font-weight'], '500');
  assert.equal(declOf(`${TABS} .q-tab.active`).color, 'var(--at-ink-strong)', 'the one shown is brighter than the others');
  assert.equal(declOf(`${TABS} .q-tab.active`)['border-bottom-color'], 'var(--vscode-panelTitle-activeBorder, var(--at-ink-strong))');
  assert.equal(tab.color, 'var(--vscode-foreground)', 'one not shown is in the text colour');
  const answered = declOf(`${TABS} .q-tab.answered`);
  assert.equal(answered.color, 'var(--at-ink-quiet, var(--muted))');
  assert.equal(answered['font-weight'], undefined, 'one answered keeps the medium weight');
  /* The rule for the one shown comes after the one for an answered header, so one shown and answered is strong. */
  const shownAt = RULES.findIndex((r) => r.selector === `${TABS} .q-tab.active` && r.decl.color);
  const answeredAt = RULES.findIndex((r) => r.selector === `${TABS} .q-tab.answered` && r.decl.color);
  assert.ok(shownAt > answeredAt);
  const label = declOf(`${TABS} .q-tab-label`);
  assert.equal(label['margin-block'], '-.3em');
  assert.equal(label['padding-block'], '.3em', "the name's low strokes are not cut on its short line");
  /* The smaller size is the tab's alone: the whole header row is not shrunk. */
  assert.equal(declOf('.question.cc-ask .q-tab')['font-size'], 'var(--small)');
});

test("the headers are 2px apart and 3% of the head row's width less 3px more after the first, from .3 to .9 of their text", () => {
  assert.equal(declOf(`${TABS} .q-card-head`)['container-type'], 'inline-size', 'the head row is what the width is of');
  assert.equal(declOf(`${TABS} .q-card-head .q-tabs`).gap, '2px');
  const next = declOf(`${TABS} .q-card-head .q-tab + .q-tab`);
  assert.equal(next['margin-left'], 'clamp(.3em, 3cqw - 3px, .9em)');
  const space = (row) => Math.min(Math.max(0.3 * 12, (3 * row) / 100 - 3), 0.9 * 12);
  assert.ok(Math.abs(space(1000) - 10.8) < 1e-9, 'a wide card: .9 of the 12px text');
  assert.ok(Math.abs(space(300) - 6) < 1e-9);
  assert.ok(Math.abs(space(150) - 3.6) < 1e-9, 'a narrow one: .3 of it');
});

const OPTION = `${TABS}:not(.settled) .q-field .q-option`;
test('an answer is 48px high with its description and 32px without, its name medium and its description at .93 of the text', () => {
  const o = declOf(OPTION);
  assert.equal(px(o['font-size']), TEXT, "an answer is at the chat's text size");
  const line = Number(o['line-height']) * TEXT;
  const pad = sides(o.padding);
  assert.deepEqual(pad, { top: 6, right: 8, bottom: 6, left: 8 });
  assert.equal(o['border-width'], '0', 'no frame takes room around it');
  const hint = declOf(`${OPTION} .q-hint`);
  const hintSize = px(hint['font-size']);
  assert.ok(Math.abs(hintSize - 12.09) < 0.01, `the description is at .93 of the text: ${hintSize}`);
  const hintLine = Number(hint['line-height']) * hintSize;
  const withHint = pad.top + line + hintLine + pad.bottom;
  const without = pad.top + line + pad.bottom;
  assert.ok(Math.abs(withHint - 48) <= 0.5, `an answer with its description is 48px high: ${withHint}`);
  assert.ok(Math.abs(without - 32) <= 0.5, `Other, with none, is 32px high: ${without}`);
  assert.equal(hint.color, 'var(--at-ink-quiet, var(--muted))');
  const name = declOf(`${OPTION} > input:where([type]):not(.q-other) + span`);
  assert.equal(name['font-weight'], '500');
  assert.equal(name.color, 'var(--at-ink-read, var(--vscode-foreground))', 'the name in the read ink, brighter than the text');
  assert.equal(declOf(`${OPTION} > input:where([type]):checked + span`).color, 'var(--at-ink-strong, var(--vscode-foreground))');
  assert.equal(o['border-radius'], '6px');
});

test('its round button is 16px at the usual size, beside its name, the number and the button each 6px apart', () => {
  const o = declOf(OPTION);
  assert.equal(o['--q-mark'], 'max(16px, round(calc(var(--vscode-chat-font-size, 13px) * 1.1), 2px))');
  const mark = Math.max(16, Math.round((TEXT * 1.1) / 2) * 2);
  assert.equal(mark, 16, 'round(14.3, 2px) is 14px, under the 16px least');
  assert.equal(o['grid-template-columns'], 'max(16px, .7em) var(--q-mark) minmax(0, 1fr)');
  assert.equal(o['column-gap'], '6px');
  const input = declOf(`${OPTION} > input:not(.q-other)`);
  assert.equal(input['box-sizing'], 'border-box', 'its edge is inside its 16px');
  assert.equal(input.width, 'var(--q-mark)');
  assert.equal(input.height, 'var(--q-mark)');
  assert.equal(input['grid-row'], '1', "on its name's line, not between the name and the description");
  assert.equal(input['align-self'], 'start');
  assert.equal(input.margin, 'calc(var(--vscode-chat-font-size, 13px) * .75 - var(--q-mark) / 2) 0 0', "centred on the name's line, 1.5 of the text high");
  const num = declOf(`${OPTION} > .q-num`);
  assert.equal(num['grid-row'], '1');
  assert.equal(num['text-align'], 'center');
  /* Answer words start where the panel's do: 8px in, 16px of number, 6px, 16px of button, 6px. */
  assert.equal(8 + 16 + 6 + mark + 6, 52);
  const picked = declOf(`${OPTION} > input[type="radio"]:checked`);
  assert.match(picked.background, /var\(--at-main-button-text\) 0 40%, var\(--at-main-button-fill\)/, 'picked, filled as the main button with a dot 40% across');
});

test('the main button is 28px high in a medium weight; held, a faint fill with no edge, and dashed in a high contrast theme', () => {
  const b = declOf(`${TABS} .perm-actions button.q-submit`);
  const border = 1; /* .perm-actions button's own border */
  assert.match(CSS, /\.perm-actions button, \.q-option \{[^}]*border: 1px solid var\(--rule\);/);
  const height = border + px(b['padding-top']) + px(b['line-height']) + px(b['padding-bottom']) + border;
  assert.equal(height, 28);
  assert.equal(b['font-weight'], '500');
  const held = declOf(`${TABS} .perm-actions button.q-submit:disabled`);
  assert.equal(held.background, 'color-mix(in srgb, var(--at-fill-control) 55%, transparent)');
  assert.equal(held['border-color'], 'transparent');
  assert.equal(held.outline, 'none');
  assert.equal(held['font-weight'], undefined, 'held, it keeps the medium weight');
  const contrast = declOf(`body.vscode-high-contrast ${TABS} .perm-actions button.q-submit:disabled`);
  assert.equal(contrast.outline, '1px dashed var(--at-box-border)');
  assert.equal(contrast.background, 'none');
});

test("the card keeps 8px at its sides on a page under 400px wide and 12px on a wider one", () => {
  const narrow = declOf(`${TABS}.docked`);
  assert.equal(narrow['padding-left'], '8px');
  assert.equal(narrow['padding-right'], '8px');
  const wide = declOf(`${TABS}.docked`, '(min-width: 400px)');
  assert.equal(wide['padding-left'], '12px');
  assert.equal(wide['padding-right'], '12px');
  /* The rule it overrides, for every docked card. */
  assert.equal(declOf('.question.cc-ask.docked').padding, '8px 12px 6px');
  const open = declOf(`${TABS}.docked:not(.q-folded)`);
  assert.equal(open['padding-top'], '10px', '10px above while it is not folded');
  assert.equal(open['padding-bottom'], '10px');
  assert.equal(narrow['padding-top'], undefined, 'folded, its 4px above and below are claude-folded-ask.css\'s');
});
