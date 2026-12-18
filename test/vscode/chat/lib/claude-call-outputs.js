// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Command outputs that the Claude Code panel's new look draws each in its own way, on a Claude Code page, for
 * test/vscode/chat/run.js on the stand-in claude program (helper/stand-in-turns/claude-call-outputs.js;
 * chat/media/claude-out-hints.js, claude-out-hints.css), in Dark Modern, in an editor tab:
 *   OC1 a git add and commit that first warns of five files' line endings: one line over the rest, "5 line ending
 *       warnings" at the left of the box's first line, 2px lower than a first line of output (1.5px either way, as the
 *       button's font sits in it), its next line 20.5px under the top of a first line, Open in editor at its right, the
 *       commit's two lines under it; pressed, it reads Show less over the five warnings and the commit's lines, and
 *       pressed again folds them.
 *   OC2 git status of fourteen lines: seven of git's own lines show, its advice and blank lines among them left out,
 *       over "7 more lines", a tab two characters wide; when it is pressed, all fourteen lines show and the tab stays
 *       two characters wide.
 *   OC3 git diff of one hunk: its first line, then "4 more lines" 17.6px under it (1.5px either way) with Open in
 *       editor at its right, then the hunk from 36.1px under the first line, a line each 16.575px, the lines about
 *       the file in the quiet ink; a line of the hunk from one edge of the box to the other, its sign 3 characters
 *       wide, the line removed on rgba(255, 0, 0, 0.09) with its sign in rgb(230, 153, 155), the line added on
 *       rgba(58, 214, 123, 0.12) with its sign in rgb(146, 189, 157), the ".0" it changed on rgba(60, 215, 120, 0.2) in
 *       rgb(238, 238, 238), nothing marked in the line removed; the box 164px tall with nothing to scroll
 *       sideways; pressed, all twelve lines show over Show less at the box's left and Open in editor, the box
 *       230.3px tall; Show less folds it again.
 *   OC4 a PowerShell listing of a folder in its columns: with its text 420px wide, the times from 7 characters in, the
 *       lengths from 43 and the names from 49 (each from the spaces it starts with); 300px wide, the times left out,
 *       the lengths from 7 and the names from 13; 140px wide, the lengths left out too and the names from 7, the line
 *       naming the folder on two rows, "src" on the second 11 characters in; its words as PowerShell printed them at
 *       each width.
 * Lengths within half a pixel, or the margin given; in a window drawn with fewer screen pixels than page pixels (a
 * zoomed-out macOS window), within one screen pixel where that is more (lib/screen-px.js). The theme and the channel
 * setting are put back.
 */
const { kit, sentIn } = require('./t1-menu');
const { pointerAway } = require('./pointer-away');
const { OUTPUTS } = require('../helper/stand-in-turns/claude-call-outputs');
const SP = require('./screen-px');
const path = require('path');

const EDITOR = '#workbench\\.parts\\.editor';
let PX = 1;
const near = (a, b, d = 0.5) => SP.near(a, b, PX, d);

/* In the page: the turn's four command rows, for each box the lines in sight and how far their tops are from the box's
   top, the line of warnings and the box's foot. Null until the four are drawn and the turn has ended. */
function readOutputs() {
  const rows = [...document.querySelectorAll('#log .tool.cc-shell')].filter((r) => r.getClientRects().length);
  if (rows.length < 4 || document.body.dataset.status !== 'idle') return null;
  const texts = (e, top) => {
    const out = [];
    const tw = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
    let n;
    while ((n = tw.nextNode())) {
      if (!n.textContent.trim() || n.parentElement.closest('[hidden], .tool-row-label')) continue;
      const rg = document.createRange();
      rg.selectNodeContents(n);
      const r = [...rg.getClientRects()].find((x) => x.width > 0);
      if (r) out.push({ text: n.textContent.replace(/\n$/, ''), left: r.left, top: r.top - top });
    }
    return out;
  };
  return rows.slice(-4).map((row) => {
    const out = row.querySelector(':scope > .tool-body > .tool-out');
    const top = out.getBoundingClientRect().top;
    const warn = out.querySelector('.out-warn:not([hidden])');
    const foot = out.querySelector('.out-foot:not(.in-foot)');
    const shown = (e) => !!e && !e.hidden && e.getClientRects().length > 0;
    return {
      command: (row.querySelector('.tool-in pre') || {}).textContent || '',
      lines: [...out.querySelectorAll('.out-line')].filter(shown).map((l) => l.textContent.replace(/\n$/, '')),
      texts: texts(out, top),
      warn: warn ? { count: warn.querySelector('.out-more').textContent, open: shown(warn.querySelector('.out-open')), lines: shown(out.querySelector('.out-warn-lines')) ? out.querySelector('.out-warn-lines').textContent.split('\n') : [] } : null,
      foot: foot ? [...foot.children].filter(shown).map((c) => c.textContent) : [],
    };
  });
}

