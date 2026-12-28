// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex conversation as Codex's own page shows it, for test/vscode/chat/run.js, against the stand-in app-server
 * (test/fake-codex-app-server.js with test/fake-codex/cxjudge.js) as the first Codex channel:
 *   code copy        the copy button of each of an earlier reply's two code blocks, one of two lines and one of one
 *                    line, puts the block's code on the clipboard without a line break at its end, as Codex's panel
 *                    copies it
 *   /goal alone      with that model listed, "/goal" lists Goal in Codex's words for it then, "Now uses Persistent mode
 *                    for long-running tasks", with › while the conversation's model does not take the persistent
 *                    effort; picked, it lists the model that does, as /persistent does, and the box is left empty and
 *                    not in goal mode; Esc closes the list with nothing picked
 *   Persistent mode  with a model Codex lists that takes the persistent effort, "/persist" lists Persistent mode with
 *                    Codex's words "Keep working on long-running tasks"; picked while the conversation's model does not
 *                    take that effort, it lists the models that do, and the one picked is the conversation's model at
 *                    Persistent, its model pill saying so; picked again it lists nothing and the pill stays. Nothing is
 *                    written into Codex's configuration (config.toml) for it, as Codex's composer does not make it the
 *                    default: the stand-in's log has no config write
 *   then the task    "/goal" again, the conversation's own model now at Persistent: Goal has no ›, and picked it lists
 *                    nothing, the box empty and not in goal mode; the message sent next goes to Codex as it is, its
 *                    turn at the persistent effort, with no goal set (no thread/goal/set in the stand-in's log) and no
 *                    Sent as goal under it on the page
 * The channel setting goes back as it was, and the tab closes.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { readModel } = require('./cx-hiddenmodel');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const FAKE = path.join(ROOT, 'test', 'fake-codex-app-server.js');
const EXTRA = path.join(ROOT, 'test', 'fake-codex', 'cxjudge.js');
const { CODE_THREAD } = require(EXTRA);
const CHANNEL = 'Codex stand-in';
const EDITOR = '#workbench\\.parts\\.editor';
const COPIED = ['x = 1\nprint(x)', 'print("hi")'];
/* Codex's words for its Goal row while Persistent mode stands for it, and the message sent after /goal. */
const GOAL_WORDS = 'Goal Now uses Persistent mode for long-running tasks';
const TASK = 'Keep the monthly totals right';

/* The "/" menu or the list that opens in its place: each row's parts with a space between each two, and whether it
   has › (`more`). */
function readMenu() {
  const m = document.getElementById('menu');
  if (!m || m.hidden) return null;
  const text = (n) => (n ? [...n.childNodes].map((c) => c.textContent).join(' ').replace(/\s+/g, ' ').trim() : '');
  return { rows: [...m.querySelectorAll('.menu-item')].map((n) => ({ text: text(n), lit: n.classList.contains('active'), more: !!n.querySelector('.codicon-chevron-right') })),
    input: document.getElementById('input').value };
}

/* The message box: its text, its placeholder, whether it is in goal mode (its Goal mark shown) and whether a menu is
   open over it. */
function readBox() {
  const input = document.getElementById('input');
  const chip = document.querySelector('.goal-chip');
  const m = document.getElementById('menu');
  return { input: input ? input.value : null, placeholder: input ? input.placeholder : null, goalMode: !!chip && !chip.hidden, menu: !!m && !m.hidden };
}
const GOAL_PLACEHOLDER = 'Describe your goal, define measurable outcomes for best results';

/* Whether the model pill (readModel) names GPT Long, the model Persistent mode's list offers, at Persistent. The page
   hears of the two in separate messages: the effort with the conversation's options while the switch is made, the
   model's name once the host has Codex's answer (onModel, chat/index.js). */
function onPersistent(m) {
  return !!m && m.effort === 'Persistent' && /Long/.test(m.name);
}

/* t: { page, call, check, shot, until, sleep, frameWith } */
async function run(t) {
  const { page, call, check, shot, until, sleep, frameWith } = t;
  const { setting } = require('./window').helpers(call);
  const log = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'cx-judge-')), 'app-server.jsonl');
  const asked = () => { try { return fs.readFileSync(log, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch (_) { return []; } };
  const was = await call('const i = vscode.workspace.getConfiguration("agentTower.chat.codex").inspect("channels"); return i && i.globalValue !== undefined ? i.globalValue : null;');
  const clipboard = () => call('return vscode.env.clipboard.readText();');
  const slash = async (chat, q) => {
    await chat.fill('#input', '');
    await chat.click('#input');
    await page.keyboard.type(`/${q}`, { delay: 30 });
    await sleep(500);
    return until(() => chat.evaluate(readMenu), 5000);
  };
  try {
    await setting('agentTower.chat.codex.channels', [{ name: CHANNEL, program: process.execPath, args: [FAKE], env: { FAKE_CODEX_EXTRA: EXTRA, FAKE_CODEX_LOG: log } }]);
    await call('await vscode.commands.executeCommand("notifications.clearAll"); await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return vscode.commands.executeCommand("agentTower.chat.openConversation", arg);', CODE_THREAD).catch(() => {});
    const chat = await frameWith(page, 'body[data-agent="Codex"] #input', 30000, CODE_THREAD);
    if (!check(!!chat, 'a Codex conversation whose earlier reply has two code blocks opens in a chat tab')) return;

    // J1. The copy button of each code block.
    const buttons = await until(async () => { const n = await chat.evaluate(() => document.querySelectorAll('#log .msg.reply .code > button.copy').length); return n === 2 ? n : null; }, 30000);
    if (!check(buttons === 2, "the earlier reply's two code blocks each have a copy button")) return;
    const got = [];
    for (let i = 0; i < 2; i++) {
      await call('await vscode.env.clipboard.writeText("cx-judge: nothing copied yet"); return true;');
      await chat.evaluate((n) => document.querySelectorAll('#log .msg.reply .code > button.copy')[n].click(), i);
      got.push(await until(async () => { const c = await clipboard(); return c !== 'cx-judge: nothing copied yet' ? c : null; }, 8000));
    }
    check(JSON.stringify(got) === JSON.stringify(COPIED),
      "each block's copy button puts its code on the clipboard with no line break at its end, as Codex's panel copies it (a block of two lines and one of one line)", got);
    await page.mouse.move(2, 450);
    await shot('cxj1-code-copied', { features: ['codex code block copy'], part: EDITOR,
      expect: 'A Codex conversation tab: "Show me two code blocks" in your message, under it a reply "Two blocks:" with two code blocks, the first headed Python with the lines "x = 1" and "print(x)", the second with the one line print("hi"); the copy button at the top right of each block shows a tick.' });

    // J2. /goal with no words while Persistent mode is offered, the conversation's model not taking its effort.
    const goalRow = (m) => (m ? m.rows.find((r) => /^Goal\b/.test(r.text)) || null : null);
    const stands = await until(async () => { const m = await slash(chat, 'goal'); const r = goalRow(m); return r && r.text === GOAL_WORDS ? { m, r } : null; }, 20000);
    check(!!stands && stands.r.more,
      '"/goal" lists Goal in Codex\'s words while Persistent mode stands for it, Now uses Persistent mode for long-running tasks, with › while the conversation\'s model does not take the persistent effort',
      stands || await chat.evaluate(readMenu));
    await page.mouse.move(2, 450);
    await shot('cxj2-goal-row', { features: ['codex goal no words'], part: EDITOR,
      expect: 'A Codex conversation tab with "/goal" in its message box and, over the box, the "/" menu with a row "Goal" and the words "Now uses Persistent mode for long-running tasks", a › at the row\'s right end.' });
    await page.keyboard.press('Enter');
    const goalList = await until(async () => { const m = await chat.evaluate(readMenu); return m && m.rows.length && !goalRow(m) ? m : null; }, 8000);
    const goalBox = await chat.evaluate(readBox);
    check(!!goalList && goalList.rows.length === 1 && /Long/.test(goalList.rows[0].text) && goalBox.input === '' && !goalBox.goalMode && goalBox.placeholder !== GOAL_PLACEHOLDER,
      "picked, /goal lists the one model that takes the persistent effort, as /persistent does, the box empty and not in goal mode", { list: goalList || await chat.evaluate(readMenu), box: goalBox });
    await page.keyboard.press('Escape');
    const goalClosed = await until(async () => { const b = await chat.evaluate(readBox); return b && !b.menu ? b : null; }, 5000);
    check(!!goalClosed && !goalClosed.goalMode, 'Esc closes the list with nothing picked, the box still not in goal mode', goalClosed || await chat.evaluate(readBox));

    // J3. Persistent mode.
    const before = asked().length;
    const offered = await until(async () => { const m = await slash(chat, 'persist'); return m && m.rows.some((r) => /^Persistent mode\b/.test(r.text)) ? m : null; }, 20000);
    check(!!offered && offered.rows.some((r) => r.text === 'Persistent mode Keep working on long-running tasks'),
      '"/persist" lists Persistent mode with Codex\'s words for it, Keep working on long-running tasks, while a model Codex lists takes the persistent effort', offered || await chat.evaluate(readMenu));
    await page.mouse.move(2, 450);
    await shot('cxj2-persistent-row', { features: ['codex persistent mode'], part: EDITOR,
      expect: 'A Codex conversation tab with "/persist" in its message box and, over the box, the "/" menu with a row "Persistent mode" and the words "Keep working on long-running tasks".' });
    await page.keyboard.press('Enter');
    const listed = await until(async () => { const m = await chat.evaluate(readMenu); return m && m.rows.length && !m.rows.some((r) => /^Persistent mode\b/.test(r.text)) ? m : null; }, 8000);
    check(!!listed && listed.rows.length === 1 && /Long/.test(listed.rows[0].text),
      "picked while the conversation's model does not take the persistent effort, it lists the one model that does, as Codex's composer does", listed || await chat.evaluate(readMenu));
    await page.keyboard.press('Enter');
    const pill = await until(async () => { const m = await chat.evaluate(readModel); return onPersistent(m) ? m : null; }, 10000);
    check(!!pill, "the model pill names the model picked, at Persistent", pill || await chat.evaluate(readModel));
    await sleep(1000);
    const sent = asked().slice(before);
    const writes = sent.filter((x) => /^config\/(?:value\/write|batchWrite)$/.test(x.method));
    const update = sent.filter((x) => x.method === 'thread/settings/update').pop();
    check(!writes.length, "nothing is written into Codex's configuration for it: the stand-in's log has no config write", writes);
    check(!!update && update.params.model === 'gpt-long' && update.params.effort === 'persistent',
      'the conversation is put on that model at the persistent effort', update || sent.map((x) => x.method));
    const again = await slash(chat, 'persist');
    await page.keyboard.press('Enter');
    await sleep(800);
    const after = { menu: await chat.evaluate(readMenu), model: await chat.evaluate(readModel) };
    check(!!again && !after.menu && onPersistent(after.model),
      "picked again while the conversation's model takes the effort, it lists nothing and the pill stays", after);
    await call('await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => {});
    await page.mouse.move(2, 450);
    await shot('cxj3-persistent-on', { features: ['codex persistent mode'], part: EDITOR,
      expect: 'A Codex conversation tab whose model pill under the message box names the model GPT Long, with "Persistent" after its name; no menu is open over the box.' });

    // J4. /goal with no words on the model now at Persistent, then the task.
    const sentFrom = asked().length;
    const ownRow = goalRow(await slash(chat, 'goal'));
    check(!!ownRow && ownRow.text === GOAL_WORDS && !ownRow.more, "with the conversation's own model at the persistent effort, Goal has Codex's words and no ›", ownRow || await chat.evaluate(readMenu));
    await page.keyboard.press('Enter');
    await sleep(800);
    const plain = { box: await chat.evaluate(readBox), model: await chat.evaluate(readModel) };
    check(!plain.box.menu && plain.box.input === '' && !plain.box.goalMode && plain.box.placeholder !== GOAL_PLACEHOLDER && onPersistent(plain.model),
      'picked, /goal lists nothing, leaves the box empty and not in goal mode, and the model pill stays at Persistent', plain);
    await chat.click('#input');
    await page.keyboard.type(TASK, { delay: 10 });
    await page.keyboard.press('Enter');
    /* The turn's words, whatever else Codex is given with them. */
    const said = (x) => (x.params.input || []).filter((c) => c && c.type === 'text').map((c) => String(c.text || '')).join('\n');
    const started = await until(() => asked().slice(sentFrom).find((x) => x.method === 'turn/start') || null, 15000);
    const goalSets = asked().slice(sentFrom).filter((x) => /^thread\/goal\//.test(x.method) && x.method !== 'thread/goal/get');
    check(!!started && said(started).includes(TASK) && !/^\s*\/goal\b/m.test(said(started)) && started.params.effort === 'persistent' && !goalSets.length,
      'the message sent next goes to Codex as it is, its turn at the persistent effort, and no goal is set', { started, goalSets });
    const shown = await until(() => chat.evaluate((t) => {
      const m = [...document.querySelectorAll('#log .msg.user')].find((n) => n.textContent.includes(t));
      return m ? { goal: !!m.querySelector('.sent-goal'), text: m.textContent.replace(/\s+/g, ' ').trim().slice(0, 200) } : null;
    }, TASK), 10000);
    check(!!shown && !shown.goal, 'on the page the message is yours with no Sent as goal under it', shown);
    await call('await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => {});
    await page.mouse.move(2, 450);
    await shot('cxj4-goal-task', { features: ['codex goal no words'], part: EDITOR,
      expect: `A Codex conversation tab whose last message of yours reads "${TASK}", with no "Sent as goal" under it, and what Codex did in the turn after it; no goal bar over the message box, and the model pill under it names GPT Long with "Persistent" after its name.` });
  } finally {
    await call('const id = arg; const tabs = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.includes(id)); if (tabs.length) await vscode.window.tabGroups.close(tabs); return tabs.length;',
      CODE_THREAD).catch(() => {});
    await setting('agentTower.chat.codex.channels', was).catch(() => {});
  }
}

module.exports = { run, onPersistent };
