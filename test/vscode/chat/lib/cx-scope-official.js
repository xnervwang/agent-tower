// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What Codex's own page (the openai.chatgpt extension, OFFICIAL) shows of a few of its switches, for test/vscode/chat/run.js
 * (step cx-scope-official), so that lib/cx-scope.js and the pages of Agent Tower can be held against it. A VS Code of its
 * own with only that extension, its CODEX_HOME holding a config.toml whose model provider needs no sign-in and answers
 * nothing (no turn finishes). It looks at:
 *   settings     the General section of Codex's settings, and the sections its list offers
 *   full access  what the composer shows once Full access is picked: a dialog, a warning over the box and how that one
 *                is put away
 *   up           what Up brings back into the box of a new chat after a message was sent in another one
 * Each look writes what the page said into <out>/cx-scope-official/<look>.json with a picture beside it, for the table
 * that compares the pages; the checks only say that the look could be made.
 */
const fs = require('fs');
const path = require('path');

const OFFICIAL = 'openai.chatgpt@26.1215.22330';
const PROBE = 'History probe one';
const CONFIG = [
  'model = "gpt-5.5"',
  'model_provider = "local"',
  '',
  '[model_providers.local]',
  'name = "Local"',
  'base_url = "http://127.0.0.1:9/v1"',
  'wire_api = "responses"',
  'requires_openai_auth = false',
  '',
].join('\n');

/* The text of a frame and what its composer holds. */
function readFrame() {
  const box = document.querySelector('[contenteditable="true"], textarea');
  return { url: location.href, text: (document.body ? document.body.innerText : '').slice(0, 20000),
    box: box ? (box.value !== undefined && box.tagName === 'TEXTAREA' ? box.value : box.innerText) : null,
    buttons: [...document.querySelectorAll('button')].map((b) => (b.getAttribute('aria-label') || b.innerText || '').trim()).filter(Boolean).slice(0, 200) };
}