/* In the page: the diff's box (the third of the turn's rows), the lines in sight with their kinds, their tops from the
   first line's top, and their edges, fill and sign colour; the box's count and the buttons in sight. */
function readDiff() {
  const row = [...document.querySelectorAll('#log .tool.cc-shell')].filter((r) => r.getClientRects().length).slice(-4)[2];
  if (!row) return null;
  const out = row.querySelector(':scope > .tool-body > .tool-out');
  const pre = out.querySelector('pre');
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = 'rgba(0, 0, 0, 0)'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); return [...cx.getImageData(0, 0, 1, 1).data].join(','); };
  const textAt = (e) => { const rg = document.createRange(); rg.selectNodeContents(e); return [...rg.getClientRects()].find((x) => x.width > 0) || null; };
  const shown = (e) => !!e && !e.hidden && e.getClientRects().length > 0;
  const box = out.getBoundingClientRect();
  const lines = [...out.querySelectorAll('.out-line')].filter(shown);
  const first = lines.length ? textAt(lines[0]).top : 0;
  const count = [...out.querySelectorAll('.out-more')].find((b) => shown(b) && /more lines/.test(b.textContent));
  /* The width of 1ch in the box's font, measured in a line of the hunk. */
  const ch = (() => {
    const at = lines.find((l) => l.querySelector('.diff-sign')) || pre;
    const p = document.createElement('span');
    p.style.cssText = 'position:absolute;display:inline-block;width:100ch;height:0';
    at.append(p);
    const w = p.getBoundingClientRect().width / 100;
    p.remove();
    return w;
  })();
  return {
    ch, height: box.height, sideways: pre.scrollWidth - pre.clientWidth, lessTop: shown(out.querySelector('.out-less-top')),
    lines: lines.map((l) => { const r = l.getBoundingClientRect(); const sign = l.querySelector('.diff-sign'); const cs = getComputedStyle(l); return {
      text: l.textContent.replace(/\n$/, ''), kind: l.dataset.diffLine || '', top: textAt(l).top - first, left: r.left - box.left, right: box.right - r.right,
      fill: rgba(cs.backgroundColor), ink: rgba(cs.color), sign: sign ? { width: sign.getBoundingClientRect().width, ink: rgba(getComputedStyle(sign).color) } : null,
      words: [...l.querySelectorAll('.diff-word')].map((w) => ({ text: w.textContent, fill: rgba(getComputedStyle(w).backgroundColor), ink: rgba(getComputedStyle(w).color) })) }; }),
    count: count ? { text: count.textContent, top: textAt(count).top - first, open: shown(count.parentElement.querySelector('.out-open')) } : null,
    foot: [...out.querySelectorAll('.out-foot > button')].filter(shown).map((b) => ({ text: b.textContent, left: b.getBoundingClientRect().left - box.left })),
  };
}

/* In the page: the PowerShell listing's box (the last of the turn's rows) with its text `width` px wide, each line's
   parts in sight with their left from the text's start and their top, in characters, and the box's words; then the
   box as it was. */
