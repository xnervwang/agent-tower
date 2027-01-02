// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The rows a turn adds to a Claude Code page and to an OpenCode page, for test/vscode/chat/run.js:
 *   LR1  Claude Code, on the stand-in claude program (helper/stand-in-turns/live-rows.js): a command whose result came
 *        later has a time line of its start and its end, "HH:MM:SS→HH:MM:SS", with no "Ns" after it, and so has the
 *        row of the question the step declines; any figures they have follow after a "·". Then the
 *        program begins a turn of its own whose thinking comes with the turn's start, in one update: its row says
 *        "Thinking…" on every read while the model thinks, folded as the Claude Code panel's new look keeps a thought
 *        until it is opened, and "Thought for Ns" once the reply has come.
 *   LR2  OpenCode, on the run's fake backend (lib/opencode-turns.js): a turn whose thinking comes with its start
 *        (`withStart`, chat/test/ui/fake-conversation.js) says "Thinking…" while the model thinks and "Thought for Ns"
 *        once a call comes after it; that call's time line and that of the question the step dismisses are spans
 *        with no "Ns" after them, and that question's row says Dismissed, neither its words nor its dot in the
 *        colours of a call that failed.
 * Afterwards the step puts back the Claude Code channel setting it changed for the stand-in and closes the tabs.
 */
const fs = require('fs');
const path = require('path');
const { kit, sentIn, STAND_IN } = require('./t1-menu');
const C = require('./t2-cards');
const oc = require('./opencode-turns');
const { ROWS } = require('../helper/stand-in-turns/live-rows');

const EDITOR = '#workbench\\.parts\\.editor';
const TURN = '[turn:live-rows] Check the totals.';
/* A span of time as the page writes it (chat/media/kit.js stamp): the start time, with its date in front when that is
   not today and the year in front of that when it is not this year, an arrow and the end time. */
const SPAN = /^(?:(?:\d{4}\/)?\d\d\/\d\d )?\d\d:\d\d:\d\d→\d\d:\d\d:\d\d$/;
const THOUGHT = /^Thought for \d+s$/;
const THINKING = 'Thinking…';
const QCARD = '.question.cc-ask.docked:not(.settled)';
/* How long the step reads a thinking row while the model thinks, and how often. */
const WATCH_MS = 1500;
const EVERY_MS = 100;
/* The OpenCode turn: thinking for OC.thinkMs, a command for OC.runMs, a question the step dismisses, then OC.done. */
const OC = Object.freeze({
  words: 'Check the totals.',
  thought: 'Weighing which totals to check before I list them.',
  thinkMs: 4000,
  runMs: 1500,
  done: 'The totals are listed.',
});

/* In the page: the last thinking row (its words, open or not) and, for each selector of `sels`, the last row shown
   that it names: the words of its time line, the delay after it ('' when none shows), whether the time is a span (class
   `spans`), and what comes before its figures, if it has any. */
function readRows(sels) {
  const shown = (e) => !!e && !e.hidden && e.getClientRects().length > 0 && getComputedStyle(e).display !== 'none';
  const think = [...document.querySelectorAll('#log details.reasoning:not(.aside)')].pop();
  const line = (row) => {
    if (!row) return null;
    const time = row.querySelector('.time');
    const next = time && time.nextElementSibling;
    const delay = next && next.classList.contains('elapsed') && shown(next) ? next.textContent : '';
    const figs = time ? [...time.parentElement.querySelectorAll(':scope > .call-figures')].filter(shown) : [];
    return { time: time ? time.textContent : '', shown: shown(time), delay, spans: !!time && time.classList.contains('spans'),
      sep: figs.length ? getComputedStyle(figs[0], '::before').content : '' };
  };
  const rows = {};
  for (const [k, sel] of Object.entries(sels)) rows[k] = line([...document.querySelectorAll(sel)].filter((r) => !r.hidden).pop());
  return { think: think ? { label: (think.querySelector(':scope > summary .label') || {}).textContent || '', open: think.open } : null,
    rows, status: document.body.dataset.status || '', log: (document.getElementById('log') || {}).textContent || '' };
}

/* Reads page `f` every EVERY_MS for WATCH_MS and gives the readings. */
async function watch(f, sels, sleep) {
  const out = [];
  for (let at = 0; at < WATCH_MS; at += EVERY_MS) {
    out.push(await f.evaluate(readRows, sels).catch(() => null));
    await sleep(EVERY_MS);
  }
  return out;
}

/* A row's time line read by readRows: a span with no delay after it, its figures, if any, after a "·". */
const spanned = (r) => !!r && SPAN.test(r.time) && r.delay === '' && r.spans && (!r.sep || r.sep.includes('\u00b7'));

