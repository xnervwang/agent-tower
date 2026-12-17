// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The lines across a Claude Code page's log on a switch of model, drawn again from the conversation's transcript, for
 * test/vscode/chat/run.js, on the stand-in claude program (lib/t3-replies-common.js) with the profile
 * stand-in-profiles/claude-switch-replay.js, which lists each family's row by its alias and keeps each switch in the
 * transcript as Claude Code keeps a switch a set_model request made. The conversation runs in the window
 * (agentTower.chat.runInBackground off), so that after a reload its page is drawn from the transcript:
 *   SP1  a reply, Sonnet 5.5 and then Default picked from the menu, and a second message: the lines read
 *        "Switched to Sonnet 5.5" and "Switched to Opus 5.5", between the first turn and the second, both plain words
 *        with no chevron after them, as words that fit on their line are
 *   SP2  after the window reloads, the page drawn from the transcript has the same two lines in the same place, their
 *        colour and size as before; no grey "Set model to ..." row, and the first reply shows no time taken, its turn
 *        ending at its reply and not at the switches after it
 *   SP3  the same in a light theme after the page alone reloads
 * The channel setting, the host setting and the theme are put back as they were.
 */
const path = require('path');
const common = require('./t3-replies-common');
const { pointerAway } = require('./pointer-away');

const PROFILE = 'claude-switch-replay';
const DARK = 'Default Dark Modern';
const LIGHT = 'Default Light Modern';
const DEFAULT = 'claude/default';
const SONNET = 'claude/sonnet';
const FIRST = 'Reply with the single word READY';
const SECOND = 'Reply with the single word DONE';
const WANT = ['Switched to Sonnet 5.5', 'Switched to Opus 5.5'];
/* The log's rows in order once both turns ended: the lines come between the turns. */
const ROWS = [`user ${FIRST}`, 'reply READY', `switch ${WANT[0]}`, `switch ${WANT[1]}`, `user ${SECOND}`, 'reply DONE'];

/* In the page: the model button, whether the model menu is open, and the log's rows in order: each message, each reply
   with the time its turn took as the reply shows it, each line across the log on a switch of model with its label's
   words as drawn (not the short words a line keeps hidden for a narrow page), its colour and size as the page resolves
   its theme's variables and whether it is a button with a chevron and its full words fit in the room its waves leave
   them, and any other row that says "Set model to". */
function readLog() {
  const shown = (n) => !!n && !n.hidden && n.getClientRects().length > 0;
  const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  const b = document.getElementById('model');
  const menu = document.getElementById('modelMenu');
  const open = !!menu && !menu.hidden;
  const rows = [];
  for (const n of document.querySelectorAll('#log > *')) {
    if (!shown(n)) continue;
    const line = n.matches('.switch-line') ? n : n.querySelector('.switch-line');
    if (shown(line)) {
      const label = line.querySelector('.switch-label') || line;
      const cs = getComputedStyle(label);
      const full = document.createRange();
      full.selectNodeContents(label.querySelector('.switch-full') || label);
      const chevron = label.querySelector('.switch-chevron');
      rows.push({ kind: 'switch', words: label.innerText.replace(/\s+/g, ' ').trim(), color: cs.color, size: parseFloat(cs.fontSize),
        button: label.getAttribute('role') === 'button', chevron: !!chevron && chevron.getClientRects().length > 0,
        fits: full.getBoundingClientRect().width + 1 <= line.getBoundingClientRect().width - 2 * (32 + 10) });
    } else if (n.matches('.msg.user')) rows.push({ kind: 'user', words: text(n.querySelector('.bubble')) });
    else if (n.matches('.msg.reply')) {
      const took = n.querySelector('.dur');
      rows.push({ kind: 'reply', words: text(n.querySelector('.md')), took: shown(took) ? text(took) : '' });
    } else if (/Set model to/.test(text(n))) rows.push({ kind: 'set', words: text(n) });
  }
  return {
    theme: (document.body.className.match(/vscode-(dark|light|high-contrast)/) || [])[1] || '',
    current: b ? b.dataset.current || '' : '', open, rows,
    menuRows: open ? [...menu.querySelectorAll('.model-row')].filter((r) => r.getClientRects().length).map((r) => r.dataset.modelId || '') : [],
  };
}

