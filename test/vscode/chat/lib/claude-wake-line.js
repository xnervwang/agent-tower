// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The messages nobody typed on a Claude Code page, for test/vscode/chat/run.js on the stand-in claude program
 * (lib/t3-replies-common.js, the turn of helper/stand-in-turns/claude-line-msgs.js), with
 * agentTower.chat.runInBackground off so that a reload draws the conversation again from its transcript, in Dark Modern
 * and Light Modern. A scheduled wake-up's prompt is a box, as the Claude Code panel draws it: its head a clock, the
 * time and what fired it ("Loop woke up", "Scheduled task started"), with no badge. A long prompt is folded under
 * Show more, which shows all of it as text that can be selected, and Show less folds it again; a short prompt shows
 * in full. Another conversation's message is one line, as tall as a line of the reply's text, inside the log's
 * column and without the box a typed message has, "Message from <name>" and its first words. A supervisor's notice
 * passed on by that conversation shows as Agent Tower's notice, not as a message from "Agent Tower"
 * (lib/tower-notice-look.js reads its look); an event from outside the conversation is a line without its <channel>
 * tags. With Focus view on the wake-up's box stays and the other conversation's line folds away
 * (lib/claude-fired-box.js checks the box's look and the prompt's words read back while the conversation runs). The
 * settings and the theme go back as they were.
 */
const common = require('./t3-replies-common');
const { LINES } = require('../helper/stand-in-turns/claude-line-msgs');

const THEMES = [['dark', 'Default Dark Modern'], ['light', 'Default Light Modern']];

/* In the page: each folded line ({ kind, label, preview, cut, height, inColumn, fill, boxShown, open, words,
   selectable }), the program's lines ({ label, text }), the line height of a reply's text and Focus view. */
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
  /* The scheduled prompts' boxes: { head, badge, words, folded, more, less, selectable }. */
  const wakes = [...document.querySelectorAll('#log .msg.user.fired:not(.line-msg)')].filter(shown).map((r) => {
    const bubble = r.querySelector('.bubble');
    const clip = r.querySelector('.fold-clip');
    return { head: (r.querySelector('.meta .wake-fired') || {}).textContent || '', badge: shown(r.querySelector('.wake-badge')),
      words: bubble ? bubble.innerText : '', folded: !!clip && clip.classList.contains('folded'), more: shown(r.querySelector('.fold-more')),
      less: shown(r.querySelector('.fold-less')), selectable: bubble ? getComputedStyle(bubble).userSelect !== 'none' : false };
  });
  const theme = (document.body.className.match(/vscode-(high-contrast|dark|light)/) || [])[1] || '';
  const thoughts = [...document.querySelectorAll('#log details.reasoning:not(.aside)')].filter(shown).map((d) => d.textContent.replace(/\s+/g, ' ').trim());
  return { lines, sys, peers, wakes, thoughts, lineHeight: reply ? parseFloat(getComputedStyle(reply).lineHeight) || 0 : 0, focus: document.body.classList.contains('focus-view'), theme };
}