/* LR1 */
async function claude(t) {
  const { page, check, shot, until, sleep, folder, root } = t;
  const k = kit(t);
  const gates = path.join(root, 'live-rows-gates');
  fs.mkdirSync(gates, { recursive: true });
  const gate = path.join(gates, ROWS.gate);
  if (fs.existsSync(gate)) fs.unlinkSync(gate);
  const log = path.join(gates, 'stand-in.jsonl');
  const was = await k.channels();
  const sels = { run: '#log .tool.tl[data-tool="Bash"]', ask: '#log .question.settled' };
  let id = '';
  try {
    await k.setting('agentTower.chat.claude.channels', [{ name: 'Stand-in live rows', program: process.execPath, args: [STAND_IN],
      env: { CLAUDE_STAND_IN_LOG: log, CLAUDE_STAND_IN_PROFILE: '', T7_BG_GATES: gates } }]);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted in Claude Code\'s own record of trusted folders', trust);
    const c = await k.open();
    id = c.id;
    const f = c.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page in a tab of its own', c.id)) return;
    const went = await k.send(f, log, TURN);
    check(went && !!(await k.readIn(log, (w) => w.startsWith('[turn:live-rows]'))), 'the message goes to the stand-in program', sentIn(log));

    // LR1a. The command runs, then the question; declined with Esc, as the panel takes it.
    const asked = await until(() => f.evaluate((s) => !!document.querySelector(s) || null, QCARD), 30000, 200);
    if (!check(!!asked, 'the turn runs its command, then asks its question with a card over the message box', await f.evaluate(readRows, sels))) return;
    await C.tap(f, '#input');
    await f.evaluate((s) => { const r = document.querySelector(s); if (r) r.focus(); }, `${QCARD} .q-field:not([hidden]) input[type="radio"]`);
    await page.keyboard.press('Escape');

    // LR1b. The program's own turn: its thinking came with its start, and the model thinks until the gate opens.
    const thinking = await until(async () => {
      const v = await f.evaluate(readRows, sels);
      return v.log.includes(ROWS.refused) && v.think && v.status !== 'idle' ? v : null;
    }, 30000, 100);
    if (!check(!!thinking, 'the turn ends once the question is declined, and the program begins a turn of its own with a thinking row', await f.evaluate(readRows, sels))) return;
    const reads = (await watch(f, sels, sleep)).filter(Boolean);
    const labels = [...new Set(reads.map((r) => r.think && r.think.label))];
    check(reads.length > 0 && reads.every((r) => r.think && r.think.label === THINKING && r.status !== 'idle'),
      'a thinking row that comes with its turn\'s start says "Thinking…" on every read while the model thinks, not "Thought"', { labels, statuses: [...new Set(reads.map((r) => r.status))] });
    check(reads.every((r) => r.think && r.think.open === false), 'and is folded, as the Claude Code panel\'s new look keeps a thought until it is opened', reads.map((r) => r.think && r.think.open));

    // LR1c. The command's and the question's rows: spans with no seconds after them.
    const at = reads[reads.length - 1] || thinking;
    console.log(`  info  live-rows claude: ${JSON.stringify({ labels, rows: at.rows })}`);
    check(spanned(at.rows.run), 'the command\'s row writes its start and its end, "HH:MM:SS→HH:MM:SS", and no seconds after them', at.rows.run);
    check(spanned(at.rows.ask), 'so does the declined question\'s row', at.rows.ask);
    await t.page.mouse.move(5, 5).catch(() => {});
    await shot('live-rows-claude', { features: ['live-rows'], part: EDITOR,
      expect: `A Claude Code chat tab: the message "${TURN}", "${ROWS.opening}", a Bash row "List the totals folder" with its name first and no line of times over it, as the Claude Code panel's new look draws a call's row, then a row of the declined question "${ROWS.ask[0].question}" whose small grey time line shows a start and an end time joined by an arrow (such as 09:14:03→09:14:05) with no "0s" or other seconds after them, the reply "${ROWS.refused}", a line about the background command that completed, and a folded thinking row whose words read "Thinking…", not "Thought".` });

    // LR1d. The reply ends the thinking: how long it thought.
    fs.writeFileSync(gate, 'go');
    const done = await until(async () => {
      const v = await f.evaluate(readRows, sels);
      return v.status === 'idle' && v.log.includes(ROWS.after) && v.think && THOUGHT.test(v.think.label) ? v : null;
    }, 30000, 200);
    check(!!done, 'once the reply comes, the thinking row says how long the model thought, "Thought for Ns"', done || await f.evaluate(readRows, sels));
  } finally {
    fs.writeFileSync(gate, 'go');
    if (id) await k.close(id);
    await k.setting('agentTower.chat.claude.channels', was).catch(() => {});
  }
}

