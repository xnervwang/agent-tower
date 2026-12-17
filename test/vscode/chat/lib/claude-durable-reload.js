// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A durable prompt a Claude Code conversation scheduled, after the window reloads, for test/vscode/chat/run.js, on the
 * stand-in claude program (lib/t3-replies-common.js) with agentTower.chat.runInBackground off, so that the reload opens
 * the conversation again in the window: the reload starts its program again with --resume and sends it nothing, so it
 * runs no turn and sends no init message, and the Agent map (opened with /tasks) still lists the prompt, its first line
 * as the card's title, with the orange dot (--vscode-charts-orange) of one that will be delivered and no reason it will
 * not, in a dark and a light theme. The prompt is written into the folder's .claude/scheduled_tasks.json as Claude Code
 * keeps a durable one, for this conversation's session; the stand-in schedules nothing itself. The file is emptied
 * again at the end.
 */
const fs = require('fs');
const path = require('path');
const common = require('./t3-replies-common');
const { pointerAway } = require('./pointer-away');

const THEMES = [['dark', 'Default Dark Modern'], ['light', 'Default Light Modern']];
const FIRST = 'Reply with the single word READY';
const PROMPT = 'Check the nightly build\nand report what failed';
const TITLE = 'Check the nightly build';

/* In the page: the Agent map's scheduled prompts, and what the orange the map draws one that will be delivered in
   resolves to. */
function readMap() {
  const dlg = document.querySelector('#background .map-dialog');
  const probe = document.createElement('span');
  probe.style.color = 'var(--vscode-charts-orange)';
  (dlg || document.body).append(probe);
  const orange = getComputedStyle(probe).color;
  probe.remove();
  const cards = dlg ? [...dlg.querySelectorAll('.map-card.bg-scheduled')].map((c) => {
    const dot = c.querySelector('.map-dot');
    const name = c.querySelector('.map-name');
    return { name: name ? name.textContent.trim() : '', dot: dot ? dot.className : '', fill: dot ? getComputedStyle(dot).backgroundColor : '', hover: c.title || '' };
  }) : [];
  const t = (document.body.className.match(/vscode-(high-contrast|dark|light)/) || [])[1] || '';
  return { theme: t, open: !!dlg, cards, orange };
}

/* t: { page, call, ext, check, shot, until, reload, folder, root } */
async function run(t) {
  const { page, call, ext, check, shot, until, reload } = t;
  const { setting } = require('./window').helpers(call);
  const reloaded = async () => { await reload(); return until(() => ext('return !!(api && api.test);'), 60000); };
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  const hostWas = await ext('return api.test.usesHost();');
  const backgroundWas = await call('return vscode.workspace.getConfiguration().inspect("agentTower.chat.runInBackground").globalValue;');

  await setting('agentTower.chat.runInBackground', false);
  if (hostWas) await reloaded();
  if (!check(await ext('return api.test.usesHost();') === false, 'with agentTower.chat.runInBackground off, the chat pages run their engines in the window')) return;
  await theme(THEMES[0][1]);
  const c = await common.open(t, 'durable-reload', { CLAUDE_STAND_IN_TRANSCRIPT: '1' });
  let tasks = '';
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
    check(!!(await c.ended('READY')), 'the stand-in answers a first message, which gives the conversation its transcript', await c.state().catch(() => null));
    const first = c.received().find((x) => Array.isArray(x.args));
    if (!check(!!first && !!first.cwd, 'the stand-in logged the folder its program runs in', c.received())) return;
    tasks = path.join(first.cwd, '.claude', 'scheduled_tasks.json');
    fs.mkdirSync(path.dirname(tasks), { recursive: true });
    fs.writeFileSync(tasks, JSON.stringify({ tasks: [{ id: 'b4f6c2d1', cron: '17 4 * * *', prompt: PROMPT, recurring: true, createdAt: Date.now(), createdBySessionId: c.id }] }));
    const startsBefore = c.received().filter((x) => Array.isArray(x.args)).length;

    // DR1. The window reloads: the conversation's program starts again and runs no turn.
    await reloaded();
    check(await ext('return api.test.usesHost();') === false, 'after the reload the chat pages still run their engines in the window');
    if (!check(!!(await again()), 'after the window reloads the conversation\'s tab has its page again')) return;
    const restarted = await until(() => c.received().filter((x) => Array.isArray(x.args)).slice(startsBefore).find((x) => x.args.includes('--resume') && x.args.includes(c.id)) || null, 30000, 200);
    check(!!restarted, 'the reload starts the conversation\'s program again with --resume', c.received());
    const quiet = () => !!restarted && !c.received().some((x) => x.pid === restarted.pid && typeof x.received === 'string');
    check(quiet(), 'and sends it no message, so it runs no turn and says no init message', c.received());

    const read = () => c.f.evaluate(readMap);
    const when = (ok, ms = 30000) => until(async () => { const r = await read().catch(() => null); return r && ok(r) ? r : null; }, ms, 200);
    for (const [tag, name] of THEMES) {
      await theme(name);
      await pointerAway(page, c.f, until);
      await c.f.fill('#input', '/tasks');
      await c.f.press('#input', 'Enter');
      const map = await when((r) => r.theme === tag && r.open && r.cards.length > 0);
      const card = map ? map.cards[0] : null;
      check(!!map && map.cards.length === 1 && card.name === TITLE, `${tag}: after the reload the Agent map lists the durable prompt, its first line "${TITLE}" as the card's title`, map || await read());
      check(!!card && /\bdot-timer\b/.test(card.dot) && card.fill === map.orange && !/Will not be delivered/.test(card.hover),
        `${tag}: as one that will be delivered: an orange dot, ${map ? map.orange : '?'}, and no reason it will not`, map || await read());
      check(quiet(), `${tag}: the program has still been sent no message`, c.received());
      await pointerAway(page, c.f, until);
      const opts = { features: ['claude-durable-reload'], part: common.EDITOR,
        expect: `A Claude Code chat tab in a ${tag} theme after a window reload, with the Agent map open near its top: the title "Agent map", a close cross and this conversation's row, and under it a card "${TITLE}" with an orange dot and, on its second line, its daily schedule and "never fired". Behind the dimmed page, the message "${FIRST}" and the reply READY. Not: an Agent map with no card, or a card with a grey dot.` };
      if (tag === 'dark') await shot('claude-durable-reload-01-dark', opts);
      else await shot('claude-durable-reload-02-light', opts);
      await c.f.click('#background .map-close').catch(() => {});
      await when((r) => !r.open, 10000);
    }
  } finally {
    if (tasks) { try { fs.writeFileSync(tasks, JSON.stringify({ tasks: [] })); } catch (_) { /* left */ } }
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    if (c) await c.close();
    await setting('agentTower.chat.runInBackground', backgroundWas).catch(() => {});
    if (hostWas) {
      await reloaded().catch(() => {});
      check(await ext('return api.test.usesHost();').catch(() => null) === true, 'with the setting back as it was, the chat pages use the conversation host again');
    }
  }
}

module.exports = { run, readMap };