/* In the page: presses Show more (`more`) or Show less on the scheduled prompt's box whose words begin with `start`. */
function pressFold({ start, more }) {
  const r = [...document.querySelectorAll('#log .msg.user.fired:not(.line-msg)')].find((x) => ((x.querySelector('.bubble') || {}).textContent || '').startsWith(start));
  const b = r && r.querySelector(more ? '.fold-more' : '.fold-less');
  if (!b) return false;
  b.click();
  return true;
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
    // WL1. The stand-in writes the messages nobody typed into the transcript, and a reload redraws the conversation
    // from it.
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
      const r = await when((x) => x.theme === tag && x.lines.length >= 1 && x.wakes.length >= 3 && x.lineHeight > 0, 30000);
      const all = r ? r.lines : [];
      const flat = (t) => String(t || '').replace(/\s+/g, ' ').trim();
      const boxes = r ? r.wakes : [];
      const long = boxes.find((x) => flat(x.words).startsWith(flat(LINES.wake).slice(0, 40)));
      const short = boxes.find((x) => flat(x.words) === LINES.shortWake);
      const cron = boxes.find((x) => flat(x.words) === LINES.cron);
      const peer = all.find((x) => x.kind === 'message');
      // WL2. The wake-ups' boxes, the other conversation's line.
      check(!!long && long.head === 'Loop woke up' && !long.badge && long.folded && long.more && !all.some((x) => x.kind === 'wake'),
        `${tag}: a long wake-up prompt is a box headed "Loop woke up", with no badge, folded under Show more, not a line`, r && { long, boxes, lines: all });
      check(!!short && short.head === 'Loop woke up' && !short.folded && !short.more, `${tag}: a short wake-up prompt shows in full in its box`, short || boxes);
      check(!!cron && cron.head === 'Scheduled task started' && !cron.badge,
        `${tag}: a fired CronCreate task's prompt is also a box, headed "Scheduled task started"`, cron || boxes);
      check(!!peer && peer.label === `Message from ${LINES.peerName}` && peer.preview === LINES.peer && !peer.boxShown && peer.rowHeight <= r.lineHeight * 1.3 && peer.inColumn && clear(peer.fill) && clear(peer.headFill),
        `${tag}: another conversation's message is the line "Message from ${LINES.peerName}: …", about as tall as a line of the reply (${r ? r.lineHeight : '?'}px), in the column, with no box`, peer || all);
      check(!!r && r.sys.some((x) => x.tower && /Agent Tower/.test(x.label) && /"Release notes" finished its turn/.test(x.label)) && !r.peers.some((p) => /Agent Tower/.test(p)) && !all.some((x) => /Agent Tower/.test(x.label)),
        `${tag}: the supervisor's notice passed on by that conversation shows as Agent Tower's notice, '"Release notes" finished its turn', not as a message from "Agent Tower"`, r && { sys: r.sys, peers: r.peers });
      check(!!r && r.sys.some((x) => x.text.includes(`${LINES.eventSource}: ${LINES.event}`)) && !r.sys.some((x) => /<channel/.test(x.text)),
        `${tag}: the event from outside the conversation is a line with its source and words, without its <channel> tags`, r && r.sys);
      if (tag === 'dark') {
        await shot('claude-wake-line-01-folded-dark', { features: ['claude-line-messages'], part: common.EDITOR,
          expect: 'A Claude Code page in a dark theme drawn from its transcript: a box with a thin grey edge and no blue bar, headed by a small clock, a time and "Loop woke up", holding the first lines of a long prompt "Check the nightly build…" that fade out with "Show more" at the right; a second such box holding "Look at the deploy again." whole; a third headed "Scheduled task started" holding "Post the count of passing tests."; a small grey line "Message from Build helper: The build of the upload client is green again on main." with no box; Agent Tower\'s notice with its mark, "Agent Tower" and the line \'"Release notes" finished its turn\'; a centred small line "Event from outside the conversation: ci: …"; under each a reply. Not: a badge "Scheduled wake-up", a folded line "Scheduled wake-up: …", a sender\'s round mark, or "<channel".' });
      }
      // WL3. Opening and folding the long prompt with Show more and Show less; opening and folding the other
      // conversation's line with a click and with Enter.
      await c.f.evaluate(pressFold, { start: LINES.wake.slice(0, 30), more: true });
      const opened = await when((x) => x.theme === tag && x.wakes.some((y) => !y.folded && y.less && y.words.includes('keep the report to a few lines')), 10000);
      const o = opened ? opened.wakes.find((y) => !y.folded && y.less) : null;
      check(!!o && o.selectable && LINES.wake.split('\n\n').every((p) => flat(o.words).includes(flat(p))),
        `${tag}: Show more opens the whole prompt as selectable text`, o || (await read()));
      if (tag === 'dark') {
        await shot('claude-wake-line-02-open-dark', { features: ['claude-line-messages'], part: common.EDITOR,
          expect: 'The same page with the long wake-up prompt\'s box opened: its head with the clock, the time and "Loop woke up", the whole prompt of three paragraphs, and "Show less" at the end of its last line.' });
      }
      await c.f.evaluate(pressFold, { start: LINES.wake.slice(0, 30), more: false });
      check(!!(await when((x) => x.wakes.some((y) => y.folded && y.more && flat(y.words).startsWith(flat(LINES.wake).slice(0, 40))), 10000)), `${tag}: Show less folds it again`, await read());
      await c.f.evaluate(press, { kind: 'message' });
      const peerOpen = await when((x) => x.lines.some((y) => y.kind === 'message' && y.open && y.boxShown), 10000);
      await c.f.evaluate(press, { kind: 'message', key: 'Enter' });
      const peerShut = await when((x) => !x.lines.some((y) => y.open), 10000);
      check(!!peerOpen && !!peerShut, `${tag}: a click on the other conversation's line shows its message, and Enter folds it again`, await read());
    }
    // WL4. Focus view on.
    await toggle();
    const fv = await when((x) => x.focus && x.wakes.length >= 3 && !x.lines.some((y) => y.kind === 'message'), 15000);
    check(!!fv, 'with Focus view on the wake-ups\' boxes stay and the other conversation\'s message folds away with the work', await read());
    check(!!fv && fv.thoughts.length >= 1, 'with Focus view on a thought with text keeps its row, like the Claude Code panel\'s Thought row', fv && fv.thoughts);
    await toggle();
  } catch (e) {
    check(false, `the step runs through: ${e && e.message}`);
  }
  return c;
}

module.exports = { run, readLines };