/* LR2 */
async function opencode(t) {
  const { check, shot, until, sleep } = t;
  const c = await oc.open(t);
  if (!c) return;
  const sels = { run: '#log .tool.tl[data-tool="bash"]', ask: '#log .question.settled' };
  try {
    await c.play([
      { type: 'reasoning', delta: OC.thought, replyId: 'lr-think', withStart: true },
      { wait: OC.thinkMs },
      { type: 'toolCall', id: 'lr-ls', name: 'bash', input: { command: 'ls totals', description: 'List the totals folder' }, replyId: 'lr-run' },
      { wait: OC.runMs },
      { type: 'toolResult', id: 'lr-ls', content: 'march.csv', isError: false },
      { type: 'toolCall', id: 'lr-q', name: 'question', input: { questions: [{ question: 'Which total?', header: 'Total', options: [{ label: 'Net' }, { label: 'Gross' }] }] } },
      { type: 'question', requestId: 'lr-r', toolId: 'lr-q', message: 'Questions', schema: { type: 'object', required: [], properties: {
        q0: { type: 'string', title: 'Total', description: 'Which total?', oneOf: [{ const: 'Net', title: 'Net' }, { const: 'Gross', title: 'Gross' }] },
        q0_custom: { type: 'string', title: 'Total (other)', description: 'Type your own answer' } } } },
      { type: 'toolResult', id: 'lr-q', content: 'The user dismissed this question', isError: true },
    ], OC.done, OC.words);

    // LR2a. While the model thinks: the thinking row that came with the turn's start.
    const thinking = await until(async () => { const v = await c.f.evaluate(readRows, sels); return v.think && v.status !== 'idle' ? v : null; }, 20000, 50);
    if (!check(!!thinking, 'the turn starts with its thinking row', await c.f.evaluate(readRows, sels))) return;
    const reads = (await watch(c.f, sels, sleep)).filter(Boolean);
    check(reads.length > 0 && reads.every((r) => r.think && r.think.label === THINKING && r.status !== 'idle'),
      'a thinking row that comes with its turn\'s start says "Thinking…" on every read while the model thinks, not "Thought"', [...new Set(reads.map((r) => r.think && r.think.label))]);

    // LR2b. The question, dismissed; then the rows once the turn has ended.
    const cancelled = await until(() => c.f.evaluate(() => { const b = document.querySelector('#log .question:not(.settled) .q-cancel'); if (!b) return null; b.click(); return true; }), 20000, 200);
    check(!!cancelled, 'the turn asks its question, which the step dismisses');
    const ended = await c.ended(OC.done, 30000);
    if (!check(!!ended, 'the turn ends with its reply', await c.f.evaluate(readRows, sels))) return;
    const v = await c.f.evaluate(readRows, sels);
    console.log(`  info  live-rows opencode: ${JSON.stringify({ labels: [...new Set(reads.map((r) => r.think && r.think.label))], after: v.think, rows: v.rows })}`);
    check(!!v.think && THOUGHT.test(v.think.label), 'once the call after it has come, the thinking row says how long the model thought, "Thought for Ns"', v.think);
    check(spanned(v.rows.run), 'the command\'s row writes its start and its end, "HH:MM:SS→HH:MM:SS", and no seconds after them', v.rows.run);
    check(spanned(v.rows.ask), 'so does the dismissed question\'s row', v.rows.ask);
    /* The user let the question go: its row is not drawn as a failure, its dot and its Dismissed not in the colours of
       one, as a Claude Code page draws a question it declines. The colours are read where the row is. */
    const inks = await c.f.evaluate(() => {
      const row = document.querySelector('#log .question.settled');
      const words = row && row.querySelector('.perm-result');
      if (!row || !words) return null;
      const probe = document.createElement('span');
      probe.style.cssText = 'position:absolute;color:var(--vscode-errorForeground);background:var(--fail-dot, var(--fail))';
      row.append(probe);
      const error = getComputedStyle(probe).color, fail = getComputedStyle(probe).backgroundColor;
      probe.remove();
      return { said: words.textContent, words: getComputedStyle(words).color, dot: getComputedStyle(row, '::before').backgroundColor, error, fail };
    }).catch(() => null);
    check(!!inks && inks.said === 'Dismissed' && inks.words !== inks.error && inks.dot !== inks.fail && inks.dot !== inks.error,
      'the dismissed question\'s row says Dismissed, its words and its dot not in the colours of a call that failed', inks);
    await t.page.mouse.move(5, 5).catch(() => {});
    await shot('live-rows-opencode', { features: ['live-rows'], part: oc.EDITOR,
      expect: `An OpenCode chat tab: the message "${OC.words}", a folded thinking row "Thought for 4s" (or 5s), a bash row "List the totals folder" with its name first and no line of times over it, as on a Claude Code page, a question row that says Dismissed in grey with a hollow grey dot, its small grey time line two clock times joined by an arrow (as 09:14:07→09:14:09) with no seconds after them, and the reply "${OC.done}". Not: a red dot or a red Dismissed.` });
  } finally {
    await c.close();
  }
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  await claude(t);
  await opencode(t);
}

module.exports = { run, readRows, SPAN, OC };
