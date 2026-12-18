// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A subagent whose Agent call the user declined, on a Claude Code page, as the Claude Code panel counts it: declined,
 * not failed. For test/vscode/chat/run.js, on the stand-in claude program (helper/stand-in-turns/
 * claude-agent-declined.js, on the background profile of lib/t7-bg-kit.js, with its transcript), in a dark theme:
 *   - while the conversation runs, a turn with one Agent call that failed of itself and one the user declined: the
 *     pill under the box says "1 agent failed", not "2 agents failed"; the failed call's row says Failed at its right;
 *     the declined call's row says Declined and nothing else there, not Declined and Failed side by side, and opened
 *     it shows no box of a subagent and no icon for its transcript, since it has none; a third call the user stopped
 *     says Interrupted and nothing else beside it, the icon for its transcript at the row's right after the word; the
 *     agent map lists the declined and the stopped ones as stopped, not failed;
 *   - once its tab is closed and opened again, the page drawn from the transcript says the same.
 * The channel setting and the tab are put back as they were.
 */
const kit = require('./t7-bg-kit');
const { pointerAway } = require('./pointer-away');
const { RUN } = require('../helper/stand-in-turns/claude-agent-declined');

const MESSAGE = '[turn:claude-agent-declined] Look for other whole-file reads.';

