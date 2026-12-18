// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The messages nobody typed that fold to one line, on a Claude Code page drawn again from its transcript, for
 * test/vscode/chat/run.js on the stand-in claude program (lib/t3-replies-common.js, the turn of
 * helper/stand-in-turns/claude-line-msgs.js), with agentTower.chat.runInBackground off so that a reload draws the
 * conversation from its transcript, in Dark Modern and Light Modern. A scheduled wake-up's long prompt is one line, as
 * tall as a line of the reply's words, inside the log's column, with no box of a message of yours: a clock, the time,
 * "Scheduled wake-up" and the prompt's first words cut with an ellipsis; a click or Enter shows the whole prompt, which
 * can be selected, and another folds it again; a short prompt is not cut. Another conversation's message is such a line,
 * "Message from <name>". A supervisor's notice that conversation passed on is the notice's line, not a message from
 * "Agent Tower" of that conversation's (lib/tower-notice-look.js reads its look); an event from outside the conversation is
 * a line without its <channel> tags. With Focus view on the
 * wake-up's line stays and the other conversation's folds away. The settings and the theme go back as they were.
 */
const common = require('./t3-replies-common');
const { LINES } = require('../helper/stand-in-turns/claude-line-msgs');

const THEMES = [['dark', 'Default Dark Modern'], ['light', 'Default Light Modern']];

/* In the page: each folded line ({ kind, label, preview, cut, height, inColumn, fill, boxShown, open, words,
   selectable }), the program's lines ({ label, text }), the height of a line of a reply's words and Focus view. */
function readLines() {
  const log = document.getElementById('log');
  const shown = (n) => !!n && n.getClientRects().length > 0 && getComputedStyle(n).display !== 'none';
  const lr = log.getBoundingClientRect();
  const reply = [...document.querySelectorAll('#log .msg.reply .md p, #log .msg.reply .md')].find(shown);
  const lines = [...document.querySelectorAll('#log .msg.user.line-msg')].filter(shown).map((r) => {
    const head = r.querySelector('.line-head');
    const pv = r.querySelector('.line-preview');
    const words = r.querySelector('.line-words');
    const box = r.querySelector('.user-box');
    const rect = r.getBoundingClientRect();
    const bubble = r.querySelector('.bubble');
    return { kind: r.dataset.line || '', label: (r.querySelector('.line-label') || {}).textContent || '', preview: pv ? pv.textContent : '',
      cut: !!words && words.scrollWidth > words.clientWidth + 1, height: head ? head.getBoundingClientRect().height : 0, rowHeight: rect.height,
      inColumn: rect.left >= lr.left - 1 && rect.right <= lr.right + 1, fill: getComputedStyle(r).backgroundColor, headFill: head ? getComputedStyle(head).backgroundColor : '',
      boxShown: shown(box), open: r.classList.contains('line-open'), tip: head ? head.title : '', expanded: head ? head.getAttribute('aria-expanded') : '',
      words: bubble && shown(bubble) ? bubble.innerText : '', selectable: bubble ? getComputedStyle(bubble).userSelect !== 'none' : false };
  });
  const sys = [...document.querySelectorAll('#log details.aside.sys-line, #log details.aside.tower-notice')].filter(shown).map((d) => ({ tower: d.classList.contains('tower-notice'),
    label: d.querySelector('summary') ? d.querySelector('summary').textContent.replace(/\s+/g, ' ').trim() : '', text: d.textContent.replace(/\s+/g, ' ').trim() }));
  const peers = [...document.querySelectorAll('#log .msg.user.peer:not(.line-msg)')].filter(shown).map((r) => r.textContent.replace(/\s+/g, ' ').trim().slice(0, 120));
  const theme = (document.body.className.match(/vscode-(high-contrast|dark|light)/) || [])[1] || '';
  const thoughts = [...document.querySelectorAll('#log details.reasoning:not(.aside)')].filter(shown).map((d) => d.textContent.replace(/\s+/g, ' ').trim());
  return { lines, sys, peers, thoughts, lineHeight: reply ? parseFloat(getComputedStyle(reply).lineHeight) || 0 : 0, focus: document.body.classList.contains('focus-view'), theme };
}

/* In the page: clicks the folded line of kind `kind`, or presses `key` on it. */
function press({ kind, key }) {
  const head = [...document.querySelectorAll('#log .msg.user.line-msg')].find((r) => r.dataset.line === kind && r.getClientRects().length > 0);
  const h = head && head.querySelector('.line-head');
  if (!h) return false;
  if (key) { h.focus(); h.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true })); } else h.click();
  return true;
}

