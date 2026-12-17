// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Command outputs on a Claude Code page that the Claude Code panel's new look draws in ways of their own, for
 * test/vscode/chat/run.js on the stand-in claude program (helper/stand-in-turns/claude-call-outputs.js;
 * chat/media/claude-out-hints.js, claude-out-hints.css), in Dark Modern, in an editor tab:
 *   OC1 a git add and commit that first warns of five files' line endings: one line over the rest, "5 line ending
 *       warnings" at the box's left where the box's first line is, 2px higher than a first line of output, Open in
 *       editor at its right, the commit's two lines under it; pressed, it reads Show less over the five warnings and
 *       the commit's lines, and pressed again folds them.
 *   OC2 git status of fourteen lines: seven of git's own lines show, its advice and blank lines among them left out,
 *       over "7 more lines"; pressed, all fourteen show.
 * Lengths within half a pixel. The theme and the channel setting are put back.
 */
const { kit, sentIn } = require('./t1-menu');
const { pointerAway } = require('./pointer-away');
const { OUTPUTS } = require('../helper/stand-in-turns/claude-call-outputs');
const path = require('path');

const EDITOR = '#workbench\\.parts\\.editor';
const near = (a, b, d = 0.5) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= d;

/* In the page: the turn's four command rows, each box's lines in sight with their tops from the box's top, the line of
   warnings and the box's foot. Null until the four are drawn and the turn has ended. */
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

async function run(t) {
  const { page, call, check, shot, until, folder, root } = t;
  const k = kit(t);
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
    check(!!count && !!next && !!statusFirst && near(count.top, statusFirst.top + 2) && near(next.top, count.top + 18.5, 1) && near(count.left, statusFirst.left),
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
    await f.evaluate(() => [...document.querySelectorAll('#log .tool.cc-shell')][1].querySelector('.out-foot .out-more').click());
    const all = await until(async () => { const x = await f.evaluate(readOutputs); return x && x[1].lines.length === 14 ? x[1] : null; }, 5000, 100);
    check(!!all, 'pressed, all fourteen of its lines show', all && all.lines);
  } finally {
    if (id) await k.close(id);
    await k.putBack(was).catch(() => {});
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
  }
}

module.exports = { run, readOutputs };
