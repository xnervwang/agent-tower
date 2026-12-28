// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A long command output's foot and a command's rows on a Claude Code page, for test/vscode/chat/run.js on the stand-in
 * claude program (lib/t3-replies-common.js, helper/stand-in-turns/claude-out-foot.js), as the Claude Code panel's new
 * look draws a Bash row (chat/media/claude-out-fold.css, claude-out-tail.css, claude-call-marks.css), checked for a
 * clean layout rather than for the panel's pixels. In Dark Modern, Light Modern and Default High Contrast the caret
 * after "31 more lines" is a square shape about the words' size in the button's colour, clear of its words and inside
 * the button's end, set no lower than half the words' size. In Dark Modern, sizes within half a pixel (a screen pixel
 * in a zoomed-out window): under the listing's box the count's button holds Open in editor's line, level with it, and
 * starts a little before the lines; Open in editor is just under the last line, clear of it. In a box too narrow for
 * both, Open in editor goes onto the next line at the lines' right, straight under the count's line, as does the
 * script's in the row of its fold. The script unfolded has Show less under it, holding its words, over Open in editor
 * on a line of its own. The long command's rows after its first start where its first one's words do, its ↳ before
 * them and clear of them, level with the row; its words with a hyphen are the pieces the panel keeps on one row and a row may break after a path's slash
 * as the panel lets it (chat/media/claude-shell-words.js); the command of two lines has its second under the first
 * one's words. On an OpenCode page given the same turn, the listing's foot and the script's fold row are laid out as on
 * the Claude Code page.
 * The theme is put back.
 */
const common = require('./t3-replies-common');
const { OUT } = require('../helper/stand-in-turns/claude-out-foot');
const { pointerAway } = require('./pointer-away');
const SP = require('./screen-px');
const SW = require('../../../../chat/media/claude-shell-words.js');
const { frameWith } = require('./window');
const vm = require('../../../../chat/src/ui/view-model.js');

const THEMES = Object.freeze([['Default Dark Modern', 'vscode-dark'], ['Default Light Modern', 'vscode-light'], ['Default High Contrast', 'vscode-high-contrast']]);
/* How far a measured size may be from the expected one: within one screen pixel too where the window is zoomed out,
   as the page lays its boxes on whole screen pixels there (screen-px.js). */
const SLACK = 0.5;
let PX = 1;
/* A tolerance of `d` pixels, or one screen pixel where the window is zoomed out and that is more (screen-px.js). */
const tol = (d) => (PX > 1 ? Math.max(d, PX) : d);
const near = (a, b, d = SLACK) => SP.near(a, b, PX, d);
/* Whether a computed length such as '11.99px' is `px` pixels within near()'s tolerance. */
const len = (v, px) => near(parseFloat(v), px);
const command = (key) => OUT.calls.find((c) => c.key === key).command;
/* Whether caret `k` (readFoot's caret) is laid out cleanly: square, 0.8 to 1.4 times its button's words' size, clear of
   the words before it, inside the button's end, and lowered by no more than half that size. */
const caretOk = (k) => !!k && k.display === 'inline-block' && near(parseFloat(k.w), parseFloat(k.h)) && parseFloat(k.w) >= k.font * 0.8 && parseFloat(k.w) <= k.font * 1.4
  && parseFloat(k.ml) > 0 && parseFloat(k.mr) >= 0 && parseFloat(k.va) <= 0 && parseFloat(k.va) >= -k.font / 2;
/* Where the listing's foot sits, from readFoot's row `L`: the count's button holding Open in editor's line and level
   with it within a pixel, starting before the lines by no more than the words' size; Open in editor under the last
   line, clear of it by no more than half that size, at the lines' right. */
