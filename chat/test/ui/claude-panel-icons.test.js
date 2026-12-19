// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for the Claude Code panel's own icons, which Claude Code and OpenCode pages draw as masks
 * (media/claude-panel-icons.css). Each is the panel's drawing as it is, in a 16-unit square of round lines, 1.25 wide
 * at the regular size and 1.67 at the small one. The tests also cover the parts that show them: the small arrows after
 * "More" and "N more lines" on a request card and after "N more options" on a question card, the carets of the two
 * cards' fold buttons, the small caret of the second answer, the question card's cross, and the warning before the
 * untrusted folder's line and before the words about a command's unusual characters. None of them uses the icon
 * font's glyph; a Codex page keeps its own.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const css = require('./css-rules');
const { at } = require('./page-order');

const ROOT = path.join(__dirname, '..', '..');
const read = (f) => fs.readFileSync(path.join(ROOT, 'media', f), 'utf8');
const P = 'body:not([data-agent="Codex"])';

/* Each of the panel's 16-unit drawings from its icon table, with the stroke width the panel uses where the page shows
   that icon. */
const DRAWN = Object.freeze({
  '--cc-sign-arrow-down': ['1.67', "<path d='M8 2.625L8 13M12 9L8 13L4 9'/>"],
  '--cc-sign-arrow-up': ['1.67', "<path d='M8 13.375L8 3M4 7L8 3L12 7'/>"],
  '--cc-sign-caret-down': ['1.25', "<path d='M4 6L8 10L12 6'/>"],
  '--cc-sign-caret-up': ['1.25', "<path d='M4 10L8 6L12 10'/>"],
  '--cc-sign-caret-down-small': ['1.67', "<path d='M4 6L8 10L12 6'/>"],
  '--cc-sign-caret-up-small': ['1.67', "<path d='M4 10L8 6L12 10'/>"],
  '--cc-sign-chevron-right-small': ['1.67', "<path d='M6 4L10 8L6 12'/>"],
  '--cc-sign-x': ['1.25', "<path d='M3.625 3.62L12.375 12.38M12.375 3.62L3.625 12.38'/>"],
  '--cc-sign-warning': ['1.25', "<path d='M13.196 9.45L10.163 4.65L10.163 4.65C9.445 3.52 9.086 2.95 8.627 2.75C8.226 2.58 7.773 2.58 7.373 2.75C6.914 2.95 6.555 3.52 5.836 4.65L2.804 9.45C2 10.73 1.588 11.37 1.629 11.9C1.664 12.36 1.897 12.78 2.268 13.06C2.694 13.37 3.451 13.37 4.967 13.37L11.033 13.37C12.549 13.37 13.306 13.37 13.732 13.06C14.103 12.78 14.336 12.36 14.371 11.9C14.412 11.37 14 10.73 13.196 9.45Z'/>"
    + "<line x1='8' y1='6.13' x2='8' y2='7.88'/><circle cx='8' cy='10.5' r='0.375' fill='black'/>"],
});
const svgOf = (v) => decodeURIComponent(String(v || '').replace(/^url\("data:image\/svg\+xml,/, '').replace(/"\)$/, ''));
const want = (width, inner) => `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16' fill='none' stroke='black' stroke-width='${width}'`
  + ` stroke-linecap='round' stroke-linejoin='round'>${inner}</svg>`;

const ICONS = css.rulesOf(read('claude-panel-icons.css'));

