// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The agent map's pill when a turn ends while a command it started is still running, for test/vscode/chat/run.js, on
 * each agent's page, in the Dark 2026 and Light 2026 themes. The page is read on every frame (lib/frame-rows.js) from
 * the moment the pill shows the command until a second after the turn has ended, and the pill keeps its words all
 * along. As the turn ends, the page's head stops counting the turn's own commands and the agent map lists the command
 * left running; the host sends the two in one message (chat/src/ui/chat-panel.js flush), which the page draws together
 * (chat/media/chat.js), where two messages left a frame between them with neither. Then the command ends and the pill
 * goes.
 *
 *   Codex      the stand-in app-server (test/fake-codex-app-server.js with the turns of lib/cx-composer-steady.js): a
 *              turn starts a command through unified exec that runs on after the turn's end (its `keep`), which the
 *              pill counts as the turn's own terminal while the turn runs and as the host's after it ("1 terminal");
 *              then another turn does the same while the first command runs, the pill counting the host's and the
 *              turn's together ("2 terminals"); a later turn ends both
 *   Claude     the stand-in claude program (lib/t7-bg-kit.js): its turn t7-bg-task runs a build with Bash's
 *              run_in_background and ends while the build runs; the build ends when the step opens its gate
 *   OpenCode   the fake backend: a command started in the background for 8 seconds, the turn ending at once, and the
 *              agent's own turn once the command has ended
 *
 * The page is as wide as the editor area, where the row has room for the pill. A new chat tab goes into a group of chat
 * tabs alone, else into a new group beside (chat/src/host/chat-group.js placeChat), so the step closes the file editors
 * an earlier step left open with nothing unsaved before it puts the editor area in one group (show-logs leaves one), and
 * checks that each page has the area's whole width. The theme goes back as it was and each tab closes.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const FR = require('./frame-rows');
const SB = require('./steady-begun');
const kit = require('./t7-bg-kit');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const FAKE = path.join(ROOT, 'test', 'fake-codex-app-server.js');
const STEADY = path.join(__dirname, 'cx-composer-steady.js');
const EDITOR = '#workbench\\.parts\\.editor';
const CHANNEL = 'Turn end stand-in';
/* The prefix that makes the stand-in play a message's turn one line at a time (cx-composer-steady.js handle()). */
const WORD = 'Hold steady';
const THEMES = Object.freeze([['Dark 2026', 'dark'], ['Light 2026', 'light']]);
/* The frames read after the turn has ended, about a second. */
const AFTER = 60;
/* The command the OpenCode page's turn leaves running, and how long it runs. */
const OC_COMMAND = 'npm run serve';
const OC_SECONDS = 8;