const footPlace = (L, size) => {
  const f = L.foot, last = L.lines[L.lines.length - 1];
  const mid = (b) => (b.top + b.bottom) / 2;
  return { held: f.more.top <= f.open.top + SLACK && f.more.bottom >= f.open.bottom - SLACK && Math.abs(mid(f.more) - mid(f.open)) <= tol(1),
    before: f.more.left <= L.lines[0].left + SLACK && f.more.left >= L.lines[0].left - size,
    under: f.open.top - last.bottom >= -SLACK && f.open.top - last.bottom <= size / 2, right: near(f.open.right, L.linesRight) };
};

/* In the page: for each command (found by its words): the row's width, the box's lines, the buttons in its foot and the
   caret of its count, the fold row's buttons, and the command's rows with their ↳; `marks` gives every row a
   data-of-key. */
function readFoot() {
  const r2 = (n) => Math.round(n * 100) / 100;
  const box = (e) => { if (!e || e.hidden || !e.getClientRects().length) return null; const b = e.getBoundingClientRect(); return { top: r2(b.top), bottom: r2(b.bottom), left: r2(b.left), right: r2(b.right), h: r2(b.height), w: r2(b.width) }; };
  const out = {};
  for (const row of document.querySelectorAll('#log .tool.cc-shell[data-of-key]')) {
    const key = row.dataset.ofKey;
    const pre = row.querySelector('.tool-out pre');
    const lines = pre ? [...pre.querySelectorAll(':scope > .out-line')].map(box).filter(Boolean) : [];
    const pc = pre && getComputedStyle(pre);
    const pb = pre && pre.getBoundingClientRect();
    const foot = row.querySelector('.tool-out .out-foot');
    const more = foot && foot.querySelector(':scope > .out-more');
    const open = foot && foot.querySelector(':scope > .out-open');
    const less = foot && foot.querySelector(':scope > .out-less');
    const caret = (b) => { if (!b) return null; const a = getComputedStyle(b, '::after'); return { w: a.width, h: a.height, ml: a.marginLeft, mr: a.marginRight, va: a.verticalAlign, bg: a.backgroundColor, mask: a.maskImage || a.webkitMaskImage || '', color: getComputedStyle(b).color, display: a.display, font: parseFloat(getComputedStyle(b).fontSize) }; };
    const fold = pre && pre.querySelector(':scope > .out-fold');
    const inPre = row.querySelector('.tool-in pre');
    let cmd = null;
    if (inPre) {
      const ic = getComputedStyle(inPre);
      const ib = inPre.getBoundingClientRect();
      const probe = document.createElement('span');
      probe.style.cssText = 'position:absolute;visibility:hidden;width:1ch;height:0;text-indent:0';
      inPre.append(probe);
      const ch = probe.getBoundingClientRect().width;
      probe.remove();
      /* Where each character of the command starts, one rect per row it is on. */
      const texts = [];
      const walk = document.createTreeWalker(inPre, NodeFilter.SHOW_TEXT);
      for (let n = walk.nextNode(); n; n = walk.nextNode()) texts.push(n);
      const words = texts.map((n) => n.data).join('');
      const starts = [];
      let lastTop = null, i = 0;
      for (const n of texts) {
        for (let o = 0; o < n.data.length; o++, i++) {
          if (n.data[o] === '\n') continue;
          const rg = document.createRange();
          rg.setStart(n, o);
          rg.setEnd(n, o + 1);
          const b = rg.getClientRects()[0];
          if (b && (lastTop === null || b.top > lastTop + 2)) { starts.push({ i, left: r2(b.left), top: r2(b.top) }); lastTop = b.top; }
        }
      }
      const m = getComputedStyle(inPre, '::after');
      cmd = { ch: r2(ch), lh: parseFloat(ic.lineHeight), contentLeft: r2(ib.left + parseFloat(ic.borderLeftWidth) + parseFloat(ic.paddingLeft)), padLeft: r2(ib.left + parseFloat(ic.borderLeftWidth)),
        top: r2(ib.top + parseFloat(ic.borderTopWidth)), starts, words,
        mark: m.content === 'none' ? null : { top: parseFloat(m.top), left: parseFloat(m.left), w: parseFloat(m.width) },
        lines: row.querySelector('.tool-in').classList.contains('cmd-lines') };
    }
    out[key] = { width: row.getBoundingClientRect().width, lines, linesRight: pb ? r2(pb.right - parseFloat(pc.borderRightWidth) - parseFloat(pc.paddingRight)) : null,
      whole: pre ? pre.querySelectorAll('.out-line').length : 0,
      foot: foot ? { cls: foot.className, more: box(more), open: box(open), less: box(less), moreText: more && !more.hidden ? more.textContent : '', caret: caret(more), lessCaret: caret(less) } : null,
      fold: fold ? { box: box(fold), more: box(fold.querySelector('.out-more')), open: box(fold.querySelector('.out-open')), caret: caret(fold.querySelector('.out-more')) } : null,
      cmd };
  }
  return { classes: [...document.body.classList], rows: out };
}

