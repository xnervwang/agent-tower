// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Claude Code panel's new look for the cards, menus and dialogs of a Claude Code or OpenCode page (media/
 * claude-look.css): the panel's colour formulas as tokens, worked out from the theme's colours alone; the request card,
 * its answers, its menu of places and its box for other words; the question card; the model menu (with its left edge
 * on the model button's, media/chat.js openModels); the dialogs and the Slash commands dialog's width
 * (media/claude-slash-dialog.js) and the Status dialog's facts (media/claude-extras.js); and the sign-in page's ground in a
 * tab. The sheet comes after the sheets whose rules it replaces, and none of its rules reaches a Codex page but those
 * of a shell call's row and of the parts of a request card it shares with the other pages.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const pageFiles = require('../../src/ui/page-files');

const ROOT = path.join(__dirname, '..', '..');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'claude-look.css'), 'utf8');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const SLASH = fs.readFileSync(path.join(ROOT, 'media', 'claude-slash-dialog.js'), 'utf8');
const EXTRAS = fs.readFileSync(path.join(ROOT, 'media', 'claude-extras.js'), 'utf8');
/* The chat's text size the measures below are taken at, the usual one. */
const TEXT = 13;

/* The parts of selector list `head` between its commas outside brackets. */
function topLevel(head) {
  const out = [];
  let depth = 0, cur = '';
  for (const ch of head) {
    if (ch === '(' || ch === '[') depth++;
    if (ch === ')' || ch === ']') depth--;
    if (ch === ',' && depth === 0) { out.push(cur); cur = ''; } else cur += ch;
  }
  return cur.trim() ? [...out, cur] : out;
}
/* The style sheet's rules in order: { media, selector, decl } for each selector of each rule, `media` the condition of
   the @media block it is in ('' for none), `decl` its declarations by property; @keyframes are left out. */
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
          if (at > 0) decl[part.slice(0, at).trim()] = part.slice(at + 1).trim().replace(/\s+/g, ' ');
        }
        for (const selector of topLevel(head).map((s) => s.trim().replace(/\s+/g, ' '))) out.push({ media, selector, decl });
      }
      i = j;
    }
  };
  read(text, '');
  return out;
}
/* A Codex page's shell call's row takes the page's tokens in itself (claude-shell-frame.test.js holds those). */
const SHELL_ROW = /^(:root\S* )?body\S*\[data-agent=\"Codex\"\]\S* (\.tool\.cc-shell|\.permission)$/;
const RULES = rulesOf(CSS).filter((r) => !SHELL_ROW.test(r.selector));
/* What the rules for `selector` (in `media`) set, the later over the earlier. */
const of = (selector, media = '') => Object.assign({}, ...RULES.filter((r) => r.selector === selector && r.media === media).map((r) => r.decl));
const P = 'body:not([data-agent="Codex"])';
const CARD = `${P} .permission:not(.settled)`;
/* The open card's rules that every page has: its frame, title and fold button, and its room. */
const OPEN = 'body[data-agent] .permission:not(.settled)';
/* The open card's answers, which every page has but a Codex card that opens a link (its own, side by side). */
const ANSWERS = 'body[data-agent] .permission:not(.settled, .cx-link)';
const ASK = `${P} .question.cc-ask.cc-tabs.docked:not(.settled)`;

test('the sheet is loaded after the sheets whose rules it replaces, and no rule of it reaches a Codex page but the open request card\'s frame, title, fold button, command box, words under its question, answers, file line and change box', () => {
  const styles = pageFiles.STYLES.map((s) => s[1]);
  const at = styles.indexOf('claude-look.css');
  assert.ok(at >= 0, 'the page loads it');
  for (const before of ['chat.css', 'claude-extras.css', 'claude-export.css', 'signin-page.css', 'claude-signin.css']) {
    assert.ok(styles.indexOf(before) >= 0 && styles.indexOf(before) < at, `after ${before}`);
  }
  const loose = RULES.filter((r) => !/^(:root(\[data-place="tab"\]|:not\(\[data-place="tab"\]\)) )?body(\.[a-z-]+|\[[a-z-]+(="[^"]*")?\])*(:not\([^)]*\))*:not\(\[data-agent="Codex"\]\)/.test(r.selector) && !r.selector.includes('.signin-root.cl-signin')
    && !r.selector.startsWith(`${OPEN}`) && !r.selector.startsWith('body[data-agent] .permission.folded:not(.settled)')
    && !/^body(\.vscode-high-contrast)?\[data-agent\](:not\(\.vscode-high-contrast\))? \.permission:not\(\.settled, \.cx-link\) \.perm-actions/.test(r.selector)
    && !/^body\.vscode-(dark|light|high-contrast)\[data-agent\] \.permission:not\(\.settled\) (\.cc-file-effect \.n-(add|del)|\.perm-diff)$/.test(r.selector)
    && r.selector !== 'body.vscode-high-contrast[data-agent="Codex"] .permission:not(.settled) .perm-what.mono');
  assert.deepEqual(loose.map((r) => r.selector), [], 'every rule names a page that is not Codex\'s, or the Claude Code sign-in page');
});

test('its inks are the panel\'s formulas, from the theme\'s text colour and the page\'s ground', () => {
  const dark = of(P), light = of(`body.vscode-light:not([data-agent="Codex"])`), hc = of(`body.vscode-high-contrast:not([data-agent="Codex"])`);
  assert.equal(dark['--cc-primary'], 'oklab(from var(--vscode-foreground) max(l, clamp(0, (l - .45) * 1000, .79)) a b)');
  assert.equal(light['--cc-primary'], 'oklab(from var(--vscode-foreground) min(l, max(.5, (l - .73) * 1000)) a b)');
  assert.equal(hc['--cc-primary'], 'var(--vscode-foreground)');
  assert.equal(dark['--cc-faded'], 'color-mix(in oklab, var(--cc-primary) 80%, var(--at-bg))');
  assert.equal(dark['--cc-lift'], 'oklch(from var(--at-bg) 1 0 0 / calc(clamp(0, (l - .245) * 8, .3) * clamp(0, (.6 - l) * 20, 1)))');
  assert.equal(dark['--cc-quiet'], 'rgb(from color-mix(in srgb, oklab(from var(--cc-faded) min(l, .72) a b / 1) 67%, var(--cc-lift)) r g b / 1)');
  assert.equal(light['--cc-quiet'], 'oklab(from var(--cc-faded) clamp(.49, l, .51) a b / 1)');
  assert.equal(hc['--cc-quiet'], 'var(--vscode-descriptionForeground)');
  assert.equal(dark['--cc-menu-quiet'], 'oklab(from var(--cc-quiet) calc(l + .03) a b)');
  assert.equal(light['--cc-menu-quiet'], 'oklab(from var(--cc-quiet) min(l, .5) a b)');
  assert.equal(dark['--cc-card-shadow'], '0 1px 2px #00000029, 0 6px 20px #0003');
  assert.equal(light['--cc-card-shadow'], '0 1px 2px #0000000d, 0 4px 20px #0000000f');
  assert.equal(dark['--cc-menu-shadow'], '0 1px 3px #0003, 0 8px 24px #00000052');
  assert.equal(hc['--cc-card-shadow'], 'none');
  assert.equal(dark['--cc-scrim'], '#00000080');
  assert.equal(dark['--cc-card-well'], '#0000003d');
  assert.equal(light['--cc-card-well'], '#00000008');
  assert.equal(hc['--cc-card-edge'], 'var(--vscode-contrastBorder)');
  assert.equal(dark['--cc-card-edge'], 'var(--cc-edge, color-mix(in srgb, var(--cc-primary) 34%, var(--at-raised)))');
});

test('a request card: corners of 12px, 10px over and under, 8px at its sides and 12px from 400px, the quiet ink the panel\'s, laid out in a column', () => {
  const c = of(OPEN);
  assert.equal(c['border-radius'], '12px');
  assert.equal(c.padding, '10px 8px');
  assert.equal(c['border-color'], 'var(--at-hairline-strong)');
  assert.equal(c['box-shadow'], 'var(--cc-card-shadow)');
  assert.equal(c['--at-ink-quiet'], 'var(--cc-quiet)');
  assert.equal(c.display, 'flex');
  assert.equal(c['flex-direction'], 'column');
  assert.equal(of(OPEN, '(min-width: 400px)')['padding-inline'], '12px');
  assert.equal(of(`body[data-agent] .permission:not(.settled):focus-within`)['border-color'], 'var(--cc-card-edge)');
  assert.equal(of(`body[data-agent] .permission.folded:not(.settled)`)['padding-block'], '4px');
});

test('its title is one run of words a step over the chat\'s size with room for the fold button, which sits in the card\'s top right corner on its first line', () => {
  const t = of(`body[data-agent] .permission:not(.settled) .perm-title`);
  assert.equal(t.display, 'block');
  assert.equal(t['font-size'], 'calc(var(--vscode-chat-font-size, 13px) + 1px)');
  assert.equal(t['font-weight'], '600');
  assert.equal(t['line-height'], '1.5');
  assert.equal(t['padding-right'], '28px');
  assert.equal(t.color, 'var(--at-ink-strong)');
  assert.equal(of(`body[data-agent] .permission:not(.settled) .perm-title :is(.perm-file, .perm-mono)`)['font-weight'], '700');
  assert.equal(of(`${OPEN} .perm-title > .perm-label:has(+ .tool-name:not(:empty):not([hidden]))::after`).content, "' '",
    'a space between the question and the file it names, at the end of the question: one at the start of the name\'s block is not drawn');
  const fold = of(`body[data-agent] .permission:not(.settled) .perm-fold`);
  assert.equal(fold.position, 'absolute');
  assert.equal(fold.top, 'calc(.8em - 2px)');
  assert.equal(fold.right, '8px');
  assert.equal(fold.width, '24px');
  assert.equal(fold.height, '24px');
  assert.equal(fold['border-radius'], '6px');
  assert.equal(fold['font-size'], 'var(--vscode-chat-font-size, 13px)', 'its .8em is of the chat\'s size, not the title\'s');
  const top = TEXT * 0.8 - 2;
  assert.ok(top + 24 > 0 && top < (TEXT + 1) * 1.5, 'level with the title\'s first line at the usual size');
  assert.equal(fold.color, 'var(--cc-quiet)');
});

test('the answers: 4px apart and 8px under what is asked, 28px high with their words 30px in, the lit one inside a ring of the accent', () => {
  assert.deepEqual([of(`${ANSWERS} .perm-actions`).gap, of(`${ANSWERS} .perm-actions`)['margin-top']], ['4px', '8px']);
  const b = of(`${ANSWERS} .perm-actions > button[data-decision]`);
  assert.equal(b.padding, '5px 8px');
  assert.equal(b.border, '0');
  assert.equal(b['line-height'], 'calc(1em + 5px)');
  assert.equal(b['font-weight'], '500');
  assert.equal(b.color, 'var(--at-ink-read)');
  assert.equal(5 + (TEXT + 5) + 5, 28, '28px high at the usual size');
  const n = of(`${ANSWERS} .perm-actions > button[data-decision]::before`);
  assert.equal(n.width, '16px');
  assert.equal(8 + parseFloat(n.width) + parseFloat(b.gap), 30, 'the words 30px in, after the number in the first 16px past 8px');
  assert.equal(of(`${ANSWERS} .perm-actions > button.primary[data-decision]`)['box-shadow'], 'inset 0 0 0 1px var(--at-accent)');
  assert.equal(of(`${ANSWERS} .perm-actions > button[data-decision]:focus::before`).opacity, '1');
  const more = of(`${CARD} .perm-actions > button[data-decision] > .perm-more`);
  assert.deepEqual([more.position, more.width, more['border-radius']], ['absolute', '25px', '0 6px 6px 0']);
});

test('the box for other words: 28px high, 8px under No, in the card\'s dark well, its words 30px in after its number', () => {
  const d = of(`${CARD} .perm-deny-row`);
  assert.equal(d.padding, '4px 8px 4px 7px');
  assert.equal(d.border, '1px solid transparent');
  assert.equal(d['margin-top'], '4px');
  assert.equal(d.background, 'var(--cc-card-well)');
  assert.equal(d['line-height'], 'calc(1em + 5px)');
  assert.equal(1 + 4 + (TEXT + 5) + 4 + 1, 28);
  const key = of(`${CARD} .perm-deny-row .perm-key`);
  assert.equal(1 + 7 + parseFloat(key.width) + parseFloat(d.gap), 30);
  assert.equal(of(`${CARD} .perm-deny-row .perm-deny::placeholder`).color, 'var(--cc-quiet)');
  assert.equal(of(`${CARD} .perm-deny-row:focus-within`)['border-color'], 'var(--at-accent)');
});

test('a file\'s folder line straight under the title in the quiet ink; a command 2px under it in the card\'s dark well with corners of 8px', () => {
  const line = of(`${OPEN} .cc-file-line`);
  assert.deepEqual([line['margin-top'], line.color], ['0', 'var(--cc-quiet)']);
  assert.equal(of(`${OPEN} .cc-file-effect`).color, 'var(--cc-primary)');
  assert.equal(of(`${OPEN} .cc-file-effect .n-add`).color, 'var(--cc-added-text)');
  assert.equal(of(`${OPEN} .cc-file-effect .n-del`).color, 'var(--cc-removed-text)');
  assert.equal(of(`body.vscode-dark[data-agent] .permission:not(.settled) .cc-file-effect .n-add`).color, 'oklab(from var(--cc-added-text) max(l, .76) a b)', 'held to at least .76 on a dark card');
  assert.equal(of(`body.vscode-light[data-agent] .permission:not(.settled) .cc-file-effect .n-del`).color, 'oklab(from var(--cc-removed-text) min(l, .47) a b)', 'and at most .47 on a light one');
  const cmd = of(`${OPEN} .perm-what.mono`);
  assert.deepEqual([cmd.margin, cmd.padding, cmd['border-radius'], cmd.background, cmd.color], ['2px 0 6px', '5px 0 5px 8px', '8px', 'var(--cc-card-well)', 'var(--at-ink-strong)']);
  assert.equal(of(`${OPEN} .perm-desc`).color, 'var(--cc-quiet)');
});

test('the menu of places: 5px over and under its rows, corners of 8px, each row 26px high and 5px in with corners of 6px', () => {
  const m = of(`${P} .cc-place-menu`);
  assert.deepEqual([m.padding, m['border-radius'], m['box-shadow'], m['line-height']], ['5px 0', '8px', 'var(--at-float-shadow)', '18px']);
  const i = of(`${P} .cc-place-item`);
  assert.deepEqual([i.margin, i.padding, i['border-radius']], ['0 5px', '4px 7px', '6px']);
  assert.equal(4 + 18 + 4, 26);
  assert.equal(of(`${P} .cc-place-item:focus`)['box-shadow'], 'inset 0 0 0 1px var(--at-accent)');
});

test('the question card: the request card\'s frame; 9px from its headers to the question, 17px from the last answer to the main button, 8px from it to Esc to cancel', () => {
  const a = of(ASK);
  assert.deepEqual([a['border-radius'], a.background, a['box-shadow'], a['--at-ink-quiet'], a.display], ['12px', 'var(--at-raised)', 'var(--cc-card-shadow)', 'var(--cc-quiet)', 'flex']);
  const head = of(`${P} .question.cc-ask.cc-tabs .q-card-head`);
  assert.deepEqual([head.padding, head.margin], ['1px 0 3px', '-4px -3px 0 0']);
  const form = of(`${ASK} .q-form`);
  assert.equal(parseFloat(form['margin-top']) + 1, 9, 'the question 9px under the headers: 8px and the hairline not drawn');
  assert.equal(form['border-block'], '1px solid transparent');
  /* The last answer's field keeps 8px under it inside the form, the form its 1px edge, the button 8px over it: a column
     does not fold those margins together. */
  assert.equal(8 + 1 + 8, 17);
  const hint = of(`${P} .question.cc-ask.cc-tabs.docked .prompt-hint`);
  assert.deepEqual([hint['margin-top'], hint['font-size'], hint['line-height'], hint.color], ['8px', 'calc(var(--vscode-chat-font-size, 13px) * .85)', '1.5', 'var(--cc-quiet)']);
  const buttons = of(`${P} .question.cc-ask.cc-tabs :is(.q-card-fold, .q-card-close)`);
  assert.deepEqual([buttons.width, buttons.height, buttons['border-radius'], buttons.color], ['24px', '24px', '6px', 'var(--cc-quiet)']);
  assert.equal(of(`${P} .question.cc-ask.cc-tabs .q-tab`)['padding-inline'], '0');
  assert.equal(of(`${P} .question.cc-ask.cc-tabs .q-tab:not(.answered)::before`).margin, '0 .45em 0 .2em');
  assert.equal(of(`${P} .question.cc-ask.cc-tabs .q-tab.answered::before`)['margin-right'], '.2em');
});

test('a name longer than 30 characters in the second answer runs on with the words around it', () => {
  assert.equal(of(`${CARD} .perm-actions > button[data-decision] .perm-words b`).display, 'inline-block');
  assert.equal(of(`${CARD} .perm-actions > button[data-decision] .perm-words b[data-long]`).display, 'inline');
  assert.match(PAGE, /if \(p\.k === 'b' && p\.t\.length > 30\) s\.dataset\.long = '';/);
});

test('the model menu: 8px over the box, its left edge on the model button\'s, its rows 5px in with corners of 4px, its list fading where it scrolls', () => {
  const m = of(`${P} #modelMenu`);
  assert.deepEqual([m['margin-bottom'], m['box-shadow'], m['--at-ink-quiet']], ['8px', 'var(--cc-menu-shadow)', 'var(--cc-menu-quiet)']);
  /* The panel's width: 29em over a box 35em wide or more inside its edges, the box's width under that; 100% here is the
     box's whole width, the panel's is inside its 1px edges. */
  assert.equal(m.width, 'clamp(min(29em, 100%), 34965em - 999 * (100% - 2px), 100%)');
  assert.equal(29 * TEXT, 377, '377px at the usual size, as the panel\'s');
  assert.equal(34965 / 999, 35, 'the box\'s width inside its edges where the menu stops filling it');
  const row = of(`${P} #modelMenu .menu-item`);
  assert.deepEqual([row['margin-inline'], row['padding-inline'], row['border-radius']], ['5px', '7px', '4px']);
  assert.equal(of(`${P}:not(.vscode-high-contrast) #modelMenu .menu-item.active`).background, 'var(--at-fill)');
  const list = of(`${P} #modelMenu > .model-list`);
  assert.match(list['mask-image'], /var\(--fade-top\) calc\(100% - var\(--fade-bottom\)\)/);
  assert.equal(list['animation-timeline'], 'scroll(self), scroll(self)');
  assert.match(CSS, /@keyframes cc-fade-top \{\s*0%, to \{ --fade-top: 16px; --fade-clear: transparent; \}/);
  assert.match(CSS, /@keyframes cc-fade-bottom \{\s*0%, to \{ --fade-bottom: var\(--fade, 16px\); --fade-clear: transparent; \}/);
  assert.match(PAGE, /const inset = AGENT === 'Codex' \? 4 : 0;\n\s*modelMenu\.style\.marginLeft = `\$\{Math\.round\(Math\.max\(0, Math\.min\(pill\.left - room\.left - inset,/,
    'the menu\'s left edge on the model button\'s, 4px left of it on a Codex page');
});

test('the dialogs: the panel\'s scrim, the dialog\'s quiet ink, Slash commands 600px wide, Status\'s facts 6px apart; the sign-in page on the editor\'s background in a tab', () => {
  assert.equal(of(`${P} .cl-cover`).background, 'var(--cc-scrim)');
  assert.equal(of(`${P} .cl-cover > .cl-dialog-box`)['--at-ink-quiet'], 'var(--cc-dialog-quiet)');
  assert.equal(of(P)['--cc-dialog-quiet'], 'oklab(from color-mix(in oklab, var(--cc-primary) 86%, var(--at-raised)) min(l, .76) a b / 1)');
  assert.equal(of(`${P} .cl-cover > .cl-dialog-box > .cl-dialog-head + *`)['margin-top'], '3px');
  assert.equal(of(`${P} .cl-dialog-box.cl-slash-box`).width, 'min(600px, calc(100vw - 32px))');
  assert.match(SLASH, /el\('div', 'cl-dialog-box cl-slash-box'\)/, 'the Slash commands dialog\'s box is marked');
  assert.deepEqual([of(`${P} .cl-cover .cl-rows`)['line-height'], of(`${P} .cl-cover .cl-status-box .cl-rows`)['row-gap']], ['1.4', '6px'], 'Status\'s facts on lines 1.4 high, 6px apart');
  assert.match(EXTRAS, /if \(kind === 'status'\) box\.classList\.add\('cl-status-box'\);/, 'the Status dialog\'s box is marked');
  assert.equal(of(':root[data-place="tab"] .signin-root.cl-signin')['--signin-bg'], 'var(--vscode-editor-background, var(--vscode-sideBar-background))');
});

test('the model list keeps its own thin scroll bar: the page\'s standard scrollbar-color is undone on it', () => {
  assert.equal(of(`${P} #modelMenu > .model-list`)['scrollbar-color'], 'auto');
  assert.equal(of(`${P} #modelMenu > .model-list::-webkit-scrollbar`).width, 'calc(8px + 1px)', 'the panel\'s 8px and the 1px of reach it gives a list of models');
  assert.equal(of(`${P} #modelMenu > .model-list::-webkit-scrollbar-button`).display, 'none');
});

test('a high contrast theme: answers framed by the contrast border, the lit one not filled, main buttons in the text colour, the page dimmed further', () => {
  const HC = 'body.vscode-high-contrast:not([data-agent="Codex"])';
  const HC_ANSWERS = 'body.vscode-high-contrast[data-agent] .permission:not(.settled, .cx-link) .perm-actions';
  assert.equal(of(`${HC_ANSWERS} > button[data-decision]`)['box-shadow'], 'inset 0 0 0 1px var(--at-hairline-strong)');
  const lit = of(`${HC_ANSWERS} > button.primary[data-decision]`);
  assert.deepEqual([lit.background, lit['box-shadow']], ['transparent', 'inset 0 0 0 1px var(--cc-control-border)']);
  assert.equal(of(`${HC_ANSWERS} > button[data-decision]:focus`).outline, '2px solid var(--vscode-focusBorder)');
  assert.equal(of(`${HC} .permission:not(.settled) :is(.perm-what.mono, .perm-deny-row)`)['border-color'], 'var(--vscode-contrastBorder)');
  const tokens = of(HC);
  assert.deepEqual([tokens['--cc-scrim'], tokens['--cc-main-fill'], tokens['--cc-main-text']],
    ['#000000bf', 'oklab(from var(--cc-primary) max(l, .9) a b / 1)', 'oklab(from var(--at-bg) min(l, .2) a b / 1)']);
  const title = of(`${HC} #modelMenu .model-menu-title`);
  assert.deepEqual([title.color, title['font-weight']], ['var(--cc-quiet)', '600']);
});

test('a high contrast theme: the question card\'s main button in the text colour once it can be pressed, the header shown underlined twice', () => {
  const HC = 'body.vscode-high-contrast:not(.vscode-high-contrast-light):not([data-agent="Codex"])';
  const b = of(`${HC} .question.cc-ask.cc-tabs .perm-actions button.q-submit:not(:disabled)`);
  assert.deepEqual([b.background, b.color], ['var(--cc-main-fill)', 'var(--cc-main-text)']);
  const edge = of('body.vscode-high-contrast:not([data-agent="Codex"]) .question.cc-ask.cc-tabs .perm-actions button.q-submit:not(:disabled)');
  assert.equal(edge['box-shadow'], 'inset 0 0 0 1px var(--cc-control-border)', 'framed by the contrast border, in a light high contrast theme too');
  const shownTab = of('body.vscode-high-contrast:not([data-agent="Codex"]) .question.cc-ask.cc-tabs .q-tabs:has(.q-tab + .q-tab) .q-tab.active');
  assert.deepEqual([shownTab['border-bottom'], shownTab['border-bottom-color'], shownTab['box-shadow']], [undefined, 'currentColor', 'inset 0 -1px currentColor'], 'the header shown keeps its 2px underline in its own ink with a 1px line inside it, as the panel\'s');
  assert.equal(RULES.filter((r) => /vscode-high-contrast/.test(r.selector) && /\.perm-fold/.test(r.selector)).length, 0, 'the fold button keeps the quiet ink there, as the panel\'s');
});