const clear = (c) => c === 'transparent' || /rgba\(\d+, \d+, \d+, 0\)/.test(String(c));

/* t: { page, call, ext, check, shot, until, sleep, reload, folder, root } */
async function run(t) {
  const { call, ext, until, reload } = t;
  const { setting } = require('./window').helpers(call);
  const reloaded = async () => { await reload(); return until(() => ext('return !!(api && api.test);'), 60000); };
  const hostWas = await ext('return api.test.usesHost();');
  const backgroundWas = await call('return vscode.workspace.getConfiguration().inspect("agentTower.chat.runInBackground").globalValue;');
  const focusWas = await call('return vscode.workspace.getConfiguration().inspect("agentTower.chat.focusView").globalValue;');
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  let c = null;
  try {
    await setting('agentTower.chat.runInBackground', false);
    if (hostWas) await reloaded();
    await setting('agentTower.chat.focusView', false);
    c = await steps(t, reloaded);
  } finally {
    if (c) await c.close();
    await call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', themeWas === undefined ? null : themeWas).catch(() => {});
    await setting('agentTower.chat.focusView', focusWas === undefined ? null : focusWas).catch(() => {});
    await setting('agentTower.chat.runInBackground', backgroundWas === undefined ? null : backgroundWas).catch(() => {});
    if (hostWas) await reloaded().catch(() => {});
  }
}

