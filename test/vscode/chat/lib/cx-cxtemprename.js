// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A temporary Codex conversation renamed, for test/vscode/chat/run.js, against the stand-in app-server
 * (test/fake-codex-app-server.js, with test/fake-codex/cxtemprename.js listing the threads sent a message) as the first
 * Codex channel, whose requests are logged: with the session list's hourglass on, New in tab with Codex picked starts
 * it in a tab titled with the hourglass. Before its first message its tab's context menu has no Rename Conversation,
 * Rename in its header's Chat actions and the rename command are refused, saying why, and Codex is asked for no name.
 * Once a message is sent and answered, Rename Conversation in its tab's menu and Rename in Chat actions each rename it:
 * Codex is asked to keep each name (thread/name/set) without the hourglass, its tab still draws the hourglass before
 * the new title, nothing after it, and its icon has the bell while its reply is unread, and Agent Tower's session list still leaves it
 * out. Once its tab is closed, Delete Now deletes it in Codex (thread/delete) and Agent Tower no longer has it
 * registered as temporary. The channel setting and the New bar's agent go back as they were.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const sessionList = require('./session-list');
const { pickMenuItem } = require('./menu-pick');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const FAKE = path.join(ROOT, 'test', 'fake-codex-app-server.js');
/* Codex's list of the conversations sent a message, which the session list reads to tell one closed. */
const LISTED = path.join(ROOT, 'test', 'fake-codex', 'cxtemprename.js');
const CHANNEL = 'Codex stand-in';
const CORE = 'xnervwang.agent-tower';
const HOURGLASS = '⏳';
const FROM_TAB = 'Named from the tab';
const FROM_PAGE = 'Named from the header';
const REFUSAL = 'A temporary Codex conversation cannot be renamed';
const EDITOR = '#workbench\\.parts\\.editor';
/* Whether `r` (a tab's label, the name of its icon's file and its snapshot's `unseen`, the conversation's own record of
   an unread reply) is `title` with nothing after it, its icon the one with the bell (chat/src/host/logo.js, a file
   named tab-<state>-unread-…) while that reply is unread and a plain one otherwise. A reply that comes while the window
   has no focus is unread, and the tab keeps the bell until the conversation is looked at again. */
function titledOk(r, title) {
  return !!r && typeof r.unseen === 'boolean' && r.label === title && typeof r.icon === 'string' && /tab-[A-Za-z]+-/.test(r.icon)
    && /tab-[A-Za-z]+-unread-/.test(r.icon) === r.unseen;
}

