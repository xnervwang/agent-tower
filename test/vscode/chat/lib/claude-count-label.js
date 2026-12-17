// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a screen reader says for the count of a call's row, as the Claude Code panel's new look names its count of a
 * change's lines, for test/vscode/chat/run.js: on a Claude Code page, on the stand-in claude program (lib/t2-cards.js,
 * helper/stand-in-turns/claude-count-label.js), and on an OpenCode page, with the made-up turn of
 * lib/claude-opencode-change-marks.js posted to it, each row's count and the caret after it are one button named
 * "1 line added, 1 removed, diff", both numbers said, a nought too, their thousands grouped, a new file's
 * "3 lines added, diff" (media/claude-ended-fold.js); that button, the row's one (its head no button then, as the
 * panel's), is named with those words rather than the marks drawn. The marks stay as they are drawn, in the page's green and red
 * (--cc-added-text, --cc-removed-text, as the theme resolves them) at 12/13 of the chat's text within half a pixel, and
 * no state that shows words is an image. Read as attributes and, where Playwright gives it, in the page's
 * accessibility tree, in a dark and a light theme. The theme and the tabs are put back.
 */
const fs = require('fs');
const path = require('path');
const C = require('./t2-cards');
const OC = require('./claude-opencode-change-marks');
const { pointerAway } = require('./pointer-away');

const MESSAGE = '[turn:claude-count-label] Make the changes.';
const DARK = 'Default Dark Modern';
const LIGHT = 'Default Light Modern';
/* What an OpenCode row's count of OC.ROWS is named. */
const OPENCODE_LABELS = Object.freeze(['1 line added, 1 removed', '3 lines added', '1,204 lines added, 31 removed']);

/* In the page: each call row's state that shows a count, in order, with its tool's name and summary, its role and
   name, its text and size and those of its marks ({ text, color [r, g, b, a], size }); the role and name of each state
   that shows words; the colours the theme gives --cc-added-text and --cc-removed-text; the chat's text size, the agent,
   the status and whether the theme is light. */
function readCounts() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], Math.round(d[3] / 255 * 1000) / 1000]; };
  const body = document.body;
  const probe = (v) => { const p = document.createElement('span'); p.style.color = `var(${v})`; body.append(p); const c = rgba(getComputedStyle(p).color); p.remove(); return c; };
  const part = (e) => (e ? { text: e.textContent, color: rgba(getComputedStyle(e).color), size: parseFloat(getComputedStyle(e).fontSize) } : null);
  const words = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  const states = [...document.querySelectorAll('#log .tool > .tool-head > .tool-state')];
  const counted = (s) => !!s.querySelector(':scope > .n-add, :scope > .n-del');
  const rows = states.filter(counted).map((s) => {
    const head = s.parentElement;
    return { tool: words(head.querySelector('.tool-name')), summary: words(head.querySelector('.tool-summary')), headRole: head.getAttribute('role'),
      text: s.textContent, role: s.getAttribute('role'), label: s.getAttribute('aria-label'), size: parseFloat(getComputedStyle(s).fontSize),
      folds: s.classList.contains('count-fold'), carets: s.querySelectorAll(':scope > .ended-caret').length,
      add: part(s.querySelector(':scope > .n-add')), del: part(s.querySelector(':scope > .n-del')) };
  });
  const plain = states.filter((s) => !counted(s)).map((s) => ({ text: s.textContent, role: s.getAttribute('role'), label: s.getAttribute('aria-label') }));
  return { rows, plain, green: probe('--cc-added-text'), red: probe('--cc-removed-text'),
    text: parseFloat(getComputedStyle(body).getPropertyValue('--vscode-chat-font-size')) || 13,
    agent: body.dataset.agent || '', status: body.dataset.status || '', light: body.classList.contains('vscode-light'),
    log: words(document.getElementById('log')) };
}

/* Whether colours `a` and `b` are the same within one of a channel and .01 of alpha. */
function same(a, b) {
  return !!a && !!b && a.slice(0, 3).every((x, i) => Math.abs(x - b[i]) <= 1) && Math.abs(a[3] - b[3]) <= 0.01;
}

/* The checks of page `f` read as `v`, in theme `kind`, against `want` ([{ file, counts, label }] in the rows' order);
   `tag` names the page in each message. */