async function readListing(width) {
  const row = [...document.querySelectorAll('#log .tool.cc-shell')].filter((r) => r.getClientRects().length).slice(-4)[3];
  if (!row) return null;
  const pre = row.querySelector(':scope > .tool-body > .tool-out pre');
  const probe = document.createElement('span');
  probe.textContent = 'x'.repeat(100);
  pre.append(probe);
  const ch = probe.getBoundingClientRect().width / 100;
  probe.remove();
  Object.assign(pre.style, { width: `${width}px`, boxSizing: 'content-box', paddingInline: '0px', marginInline: '0px' });
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  const left = pre.getBoundingClientRect().left;
  const first = pre.getBoundingClientRect().top;
  const parts = [];
  const tw = document.createTreeWalker(pre, NodeFilter.SHOW_TEXT);
  let n;
  while ((n = tw.nextNode())) {
    if (!n.textContent.trim()) continue;
    const rg = document.createRange();
    rg.selectNodeContents(n);
    for (const r of [...rg.getClientRects()].filter((x) => x.width > 0)) parts.push({ text: n.textContent.trim(), at: Math.round((r.left - left) / ch * 10) / 10, row: Math.round((r.top - first) / 16.575) });
  }
  const words = pre.textContent;
  Object.assign(pre.style, { width: '', boxSizing: '', paddingInline: '', marginInline: '' });
  return { ch, parts, words, table: pre.classList.contains('out-table') };
}

/* In the page: how many characters in from the start of its line "modified:" starts in the git status box (the second
   of the turn's rows). */
function statusTab() {
  const row = [...document.querySelectorAll('#log .tool.cc-shell')].filter((r) => r.getClientRects().length).slice(-4)[1];
  const line = row && [...row.querySelectorAll('.out-line')].find((l) => l.getClientRects().length && /modified:/.test(l.textContent));
  if (!line || !line.firstChild) return null;
  const probe = document.createElement('span');
  probe.textContent = 'x'.repeat(100);
  line.append(probe);
  const ch = probe.getBoundingClientRect().width / 100;
  probe.remove();
  const node = line.firstChild;
  const rg = document.createRange();
  rg.setStart(node, node.textContent.indexOf('m'));
  rg.setEnd(node, node.textContent.indexOf('m') + 1);
  const ls = getComputedStyle(line);
  const pre = line.closest('pre');
  /* With the tab's width in characters, what sets it: the line's and its box's classes and the line's own rules. */
  return { tab: Math.round((rg.getBoundingClientRect().left - line.getBoundingClientRect().left) / ch * 10) / 10, line: line.className,
    pre: pre ? pre.className : '', out: (line.closest('.tool-out') || {}).className || '', tabSize: ls.tabSize, indent: ls.textIndent, space: ls.whiteSpace,
    hang: line.style.getPropertyValue('--hang'), padding: ls.paddingLeft };
}