/* t: { page, call, check, shot, until, folder, root } */
async function run(t) {
  const { page, call: api, check, shot, until } = t;
  PX = await SP.screenPx(page);
  const themeWas = await api('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => api('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  const c = await common.open(t, 'out-foot');
  if (!c) return;
  const read = () => c.f.evaluate(readFoot).catch(() => null);
  /* The Claude Code page's caret in Dark Modern and where its listing's foot sits, for the OpenCode page's to match. */
  let claudeCaret = null, claudeFoot = null;
  const width = (key, px) => c.f.evaluate(([k, w]) => { const r = document.querySelector(`#log .tool.cc-shell[data-of-key="${k}"]`); r.style.maxWidth = w ? `${w}px` : ''; return r.getBoundingClientRect().width; }, [key, px]);
  try {
    // OFT1. The turn's four commands, each with its box; each row marked with its command's key.
    await c.send('[turn:claude-out-foot] Run the four commands.');
    const ended = await c.ended(OUT.done);
    check(!!ended, 'the turn of four commands ends', ended && ended.log.slice(-400));
    common.drewCleanly(check, ended, 'the boxes of four commands');
    const marked = await c.f.evaluate((calls) => {
      const rows = [...document.querySelectorAll('#log .tool.cc-shell')];
      for (const r of rows) { const cmd = (r.querySelector('.tool-in pre') || {}).textContent || ''; const k = calls.find((x) => x.command === cmd); if (k) r.dataset.ofKey = k.key; }
      return document.querySelectorAll('#log .tool.cc-shell[data-of-key]').length;
    }, OUT.calls.map((x) => ({ key: x.key, command: x.command })));
    check(marked === OUT.calls.length, 'each of the four commands has its row', marked);

    // OFT2. The caret after the listing's count in each theme: 12px, in the button's colour, 3px after the words.
    for (const [name, cls] of THEMES) {
      await theme(name);
      await pointerAway(page, c.f, until);
      const v = await until(async () => { const x = await read(); return x && x.classes.includes(cls) && x.rows.list && x.rows.list.foot && x.rows.list.foot.caret ? x : null; }, 20000, 200) || await read();
      const tag = name.replace(/^Default /, '');
      const k = v && v.rows.list && v.rows.list.foot && v.rows.list.foot.caret;
      check(caretOk(k), `${tag}: the caret after "31 more lines" is a square about the words' size, clear of them and inside the button's end, set a little low`, k);
      if (cls === 'vscode-dark') claudeCaret = k;
      check(!!k && k.bg === k.color && /M4 6l4 4 4-4|M4 6L8 10L12 6/.test(k.mask), `${tag}: it is a caret pointing down in the button's colour, not a glyph`, k);
      const fk = v && v.rows.rows && v.rows.rows.fold && v.rows.rows.fold.caret;
      check(!!fk && !!k && len(fk.w, parseFloat(k.w)) && fk.bg === fk.color && /M4 6l4 4 4-4|M4 6L8 10L12 6/.test(fk.mask), `${tag}: so is the caret after "22 more lines" in the script's fold row, the same size`, fk);
    }
    await theme('Default Dark Modern');
    await until(async () => { const x = await read(); return x && x.classes.includes('vscode-dark') ? x : null; }, 20000, 200);

    // OFT3. Under the listing's box: the count's button holding Open in editor's line, level with it, a little before
    // the lines; Open in editor just under the last line, right-aligned with the lines.
    await c.f.evaluate(() => document.querySelector('#log .tool.cc-shell[data-of-key="list"]').scrollIntoView({ block: 'start' }));
    await pointerAway(page, c.f, until);
    const wide = await read();
    const L = wide.rows.list;
    const f = L && L.foot;
    /* The size of the foot's words, which the lengths below are measured against. */
    const size = f && f.caret ? f.caret.font : NaN;
    if (check(!!f && f.moreText.startsWith('31 more lines') && !!f.open && !!f.more && L.lines.length === 5, 'the listing shows five lines over "31 more lines" and Open in editor', L)) {
      const p = footPlace(L, size);
      check(p.held, 'the count\'s button holds Open in editor\'s line, level with it', { more: f.more, open: f.open });
      check(p.before, 'and starts a little before the lines', { more: f.more.left, lines: L.lines[0].left });
      check(p.under, 'Open in editor is just under the last line, clear of it', { open: f.open.top, last: L.lines[4].bottom });
      check(p.right, 'at the lines\' right', { open: f.open.right, right: L.linesRight });
      claudeFoot = { more: [f.more.top - f.open.top, f.more.bottom - f.open.bottom, f.more.left - L.lines[0].left], open: f.open.top - L.lines[4].bottom };
    }
    await shot('claude-out-foot-01-dark', { features: ['claude-out-foot'], part: common.EDITOR,
      expect: 'A Dark Modern conversation: the row "Bash Print thirty-six.txt" and its box with "$ cat thirty-six.txt", five lines "row 1 of 36 prints a few words" to "row 5 of 36 …", then under them "31 more lines" with a small down caret drawn in thin round lines after it, and "Open in editor" underlined at the right on the same line. Under it the thirty script\'s box with a row "22 more lines" and the same caret. Not: a caret that is a thicker or fainter font glyph, the count and Open in editor at different heights.' });

    // OFT4. In a box too narrow for both: Open in editor on the next line at the lines' right, straight under the
    // count's line; the same in the script's fold row.
    await width('list', 160);
    await width('rows', 160);
    const narrow = await until(async () => { const x = await read(); return x && x.rows.list.foot && x.rows.list.foot.open && x.rows.list.foot.open.top > x.rows.list.foot.more.top + 8 ? x : null; }, 5000, 100) || await read();
    const N = narrow.rows.list.foot;
    /* On the next line: under the count's words, its top within half the words' size of the count's foot. */
    check(!!N && Math.abs(N.open.top - N.more.bottom) <= size / 2 && near(N.open.right, narrow.rows.list.linesRight),
      'in a box 160px wide the listing\'s Open in editor goes onto the next line right-aligned with the lines, straight under the count\'s line', { foot: N, right: narrow.rows.list.linesRight });
    const NF = narrow.rows.rows.fold;
    check(!!NF && !!NF.open && NF.open.top > NF.more.top + 8 && near(NF.open.right, NF.box.right),
      'so does Open in editor in the script\'s fold row, at the row\'s right', NF);
    await c.f.evaluate(() => document.querySelector('#log .tool.cc-shell[data-of-key="list"]').scrollIntoView({ block: 'start' }));
    await pointerAway(page, c.f, until);
    await shot('claude-out-foot-02-narrow', { features: ['claude-out-foot'], part: common.EDITOR,
      expect: 'The same Dark Modern conversation with the two boxes narrowed to 160px: under the listing\'s lines "31 more lines" and its caret at the left, and on the next line "Open in editor" at the right edge of the lines, right under the count with no extra gap; the thirty script\'s fold row the same, "Open in editor" on its own line at the right. Not: Open in editor at the left of its line, a blank line between the count and it.' });
    await width('list', 0);

    // OFT5. The script unfolded: Show less under it holding its words, starting a little before the lines, over Open
    // in editor on a line of its own in a box too narrow for both.
    for (let i = 0; i < 4; i++) {
      const now = await read();
      if (now && now.rows.rows.whole === 30) break;
      const n = now ? now.rows.rows.whole : 0;
      await c.f.evaluate(() => { const r = document.querySelector('#log .tool.cc-shell[data-of-key="rows"]'); const b = r.querySelector('.out-fold > .out-more, .out-foot.out-midrow > .out-more:not([hidden])'); if (b) b.click(); });
      await until(async () => { const x = await read(); return x && x.rows.rows.whole > n ? x : null; }, 5000, 100);
    }
    await width('rows', 160);
    const un = await until(async () => { const x = await read(); const r = x && x.rows.rows; return r && r.whole === 30 && r.foot && r.foot.less && r.foot.open ? x : null; }, 5000, 100) || await read();
    const U = un.rows.rows;
    if (check(!!U.foot && !!U.foot.less && U.whole === 30, 'pressed, the script\'s thirty lines show with Show less under them', U)) {
      const lines = U.lines;
      check(U.foot.less.h >= U.foot.open.h - SLACK && U.foot.less.left <= lines[0].left + SLACK && U.foot.less.left >= lines[0].left - size,
        'Show less under them holds its words and starts a little before the lines', { less: U.foot.less, open: U.foot.open, lines: lines[0] });
      check(U.foot.open.top >= U.foot.less.bottom - size / 2 && U.foot.open.top <= U.foot.less.bottom + size,
        'in a box 160px wide Open in editor is on the next line, just under Show less and clear of its words', { less: U.foot.less, open: U.foot.open });
      check(!!U.foot.lessCaret && /M4 10l4-4 4 4|M4 10L8 6L12 10/.test(U.foot.lessCaret.mask) && !!claudeCaret && len(U.foot.lessCaret.w, parseFloat(claudeCaret.w)), 'Show less\'s caret points up, the count\'s size', U.foot.lessCaret);
    }
    await width('rows', 0);

    // OFT6. The long command in a narrow box: its rows after the first start where the first row's words start, with
    // the ↳ 2.25ch before them, level with the second row; the command of two lines has its second under the first's
    // words.
    await width('wrap', 260);
    const w = await until(async () => { const x = await read(); const m = x && x.rows.wrap && x.rows.wrap.cmd; return m && m.starts.length >= 2 ? x : null; }, 5000, 100) || await read();
    const M = w.rows.wrap.cmd;
    if (check(!!M && M.starts.length >= 2 && !!M.mark, 'in a box 260px wide the long command wraps onto more rows, with a ↳', M)) {
      check(near(M.starts[1].left, M.contentLeft) && near(M.starts[0].left, M.contentLeft), 'its rows start where its first row\'s words do, after "$ "', M.starts);
      /* Half a character to two wide, ending before the words, inside the box's padding. */
      check(M.mark.left >= 0 && M.padLeft + M.mark.left + M.mark.w <= M.contentLeft + SLACK && M.mark.w >= 0.5 * M.ch && M.mark.w <= 2 * M.ch,
        'the ↳ is before the words and clear of them', { mark: M.mark, contentLeft: M.contentLeft, padLeft: M.padLeft, ch: M.ch });
      check(near(M.mark.top, M.lh) && near(M.top + M.mark.top, M.starts[1].top, 3), 'and level with the second row', { mark: M.mark, lh: M.lh, top: M.top, row: M.starts[1] });
    }

    // OFT7. The same command's words as the panel writes them: each word with a hyphen one piece of at most 12
    // characters either side of a hyphen, every piece on one row; a <wbr> after each slash with three characters on
    // either side of it; the text itself is unchanged.
    const want = SW.breaks(command('wrap'));
    const got = await c.f.evaluate(() => {
      const pre = document.querySelector('#log .tool.cc-shell[data-of-key="wrap"] .tool-in pre');
      if (!pre) return null;
      const rowsOf = (n) => { const r = document.createRange(); r.selectNodeContents(n); return [...new Set([...r.getClientRects()].filter((x) => x.width > 0).map((x) => Math.round(x.top)))]; };
      return { text: pre.textContent, words: [...pre.querySelectorAll('.cmd-word')].map((w) => ({ text: w.textContent, rows: rowsOf(w).length, ws: getComputedStyle(w).whiteSpace })),
        wbr: pre.querySelectorAll('wbr[aria-hidden="true"]').length, rows: rowsOf(pre).length };
    });
    if (check(!!got && got.text === command('wrap'), 'the long command\'s text is as it was', got && got.text)) {
      check(JSON.stringify(got.words.map((x) => x.text)) === JSON.stringify(want.filter((x) => x.word).map((x) => x.text)),
        'its hyphenated words are pieces the panel keeps whole', { got: got.words, want: want.filter((x) => x.word) });
      check(got.words.every((x) => x.rows === 1 && x.ws === 'pre'), 'each piece on one row, not wrapped at its hyphen', got.words);
      check(got.wbr === want.filter((x) => x.wbr).length && got.wbr > 0, 'a row may break after a slash where the panel allows it', { got: got.wbr, want: want.filter((x) => x.wbr).length });
    }
    await c.f.evaluate(() => document.querySelector('#log .tool.cc-shell[data-of-key="wrap"]').scrollIntoView({ block: 'start' }));
    await pointerAway(page, c.f, until);
    await shot('claude-out-foot-03-rows', { features: ['claude-out-foot'], part: common.EDITOR,
      expect: 'The Dark Modern conversation with the long command\'s box 260px wide: "$ cat /var/tmp/a-folder-with-…" wrapping onto more rows, each row after the first starting under the "c" of "cat" with a small grey ↳ just before it, level with that row, a row ending at a slash or where two of the pieces the Claude Code panel cuts a hyphenated word into meet, each piece at most 12 characters either side of a hyphen and whole on its row, so that a row may end inside a word, as "tmp/a-folder-with-a-rathe" over "r-long-name/", rather than right after a hyphen. Under it the box of "Print two lines": "$ echo first-line" and under it "echo second-line" starting under "echo" of the first line, not under the "$". Not: the ↳ low in its row or touching the words, the second line under the "$".' });
    await width('wrap', 0);
    const T = (await read()).rows.two.cmd;
    check(!!T && !T.lines && T.starts.length === 2 && near(T.starts[1].left, T.starts[0].left) && near(T.starts[0].left, T.contentLeft),
      'the command of two lines has its second line under the first one\'s words, not under the "$"', T);
    await openCodeFoot(t, { caret: claudeCaret, foot: claudeFoot });
  } finally {
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    await c.close();
  }
}

/* Builds the view of an OpenCode conversation whose one turn runs the listing and the script through its bash tool. */
function openCodeView(now) {
  const at = (s) => now - 60000 + s * 1000;
  const calls = OUT.calls.filter((c) => c.key === 'list' || c.key === 'rows');
  const events = [
    { type: 'userMessage', text: 'Run the two commands.', at: at(1) },
    { type: 'turnStart', turnId: 'of1', at: at(1) },
    ...calls.flatMap((c, i) => [
      { type: 'toolCall', id: `of-call-${i + 1}`, name: 'bash', input: { command: c.command, description: c.description }, at: at(2 + i * 2) },
      { type: 'toolResult', id: `of-call-${i + 1}`, content: c.output, at: at(3 + i * 2) },
    ]),
    { type: 'text', delta: OUT.done, at: at(7) },
    { type: 'turnEnd', turnId: 'of1', reason: 'endTurn', at: at(8) },
  ];
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'opencode' });
  s = vm.reduceAll(events, s, now);
  return vm.toView(s);
}

