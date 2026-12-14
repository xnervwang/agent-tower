// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The chat's commands that the Command Palette offers and the other steps do not run, for test/vscode/chat/run.js after
 * its other steps, on the fake backend: New OpenCode Conversation opens a chat tab of OpenCode; Choose Model for New
 * Conversations sets agentTower.chat.model, which the next new conversation starts on; Set and Clear Amazon Bedrock API
 * Key put the key in OpenCode's environment and take it out; agentTower.chat.todoList adds todo to OPENCODE_FLAGS; Test
 * OpenCode Connection reports on the OpenCode found; Look for Python Again finds a Python; Download Python asks first,
 * and Cancel downloads nothing.
 */
const { helpers } = require('./window');

const KEY = 'window-test-bedrock-key';

/* t: { page, call, ext, check, shot, until, sleep, frameWith } */
async function run(t) {
  const { page, call, ext, check, shot, until, sleep, frameWith } = t;
  const { setting, exec } = helpers(call);
  const inFront = () => call('const t = vscode.window.tabGroups.activeTabGroup.activeTab; return t && t.input instanceof vscode.TabInputCustom ? t.input.uri.path.split("/")[1] : "";');
  const closeTab = (id) => call(`const tabs = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg);
    await vscode.window.tabGroups.close(tabs); return true;`, id).catch(() => false);
  /* A command run without waiting for it, for one that waits on a list, a box or a dialog the step answers; got() is
     what it gave, or 'pending' when it has not finished within 10 s. */
  const started = (body) => call(`globalThis.__agentTowerChatPalette = ${body}; return true;`);
  const got = () => call('return await Promise.race([globalThis.__agentTowerChatPalette, new Promise((r) => setTimeout(() => r("pending"), 10000))]);', undefined, 20000);
  /* The model the page of a new conversation starts on. */
  const newModel = async () => {
    const was = await inFront();
    await call('return vscode.commands.executeCommand("agentTower.chat.newConversation");');
    const id = await until(async () => { const x = await inFront(); return x && x !== was ? x : null; }, 20000);
    const f = id ? await frameWith(page, '#model', 20000) : null;
    const model = f ? await until(() => f.evaluate(() => document.getElementById('model').dataset.current || null), 15000) : null;
    if (id) await closeTab(id);
    return model;
  };
  await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => {});

  // P1. New OpenCode Conversation.
  const before = await inFront();
  const made = await exec('agentTower.chat.newOpenCodeConversation');
  const fresh = await until(async () => { const x = await inFront(); return x && x !== before ? x : null; }, 20000);
  const freshPage = fresh ? await frameWith(page, '#input', 20000) : null;
  const agent = freshPage ? await freshPage.evaluate(() => document.body.dataset.agent || '') : '';
  check(made === true && /^ses_/.test(fresh || '') && agent === 'OpenCode', 'New OpenCode Conversation opens a chat tab of an OpenCode conversation', { made, fresh, agent });
  if (fresh) await closeTab(fresh);

  // P2. Choose Model for New Conversations, and agentTower.chat.model.
  await started('vscode.commands.executeCommand("agentTower.chat.chooseModel")');
  const box = await page.waitForSelector('.quick-input-widget input', { state: 'visible', timeout: 15000 }).catch(() => null);
  let rows = [];
  if (box) {
    rows = await until(async () => { const r = await page.locator('.quick-input-widget .monaco-list-row').allTextContents(); return r.length ? r : null; }, 10000) || [];
    await shot('palette-01-choose-model', { features: ['choose model'], part: '.quick-input-widget',
      expect: 'The quick pick "Choose a model" lists the fake backend\'s models by name, Fake Small and Fake Large among them, each with its full id (such as fake/fake-large) beside it.' });
    await page.fill('.quick-input-widget input', 'fake/fake-large');
    await sleep(500);
    await page.keyboard.press('Enter');
  }
  const picked = await got();
  const chosen = await call('return vscode.workspace.getConfiguration("agentTower.chat").get("model");');
  const largeNext = await newModel();
  check(!!box && rows.some((r) => /Fake Large/.test(r)) && !!picked && picked !== 'pending' && chosen === 'fake/fake-large' && largeNext === 'fake/fake-large',
    'Choose Model for New Conversations lists the models, and the one picked becomes agentTower.chat.model and the model of the next new conversation', { rows: rows.slice(0, 6), picked, chosen, largeNext });
  await setting('agentTower.chat.model', 'fake/fake-small');
  const smallNext = await newModel();
  check(smallNext === 'fake/fake-small', 'agentTower.chat.model set back to fake/fake-small is the model of the next new conversation', smallNext);

  // P3. Set and Clear Amazon Bedrock API Key: the key goes to OpenCode as AWS_BEARER_TOKEN_BEDROCK.
  /* The notices of these two commands are VS Code's own notifications, read where they are drawn. */
  const toast = (re) => until(() => page.evaluate((src) => [...document.querySelectorAll('.notification-toast')].map((e) => e.textContent).find((x) => new RegExp(src).test(x)) || null, re.source), 10000);
  const envNow = async () => ((await ext('return api.test.settings();')) || {}).env || {};
  await started('vscode.commands.executeCommand("agentTower.chat.setBedrockApiKey")');
  const keyBox = await page.waitForSelector('.quick-input-widget input', { state: 'visible', timeout: 15000 }).catch(() => null);
  if (keyBox) {
    const masked = await page.evaluate(() => (document.querySelector('.quick-input-widget input') || {}).type);
    await page.fill('.quick-input-widget input', KEY);
    await shot('palette-02-api-key', { features: ['bedrock api key'], part: '.quick-input-widget',
      expect: 'An input box titled "Amazon Bedrock API key", saying the key is kept in VS Code\'s secret storage and given to OpenCode as AWS_BEARER_TOKEN_BEDROCK; what is typed shows as dots.' });
    await page.keyboard.press('Enter');
    check(masked === 'password', 'the API key box hides what is typed', masked);
  }
  const saved = await got();
  const withKey = await until(async () => { const e = await envNow(); return e.AWS_BEARER_TOKEN_BEDROCK === KEY ? e : null; }, 10000);
  const savedSaid = await toast(/Amazon Bedrock API key saved/);
  check(!!keyBox && saved === true && !!withKey && !!savedSaid, 'Set Amazon Bedrock API Key keeps the key and gives it to OpenCode as AWS_BEARER_TOKEN_BEDROCK, and says so', { saved, withKey: !!withKey, savedSaid });
  await call('await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => {});
  await exec('agentTower.chat.clearBedrockApiKey');
  const withoutKey = await until(async () => { const e = await envNow(); return !('AWS_BEARER_TOKEN_BEDROCK' in e) ? true : null; }, 10000);
  const clearedSaid = await toast(/Amazon Bedrock API key removed/);
  check(!!withoutKey && !!clearedSaid, 'Clear Amazon Bedrock API Key takes it out of OpenCode\'s environment, and says so', { withoutKey, clearedSaid });

  // P4. agentTower.chat.todoList: todo in OPENCODE_FLAGS while it is on.
  const todoOn = /(^|,)todo(,|$)/.test((await envNow()).OPENCODE_FLAGS || '');
  await setting('agentTower.chat.todoList', false);
  const todoOff = await until(async () => (!/(^|,)todo(,|$)/.test((await envNow()).OPENCODE_FLAGS || '') ? true : null), 10000);
  await setting('agentTower.chat.todoList', undefined);
  const todoBack = await until(async () => (/(^|,)todo(,|$)/.test((await envNow()).OPENCODE_FLAGS || '') ? true : null), 10000);
  check(todoOn && !!todoOff && !!todoBack, 'agentTower.chat.todoList on puts todo in OPENCODE_FLAGS for OpenCode, off leaves it out', { todoOn, todoOff, todoBack });

  // P5. Test OpenCode Connection: a notification about the OpenCode found.
  await call('await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => {});
  await started('vscode.commands.executeCommand("agentTower.chat.testConnection")');
  const report = await until(() => page.evaluate(() => [...document.querySelectorAll('.notification-toast')].map((e) => e.textContent).find((x) => /OpenCode/.test(x) && /installed|connected|lists \d+ models/.test(x)) || null), 30000);
  if (report) {
    await shot('palette-03-test-connection', { features: ['test connection'],
      expect: 'A notification at the bottom right that starts with the time and says OpenCode 2.0.0-fake is installed or connected, with the number of its models if it lists them.' });
  }
  check(!!report, 'Test OpenCode Connection reports on the OpenCode found', report);
  await call('await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => {});
  await got();

  // P6. Look for Python Again, and Download Python, answered with Cancel.
  const found = await exec('agentTower.chat.findPython');
  check(!!found && typeof found.executable === 'string' && !!found.executable, 'Look for Python Again for Work Plans finds a Python', found);
  await started('vscode.commands.executeCommand("agentTower.chat.downloadPython")');
  /* python.org's embeddable build is for Windows only: elsewhere the command says so and offers nothing (work-plan.js). */
  if (process.platform === 'win32') {
    const dialog = await until(() => page.evaluate(() => { const d = document.querySelector('.monaco-dialog-box'); return d && /Download Python/.test(d.textContent) ? d.textContent.replace(/\s+/g, ' ').trim() : null; }), 15000);
    if (dialog) {
      await shot('palette-04-download-python', { features: ['download python'],
        expect: 'A dialog in the window asks "Download Python … from python.org?" with its size and the folder it goes to, and has Download and Cancel buttons.' });
      await page.locator('.monaco-dialog-box .dialog-buttons .monaco-button', { hasText: 'Cancel' }).first().click().catch(() => {});
    }
    const downloaded = await got();
    check(!!dialog && downloaded === false, 'Download Python for Work Plans asks first, and Cancel downloads nothing', { dialog, downloaded });
  } else {
    const told = await until(() => page.evaluate(() => [...document.querySelectorAll('.notification-toast')].map((e) => e.textContent)
      .find((x) => /embeddable Python for Windows only/.test(x) && /Look for Python Again for Work Plans/.test(x)) || null), 15000);
    const dialog = await page.evaluate(() => !!document.querySelector('.monaco-dialog-box'));
    const downloaded = await got();
    check(!!told && !dialog && downloaded === false,
      'off Windows, Download Python for Work Plans says python.org has an embeddable build for Windows only and how to find a Python, asks nothing and downloads nothing', { told, dialog, downloaded });
    await call('await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => {});
  }
  await page.mouse.move(5, 5);
  await sleep(300);
}

module.exports = { run };
