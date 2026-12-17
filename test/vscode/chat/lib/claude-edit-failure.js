// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Failed edits' and writes' rows on a Claude Code page, as the Claude Code panel's new look draws them
 * (chat/media/claude-edit-failure.js and .css, claude-tool-notes.js and .css), for test/vscode/chat/run.js on the
 * stand-in claude program (helper/stand-in-turns/claude-edit-failure.js): six calls the program turns down, each with
 * its tool_result_meta entry naming the reason.
 *
 * Each failed Edit and Write says Failed at the right of its head, in a pill: weight 500 at 12/13 of the chat's text,
 * the error mark a quarter over the page in a dark theme and 15% in a light one, the word in the error label's colour;
 * in a high contrast theme no fill and a ring and word in the error text's colour. While the row shows the change's
 * lines, the new look's caret follows the pill and the two are one button named "Failed, diff". Under the head, 2px under it and at 12/13 of the chat's text in the panel's text
 * colour, the panel's sentence for the reason, the program's words folded under it: "The text to replace isn't in the
 * file.", "The old and new text are the same.", "The file doesn't exist. Did you mean …?", "The file wasn't read
 * first."; a Read of a folder "This is a folder, not a file.", Failed in the same pill at its right as any failed call
 * the panel draws a pill for. An Edit whose result has words after the
 * program's gets no sentence: its words show at once. The words are in one box with the change's lines, above them,
 * their OUT label for a screen reader only, 11px in from the box's left; a line's click shows and folds them. An Edit
 * whose old and new text are the same shows no lines. The colours are compared with what the theme's variables
 * resolve to; the theme is put back as it was, and the tab and the channel setting.
 */
const fs = require('fs');
const path = require('path');
const common = require('./t3-replies-common');
const SP = require('./screen-px');
const { LIMIT, SAME, MISSING, FOLDER, DONE, SENTENCES } = require('../helper/stand-in-turns/claude-edit-failure');
const { pointerAway } = require('./pointer-away');

const THEMES = Object.freeze([['Default Dark Modern', 'dark'], ['Default Light Modern', 'light'], ['Default High Contrast', 'high-contrast']]);
/* How far two lengths may be apart and still be the same; a window that is zoomed out allows one screen pixel
   (screen-px.js). */
const NEAR = 0.5;

/* The panel's error colour from the theme's (--vscode-errorForeground), in the dark, light and high contrast themes. */
const ERROR = Object.freeze({
  dark: 'oklch(from var(--vscode-errorForeground) l max(c, .17) max(h - max(0, h - 20) * clamp(round(up, .07 - c, 1), 61 - h, 1), 17 * round(up, .07 - c, 1)) / 1)',
  light: 'oklch(from var(--vscode-errorForeground) max(l, .5 * round(up, .07 - c, 1)) max(c, .17 * round(up, .07 - c, 1)) calc(h + (25 - h) * round(up, .07 - c, 1)))',
  'high-contrast': 'oklch(from var(--vscode-errorForeground) calc(l + .01) max(c, .17) max(h - max(0, h - 20) * clamp(round(up, .07 - c, 1), 61 - h, 1), 17 * round(up, .07 - c, 1)) / 1)',
});
/* Its mark, from that colour `e`. */
const MARK = Object.freeze({
  dark: (e) => `oklch(from ${e} clamp(.65, l, .68) max(c, .19) h / 1)`,
  light: (e) => `oklab(from ${e} min(l, .55) a b / 1)`,
  'high-contrast': (e) => `oklch(from ${e} clamp(.7, l, .78) max(c, .14) h / 1)`,
});

/*
 * The failed calls' rows and what the page's variables resolve to in its theme `tag`: for each row its tool, file,
 * state's words and pill, the line's words and where they are, the box of the result's words and of the change's lines
 * and which comes first, the arrow after the pill, and the colours and sizes.
 */