/* t: { page, call, check, shot, until, sleep, frameWith, folder, root } */
async function run(t) {
  const { call, check, sleep } = t;
  const { setting } = require('./window').helpers(call);
  const setTheme = (name) => call('await vscode.workspace.getConfiguration("workbench").update("colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  const themeWas = await call('const i = vscode.workspace.getConfiguration("workbench").inspect("colorTheme"); return i ? i.globalValue : undefined;').catch(() => undefined);
  const channelsWas = await call('return vscode.workspace.getConfiguration().inspect("agentTower.chat.codex.channels").globalValue;').catch(() => undefined);
  await call(`const files = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputText && !x.isDirty);
    if (files.length) await vscode.window.tabGroups.close(files, true);
    await vscode.commands.executeCommand("workbench.action.closeAuxiliaryBar"); await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;`).catch(() => {});
  try {
    for (const [theme, look] of THEMES) {
      await setTheme(theme);
      await sleep(500);
      await codex(t, theme, look, setting);
      await claude(t, theme, look);
      await opencode(t, theme, look);
    }
  } finally {
    await setting('agentTower.chat.codex.channels', channelsWas === undefined ? null : channelsWas).catch(() => {});
    await setTheme(themeWas === undefined ? null : themeWas).catch(() => {});
    await sleep(300);
  }
  check(true, 'turn-end-pill: the theme and the Codex channels are put back as they were');
}

/* Checks that page `f` has the editor area's whole width, which the pill's row needs (see the top of this file). */
async function wide(t, f, who) {
  const { page, check } = t;
  const area = await page.locator(EDITOR).first().boundingBox().catch(() => null);
  let box = null;
  try {
    let top = f;
    while (top.parentFrame() && top.parentFrame().parentFrame()) top = top.parentFrame();
    box = top.parentFrame() ? await (await top.frameElement()).boundingBox() : null;
  } catch (_) { box = null; }
  return check(!!area && !!box && box.width >= area.width - 40, `${who}: the page has the editor area's whole width`,
    { area: area && Math.round(area.width), page: box && Math.round(box.width) });
}

/* Closes the chat tab in front. */
const closeChat = (call) => call(`const tab = vscode.window.tabGroups.activeTabGroup.activeTab;
  if (tab && tab.input instanceof vscode.TabInputCustom && tab.input.viewType === "agentTower.chat.chat") await vscode.window.tabGroups.close(tab);
  return true;`).catch(() => false);

/* Reads page `f` from now until AFTER frames after `end()` has ended the turn, and returns the readings. */
async function readEnd(t, f, end, idle) {
  const { until } = t;
  if (!(await f.evaluate(FR.startRows).catch(() => false))) return null;
  await until(() => f.evaluate(FR.rowsCount).then((n) => (n >= 10 ? n : null)).catch(() => null), 5000);
  await f.evaluate(FR.rowsMark, 'ending').catch(() => -1);
  await end();
  const over = await idle();
  const at = await f.evaluate(FR.rowsMark, 'after').catch(() => -1);
  if (over && at >= 0) await until(() => f.evaluate(FR.rowsCount).then((n) => (n >= at + AFTER ? n : null)).catch(() => null), 10000);
  return (await f.evaluate(FR.rowsStop).catch(() => null)) || null;
}

/* Checks what was read from `who`'s page (`got`) and notes what the pill showed. */
function judge(t, who, got, words) {
  const { check } = t;
  if (!check(!!got && got.length > AFTER, `${who}: the page is read on every frame as the turn ends`, got && got.length)) return;
  const after = got.filter((s) => s.mark === 'after');
  const shown = got.filter((s) => s.pill);
  check(shown.length > 0 && words.test(shown[0].pill), `${who}: the pill shows the command before the turn ends`, shown[0]);
  check(after.length >= AFTER - 5 && after.every((s) => words.test(s.pill)), `${who}: and still shows it after the turn has ended`, [...new Set(after.map((s) => s.pill))]);
  const breaks = FR.pillBreaks(got);
  check(!breaks.length, `${who}: when a turn ends with a command still running, the agent map's pill keeps its text on every frame`, breaks.slice(0, 4));
  console.log(`  note  ${who}: the pill read ${got.length} frames: ${[...new Set(got.map((s) => JSON.stringify(s.pill)))].join(' then ')}`);
}

async function codex(t, theme, look, setting) {
  const { page, call, check, shot, until, sleep, frameWith } = t;
  const who = `Codex, ${theme}`;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'turn-end-'));
  const ctl = path.join(dir, 'turn.txt');
  fs.writeFileSync(ctl, '');
  const say = (line) => fs.appendFileSync(ctl, `${line}\n`);
  await setting('agentTower.chat.codex.channels', [{ name: CHANNEL, program: process.execPath, args: [FAKE], env: { FAKE_CODEX_EXTRA: STEADY, FAKE_CODEX_STEADY: ctl } }]);
  await sleep(500);
  await call('await vscode.commands.executeCommand("notifications.clearAll"); await vscode.commands.executeCommand("agentTower.chat.newCodexConversation"); return true;').catch(() => {});
  const frame = () => until(async () => {
    const f = await frameWith(page, 'body[data-agent="Codex"] #input', 30000);
    return f && (await f.evaluate(() => !!document.body.dataset.status).catch(() => false)) ? f : null;
  }, 30000);
  let f = await frame();
  if (!check(!!f, `${who}: a Codex page opens through the stand-in channel`)) return;
  await wide(t, f, who);
  const status = (want) => until(async () => {
    const x = await frame();
    return x && (await x.evaluate((w) => (w === 'idle' ? document.body.dataset.status === 'idle' : document.body.dataset.status !== 'idle' && !document.getElementById('input').value), want).catch(() => false)) ? x : null;
  }, 30000);
  /* Sends `words` and resolves once the page shows the turn running and the stand-in has started it, so that the turn's
     lines are written after the stand-in has counted the ones already in the file (lib/steady-begun.js): the page shows
     the turn running before Codex starts it. */
  const send = async (words) => {
    const before = SB.begun(ctl);
    await f.fill('#input', words);
    await f.press('#input', 'Enter');
    const x = await status('busy');
    if (x) f = x;
    return !!x && await SB.startedAfter(until, ctl, before);
  };
  const idle = async () => { const x = await status('idle'); if (x) f = x; return !!x; };
  try {
    /* The first message of a new conversation starts its thread and loads the page again. */
    if (!check(await send(`${WORD}, first`), `${who}: a first message starts a turn the step drives`)) return;
    say('end');
    if (!check(await idle(), `${who}: that turn ends when the step tells it to`)) return;
    const pillIs = (re) => until(() => f.evaluate((src) => { const b = document.getElementById('background'); return b && !b.hidden && new RegExp(src).test(b.innerText.trim()) ? true : null; }, re.source).catch(() => null), 20000);
    /* A turn leaves a command running, with nothing else on the map: the pill counts it as the turn's own while the
       turn runs, and as the host's after. */
    if (!check(await send(`${WORD}, leave a command running`), `${who}: a second message starts a turn`)) return;
    say('keep tep1');
    if (!check(!!(await pillIs(/^1 terminal$/)), `${who}: while the turn runs, the pill counts the command it started`)) return;
    judge(t, `${who}, the command alone`, await readEnd(t, f, async () => say('end'), idle), /^1 terminal$/);
    /* Another turn leaves a second command running while the first still runs: the pill has the host's own count as
       the turn ends, which the head alone would leave one short for a frame. */
    if (!check(await send(`${WORD}, leave another command running`), `${who}: a third message starts a turn`)) return;
    say('keep tep2');
    if (!check(!!(await pillIs(/^2 terminals$/)), `${who}: the pill counts the first command and the running turn's command together`)) return;
    judge(t, `${who}, beside one left running before`, await readEnd(t, f, async () => say('end'), idle), /^2 terminals$/);
    if (look === 'dark') await shot('turn-end-pill-01-codex-dark', { features: ['turn-end-pill'], part: EDITOR,
      expect: 'A Codex chat tab as wide as the editor area, in a dark theme: the conversation has three short turns, two of them with a command that still runs ("npm run serve tep1", "npm run serve tep2"). Under the message box, in the row of buttons, the agent map\'s pill reads "2 terminals" whole beside the other buttons, none of them overlapping.' });
    else await shot('turn-end-pill-02-codex-light', { features: ['turn-end-pill'], part: EDITOR,
      expect: 'The same Codex chat tab in a light theme: the commands "npm run serve tep1" and "npm run serve tep2" still run after their turns, and under the message box the agent map\'s pill reads "2 terminals" whole in the row of buttons.' });
    /* A later turn ends both commands, and the pill goes. */
    if (check(await send(`${WORD}, end what was left`), `${who}: a fourth message starts a turn`)) {
      say('bgend tep1');
      say('bgend tep2');
      const gone = await until(() => f.evaluate(() => { const b = document.getElementById('background'); return !b || b.hidden || !/terminal/.test(b.innerText) ? true : null; }).catch(() => null), 20000);
      check(!!gone, `${who}: once the commands end the pill no longer counts them`);
      say('end');
      await idle();
    }
  } finally {
    await closeChat(call);
    await sleep(500);
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

async function claude(t, theme, look) {
  const { check, shot, until } = t;
  const who = `Claude Code, ${theme}`;
  const c = await kit.conversation(t, `turn-end-pill-${look}`);
  if (!c) return;
  await wide(t, c.f, who);
  const idle = async () => !!(await until(() => c.f.evaluate(() => (document.body.dataset.status === 'idle' && /The build runs in the background\./.test(document.getElementById('log').textContent) ? true : null)).catch(() => null), 30000));
  try {
    const got = await readEnd(t, c.f, async () => { check(await c.send('[turn:t7-bg-task] Run the build in the background.'), `${who}: the message goes`); }, idle);
    judge(t, who, got, /^1 task\b/);
    if (look === 'dark') await shot('turn-end-pill-03-claude-dark', { features: ['turn-end-pill'], part: kit.EDITOR,
      expect: 'A Claude Code chat tab in a dark theme: your message "[turn:t7-bg-task] Run the build in the background.", the reply with a Bash row "Build in the background" whose dot is a hollow ring, and "The build runs in the background." Under the message box the agent map\'s pill counts the build\'s task, its text not cut off.' });
    else await shot('turn-end-pill-04-claude-light', { features: ['turn-end-pill'], part: kit.EDITOR,
      expect: 'The same Claude Code conversation in a light theme: the Bash row "Build in the background" with its hollow ring, and under the message box the agent map\'s pill counting the build\'s task.' });
    c.open('task-end-1', 'completed');
    const gone = await until(() => c.f.evaluate(() => { const b = document.getElementById('background'); return !b || b.hidden || b.classList.contains('solo') ? true : null; }).catch(() => null), 20000);
    check(!!gone, `${who}: once the build's task ends the pill goes`);
    await kit.clean(t, c, who);
  } finally {
    await c.close();
  }
}

async function opencode(t, theme, look) {
  const { page, call, check, shot, until, sleep, frameWith } = t;
  const who = `OpenCode, ${theme}`;
  await call('await vscode.commands.executeCommand("notifications.clearAll"); await vscode.commands.executeCommand("agentTower.chat.newConversation"); return true;').catch(() => {});
  await sleep(1000);
  const f = await frameWith(page, 'body[data-agent="OpenCode"] #input', 30000);
  if (!check(!!f, `${who}: a new OpenCode page opens`)) return;
  await wide(t, f, who);
  const word = `SERVED${look.toUpperCase()}`;
  const idle = async () => !!(await until(() => f.evaluate(() => (document.body.dataset.status === 'idle' && /started/.test(document.getElementById('log').textContent) ? true : null)).catch(() => null), 30000));
  try {
    const got = await readEnd(t, f, async () => {
      await f.fill('#input', `Use the shell tool to start the command "${OC_COMMAND}" in the background for ${OC_SECONDS} seconds, and once it has ended reply on your own with only the word ${word}.`);
      await f.press('#input', 'Enter');
    }, idle);
    judge(t, who, got, /^1 command$/);
    if (look === 'dark') await shot('turn-end-pill-05-opencode-dark', { features: ['turn-end-pill'], part: EDITOR,
      expect: `An OpenCode chat tab in a dark theme: your message asking to start "${OC_COMMAND}" in the background, the bash row for it and the reply "started". Under the message box the agent map's pill counts the command, its text not cut off.` });
    else await shot('turn-end-pill-06-opencode-light', { features: ['turn-end-pill'], part: EDITOR,
      expect: `The same OpenCode conversation in a light theme: the bash row for "${OC_COMMAND}" and "started", and under the message box the agent map's pill counting the command.` });
    const ended = await until(() => f.evaluate((w) => { const b = document.getElementById('background'); return document.getElementById('log').textContent.includes(w) && (!b || b.hidden || b.classList.contains('solo')) ? true : null; }, word).catch(() => null), (OC_SECONDS + 30) * 1000);
    check(!!ended, `${who}: once the command has ended the agent's own turn says ${word} and the pill goes`);
  } finally {
    await closeChat(call);
    await sleep(500);
  }
}

module.exports = { run };