async function run(t) {
  const { page, call, check, shot, until, folder, root } = t;
  const k = kit(t);
  PX = await SP.screenPx(page);
  const was = await k.channels();
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  const log = path.join(root, 'claude-call-outputs.jsonl');
  let id = '';
  let f = null;
  try {
    await theme('Default Dark Modern');
    await k.standIn('Stand-in call outputs', 'claude-call-outputs', log);
    await k.trust(folder);
    const c = await k.open();
    id = c.id;
    f = c.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page in a tab of its own', c.id)) return;
    const went = await k.send(f, log, '[turn:claude-call-outputs] outputs');
    check(went && !!(await k.readIn(log, (w) => w.startsWith('[turn:claude-call-outputs]'))), 'the message goes to the stand-in program', sentIn(log));
    const v = await until(() => f.evaluate(readOutputs), 60000, 300);
    if (!check(!!v, 'the turn draws its four commands', v)) return;
    const [commit, status] = v;
    // OC1. The line ending warnings.
    check(!!commit.warn && commit.warn.count === '5 line ending warnings' && commit.warn.open && commit.warn.lines.length === 0,
      'a git commit\'s five line ending warnings fold into "5 line ending warnings", Open in editor at its right', commit.warn);
    check(JSON.stringify(commit.lines) === JSON.stringify(OUTPUTS.commit.output.split('\n').slice(5)), 'the commit\'s own two lines show under it', commit.lines);
    const count = commit.texts.find((x) => x.text === '5 line ending warnings');
    const next = commit.texts.find((x) => x.text.startsWith('[main'));
    const statusFirst = status.texts[0];
    check(!!count && !!next && !!statusFirst && near(count.top, statusFirst.top + 2, 1.5) && near(next.top, statusFirst.top + 20.5, 1) && near(count.left, statusFirst.left),
      'the count stands where the box\'s first line is, 2px lower than a first line of output, the commit\'s lines under it', { count, next, statusFirst });
    await f.click('#log .tool.cc-shell .out-warn .out-more');
    const opened = await until(async () => { const x = await f.evaluate(readOutputs); return x && x[0].warn && x[0].warn.count === 'Show less' ? x[0] : null; }, 5000, 100);
    check(!!opened && opened.warn.lines.length === 5 && opened.warn.lines.every((l) => l.startsWith('warning: in the working copy of')),
      'pressed, it reads Show less over the five warnings', opened && opened.warn);
    await pointerAway(page, f, until);
    await f.evaluate(() => { const r = document.querySelector('#log .tool.cc-shell'); if (r) (r.previousElementSibling || r).scrollIntoView({ block: 'start' }); });
    await shot('claude-call-outputs-01-warnings-dark', { features: ['claude-call-outputs'], part: EDITOR,
      expect: 'A Claude Code chat tab in Dark Modern: the row "Bash Commit the sums" open on "$ git add -A && git commit -m "Add the sums"", under it "Show less" with a caret pointing up at the left and "Open in editor" at the right, five lines "warning: in the working copy of \'src/a.js\', LF will be replaced by CRLF the next time Git touches it" for a.js to e.js, then "[main 1a2b3c4] Add the sums" and " 5 files changed, 40 insertions(+)"; under it the git status row with seven lines and "7 more lines". No line ending warning shown twice.' });
    await f.click('#log .tool.cc-shell .out-warn .out-more');
    const shut = await until(async () => { const x = await f.evaluate(readOutputs); return x && x[0].warn && x[0].warn.count === '5 line ending warnings' ? x[0] : null; }, 5000, 100);
    check(!!shut && shut.warn.lines.length === 0, 'pressed again, it folds them', shut && shut.warn);
    // OC2. git status's advice.
    const own = ['On branch main', "Your branch is up to date with 'origin/main'.", 'Changes not staged for commit:', '\tmodified:   src/sum.js', '\tmodified:   src/table.js', 'Untracked files:', '\tnotes.txt'];
    check(JSON.stringify(status.lines) === JSON.stringify(own) && status.foot[0] === '7 more lines',
      'git status shows its own seven lines, its advice and blank lines left out, over "7 more lines"', { lines: status.lines, foot: status.foot });
    const tab = await f.evaluate(statusTab);
    check(!!tab && tab.tab === 2, 'its tab is two characters wide', tab);
    await f.evaluate(() => [...document.querySelectorAll('#log .tool.cc-shell')][1].querySelector('.out-foot .out-more').click());
    const all = await until(async () => { const x = await f.evaluate(readOutputs); return x && x[1].lines.length === 14 ? x[1] : null; }, 5000, 100);
    check(!!all, 'once it is pressed, all fourteen of its lines show', all && all.lines);
    const tabAll = await f.evaluate(statusTab);
    check(!!tabAll && tabAll.tab === 2, 'its tab as wide once it shows them all', tabAll);
    // OC3. The diff.
    const diff = OUTPUTS.diff.output.split('\n');
    const d = await f.evaluate(readDiff);
    check(!!d && JSON.stringify(d.lines.map((l) => l.text)) === JSON.stringify([diff[0], ...diff.slice(5)]) && !!d.count && d.count.text === '4 more lines' && d.count.open
      && near(d.count.top, 17.6, 1.5) && d.lines.slice(1).every((l, i) => near(l.top, 36.1 + 16.575 * i)),
      'git diff shows its first line, "4 more lines" with Open in editor, then its hunk', d && { lines: d.lines.map((l) => [l.text, l.top]), count: d.count });
    const [removed, added] = d ? [d.lines.find((l) => l.kind === 'removed'), d.lines.find((l) => l.kind === 'added')] : [];
    const signed = d ? d.lines.filter((l) => l.sign) : [];
    check(!!d && d.lines[0].kind === 'about' && d.lines[0].ink === '164,164,164,255' && signed.length === 7 && signed.every((l) => near(l.left, 0) && near(l.right, 0) && near(l.sign.width, 3 * d.ch))
      && !!removed && removed.fill === '255,0,0,23' && removed.sign.ink === '230,153,155,255' && !!added && added.fill === '58,214,123,31' && added.sign.ink === '146,189,157,255'
      && near(d.height, 164) && d.sideways === 0,
      'its first line in the quiet ink, the hunk\'s lines from edge to edge, the removed and added lines on their fills, their signs in their own colours, nothing to scroll sideways', d && { first: d.lines[0], removed, added, signed: signed.length, ch: d.ch, height: d.height, sideways: d.sideways, px: PX });
    check(!!added && JSON.stringify(added.words) === JSON.stringify([{ text: '.0', fill: '60,215,120,51', ink: '238,238,238,255' }]) && removed.words.length === 0,
      'the ".0" in the line added, the changed word on the fill of an added word, in the strong ink; nothing marked in the line removed', added && { added: added.words, removed: removed.words });
    await pointerAway(page, f, until);
    await f.evaluate(() => { const r = [...document.querySelectorAll('#log .tool.cc-shell')][2]; if (r) r.scrollIntoView({ block: 'start' }); });
    await shot('claude-call-outputs-02-diff-dark', { features: ['claude-call-outputs'], part: EDITOR,
      expect: 'A Claude Code chat tab in Dark Modern: the row "Bash Show the change to the sum" open on "$ git diff src/sum.js", under it "diff --git a/src/sum.js b/src/sum.js" in grey, then "4 more lines" with a caret at the left and "Open in editor" at the right, then " function sum(list) {", the line "-  let total = 0;" on a dark red band across the whole box with its minus sign in pink, "+  let total = 0.0;" on a dark green band with its plus sign in green and its ".0" on a brighter green, then the four unchanged lines down to " module.exports = sum;". The signs stand apart from the code by two spaces.' });
    await f.evaluate(() => [...[...document.querySelectorAll('#log .tool.cc-shell')][2].querySelectorAll('.out-more')].find((b) => /more lines/.test(b.textContent)).click());
    const whole = await until(async () => { const x = await f.evaluate(readDiff); return x && x.lines.length === 12 ? x : null; }, 5000, 100);
    check(!!whole && JSON.stringify(whole.lines.map((l) => l.text)) === JSON.stringify(diff) && JSON.stringify(whole.foot.map((b) => b.text)) === '["Show less","Open in editor"]'
      && near(whole.foot[0].left, 2) && !whole.lessTop && near(whole.height, 230.3),
      'pressed, all twelve lines show over Show less at the box\'s left and Open in editor', whole && { foot: whole.foot, lessTop: whole.lessTop, height: whole.height });
    await f.evaluate(() => [...document.querySelectorAll('#log .tool.cc-shell')][2].querySelector('.out-foot .out-more').click());
    const again = await until(async () => { const x = await f.evaluate(readDiff); return x && x.count && x.lines.length === 8 ? x : null; }, 5000, 100);
    check(!!again, 'Show less folds it again over "4 more lines"', again && again.lines.map((l) => l.text));
    // OC4. The PowerShell listing.
    const at = (x, text, row) => x && x.parts.filter((p) => p.text === text && (row === undefined || p.row === row)).map((p) => p.at);
    const listed = OUTPUTS.listing.output.replace(/^\n|\n$/g, '');
    const wide = await f.evaluate(readListing, 420);
    check(!!wide && wide.table && JSON.stringify(at(wide, 'LastWriteTime')) === '[7]' && JSON.stringify(at(wide, '120')) === '[43]' && JSON.stringify(at(wide, 'sum.js')) === '[49]' && wide.words === listed,
      'a PowerShell listing 420px wide shows its times, lengths and names in their columns', wide && { ch: wide.ch, parts: wide.parts.slice(0, 12) });
    const mid = await f.evaluate(readListing, 300);
    check(!!mid && at(mid, 'LastWriteTime').every((x) => x < 0) && JSON.stringify(at(mid, 'Length')) === '[7]' && JSON.stringify(at(mid, 'sum.js')) === '[13]' && mid.words === listed,
      '300px wide, its times are left out, the lengths and names following the modes', mid && mid.parts.slice(0, 12));
    const narrow = await f.evaluate(readListing, 140);
    check(!!narrow && at(narrow, 'Length').every((x) => x < 0) && JSON.stringify(at(narrow, 'sum.js')) === '[7]' && JSON.stringify(at(narrow, 'src', 1)) === '[11]' && narrow.words === listed,
      '140px wide, the lengths are left out too, the names following the modes, the folder\'s line on two rows the second set in', narrow && narrow.parts.slice(0, 12));
  } finally {
    if (id) await k.close(id);
    await k.putBack(was).catch(() => {});
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
  }
}

module.exports = { run, readOutputs, readDiff, readListing, statusTab };