/* t: { page, call, ext, check, shot, until, reload, home, folder, root } */
async function run(t) {
  const { page, call, ext, check, shot, until, reload } = t;
  const { setting } = require('./window').helpers(call);
  const reloaded = async () => { await reload(); return until(() => ext('return !!(api && api.test);'), 60000); };
  const log = path.join(t.root, 'claude-switch-replay-control.jsonl');
  const moved = () => { try { return require('fs').readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l).model); } catch (_) { return []; } };
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  const hostWas = await ext('return api.test.usesHost();');
  const backgroundWas = await call('return vscode.workspace.getConfiguration().inspect("agentTower.chat.runInBackground").globalValue;');

  await setting('agentTower.chat.runInBackground', false);
  if (hostWas) await reloaded();
  if (!check(await ext('return api.test.usesHost();') === false, 'with agentTower.chat.runInBackground off, the chat pages run their engines in the window')) return;
  await theme(DARK);
  const c = await common.open(t, 'switch-replay', { CLAUDE_STAND_IN_PROFILE: PROFILE, CLAUDE_STAND_IN_TRANSCRIPT: '1', CLAUDE_SWITCH_RELOAD_LOG: log });
  const read = () => c.f.evaluate(readLog);
  /* The page's state once `ok` holds for it, or null after `ms`. */
  const when = (ok, ms = 20000) => until(async () => { const r = await read().catch(() => null); return r && ok(r) ? r : null; }, ms, 200);
  const order = (r) => (r ? r.rows.map((x) => `${x.kind} ${x.words}`) : []);
  const lines = (r) => (r ? r.rows.filter((x) => x.kind === 'switch') : []);
  const reads = (r, tag) => !!r && r.theme === tag && !r.open && order(r).join('|') === ROWS.join('|');
  const same = (a, b) => lines(a).length === lines(b).length && lines(a).every((l, i) => l.color === lines(b)[i].color && Math.abs(l.size - lines(b)[i].size) <= 0.5);
  const firstTook = (r) => { const x = r ? r.rows.find((y) => y.kind === 'reply' && y.words === 'READY') : null; return x ? x.took : null; };
  const toEnd = () => c.f.evaluate(() => { const l = document.getElementById('log'); if (l) l.scrollTop = l.scrollHeight; });
  /* The page found again after a reload: its tab opened again where VS Code did not draw it. */
  const again = async () => {
    let f = await c.again(30000);
    if (!f) {
      await call(`const x = vscode.window.tabGroups.all.flatMap((g) => g.tabs).find((y) => y.input instanceof vscode.TabInputCustom && y.input.uri.path.split("/")[1] === arg);
        if (x) await vscode.commands.executeCommand("vscode.openWith", x.input.uri, "agentTower.chat.chat", { viewColumn: x.group.viewColumn, preview: false }); return !!x;`, c.id).catch(() => false);
      f = await c.again(30000);
    }
    return f;
  };
  try {
    if (!c) return;
    await c.send(FIRST);
    check(!!(await c.ended('READY')), 'the stand-in answers a first message', await c.state().catch(() => null));

    // SP1. Sonnet 5.5 picked, then Default, then a second message.
    const pick = async (id, n) => {
      await pointerAway(page, c.f, until);
      await c.f.click('#model');
      await when((r) => r.open && r.menuRows.includes(DEFAULT) && r.menuRows.includes(SONNET));
      const before = moved().length;
      await c.f.click(`#modelMenu .model-row[data-model-id="${id}"]`);
      await until(() => (moved().slice(before).includes(id.replace(/^claude\//, '')) ? true : null), 15000, 200);
      return when((r) => !r.open && r.current === id && lines(r).length === n);
    };
    const onSonnet = await pick(SONNET, 1);
    check(!!onSonnet && lines(onSonnet)[0].words === WANT[0], `Sonnet 5.5 picked from the menu draws a line that reads "${WANT[0]}"`, { state: onSonnet || await read(), moved: moved() });
    const back = await pick(DEFAULT, 2);
    check(!!back && lines(back)[1].words === WANT[1], `Default picked again draws a line that reads "${WANT[1]}"`, { state: back || await read(), moved: moved() });
    await c.send(SECOND);
    check(!!(await c.ended('DONE')), 'the stand-in answers a second message', await c.state().catch(() => null));
    const before = await when((r) => reads(r, 'dark'));
    check(!!before, `dark: before the reload the log reads ${ROWS.join(', ')}`, order(before || await read()));
    const drawn = lines(before || await read());
    check(drawn.length === 2 && drawn.every((l) => l.fits && !l.button && !l.chevron),
      'both lines\' words fit on their lines, so both are plain words, with no chevron after them and no button', drawn);
    await toEnd();
    await shot('claude-switch-replay-01-before-dark', { features: ['claude-switch-replay'], part: common.EDITOR,
      expect: `A Claude Code chat tab in a dark theme: the message "${FIRST}" and its reply READY, then two lines across the log, each a short grey name between two grey lines: "${WANT[0]}" and under it "${WANT[1]}", then the message "${SECOND}" and its reply DONE. No menu is open.` });

    // SP2. The window reloads: the page drawn from the transcript.
    await reloaded();
    check(await ext('return api.test.usesHost();') === false, 'after the reload the chat pages still run their engines in the window');
    if (!check(!!(await again()), 'after the window reloads the conversation\'s tab has its page again')) return;
    const after = await when((r) => reads(r, 'dark'), 30000);
    const now = after || await read();
    check(!!after, `dark: drawn from the transcript, the log reads ${ROWS.join(', ')} again: the two lines between the turns`, order(now));
    check(!now.rows.some((x) => x.kind === 'set'), 'no row reads "Set model to ..." in place of a line', now.rows);
    check(firstTook(now) === '', 'the first reply shows no time taken: its turn ends at its reply, not at the switches after it', { took: firstTook(now), rows: now.rows });
    check(!!after && same(before, after), 'and each line\'s colour and size are what they were before the reload', { before: lines(before), after: lines(after) });
    await toEnd();
    await shot('claude-switch-replay-02-after-dark', { features: ['claude-switch-replay'], part: common.EDITOR,
      unchanged: 'The two lines across the log, their words and their place between the two turns, which must be as before the reload.',
      expect: `The same chat tab after a window reload, drawn from the conversation's transcript, in a dark theme: "${FIRST}" and READY, then the two lines "${WANT[0]}" and "${WANT[1]}" between grey lines, then "${SECOND}" and DONE. Not: grey rows that read "Set model to sonnet (claude-sonnet-5-5)" or "Set model to claude-opus-5-5" with a time and a delay before them; not a time such as "30s" in front of READY's figures.` });

    // SP3. The page alone reloads, in a light theme.
    await theme(LIGHT);
    const light = await when((r) => reads(r, 'light'));
    check(!!light, `light: the log reads ${ROWS.join(', ')}`, order(light || await read()));
    /* The page before the reload can stay a while after it: the mark tells it apart from the reloaded page. */
    await c.f.evaluate(() => { window.__switchReplayMark = true; });
    await call('await vscode.commands.executeCommand("workbench.action.webview.reloadWebviewAction"); return true;');
    const fresh = await until(async () => {
      const f = await c.again(5000);
      return f && !(await f.evaluate(() => !!window.__switchReplayMark).catch(() => true)) ? f : null;
    }, 30000, 300);
    if (!check(!!fresh, 'after the page reloads the conversation\'s tab has its page again')) return;
    const redrawn = await when((r) => reads(r, 'light'), 30000);
    const shown = redrawn || await read();
    check(!!redrawn && !shown.rows.some((x) => x.kind === 'set'), `light: after the page reloads the log reads ${ROWS.join(', ')} again, with no "Set model to ..." row`, shown.rows);
    check(firstTook(shown) === '', 'and the first reply shows no time taken', { took: firstTook(shown) });
    check(!!light && !!redrawn && same(light, redrawn), 'and each line\'s colour and size are what they were before', { before: lines(light), after: lines(redrawn) });
    await toEnd();
    await shot('claude-switch-replay-03-after-light', { features: ['claude-switch-replay'], part: common.EDITOR,
      unchanged: 'The two lines across the log, their words and their place between the two turns, which must be as before the page reloaded.',
      expect: `The same chat tab in a light theme after its page reloaded: "${FIRST}" and READY, the two lines "${WANT[0]}" and "${WANT[1]}" in grey between grey lines, then "${SECOND}" and DONE. Not: a grey "Set model to ..." row.` });
  } finally {
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    if (c) await c.close();
    await setting('agentTower.chat.runInBackground', backgroundWas).catch(() => {});
    if (hostWas) {
      await reloaded().catch(() => {});
      check(await ext('return api.test.usesHost();').catch(() => null) === true, 'with the setting back as it was, the chat pages use the conversation host again');
    }
  }
}

module.exports = { run, readLog };