/* t: corpusT of run.js: { check, shot, until, sleep, out, instance, note } */
async function run(t) {
  const { check, shot, until, sleep, out, instance, note } = t;
  const dir = path.join(out, 'cx-scope-official');
  const home = path.join(dir, 'codex-home');
  fs.mkdirSync(home, { recursive: true });
  fs.writeFileSync(path.join(home, 'config.toml'), CONFIG);
  let v = null;
  const frames = async () => {
    const got = [];
    for (const f of v.page.frames()) {
      if (!/^vscode-webview:/.test(f.url())) continue;
      try { const r = await f.evaluate(readFrame); if (r.text.trim()) got.push({ f, r }); } catch (_) { /* detached */ }
    }
    return got;
  };
  const keep = async (name, extra = {}) => {
    const seen = (await frames()).map((x) => x.r);
    fs.writeFileSync(path.join(dir, `${name}.json`), JSON.stringify({ ...extra, frames: seen }, null, 2));
    await v.page.screenshot({ path: path.join(dir, `${name}.png`) }).catch(() => {});
    return seen;
  };
  const withText = (re) => until(async () => (await frames()).find((x) => re.test(x.r.text)) || null, 30000);
  const openRoute = (route) => v.call('await vscode.commands.executeCommand("vscode.openWith", vscode.Uri.parse(arg), "chatgpt.conversationEditor"); return true;', `openai-codex://route${route}`).catch((e) => String(e.message));
  /* Another chat in a tab of its own: the same route would only bring the tab that has it forward. */
  const newChat = () => v.call('await vscode.commands.executeCommand("chatgpt.newCodexPanel"); return true;').catch((e) => String(e.message));
  /* Codex's composer, by the words of the row under its box. */
  const COMPOSER = /Ask for approval|Approve for me|Full access|IDE context/;
  try {
    v = await instance('cx-scope-official', { install: [OFFICIAL], tower: false, extra: { CODEX_HOME: home } });
    const version = await v.call('const x = vscode.extensions.getExtension("openai.chatgpt"); return x ? x.packageJSON.version : "";').catch(() => '');
    note(`cx-scope-official: Codex ${version}`);

    // A new chat.
    await openRoute('/extension/panel/new');
    const chat = await withText(COMPOSER);
    await keep('01-new-chat', { version });
    if (!check(!!chat, 'cx-scope-official: a new chat opens on Codex\'s page with no sign-in', (await frames()).map((x) => x.r.text.slice(0, 300)))) return;

    // Up after a message sent in another chat.
    const box = chat.f.locator('[contenteditable="true"], textarea').first();
    await box.click({ timeout: 10000 }).catch(() => {});
    await v.page.keyboard.type(PROBE).catch(() => {});
    await v.page.keyboard.press('Enter').catch(() => {});
    await sleep(3000);
    await keep('02-sent');
    /* Another chat on the same page, through its header's New chat, as the user starts one. */
    await chat.f.getByRole('button', { name: 'New chat' }).first().click({ timeout: 10000 }).catch(() => {});
    await sleep(2500);
    /* The same page now on a new chat, whose log no longer holds the message sent. */
    let fresh = await until(async () => (await frames()).filter((x) => COMPOSER.test(x.r.text) && !x.r.text.includes('You said')).pop() || null, 15000);
    if (!fresh) {
      await newChat();
      fresh = await until(async () => (await frames()).filter((x) => COMPOSER.test(x.r.text) && !x.r.text.includes('You said')).pop() || null, 15000);
    }
    if (fresh) {
      const b2 = fresh.f.locator('[contenteditable="true"], textarea').first();
      await b2.click({ timeout: 10000 }).catch(() => {});
      await v.page.keyboard.press('ArrowUp').catch(() => {});
      await sleep(800);
    }
    const up = await keep('03-up-in-another-chat', { probe: PROBE });
    check(!!fresh, 'cx-scope-official: a second new chat opens to press Up in', up.map((r) => r.box));

    // Full access picked in the composer.
    const target = fresh || chat;
    const picker = target.f.locator('button', { hasText: /Ask for approval|Approve for me|Default permissions|Agent|Read only/ }).first();
    const picked = await picker.click({ timeout: 10000 }).then(() => true, () => false);
    await sleep(800);
    await keep('04-permissions-menu', { picked });
    const full = target.f.locator('[role="menuitem"], [role="menuitemradio"], [role="option"], button', { hasText: /^Full access/ }).first();
    const fullPicked = await full.click({ timeout: 10000 }).then(() => true, () => false);
    await sleep(1200);
    await keep('05-full-access-asked', { fullPicked });
    const confirm = target.f.locator('button', { hasText: /Use Full access|Confirm|Continue|Turn on/ }).first();
    await confirm.click({ timeout: 5000 }).catch(() => {});
    await sleep(1500);
    const banner = await keep('06-full-access-on');
    await shot('cx-scope-official-01-full-access', { on: v.page, features: ['cx-scope-official'],
      expect: 'Codex\'s own page in an editor tab of a VS Code with only the Codex extension: a new chat with Full access picked, and whatever Codex shows over its message box for it.' });
    check(picked && fullPicked, 'cx-scope-official: Full access can be picked in the composer', banner.map((r) => r.buttons.slice(0, 40)));

    // The settings.
    await openRoute('/settings/general-settings');
    let settings = await until(async () => (await frames()).find((x) => /Follow-up|Review delivery|Speed/.test(x.r.text)) || null, 20000);
    if (!settings) {
      /* Else through the composer's slash menu, as a user opens them. */
      const into = (await frames()).filter((x) => COMPOSER.test(x.r.text)).pop();
      if (into) {
        await into.f.locator('[contenteditable="true"], textarea').first().click({ timeout: 10000 }).catch(() => {});
        await v.page.keyboard.type('/settings').catch(() => {});
        await sleep(800);
        await keep('07a-slash-settings');
        await v.page.keyboard.press('Enter').catch(() => {});
      }
      settings = await until(async () => (await frames()).find((x) => /Follow-up|Review delivery|Speed/.test(x.r.text)) || null, 20000);
    }
    await keep('07-settings-general');
    await shot('cx-scope-official-02-settings', { on: v.page, features: ['cx-scope-official'],
      expect: 'Codex\'s own settings in an editor tab, at General, with the list of its sections beside it.' });
    check(!!settings, 'cx-scope-official: Codex\'s settings open at General', (await frames()).map((x) => x.r.text.slice(0, 300)));
  } catch (e) {
    check(false, 'cx-scope-official: the looks at Codex\'s page ran to their end', (e && e.stack) || String(e));
  } finally {
    if (v) await v.close().catch(() => {});
  }
}

module.exports = { run };