function readRows({ tag, error: errorExpr, mark: markExpr }) {
  const log = document.getElementById('log');
  const probe = (prop, expr) => { const e = document.createElement('span'); e.style[prop] = expr; log.append(e); const v = getComputedStyle(e)[prop]; e.remove(); return v; };
  const r2 = (n) => Math.round(n * 100) / 100;
  const text = (el) => {
    if (!el) return null;
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      if (!n.textContent.trim()) continue;
      const r = document.createRange();
      r.selectNodeContents(n);
      const b = r.getBoundingClientRect();
      return { l: r2(b.left), t: r2(b.top), r: r2(b.right), b: r2(b.bottom) };
    }
    return null;
  };
  const box = (el) => { if (!el || !el.getClientRects().length) return null; const b = el.getBoundingClientRect(); return { l: r2(b.left), t: r2(b.top), r: r2(b.right), b: r2(b.bottom), w: r2(b.width), h: r2(b.height) }; };
  const rows = [...document.querySelectorAll('#log .tool.tl[data-tool]')].filter((r) => /^(Edit|Write|Read)$/.test(r.dataset.tool)).map((row) => {
    const head = row.querySelector(':scope > .tool-head');
    const state = head.querySelector('.tool-state');
    const line = row.querySelector(':scope > .cn-why');
    const btn = line && line.querySelector('.cn-why-btn');
    const words = line && line.querySelector('.cn-why-words');
    const body = row.querySelector(':scope > .tool-body');
    const out = body.querySelector(':scope > .tool-out');
    const diff = body.querySelector(':scope > .tool-diff');
    const kids = [...body.children];
    /* The arrow after Failed: the new look's caret in the button that Failed and it make (claude-ended-fold.js), the
       row's own arrow hidden then; 'none' where there is no caret. */
    const chev = head.querySelector('.chev');
    const caret = state.querySelector(':scope > .ended-caret');
    const ps = getComputedStyle(state);
    const cs = caret && chev.hidden ? { content: 'caret', opacity: getComputedStyle(caret).opacity } : { content: 'none', opacity: '0' };
    const label = out.querySelector('.tool-row-label');
    const gap = line ? parseFloat(getComputedStyle(line).marginTop) : null;
    const pre = out.querySelector('pre');
    return {
      tool: row.dataset.tool, file: head.querySelector('.tool-summary').textContent, failedRow: row.classList.contains('ef-failed'),
      state: state.textContent, pill: state.classList.contains('ef-word'), pillBox: box(state),
      pillLook: { colour: ps.color, fill: ps.backgroundColor, ring: ps.outlineColor, ringWidth: ps.outlineWidth, size: parseFloat(ps.fontSize), weight: ps.fontWeight, radius: parseFloat(ps.borderTopLeftRadius), pad: parseFloat(ps.paddingLeft) },
      arrow: { content: cs.content, opacity: cs.opacity, box: box(caret), button: state.getAttribute('role'), name: state.getAttribute('aria-label') },
      name: text(head.querySelector('.tool-name')),
      line: !!line && !line.hidden && !!btn, gap, said: words ? words.textContent : '', expanded: btn ? btn.getAttribute('aria-expanded') : null, label: btn ? btn.getAttribute('aria-label') : null,
      words: text(words), wordsLook: words ? { colour: getComputedStyle(words).color, size: parseFloat(getComputedStyle(words).fontSize) } : null,
      arrowAfterWords: line ? { colour: getComputedStyle(line.querySelector('.cn-why-chev'), '::before').color } : null,
      body: box(body), bodyEdge: getComputedStyle(body).borderTopColor,
      out: { hidden: out.hidden, box: box(out), text: text(pre), size: pre ? parseFloat(getComputedStyle(pre).fontSize) : 0, colour: pre ? getComputedStyle(pre).color : '',
        label: box(label), labelClipped: !!label && getComputedStyle(label).clipPath !== 'none' },
      diff: { shown: !diff.hidden && diff.getClientRects().length > 0, box: box(diff), rule: getComputedStyle(diff).borderTopColor, ruleWidth: parseFloat(getComputedStyle(diff).borderTopWidth) },
      outFirst: kids.indexOf(out) < kids.indexOf(diff),
    };
  });
  const error = probe('color', errorExpr);
  const mark = probe('color', markExpr);
  return {
    theme: document.body.classList.contains('vscode-high-contrast') ? 'high-contrast' : document.body.classList.contains('vscode-light') ? 'light' : 'dark', tag,
    chat: parseFloat(probe('fontSize', 'var(--vscode-chat-font-size, 13px)')),
    primary: probe('color', 'var(--cc-primary)'), quiet: probe('color', 'var(--cc-quiet)'), errorText: probe('color', 'var(--cc-error-text)'),
    error, mark,
    fill24: probe('backgroundColor', `color-mix(in srgb, ${markExpr} 24%, transparent)`), fill15: probe('backgroundColor', `color-mix(in srgb, ${markExpr} 15%, transparent)`),
    labelDark: probe('color', 'oklch(from var(--cc-error-text) .85 min(c, .11) h)'),
    labelLight: probe('color', 'color-mix(in oklab, var(--cc-error-text) 75%, var(--cc-primary))'),
    rows,
  };
}