async function steps(t, reloaded) {
  const { call, check, shot, until } = t;
  const c = await common.open(t, 'wake-line', { CLAUDE_STAND_IN_TRANSCRIPT: '1' });
  if (!c) return null;
  const read = () => c.f.evaluate(readLines).catch(() => null);
  const when = (ok, ms = 20000) => until(async () => { const r = await read(); return r && ok(r) ? r : null; }, ms, 200);
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  const toggle = () => call('await vscode.commands.executeCommand("agentTower.chat.toggleFocusView"); return true;');
  try {
    // WL1. The messages nobody typed are written into the transcript; the conversation is drawn again from it.
    await c.send('[turn:claude-line-msgs] Note it.');
    if (!check(!!(await c.ended(LINES.done, 30000)), `the stand-in answers "${LINES.done}"`, await c.state().catch(() => null))) return c;
    await reloaded();
    let f = await c.again(30000);
    if (!f) {
      await call(`const x = vscode.window.tabGroups.all.flatMap((g) => g.tabs).find((y) => y.input instanceof vscode.TabInputCustom && y.input.uri.path.split("/")[1] === arg);
        if (x) await vscode.commands.executeCommand("vscode.openWith", x.input.uri, "agentTower.chat.chat", { viewColumn: x.group.viewColumn, preview: false }); return !!x;`, c.id).catch(() => false);
      f = await c.again(30000);
    }
    if (!check(!!f, 'after the window reloads the conversation\'s tab has its page again')) return c;
    for (const [tag, name] of THEMES) {
      await theme(name);
      const r = await when((x) => x.theme === tag && x.lines.length >= 3 && x.lineHeight > 0, 30000);
      const all = r ? r.lines : [];
      const wakes = all.filter((x) => x.kind === 'wake');
      const long = wakes.find((x) => x.preview && LINES.wake.replace(/\s+/g, ' ').startsWith(x.preview.slice(0, 40)));
      const short = wakes.find((x) => x.preview === LINES.shortWake);
      const peer = all.find((x) => x.kind === 'message');
      // WL2. Folded: one line each, in the column, no box of a message of yours.
      check(!!long && long.label === 'Scheduled wake-up' && long.cut && long.rowHeight <= r.lineHeight * 1.3 && long.inColumn && clear(long.fill) && clear(long.headFill) && !long.boxShown && long.expanded === 'false',
        `${tag}: a long wake-up prompt is one line as tall as a line of the reply (${r ? r.lineHeight : '?'}px), in the column, "Scheduled wake-up" and its first words cut with an ellipsis, with no box`, r && { long, lineHeight: r.lineHeight });
      check(!!short && !short.cut, `${tag}: a short wake-up prompt is not cut`, short || all);
      const cron = wakes.find((x) => x.preview === LINES.cron);
      check(!!cron && cron.label === 'Scheduled wake-up' && /^Scheduled task started/.test(cron.tip) && !cron.boxShown,
        `${tag}: a CronCreate task's prompt that fired is such a line too, what fired it in its hover`, cron || wakes);
      check(!!peer && peer.label === `Message from ${LINES.peerName}` && peer.preview === LINES.peer && !peer.boxShown,
        `${tag}: another conversation's message is the line "Message from ${LINES.peerName}: …" with no box`, peer || all);
      check(!!r && r.sys.some((x) => x.tower && /Agent Tower/.test(x.label) && /"Release notes" finished its turn/.test(x.label)) && !r.peers.some((p) => /Agent Tower/.test(p)) && !all.some((x) => /Agent Tower/.test(x.label)),
        `${tag}: the supervisor's notice that conversation passed on is Agent Tower's notice, '"Release notes" finished its turn', not a message from "Agent Tower" of that conversation's`, r && { sys: r.sys, peers: r.peers });
      check(!!r && r.sys.some((x) => x.text.includes(`${LINES.eventSource}: ${LINES.event}`)) && !r.sys.some((x) => /<channel/.test(x.text)),
        `${tag}: the event from outside the conversation is a line with its source and words, without its <channel> tags`, r && r.sys);
      if (tag === 'dark') {
        await shot('claude-wake-line-01-folded-dark', { features: ['claude-line-messages'], part: common.EDITOR,
          expect: 'A Claude Code page in a dark theme drawn from its transcript: small grey lines with no box, each one line: a clock, a time, "Scheduled wake-up" and the first words of a long prompt cut with "…" at the column\'s edge, a chevron; a second wake-up line with a short prompt whole; "Message from Build helper: The build of the upload client is green again on main."; Agent Tower\'s notice with its mark, "Agent Tower" and the line \'"Release notes" finished its turn\'; a centred small line "Event from outside the conversation: ci: …"; under each a reply. Not: a blue-edged message box for any of them, a sender\'s round mark, or "<channel".' });
      }
      // WL3. A click shows the whole prompt, selectable; another folds it; Enter does the same.
      await c.f.evaluate(press, { kind: 'wake' });
      const opened = await when((x) => x.theme === tag && x.lines.some((y) => y.kind === 'wake' && y.open && y.words.includes('keep the report to a few lines')), 10000);
      const o = opened ? opened.lines.find((y) => y.kind === 'wake' && y.open) : null;
      check(!!o && o.expanded === 'true' && o.boxShown && o.selectable && LINES.wake.split('\n\n').every((p) => o.words.replace(/\s+/g, ' ').includes(p.replace(/\s+/g, ' '))),
        `${tag}: a click on it shows the whole prompt under the line, which can be selected`, o || (await read()));
      if (tag === 'dark') {
        await shot('claude-wake-line-02-open-dark', { features: ['claude-line-messages'], part: common.EDITOR,
          expect: 'The same page with the long wake-up line opened: its chevron turned down and under it the whole prompt of three paragraphs on a light well, in the text colour, with no blue edge and no Show more.' });
      }
      await c.f.evaluate(press, { kind: 'wake' });
      check(!!(await when((x) => x.lines.some((y) => y.kind === 'wake' && y.cut && !y.open), 10000)), `${tag}: another click folds it to its line again`, await read());
      await c.f.evaluate(press, { kind: 'wake', key: 'Enter' });
      const byKey = await when((x) => x.lines.some((y) => y.kind === 'wake' && y.open), 10000);
      await c.f.evaluate(press, { kind: 'wake', key: 'Enter' });
      const backKey = await when((x) => !x.lines.some((y) => y.open), 10000);
      check(!!byKey && !!backKey, `${tag}: Enter on the line opens and folds it too`, await read());
    }
    // WL4. Focus view on: the wake-up's line stays, the other conversation's message folds away.
    await toggle();
    const fv = await when((x) => x.focus && x.lines.some((y) => y.kind === 'wake') && !x.lines.some((y) => y.kind === 'message'), 15000);
    check(!!fv, 'with Focus view on the wake-up\'s line stays and the other conversation\'s message folds away with the work', await read());
    check(!!fv && fv.thoughts.length >= 1, 'with Focus view on a thought with words keeps its row, as the Claude Code panel keeps its Thought row', fv && fv.thoughts);
    await toggle();
  } catch (e) {
    check(false, `the step runs through: ${e && e.message}`);
  }
  return c;
}

module.exports = { run, readLines };