/* OFT8. An OpenCode page given the same turn shows the same foot, in Dark Modern: claude-out-fold.css and
   claude-out-tail.css apply to every page except Codex's. `claude` is the Claude Code page's caret and foot. */
async function openCodeFoot(t, claude) {
  const { page, call, check, until } = t;
  const activeId = () => call('const x = vscode.window.tabGroups.activeTabGroup.activeTab; return x && x.input instanceof vscode.TabInputCustom ? x.input.uri.path.split("/")[1] : "";');
  const was = await activeId();
  await call('return vscode.commands.executeCommand("agentTower.chat.newConversation");').catch(() => {});
  const id = await until(async () => { const x = await activeId(); return x && x !== was ? x : null; }, 30000);
  const oc = id && await frameWith(page, '#input', 30000, id);
  if (!check(!!oc, 'a new OpenCode conversation opens in a tab', { id })) return;
  try {
    check(await oc.evaluate(() => document.body.dataset.agent) === 'OpenCode', 'the page is an OpenCode page');
    await oc.evaluate((v) => window.postMessage({ type: 'reset', items: v.items, head: v.head, now: Date.now() }, '*'), openCodeView(Date.now()));
    const marked = await until(() => oc.evaluate((calls) => {
      const rows = [...document.querySelectorAll('#log .tool.cc-shell')];
      for (const r of rows) {
        if (!r.classList.contains('open')) r.querySelector('.tool-head').click();
        const cmd = (r.querySelector('.tool-in pre') || {}).textContent || ''; const k = calls.find((x) => x.command === cmd); if (k) r.dataset.ofKey = k.key;
      }
      return document.querySelectorAll('#log .tool.cc-shell[data-of-key] .tool-out .out-foot, #log .tool.cc-shell[data-of-key] .tool-out .out-fold').length >= 2 || null;
    }, OUT.calls.map((x) => ({ key: x.key, command: x.command }))), 20000, 200);
    check(!!marked, 'OpenCode: the listing and the script each show a folded box', marked);
    await oc.evaluate(() => { const r = document.querySelector('#log .tool.cc-shell[data-of-key="list"]'); if (r) r.scrollIntoView({ block: 'start' }); });
    await pointerAway(page, oc, until);
    const v = await oc.evaluate(readFoot).catch(() => null);
    const L = v && v.rows.list;
    const f = L && L.foot;
    const k = f && f.caret;
    const cc = claude.caret;
    check(!!k && caretOk(k) && !!cc && len(k.w, parseFloat(cc.w)) && k.ml === cc.ml && k.mr === cc.mr && k.va === cc.va && k.bg === k.color && /M4 6l4 4 4-4|M4 6L8 10L12 6/.test(k.mask),
      'OpenCode: the caret after "31 more lines" is the Claude Code page\'s shape, size and place, in the button\'s colour', { caret: k, claude: cc });
    if (check(!!f && f.moreText.startsWith('31 more lines') && !!f.open && !!f.more && L.lines.length === 5, 'OpenCode: the listing shows five lines over "31 more lines" and Open in editor', L)) {
      const cf = claude.foot;
      const same = !!cf && near(f.more.top - f.open.top, cf.more[0]) && near(f.more.bottom - f.open.bottom, cf.more[1]) && near(f.more.left - L.lines[0].left, cf.more[2]) && near(f.open.top - L.lines[4].bottom, cf.open);
      check(same && near(f.open.right, L.linesRight),
        'OpenCode: the count\'s button and Open in editor sit as on the Claude Code page, Open in editor flush with the lines\' right edge', { f, lines: L.lines, right: L.linesRight, claude: cf });
    }
    const fk = v && v.rows.rows && v.rows.rows.fold && v.rows.rows.fold.caret;
    check(!!fk && !!cc && len(fk.w, parseFloat(cc.w)) && fk.bg === fk.color, 'OpenCode: the caret after "22 more lines" in the script\'s fold row is the same shape in the button\'s colour', fk);
  } finally {
    await call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg)); return true;', id).catch(() => {});
  }
}

module.exports = { run, readFoot };