async function judge(t, f, v, kind, want, tag) {
  const { check } = t;
  const size = v.text * 12 / 13;
  check(v.rows.length === want.length, `${tag}, ${kind}: ${want.length} rows show a count`, v.rows.map((r) => [r.tool, r.summary, r.text]));
  want.forEach((w, i) => {
    const r = v.rows[i];
    if (!r) return;
    check(r.summary.includes(path.basename(w.file)) && r.text === w.counts && r.role === 'button' && r.label === `${w.label}, diff` && r.folds && r.carets === 1,
      `${tag}, ${kind}: the count "${w.counts}" of ${path.basename(w.file)} and the caret after it are a button named "${w.label}, diff"`, r);
    check((!r.add || same(r.add.color, v.green)) && (!r.del || same(r.del.color, v.red)) && (!!r.add || !!r.del),
      `${tag}, ${kind}: its marks are drawn in the page's green and red`, { add: r.add && r.add.color, del: r.del && r.del.color, want: [v.green, v.red] });
    check(Math.abs(r.size - size) <= 0.5 && [r.add, r.del].filter(Boolean).every((p) => Math.abs(p.size - size) <= 0.5),
      `${tag}, ${kind}: at 12/13 of the chat's text, ${size.toFixed(2)}px`, { size: r.size, add: r.add && r.add.size, del: r.del && r.del.size });
  });
  check(v.plain.every((p) => p.role !== 'img' && p.label === null), `${tag}, ${kind}: no state that shows words is an image or has a name of its own`, v.plain);
  /* The row's button, its count, as a screen reader names it, where this Playwright gives the accessibility tree. */
  const heads = f.locator('#log .tool > .tool-head > .tool-state.count-fold');
  if (typeof heads.ariaSnapshot !== 'function') { console.log('  note  this Playwright has no ariaSnapshot; the accessibility tree is not read'); return; }
  const trees = [];
  for (let i = 0; i < want.length; i++) trees.push(await heads.nth(i).ariaSnapshot({ timeout: 5000 }).catch((e) => `(${e.message})`));
  /* The button's own name is on the snapshot's first line. */
  const nameOf = (yaml) => { const m = /^- '?button "((?:[^"\\]|\\.)*)"/.exec(String(yaml)); return m ? m[1] : null; };
  check(want.every((w, i) => { const n = nameOf(trees[i]); return n !== null && n.includes(w.label) && !n.includes(w.counts); }),
    `${tag}, ${kind}: each row's button is named with its count's words, not its marks`, trees);
  const named = [];
  for (const w of want) named.push(await f.getByRole('button', { name: `${w.label}, diff`, exact: true }).count());
  check(named.every((n) => n === 1), `${tag}, ${kind}: a screen reader finds each count's button by that name, once`, named);
}

/* t: { page, call, check, shot, until, sleep, frameWith, folder, root } */
async function run(t) {
  const { call, check, shot, until, folder } = t;
  const { CALLS, DONE } = C.turnOf('claude-count-label');
  C.putFiles(folder, Object.fromEntries(CALLS.filter((c) => c.before !== null).map((c) => [c.file, c.before])));
  for (const c of CALLS.filter((x) => x.before === null)) fs.rmSync(path.join(folder, c.file), { force: true });
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  try {
    await theme(DARK);
    await claudePage(t, theme, CALLS, DONE);
    await openCodePage(t, theme);
  } finally {
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
  }

  async function claudePage(tt, setTheme, calls, done) {
    const conv = await C.open(tt, { channel: 'Stand-in count labels' });
    if (!conv) return;
    const { f } = conv;
    try {
      await C.send(f, MESSAGE);
      const ended = await until(async () => { const v = await f.evaluate(readCounts); return v.status === 'idle' && v.log.includes(done) ? v : null; }, 60000, 300);
      if (!check(!!ended, 'the Claude Code turn makes its four changes and ends with its reply', await f.evaluate(readCounts))) return;
      for (const kind of ['dark', 'light']) {
        if (kind === 'light') await setTheme(LIGHT);
        const v = (await until(async () => { const r = await f.evaluate(readCounts); return r.light === (kind === 'light') && r.rows.length >= calls.length ? r : null; }, 20000, 300)) || await f.evaluate(readCounts);
        check(v.agent === 'Claude Code', 'the page is a Claude Code page', v.agent);
        await judge(tt, f, v, kind, calls, 'Claude Code');
        /* The conversation from its top: the message, then the first rows with a count under it. */
        await f.evaluate(() => {
          const s = document.querySelector('#log .tool > .tool-head > .tool-state.count-fold');
          for (let n = s && s.parentElement; n; n = n.parentElement) if (n.scrollHeight > n.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(n).overflowY)) n.scrollTop = 0;
          if (document.scrollingElement) document.scrollingElement.scrollTop = 0;
        });
        await pointerAway(tt.page, f, tt.until);
        if (kind === 'dark') {
          await shot('count-label-01-claude-dark', { features: ['claude-count-label'], part: C.EDITOR,
            expect: 'A Claude Code conversation in Dark Modern after the turn, from its top: the message "[turn:claude-count-label] Make the changes.", the first line of the reply "I will raise the limit, write the total, fill the table and drop the drafts.", then the row "Edit limits.js" with "+1 −1" at its right end in green and red and its two changed lines under it, the row "Write total.js" with "+3" in green and its three numbered lines, then the row "Edit table.js" with "+1,204 −31" and the start of its removed lines "old row 1", "old row 2"… The words a screen reader says for the counts ("1 line added, 1 removed") are not drawn. Not: a count written out in words, "+0" or "−0", a hyphen in place of the minus sign, or a row without its count.' });
        } else {
          await shot('count-label-02-claude-light', { features: ['claude-count-label'], part: C.EDITOR,
            expect: 'The same rows in Light Modern, on white: "+1 −1" at the right end of "Edit limits.js", "+3" at that of "Write total.js" and "+1,204 −31" at that of "Edit table.js", in a dark green and a dark red. Not: a count written out in words, light-coloured counts, or a hyphen in place of the minus sign.' });
        }
      }
      await setTheme(DARK);
    } finally {
      await conv.close();
    }
  }

  async function openCodePage(tt, setTheme) {
    const { page, frameWith } = tt;
    const activeId = () => call('const x = vscode.window.tabGroups.activeTabGroup.activeTab; return x && x.input instanceof vscode.TabInputCustom ? x.input.uri.path.split("/")[1] : "";');
    await call('await vscode.commands.executeCommand("notifications.clearAll"); await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return true;').catch(() => {});
    await call('return vscode.commands.executeCommand("agentTower.chat.newConversation");').catch(() => {});
    const id = await until(async () => (await activeId()) || null, 30000);
    if (!check(!!id, 'a new OpenCode conversation opens in a tab')) return;
    const f = await frameWith(page, '#input', 30000, id);
    if (!check(!!f, 'its page loads')) return;
    try {
      await f.evaluate((v) => window.postMessage({ type: 'reset', items: v.items, head: v.head, now: Date.now() }, '*'), OC.viewOf(Date.now()));
      const want = OC.ROWS.map((r, i) => ({ file: r.file, counts: r.counts, label: OPENCODE_LABELS[i] }));
      for (const kind of ['dark', 'light']) {
        if (kind === 'light') await setTheme(LIGHT);
        const v = (await until(async () => { const r = await f.evaluate(readCounts); return r.light === (kind === 'light') && r.rows.length >= want.length ? r : null; }, 20000, 300)) || await f.evaluate(readCounts);
        check(v.agent === 'OpenCode', 'the page is an OpenCode page', v.agent);
        await judge(tt, f, v, kind, want, 'OpenCode');
        if (kind === 'dark') {
          await f.evaluate((h) => { const d = [...document.querySelectorAll('#log .tool .tool-diff')].find((e) => !e.hidden && e.textContent.includes(h)); if (d) d.closest('.tool').scrollIntoView({ block: 'center' }); }, OC.ROWS[0].has);
          await pointerAway(page, f, until);
          await shot('count-label-03-opencode-dark', { features: ['claude-count-label'], part: C.EDITOR,
            expect: 'An OpenCode conversation in Dark Modern: the Edit row of limits.js with "+1 −1" at its right end in green and red, the Write row of total.js with "+3", the Edit row of table.js with "+1,204 −31", each with its lines. The words a screen reader says for the counts are not drawn. Not: a count written out in words, "3 lines", or a hyphen in place of the minus sign.' });
        }
      }
    } finally {
      await page.mouse.move(5, 5).catch(() => {});
      await call('return vscode.commands.executeCommand("workbench.action.closeActiveEditor");').catch(() => {});
    }
  }
}

module.exports = { run, readCounts, OPENCODE_LABELS };