/* In the page: the pill, each Agent call's row and the subagents the agent map lists. */
function read() {
  const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  const shown = (n) => !!n && !n.hidden && getComputedStyle(n).display !== 'none' && n.getClientRects().length > 0;
  const bg = document.getElementById('background');
  const sum = bg ? bg.querySelector('summary') : null;
  const rows = [...document.querySelectorAll('#log > .tool[data-tool="Agent"]')].map((r) => {
    const head = r.querySelector(':scope > .tool-head');
    const end = head ? head.querySelector('.agent-end') : null;
    const state = head ? head.querySelector(':scope > .tool-state') : null;
    /* The words at the head's right: its state, then what the subagent's line adds, as each shows. */
    const words = [state, end].filter((n) => shown(n) && text(n)).map(text);
    const fits = [state, end].filter((n) => shown(n) && text(n)).every((n) => n.scrollWidth <= n.clientWidth + 1);
    const icon = head ? head.querySelector('.agent-report') : null;
    const right = (n) => (n ? n.getBoundingClientRect().right : 0);
    const left = (n) => (n ? n.getBoundingClientRect().left : 0);
    /* The icon, where it shows: at the head's right, after the words (within the 4px it reaches past them). */
    const iconAtEnd = !shown(icon) || ([state, end].filter((n) => shown(n) && text(n)).every((n) => left(icon) >= right(n) - 0.5) && right(head) - right(icon) <= 8);
    /* The head's parts in order, with where each starts and how wide it is, for a failure's report. */
    const parts = head ? [...head.children].map((n) => `${n.className || n.tagName}${shown(n) ? `@${Math.round(left(n))}+${Math.round(n.getBoundingClientRect().width)}` : ' (hidden)'}`) : [];
    return { title: text(r.querySelector('.tool-summary')), words, fits, open: r.classList.contains('open'), box: shown(r.querySelector(':scope > .child')),
      icon: shown(icon), iconAtEnd, parts };
  });
  const dlg = bg ? bg.querySelector('.map-dialog') : null;
  const cards = dlg ? [...dlg.querySelectorAll('.map-card')].map((c) => ({ name: text(c.querySelector('.map-name')), meta: text(c.querySelector('.map-meta')),
    dot: (c.querySelector('.map-dot') || { className: '' }).className })) : [];
  return { shown: !!bg && !bg.hidden, open: !!bg && bg.open, label: text(sum), dot: bg ? bg.dataset.dot || '' : '', rows, cards,
    status: document.body.dataset.status || '', log: text(document.getElementById('log')).slice(-300) };
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { page, call, check, shot, until } = t;
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  await theme('Default Dark Modern');
  const c = await kit.conversation(t, 'agent-declined', { CLAUDE_STAND_IN_TRANSCRIPT: '1' });
  if (!c) { await theme(themeWas === undefined ? null : themeWas).catch(() => {}); return; }
  const now = () => c.f.evaluate(read);
  const when = (ok, ms = 20000) => until(async () => { const r = await now().catch(() => null); return r && ok(r) ? r : null; }, ms, 200);
  const rowOf = (r, d) => (r ? r.rows.find((x) => x.title.includes(d.description)) || null : null);
  /* The page says each call ended as it should: the pill, both rows, the declined row opened, and the map. */
  const checks = async (tag) => {
    const r = await when((x) => x.status === 'idle' && x.log.includes(RUN.closing) && x.shown && !!rowOf(x, RUN.declined) && !!rowOf(x, RUN.failing) && !!rowOf(x, RUN.stopping), 60000);
    if (!check(!!r, `${tag}: the turn ends with its three Agent calls drawn and the pill under the box`, r || await now())) return false;
    check(r.label === '1 agent failed' && r.dot === 'failed', `${tag}: the pill says "1 agent failed" with its red dot, not "2 agents failed"`, { label: r.label, dot: r.dot });
    const failed = rowOf(r, RUN.failing);
    check(JSON.stringify(failed.words) === JSON.stringify(['Failed']) && failed.iconAtEnd, `${tag}: the failed call's row says Failed at its right, its icon after it`, failed);
    const declined = rowOf(r, RUN.declined);
    check(JSON.stringify(declined.words) === JSON.stringify(['Declined']) && declined.fits && !declined.icon,
      `${tag}: the declined call's row says Declined and nothing else at its right, whole, not Declined and Failed side by side, and has no icon for a transcript`, declined);
    const stopped = rowOf(r, RUN.stopping);
    check(JSON.stringify(stopped.words) === JSON.stringify(['Interrupted']) && stopped.fits && stopped.iconAtEnd,
      `${tag}: the stopped call's row says Interrupted and nothing else at its right, its icon after the word at the row's right`, stopped);
    /* Opened, the declined row shows no box of a subagent that never ran. */
    await c.f.evaluate((d) => { const r = [...document.querySelectorAll('#log > .tool[data-tool="Agent"]')].find((x) => x.textContent.includes(d)); if (r && !r.classList.contains('open')) r.querySelector('.tool-summary').click(); }, RUN.declined.description);
    const opened = await when((x) => { const d = rowOf(x, RUN.declined); return !!d && d.open; }, 3000) || await now();
    const d2 = rowOf(opened, RUN.declined);
    check(!!d2 && !d2.box, `${tag}: the declined call's row, opened or not, shows no box of its subagent`, d2);
    /* The agent map lists the declined one as stopped, the failed one as failed. */
    await pointerAway(page, c.f, until);
    await c.f.click('#background > summary');
    const m = await when((x) => x.open && x.cards.some((k) => k.name === RUN.declined.description), 10000);
    const sub = (d) => (m ? m.cards.find((k) => k.name === d.description) || null : null);
    const notFailed = (d) => !!sub(d) && !/\bdot-failed\b/.test(sub(d).dot) && !/^Failed\b/.test(sub(d).meta);
    check(!!m && !!sub(RUN.failing) && /\bdot-failed\b/.test(sub(RUN.failing).dot) && notFailed(RUN.declined) && notFailed(RUN.stopping),
      `${tag}: the agent map lists the failed subagent as failed and the declined and the stopped ones as stopped`, m ? m.cards : await now());
    await c.f.click('#background .map-close').catch(() => {});
    await when((x) => !x.open, 10000);
    return true;
  };
  try {
    check(await c.send(MESSAGE), 'the message goes to the stand-in program', await now());
    if (await checks('live')) {
      await pointerAway(page, c.f, until);
      await shot('claude-agent-declined-01-live', { features: ['claude-agent-declined'], part: kit.EDITOR,
        expect: `A Claude Code chat tab in a dark theme after a turn with two Agent calls: a row "Agent ${RUN.failing.description}" with a red "Failed" pill at its right and its prompt and "${RUN.failed}" under it, then a row "Agent ${RUN.declined.description}" with a grey "Declined" pill at its right and nothing else beside it, then a row "Agent ${RUN.stopping.description}" with "Interrupted" and a small page icon at its right, then the reply "${RUN.closing}". Under the message box a pill with a red dot that says "1 agent failed". Not: "2 agents failed" or "3 agents failed", a "Failed" or "Stopped" pill next to "Declined" or "Interrupted", a "Failed" squeezed to one letter, a box with a dot and "Stopped" under the declined row, a page icon right after a title.` });
    }
    // The tab closed and opened again: the page is drawn from the transcript.
    const uri = await call('const x = vscode.window.tabGroups.all.flatMap((g) => g.tabs).find((y) => y.input instanceof vscode.TabInputCustom && y.input.uri.path.split("/")[1] === arg); return x ? x.input.uri.toString() : "";', c.id);
    await call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg)); return true;', c.id).catch(() => false);
    await until(async () => ((await call('return vscode.window.tabGroups.all.flatMap((g) => g.tabs).some((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg);', c.id)) ? null : true), 15000, 300);
    if (uri) await call('await vscode.commands.executeCommand("vscode.openWith", vscode.Uri.parse(arg), "agentTower.chat.chat", { preview: false, viewColumn: 1 }); return true;', uri);
    const f = uri ? await c.refind(30000) : null;
    if (check(!!f, 'the conversation opens again in a tab of its own, drawn from its transcript', { uri })) {
      if (await checks('opened again')) {
        await pointerAway(page, c.f, until);
        await shot('claude-agent-declined-02-reopened', { features: ['claude-agent-declined'], part: kit.EDITOR,
          expect: `The same Claude Code conversation opened again from its transcript, in a dark theme: the row "Agent ${RUN.failing.description}" with a red "Failed" pill, the row "Agent ${RUN.declined.description}" with only a grey "Declined" pill at its right, the row "Agent ${RUN.stopping.description}" with "Interrupted" and a page icon at its right, the reply "${RUN.closing}", and under the message box "1 agent failed" by a red dot. Not: "2 agents failed" or "3 agents failed", "Declined" or "Interrupted" with "Failed" or "Stopped" beside it, a subagent box under the declined row, a page icon right after a title.` });
      }
    }
  } finally {
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    await c.close();
  }
}

module.exports = { run, read };