/* Clicks the line of the row of `tool` on `file`, and says whether it was there to click. */
function clickLine({ tool, file }) {
  const row = [...document.querySelectorAll('#log .tool.tl[data-tool]')].find((r) => r.dataset.tool === tool && r.querySelector('.tool-summary').textContent === file);
  const btn = row && row.querySelector(':scope > .cn-why:not([hidden]) .cn-why-btn');
  if (btn) btn.click();
  return !!btn;
}

/* Scrolls the log so that the first failed row is at its top, its head clear of the message that stays above it. */
function bringIn() {
  const row = document.querySelector('#log .tool.ef-failed');
  if (!row) return false;
  row.scrollIntoView({ block: 'start' });
  let box = row.parentElement;
  while (box && box !== document.body && !(/(auto|scroll)/.test(getComputedStyle(box).overflowY) && box.scrollHeight > box.clientHeight)) box = box.parentElement;
  (box && box !== document.body ? box : document.scrollingElement).scrollTop -= 64;
  return true;
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { call, check, shot, until, folder } = t;
  const put = (rel, text) => { const f = path.join(folder, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); };
  put(LIMIT.file, LIMIT.before);
  put(SAME.file, SAME.before);
  fs.rmSync(path.join(folder, MISSING.file), { force: true });
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  const c = await common.open(t, 'edit-failure');
  if (!c) return;
  const PX = await SP.screenPx(t.page);
  const near = (a, b) => SP.near(a, b, PX, NEAR);
  const base = (f) => path.basename(f);
  try {
    await c.send('[turn:claude-edit-failure] Raise the limit and tidy the files.');
    const ended = await c.ended(DONE);
    check(!!ended, 'the turn of six refused calls ends with its reply', ended && ended.log.slice(-400));
    common.drewCleanly(check, ended, 'the failed rows');
    for (const [name, tag] of THEMES) {
      await theme(name);
      await c.again();
      const read = () => c.f.evaluate(readRows, { tag, error: ERROR[tag], mark: MARK[tag](ERROR[tag]) });
      const got = await until(async () => { const v = await read(); return v.theme === tag && v.rows.length >= 6 ? v : null; }, 20000, 300) || await read();
      check(got.theme === tag, `${tag}: the page is in the ${tag} theme`, got.theme);
      const row = (tool, file) => got.rows.find((r) => r.tool === tool && r.file === base(file));
      const edits = got.rows.filter((r) => r.tool === 'Edit' && r.file === base(LIMIT.file));
      const [notFound, rewritten] = edits;
      const same = row('Edit', SAME.file);
      const missing = row('Edit', MISSING.file);
      const folderRow = row('Read', FOLDER);
      const write = row('Write', LIMIT.file);
      const small = got.chat * 12 / 13;

      // EF1. What each row says.
      const failed = [notFound, rewritten, same, missing, write];
      check(failed.every((r) => r && r.state === 'Failed' && r.pill && r.failedRow), `${tag}: each failed Edit and the Write say Failed in a pill at the right of their head`,
        failed.map((r) => r && [r.file, r.state, r.pill]));
      const says = [[notFound, SENTENCES.notFound], [same, SENTENCES.same], [missing, SENTENCES.missing], [write, SENTENCES.notRead], [folderRow, SENTENCES.folder]];
      check(says.every(([r, w]) => r && r.line && r.said === w && r.expanded === 'false' && r.label === `${w} Full text`),
        `${tag}: under each head the panel's sentence for the reason, its words folded: ${says.map(([, w]) => `"${w}"`).join(', ')}`, says.map(([r, w]) => r && [r.file, r.said, w, r.expanded]));
      check(!!folderRow && folderRow.state === 'Failed' && folderRow.pill && folderRow.failedRow && !!notFound
          && folderRow.pillLook.fill === notFound.pillLook.fill && folderRow.pillLook.colour === notFound.pillLook.colour,
        `${tag}: the Read of a folder says Failed in the same pill as a failed Edit`, folderRow && { state: folderRow.state, pill: folderRow.pill, look: folderRow.pillLook, edit: notFound && notFound.pillLook });
      check(!!rewritten && !rewritten.line && !rewritten.out.hidden && rewritten.outFirst && rewritten.diff.shown,
        `${tag}: an Edit whose result has words after the program's has no sentence, its words shown above its lines`, rewritten && { line: rewritten.line, out: rewritten.out, first: rewritten.outFirst });
      check(!!notFound && notFound.out.hidden && notFound.outFirst && notFound.diff.shown, `${tag}: a row with a sentence has its words folded, their box above the change's lines`,
        notFound && { out: notFound.out.hidden, first: notFound.outFirst, diff: notFound.diff.shown });
      check(!!same && !same.diff.shown && !same.body, `${tag}: the Edit whose old and new text are the same shows no lines, and no box while its words are folded`, same && { diff: same.diff, body: same.body });
      check(!!rewritten && rewritten.out.labelClipped && !!rewritten.out.label && rewritten.out.label.w <= 1 && rewritten.out.label.h <= 1,
        `${tag}: the words' OUT label is for a screen reader only`, rewritten && rewritten.out.label);

      // EF2. Sizes and places.
      check(failed.every((r) => r && near(r.pillLook.size, small) && r.pillLook.weight === '500' && near(r.pillLook.radius, small) && near(r.pillLook.pad, small / 2)),
        `${tag}: the pill's word in weight 500 at 12/13 of the chat's text, its ends round, half its size in from each`, failed.map((r) => r && r.pillLook));
      check([notFound, rewritten, missing, write].every((r) => r && r.diff.shown && r.arrow.content !== 'none' && r.arrow.opacity === '1' && r.arrow.button === 'button' && r.arrow.name === 'Failed, diff' && !!r.body && near(r.body.r - r.pillBox.r, 13)),
        `${tag}: while a row shows its lines the new look's caret follows Failed, the two one button "Failed, diff", the pill 13px in from the box's right`, [notFound, rewritten, missing, write].map((r) => r && { arrow: r.arrow, gap: r.body && r.pillBox && r.body.r - r.pillBox.r }));
      check(!!same && same.arrow.content === 'none', `${tag}: the Edit with no lines has no arrow after Failed`, same && same.arrow);
      check(says.every(([r]) => r && r.words && r.name && near(r.words.l, r.name.l) && near(r.wordsLook.size, small) && r.wordsLook.colour === got.primary && r.arrowAfterWords.colour === got.quiet),
        `${tag}: the sentence at 12/13 of the chat's text in the panel's text colour, under the tool's name, its arrow in the quiet colour`,
        says.map(([r]) => r && { words: r.words, name: r.name, look: r.wordsLook, arrow: r.arrowAfterWords, primary: got.primary, quiet: got.quiet }));
      /* At the chat's 13px, the panel's sentence starts 21.5px under the top of the tool's name. */
      check(!!notFound && near(notFound.gap, 2) && (got.chat !== 13 || near(notFound.words.t - notFound.name.t, 21.5)) && near(notFound.body.t - notFound.words.b, 8),
        `${tag}: the sentence 2px under the head, the change's box 8px under the sentence`, notFound && { chat: got.chat, gap: notFound.gap, name: notFound.name, words: notFound.words, box: notFound.body });

      // EF3. Colours, as the theme's variables resolve them.
      if (tag === 'high-contrast') {
        check(failed.every((r) => r && /rgba\(0, 0, 0, 0\)|transparent/.test(r.pillLook.fill) && r.pillLook.ring === got.errorText && r.pillLook.colour === got.errorText),
          'high-contrast: no fill, the ring and the word in the error text\'s colour', failed.map((r) => r && r.pillLook).concat([got.errorText]));
        check(failed.every((r) => r && (!r.body || r.bodyEdge === got.errorText)), 'high-contrast: the box\'s edge in the error text\'s colour', failed.map((r) => r && r.bodyEdge).concat([got.errorText]));
      } else {
        const fill = tag === 'light' ? got.fill15 : got.fill24;
        const label = tag === 'light' ? got.labelLight : got.labelDark;
        check(failed.every((r) => r && r.pillLook.fill === fill && r.pillLook.colour === label),
          `${tag}: the pill the error mark ${tag === 'light' ? '15%' : 'a quarter'} over the page, the word in the error label's colour`, failed.map((r) => r && r.pillLook).concat([{ fill, label, mark: got.mark }]));
      }

      // EF4. The words shown and folded again with a click on the line.
      await c.f.evaluate(clickLine, { tool: 'Edit', file: base(MISSING.file) });
      const open = await until(async () => { const v = await read(); const r = v.rows.find((x) => x.tool === 'Edit' && x.file === base(MISSING.file)); return r && !r.out.hidden && r.out.box ? v : null; }, 10000, 200) || await read();
      const m = open.rows.find((x) => x.tool === 'Edit' && x.file === base(MISSING.file));
      check(!!m && m.expanded === 'true' && !m.out.hidden && m.outFirst && m.diff.shown, `${tag}: a click on the line shows the words above the change's lines`, m && { expanded: m.expanded, out: m.out.hidden, first: m.outFirst });
      check(!!m && !!m.out.text && near(m.out.text.l - m.body.l, 11) && near(m.out.size, small) && m.out.colour === open.primary && m.diff.ruleWidth > 0
        && (tag !== 'high-contrast' || m.diff.rule === open.errorText),
      `${tag}: the words 11px in from the box's left at 12/13 of the chat's text in the panel's text colour, a rule between them and the lines${tag === 'high-contrast' ? ' in the error text\'s colour' : ''}`,
      m && { text: m.out.text, body: m.body, size: m.out.size, colour: m.out.colour, primary: open.primary, rule: [m.diff.rule, m.diff.ruleWidth, open.errorText] });
      await c.f.evaluate(bringIn);
      await pointerAway(t.page, c.f, t.until);
      const where = tag === 'high-contrast' ? 'a high contrast' : `a ${tag}`;
      const opts = { features: ['claude-edit-failure'], part: common.EDITOR,
        expect: `A Claude Code conversation in ${where} theme, the failed rows at the top. "Edit limit.js" with "Failed" in a small rounded pill at the right of its head and an arrow after it; under the head "The text to replace isn't in the file." with a small arrow, then a box with "− const limit = 9;" and "+ const limit = 12;". The second "Edit limit.js" with Failed and no sentence: a box whose first part is the program's words ("String to replace not found in file.", "String: module.exports = limit;" and the hook's line) and, under a thin rule in the same box, its lines. "Edit same.js" with Failed and "The old and new text are the same.", no box under it. "Edit missing.js" with Failed and "The file doesn't exist. Did you mean failure/limit.js?" with its arrow turned down, the box showing the program's words above "− q" and "+ r". "Read failure" with "This is a folder, not a file." and "Failed" in the same red pill as the Edits'; the Write's row is further down, out of view. Not: an OUT label in a box, the program's words under the lines, a pill on the Read, or lines under same.js.` };
      if (tag === 'dark') await shot('claude-edit-failure-01-dark', opts);
      else if (tag === 'light') await shot('claude-edit-failure-02-light', opts);
      else await shot('claude-edit-failure-03-high-contrast', opts);
      await c.f.evaluate(clickLine, { tool: 'Edit', file: base(MISSING.file) });
      const shut = await until(async () => { const v = await read(); const r = v.rows.find((x) => x.tool === 'Edit' && x.file === base(MISSING.file)); return r && r.out.hidden ? r : null; }, 10000, 200);
      check(!!shut && shut.expanded === 'false', `${tag}: a second click folds the words again`, shut && { expanded: shut.expanded });
    }
  } finally {
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    await c.close();
  }
}

module.exports = { run, readRows };