/* t: { page, call, ext, check, shot, until, sleep, frameWith } */
async function run(t) {
  const { page, call, ext, check, shot, until, sleep, frameWith } = t;
  const { setting } = require('./window').helpers(call);
  const h = sessionList.create({ page, call, until, sleep });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cx-temprename-'));
  const LOG = path.join(dir, 'requests.jsonl');
  const requests = () => { try { return fs.readFileSync(LOG, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch (_) { return []; } };
  const asked = (method, id) => requests().filter((r) => r.method === method && r.params && r.params.threadId === id).map((r) => r.params);
  const isTemporary = (id) => call(`const e = vscode.extensions.getExtension(${JSON.stringify(CORE)}); const a = e && e.exports && e.exports.agentTower;
    return !!a && typeof a.isTemporary === "function" && a.isTemporary("codex", arg) === true;`, id).catch(() => false);
  const labelOf = (id) => call(`const t = vscode.window.tabGroups.all.flatMap((g) => g.tabs).find((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg);
    return t ? t.label : null;`, id).catch(() => null);
  /* The name of the icon file the tab row draws for the tab labelled `label`, or ''. */
  const iconOf = (label) => page.evaluate((l) => {
    for (const el of document.querySelectorAll('.tabs-container .tab')) {
      const n = el.querySelector('.label-name');
      if (!n || n.textContent !== l) continue;
      const icon = el.querySelector('.monaco-icon-label-iconpath');
      return ((/\/([^/"')]+\.svg)/.exec(icon ? icon.style.backgroundImage : '') || [])[1]) || '';
    }
    return '';
  }, label).catch(() => '');
  const titleOf = async (id) => {
    const [label, unseen, focused] = await Promise.all([labelOf(id),
      ext('const s = api.test.snapshot(arg); return s ? s.unseen === true : null;', id).catch(() => null),
      call('return vscode.window.state.focused;').catch(() => null)]);
    return { label, unseen, focused, icon: label ? await iconOf(label) : '' };
  };
  const titled = (id, title) => until(async () => { const r = await titleOf(id); return titledOk(r, title) ? r : null; }, 15000);
  const toast = (text) => page.locator('.notifications-toasts .notification-toast', { hasText: text }).first();
  /* Opens the context menu of the tab whose label starts with `label` and returns its items; the menu stays open. */
  const tabMenu = async (label) => {
    await page.evaluate((x) => {
      for (const tab of document.querySelectorAll('.tabs-container .tab')) {
        const name = tab.querySelector('.label-name');
        tab.toggleAttribute('data-test-tab', !!name && name.textContent.startsWith(x));
      }
    }, label);
    await page.click('.tabs-container .tab[data-test-tab]', { button: 'right' });
    await page.locator('.monaco-menu .action-label').first().waitFor({ state: 'visible', timeout: 5000 }).catch(() => {});
    return (await page.locator('.monaco-menu .action-label').allTextContents()).map((x) => x.trim()).filter(Boolean);
  };
  /* Types `title` in the rename box and resolves with what the box held first, or null when no box came. */
  const typeTitle = async (title) => {
    if (!await page.waitForSelector('.quick-input-widget input', { state: 'visible', timeout: 10000 }).then(() => true, () => false)) return null;
    const was = await page.inputValue('.quick-input-widget input').catch(() => null);
    await page.fill('.quick-input-widget input', title);
    await page.keyboard.press('Enter');
    return was;
  };
  /* The header's Chat actions menu of the page in `chat`, its rows' words; the menu stays open. */
  const actions = async (chat) => {
    await chat.click('[data-act="actions"]');
    return until(() => chat.evaluate(() => { const p = document.querySelector('.cx-pop:not(.cx-sub)'); return p ? [...p.querySelectorAll('.cx-pop-item')].map((b) => b.textContent.trim()) : null; }), 5000);
  };
  const closeActions = async (chat) => { for (let i = 0; i < 3 && await chat.evaluate(() => !!document.querySelector('.cx-pop')).catch(() => false); i++) await page.keyboard.press('Escape'); };
  /* The agent the New bar starts conversations in, by the name its button gives it, and a pick of another. */
  const agentNow = () => h.sl.evaluate(() => {
    const b = document.querySelector('.sl-new-agent');
    const m = /start in (.+?)\. Click/.exec((b && (b.getAttribute('aria-label') || b.title)) || '');
    return m ? m[1] : '';
  }).catch(() => '');
  const pickAgent = async (label) => {
    await h.sl.locator('.sl-new-agent').click();
    const agents = await h.menu();
    if (!agents || !agents.includes(label)) { await page.keyboard.press('Escape'); return null; }
    await h.item(label).click();
    return until(async () => ((await agentNow()) === label ? agents : null), 5000);
  };
  const was = await call('const i = vscode.workspace.getConfiguration("agentTower.chat.codex").inspect("channels"); return i && i.globalValue !== undefined ? i.globalValue : null;');
  let id = '';
  let agentBefore = '';
  try {
    const coreHas = await call(`const e = vscode.extensions.getExtension(${JSON.stringify(CORE)}); const a = e && e.exports && e.exports.agentTower;
      return !!a && Array.isArray(a.features) && a.features.includes("temporary");`).catch(() => false);
    if (!check(coreHas, 'Agent Tower keeps temporary conversations')) return;
    await setting('agentTower.chat.codex.channels', [{ name: CHANNEL, program: process.execPath, args: [FAKE], env: { FAKE_CODEX_LOG: LOG, FAKE_CODEX_EXTRA: LISTED } }]);
    await call('await vscode.commands.executeCommand("notifications.clearAll"); await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    if (!check(!!await h.show(), "Agent Tower's session list opens") || !h.sl) return;
    agentBefore = await agentNow();
    const picked = agentBefore === 'Codex' || await pickAgent('Codex');
    if (!check(!!picked, 'the New bar has Codex picked', { before: agentBefore, now: await agentNow(), agents: picked })) return;

    // 1. The hourglass, then New in tab.
    const temp = h.sl.locator('.sl-new-temp');
    check(await until(() => temp.evaluate((b) => !b.disabled).catch(() => false), 15000), "the New bar's hourglass can be turned on with Codex picked");
    await temp.click();
    check(await until(async () => (await temp.getAttribute('aria-pressed').catch(() => null)) === 'true', 5000), 'the hourglass is pressed');
    const front = await h.frontId();
    await h.sl.locator('.sl-new-half[data-where="tab"]').click();
    id = (await until(async () => { const f = await h.frontId(); return f && f !== front && /^[0-9a-f-]{36}$/i.test(f) ? f : null; }, 30000)) || '';
    if (!check(!!id, 'New in tab opens the temporary Codex conversation in an editor tab', id)) return;
    check(await until(() => isTemporary(id), 15000), 'Agent Tower registers it as temporary');
    const chat = await frameWith(page, '#input', 30000, id);
    if (!check(!!chat, 'its chat page loads')) return;
    const label0 = await until(async () => { const l = await labelOf(id); return l && l.startsWith(HOURGLASS) ? l : null; }, 15000);
    check(!!label0, 'its tab title starts with the hourglass', await labelOf(id));

    // 2. Before its first message: no Rename anywhere, and Codex is asked for no name.
    const early = await tabMenu(HOURGLASS);
    await page.keyboard.press('Escape');
    check(early.length > 0 && !early.includes('Rename Conversation'), "before its first message its tab's menu has no Rename Conversation", early);
    /* The page offers Rename in Chat actions once the conversation has a title, which the tab's placeholder gives it;
       the host refuses it there as it refuses the command. */
    const earlyActions = await actions(chat);
    if (earlyActions && earlyActions.includes('Rename')) {
      await chat.evaluate(() => { [...document.querySelectorAll('.cx-pop:not(.cx-sub) .cx-pop-item')].find((x) => x.textContent.trim() === 'Rename').click(); });
      check(await until(() => toast(REFUSAL).isVisible().catch(() => false), 10000), "Rename in its header's Chat actions is refused, saying why");
      check(!await page.locator('.quick-input-widget input:visible').count().catch(() => 0), 'without asking for a title');
      await call('await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => {});
    } else {
      await closeActions(chat);
      check(!!earlyActions, "its header's Chat actions opens", earlyActions);
    }
    const refused = await call('return vscode.commands.executeCommand("agentTower.chat.renameConversation", arg, "Too early");', id).catch((e) => String(e));
    check(refused === false, 'the rename command refuses it', refused);
    check(await until(() => toast(REFUSAL).isVisible().catch(() => false), 10000), 'saying why');
    check(asked('thread/name/set', id).length === 0, 'Codex is asked for no name', asked('thread/name/set', id));
    await call('await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => {});

    // 3. Its first message.
    await ext('return api.test.send(arg[0], arg[1]);', [id, 'Say: a question for a moment']);
    const replied = await until(async () => { const s = await ext('return api.test.snapshot(arg);', id); return s && s.activity === 'stopped' && s.lastReplyAt ? s : null; }, 30000);
    if (!check(!!replied, 'it answers like any other')) return;

    // 4. Rename Conversation in its tab's menu.
    const items = await until(async () => {
      const list = await tabMenu(HOURGLASS);
      if (list.includes('Rename Conversation')) return list;
      await page.keyboard.press('Escape');
      return null;
    }, 10000);
    check(!!items, "once it has a message its tab's menu has Rename Conversation", items || await tabMenu(HOURGLASS).finally(() => page.keyboard.press('Escape')));
    if (items) {
      await shot('cxtr1-tab-menu', { features: ['codex temporary rename'], part: EDITOR,
        expect: `A Codex conversation tab titled with an hourglass (${HOURGLASS}) before its name, its page showing the message "Say: a question for a moment" and a reply; its tab's context menu is open and among its entries is "Rename Conversation".` });
      await pickMenuItem(page, page.locator('.monaco-menu .action-label', { hasText: 'Rename Conversation' }).first(), { what: 'Rename Conversation' });
      const boxWas = await typeTitle(`${HOURGLASS} ${FROM_TAB}`);
      check(boxWas !== null && !String(boxWas).includes(HOURGLASS), 'the rename box starts with its title without the hourglass', boxWas);
      check(await until(() => asked('thread/name/set', id).some((p) => p.name === FROM_TAB), 15000), 'Codex is asked to keep the name typed, without the hourglass', asked('thread/name/set', id));
      check(!!await titled(id, `${HOURGLASS} ${FROM_TAB}`), `its tab is titled "${HOURGLASS} ${FROM_TAB}" with nothing after it, and its icon has the bell while its reply is unread`, await titleOf(id));
    }

    // 5. Rename in the header's Chat actions.
    const later = await until(async () => { const a = await actions(chat); if (a && a.includes('Rename')) return a; await closeActions(chat); return null; }, 10000);
    check(!!later, "its header's Chat actions has Rename", later);
    if (later) {
      await chat.evaluate(() => { [...document.querySelectorAll('.cx-pop:not(.cx-sub) .cx-pop-item')].find((x) => x.textContent.trim() === 'Rename').click(); });
      await typeTitle(FROM_PAGE);
      check(await until(() => asked('thread/name/set', id).some((p) => p.name === FROM_PAGE), 15000), 'Rename in Chat actions has Codex keep the new name', asked('thread/name/set', id));
      check(!!await titled(id, `${HOURGLASS} ${FROM_PAGE}`), `its tab is titled "${HOURGLASS} ${FROM_PAGE}" with nothing after it, and its icon has the bell while its reply is unread`, await titleOf(id));
    }
    const names = asked('thread/name/set', id).map((p) => p.name);
    check(names.length > 0 && !names.some((n) => String(n).includes(HOURGLASS)), 'no name Codex is asked to keep has the hourglass', names);
    check(await isTemporary(id), 'it is still temporary');
    await sleep(2500);
    const rows = await h.rows().catch(() => []);
    check(!rows.some((r) => r.id === id), "Agent Tower's session list still leaves it out", rows.map((r) => [r.source, r.id, r.title]));
    await h.away();
    await page.mouse.move(2, 450);
    await shot('cxtr2-renamed', { features: ['codex temporary rename'], part: EDITOR,
      expect: `A Codex conversation tab titled "${HOURGLASS} ${FROM_PAGE}" in front, with nothing after the title, a small white bell on its icon's bottom right corner or none, its page showing the message "Say: a question for a moment" and a reply. No notification.` });

    // 6. Its tab closed, then Delete Now.
    await h.close(id);
    const closedText = 'Temporary conversation';
    const told = await until(() => toast(closedText).isVisible().catch(() => false), 30000);
    const text = told ? (await toast(closedText).textContent()).trim() : '';
    check(told && text.includes(FROM_PAGE) && /was closed/.test(text), 'after its tab closes, a notification names it by its new title and says it was closed', text);
    if (told) {
      await toast(closedText).locator('.monaco-button', { hasText: 'Delete Now' }).first().click();
      check(await until(() => asked('thread/delete', id).length > 0, 30000), 'Delete Now deletes it in Codex', requests().filter((r) => r.params && r.params.threadId === id).map((r) => r.method));
      const gone = await until(async () => !(await isTemporary(id)), 15000);
      check(gone, 'Agent Tower no longer has it registered as temporary');
      if (gone) id = '';
    }
  } finally {
    for (let i = 0; i < 3 && await page.locator('.quick-input-widget input:visible').count().catch(() => 0); i++) await page.keyboard.press('Escape');
    if (id) await h.close(id);
    if (h.sl && agentBefore && (await agentNow()) !== agentBefore) await pickAgent(agentBefore).catch(() => null);
    await call('await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => {});
    await setting('agentTower.chat.codex.channels', was).catch(() => {});
  }
}

module.exports = { run, titledOk };