test('each icon is the panel\'s drawing, in a 16-unit square of round lines whose width depends on its size', () => {
  const tokens = css.of(ICONS, 'body[data-agent]');
  assert.deepEqual(Object.keys(tokens).sort(), Object.keys(DRAWN).sort(), 'the icons and nothing else');
  for (const [name, [width, inner]] of Object.entries(DRAWN)) {
    assert.match(tokens[name], /^url\("data:image\/svg\+xml,%3Csvg [^"]*"\)$/, `${name} is a data: URL`);
    assert.equal(svgOf(tokens[name]), want(width, inner), name);
  }
  assert.deepEqual(ICONS.map((r) => r.selector), ['body[data-agent]'], 'set on every page, and nowhere else');
});

test('no other sheet draws these icons of its own, or the old drawings', () => {
  const sheets = fs.readdirSync(path.join(ROOT, 'media')).filter((f) => f.endsWith('.css') && f !== 'claude-panel-icons.css');
  for (const f of sheets) {
    const text = read(f);
    for (const name of Object.keys(DRAWN)) assert.doesNotMatch(text, new RegExp(`${name}:`), `${f} does not set ${name}`);
    assert.doesNotMatch(text, /--cc-more-sign|M8 2\.6L14\.4 13\.4H1\.6Z|d='M4 6l4 4 4-4'|d='M4 10l4-4 4 4'/, `${f} keeps none of the drawings these replace`);
  }
});

test('the sheet loads before the sheets that draw its icons', () => {
  assert.ok(at('claude-panel-icons.css') > 0);
  for (const f of ['claude-look.css', 'claude-command-cap.css', 'claude-box-cap.css', 'command-odd.css', 'claude-trust-line.css', 'claude-ask-room.css', 'claude-input-box.css', 'claude-model-more.css']) {
    assert.ok(at(f) > at('claude-panel-icons.css'), f);
  }
});

test('the notices name where the icons come from', () => {
  const notes = fs.readFileSync(path.join(ROOT, '..', 'ThirdPartyNotices.txt'), 'utf8');
  const part = notes.slice(notes.indexOf('Claude Code icons'));
  assert.match(part, /^Claude Code icons\n\nThe icons that chat\/media\/claude-panel-icons\.css holds/);
  for (const name of Object.keys(DRAWN)) assert.ok(part.includes(name), name);
  assert.match(part, /ArrowDown, ArrowUp,\s+CaretDown, CaretUp, X and Warning drawings of the icon table in webview\/index\.js[\s\S]*version 2\.1\.347/);
});

/* ---------- the rows under a box: "More", "N more lines", "N more options" ---------- */

/* A request card's command and field boxes look the same on every page; codex-101-all draws a Codex page's card that
   way. */
const ARROW = (more, arrow, page) => [`${page} .permission:not(.settled) .${more} > .${arrow}:is(.cc-arrow-down, .cc-arrow-up)`, `${page} .permission:not(.settled) .${more} > .${arrow}.cc-arrow-up`];
const SMALL = 'clamp(10px, round(down, var(--vscode-chat-font-size, 13px) - 1px, 2px), 24px)';

for (const [sheet, script, more, arrow, page] of [['claude-command-cap.css', 'claude-command-cap.js', 'cmd-more', 'cmd-more-arrow', 'body[data-agent]'], ['claude-box-cap.css', 'claude-box-cap.js', 'box-more', 'box-more-arrow', 'body[data-agent]']]) {
  test(`${more}: the arrow after its words is the panel's small arrow, down or up, in the quiet ink`, () => {
    const rules = css.rulesOf(read(sheet));
    const [both, up] = ARROW(more, arrow, page);
    const a = css.of(rules, both);
    assert.equal(a['--cc-arrow'], SMALL, '12px at the chat\'s 13px, as the panel\'s small icons');
    assert.deepEqual([a.display, a.width, a.height, a.color, a.background], ['inline-block', 'var(--cc-arrow)', 'var(--cc-arrow)', 'var(--cc-quiet)', 'currentColor']);
    assert.deepEqual([a.margin, a['vertical-align'], a.translate], ['0 -1px 0 3px', 'round(.3em - var(--cc-arrow) / 2, 1px)', '0 -1px'], 'placed as the panel places it');
    for (const k of ['mask', '-webkit-mask']) assert.equal(a[k], 'var(--cc-sign-arrow-down) center / 100% 100% no-repeat', k);
    for (const k of ['mask-image', '-webkit-mask-image']) assert.equal(css.of(rules, up)[k], 'var(--cc-sign-arrow-up)', k);
    assert.doesNotMatch(read(sheet), /more-arrow\.codicon/, 'no rule left for the icon font\'s arrow');
    assert.match(read(sheet), new RegExp(`@media \\(forced-colors: active\\) \\{\\s*${both.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} \\{\\s*forced-color-adjust: none;\\s*background: ButtonText;`));
    const src = fs.readFileSync(path.join(ROOT, 'media', script), 'utf8');
    assert.ok(src.includes(`s.arrow.className = w.arrow ? \`${arrow} cc-arrow-\${w.arrow}\` : '${arrow}';`), `${script} names the arrow down or up`);
    assert.doesNotMatch(src, /codicon-arrow/);
  });
}

test('the question card\'s "N more options" has the panel\'s small arrow in the quiet ink, at the panel\'s small icon size', () => {
  const rules = css.rulesOf(read('claude-ask-room.css'));
  const STEP = 'body[data-agent="Claude Code"] .question.cc-ask.cc-tabs .q-more-step';
  assert.equal(css.of(rules, STEP)['--q-icon'], SMALL);
  const a = css.of(rules, `${STEP} > .q-more-arrow`);
  assert.deepEqual([a.display, a.width, a.height, a.color, a.background, a.margin, a['vertical-align'], a.translate],
    ['inline-block', 'var(--q-icon)', 'var(--q-icon)', 'var(--at-ink-quiet)', 'currentColor', '0 -1px 0 3px', 'round(.3em - var(--q-icon) / 2, 1px)', '0 -1px']);
  assert.equal(a['font-size'], undefined, 'its .3em is measured in the words\' size, as the panel\'s icon measures it');
  for (const k of ['mask', '-webkit-mask']) assert.equal(a[k], 'var(--cc-sign-arrow-down) center / 100% 100% no-repeat', k);
  for (const k of ['mask-image', '-webkit-mask-image']) assert.equal(css.of(rules, `${STEP} > .q-more-arrow.cc-arrow-up`)[k], 'var(--cc-sign-arrow-up)', k);
  const src = fs.readFileSync(path.join(ROOT, 'media', 'claude-ask-room.js'), 'utf8');
  assert.ok(src.includes("mark.className = `q-more-arrow cc-arrow-${said.down ? 'down' : 'up'}`;"));
  assert.doesNotMatch(src, /codicon/);
});

/* ---------- the cards' buttons ---------- */

test('a request card\'s fold button: the panel\'s caret, down while open and up once folded', () => {
  const rules = css.rulesOf(read('claude-look.css'));
  const open = css.of(rules, 'body[data-agent] .permission:not(.settled) .perm-fold::before');
  for (const k of ['mask', '-webkit-mask']) assert.equal(open[k], 'var(--cc-sign-caret-down) center / 16px 16px no-repeat', k);
  const folded = css.of(rules, 'body[data-agent] .permission.folded:not(.settled) .perm-fold::before');
  for (const k of ['mask-image', '-webkit-mask-image']) assert.equal(folded[k], 'var(--cc-sign-caret-up)', k);
});

test('a request card\'s second answer: the panel\'s small caret', () => {
  const a = css.of(css.rulesOf(read('claude-look.css')), `${P} .permission:not(.settled) .perm-actions > button[data-decision] > .perm-more::before`);
  for (const k of ['mask', '-webkit-mask']) assert.equal(a[k], 'var(--cc-sign-caret-down-small) center / 100% 100% no-repeat', k);
  assert.deepEqual([a.width, a.height], [SMALL, SMALL]);
});

test('a question card\'s fold and cancel buttons: the panel\'s carets and cross over the icon font\'s glyphs, 16px in the button\'s colour', () => {
  const look = read('claude-look.css');
  const rules = css.rulesOf(look);
  const Q = `${P} .question.cc-ask.cc-tabs`;
  const both = css.of(rules, `${Q} :is(.q-card-fold, .q-card-close) > .codicon`);
  assert.deepEqual([both.width, both.height, both.background], ['16px', '16px', 'currentColor']);
  for (const k of ['mask', '-webkit-mask']) assert.equal(both[k], 'var(--cc-sign-caret-down) center / 100% 100% no-repeat', k);
  assert.equal(css.of(rules, `${Q} :is(.q-card-fold, .q-card-close) > .codicon::before`).content, 'none', 'the glyph is not drawn');
  for (const k of ['mask-image', '-webkit-mask-image']) {
    assert.equal(css.of(rules, `${Q} .q-card-fold > .codicon-chevron-up`)[k], 'var(--cc-sign-caret-up)', `${k}: up once folded`);
    assert.equal(css.of(rules, `${Q} .q-card-close > .codicon`)[k], 'var(--cc-sign-x)', `${k}: the cross`);
  }
  /* These rules come after the rule for both, at the same specificity, so they win over it. */
  const order = rules.map((r) => r.selector);
  for (const s of [`${Q} .q-card-fold > .codicon-chevron-up`, `${Q} .q-card-close > .codicon`]) {
    assert.deepEqual(css.specificity(s), css.specificity(`${Q} :is(.q-card-fold, .q-card-close) > .codicon`), s);
    assert.ok(order.indexOf(s) > order.indexOf(`${Q} :is(.q-card-fold, .q-card-close) > .codicon`), s);
  }
  /* The glyph comes from the icon font's own rule (`.codicon-chevron-down:before`), and the rule that hides it is far
     more specific. */
  assert.ok(css.compare(css.specificity(`${Q} :is(.q-card-fold, .q-card-close) > .codicon::before`), css.specificity('.codicon-chevron-down::before')) > 0);
  assert.match(look, /@media \(forced-colors: active\) \{\s*body:not\(\[data-agent="Codex"\]\) \.question\.cc-ask\.cc-tabs :is\(\.q-card-fold, \.q-card-close\) > \.codicon \{\s*forced-color-adjust: none;\s*background: ButtonText;/);
});

/* ---------- warnings ---------- */

test('the untrusted folder\'s line has the panel\'s warning sign at the size used beside words, centred on the first line, in the warning colour', () => {
  const sheet = read('claude-trust-line.css');
  const rules = css.rulesOf(sheet);
  const I = `${P} #dock > .trust-line > .codicon`;
  const a = css.of(rules, I);
  assert.deepEqual([a.width, a.height, a.color, a.background], ['var(--cc-icon)', 'var(--cc-icon)', 'var(--cc-warning-mark)', 'currentColor']);
  assert.equal(a['--above'], 'round((var(--cc-trust-line-height) - var(--cc-icon)) / 2, 1px)');
  assert.equal(a.margin, 'var(--above) 0 calc(var(--cc-trust-line-height) - var(--cc-icon) - var(--above))', 'its line\'s height in all');
  for (const k of ['mask', '-webkit-mask']) assert.equal(a[k], 'var(--cc-sign-warning) center / 100% 100% no-repeat', k);
  assert.equal(css.of(rules, `${I}::before`).content, 'none', 'the glyph is not drawn');
  assert.equal(a['font-size'], undefined);
  assert.match(sheet, /@media \(forced-colors: active\) \{\s*body:not\(\[data-agent="Codex"\]\) #dock > \.trust-line > \.codicon \{\s*forced-color-adjust: none;\s*background: CanvasText;/);
  /* chat.js gives the line the icon font's warning, and a Codex page keeps it. */
  assert.match(fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8'), /trustLine\.append\(icon\('warning'\), text, acts\);/);
});

test('the words about a command\'s unusual characters and about a box of fields get the panel\'s warning sign', () => {
  for (const f of ['command-odd.css', 'claude-input-box.css']) assert.match(read(f), /mask: var\(--cc-sign-warning\) center \/ contain no-repeat/, f);
});
