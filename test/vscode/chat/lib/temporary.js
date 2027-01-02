// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Agent Tower's temporary conversations with this extension's source (chat/src/host/temporary.js): the New bar's
 * hourglass starts one in a tab whose title begins with an hourglass, and the session list leaves it out though the
 * source lists it. The hourglass button beside Open in an editor's title bar starts one too, in the group of the chat
 * tabs, and one closed before it had a message is deleted at once.
 */
const fs = require('fs');
const sessionList = require('./session-list');

const HOURGLASS = '\u23F3';
const TITLE = 'Scratch question';
const CORE = 'xnervwang.agent-tower';
/* The hourglass button beside Open in an editor's title bar, by its command's title. */
const TITLE_BUTTON = '.editor-actions [aria-label="Agent Tower: Open Temporary Conversation"]';

/* t: { page, call, ext, check, shot, until, sleep } */
async function run(t) {
  const { page, call, ext, check, shot, until, sleep } = t;
  const h = sessionList.create({ page, call, until, sleep });
  const coreHas = await call(`const e = vscode.extensions.getExtension(${JSON.stringify(CORE)}); const a = e && e.exports && e.exports.agentTower;
    return !!a && Array.isArray(a.features) && a.features.includes("temporary");`).catch(() => false);
  if (!coreHas) { console.log('  note  this Agent Tower keeps no temporary conversations: nothing to check'); return; }
  const isTemporary = (id) => call(`return vscode.extensions.getExtension(${JSON.stringify(CORE)}).exports.agentTower.isTemporary("opencode", arg);`, id);
  const labelOf = (id) => call(`const t = vscode.window.tabGroups.all.flatMap((g) => g.tabs).find((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg);
    return t ? t.label : null;`, id);
  const toast = (text) => page.locator('.notifications-toasts .notification-toast', { hasText: text }).first();
  const opencodeHas = async (id) => ((await ext('return api.test.sessions();')) || []).some((s) => s.id === id);
  /* The conversations of the window's chat tabs. */
  const chatTabs = () => call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs)
    .filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.scheme === "agenttowerchat-session").map((x) => x.input.uri.path.split("/")[1]);`).catch(() => []);
  /* The agent the New bar starts conversations in, by the name its button gives it, and a pick of another from its menu. */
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
  /* The tab groups, each with the conversations of its chat tabs. */
  const groups = () => call(`return vscode.window.tabGroups.all.map((g) => ({ column: g.viewColumn,
    chats: g.tabs.filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.scheme === "agenttowerchat-session").map((x) => x.input.uri.path.split("/")[1]) }));`).catch(() => []);
  const viaUi = async (command, act) => { console.log(`  ui    ${command}`); return act(); };
  /* The bar at the top of conversation `convId`'s chat page: { hidden, text, sign }, `sign` the size its drawn hourglass
     takes, or null while no frame has that page. */
  const tempBarOf = async (convId) => {
    for (const fr of page.frames()) {
      try {
        const r = await fr.evaluate((x) => {
          if (!document.getElementById('input') || document.body.dataset.conversation !== x) return null;
          const b = document.getElementById('tempBar');
          const s = b && b.querySelector('svg.temp-sign');
          const box = s ? s.getBoundingClientRect() : null;
          return { hidden: !b || b.hidden, text: b ? b.textContent : '', sign: box ? [Math.round(box.width), Math.round(box.height)] : null };
        }, convId);
        if (r) return r;
      } catch (_) { /* not ready */ }
    }
    return null;
  };
  let id = '';
  let fromButton = '';
  let tabsBefore = null;
  let agentBefore = '';
  try {
    await call('await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => {});
    check(!!await h.show(), "Agent Tower's session list opens");
    if (!h.sl) return;
    const features = await until(async () => { const f = await ext('return api.test.source.features;'); return Array.isArray(f) && f.includes('temporary') ? f : null; }, 15000);
    check(!!features, "the source lists the feature 'temporary'", features || await ext('return api.test.source.features;'));
    /* The New bar keeps the agent picked last, and starts in the first of the agents before any is picked: this
       conversation is the chat's source's, whichever agent the bar was left on. */
    const source = (await ext('return api.test.source.label;').catch(() => '')) || 'Agent Tower';
    agentBefore = await agentNow();
    const picked = agentBefore === source || await pickAgent(source);
    check(!!picked, `the New bar has the chat's source, ${source}, picked`, { before: agentBefore, now: await agentNow(), agents: picked });
    if (!picked) return;

    // T1. The New bar's hourglass, then New in tab.
    tabsBefore = await chatTabs();
    const temp = h.sl.locator('.sl-new-temp');
    const pressed = () => temp.getAttribute('aria-pressed').catch(() => null);
    const usable = await until(() => temp.evaluate((b) => !b.disabled).catch(() => false), 15000);
    check(usable, "the New bar's hourglass can be turned on with Agent Tower picked");
    await temp.click();
    check(await until(async () => (await pressed()) === 'true', 5000), 'the hourglass stays pressed until a conversation is started', await pressed());
    const was = await h.frontId();
    await h.sl.locator('.sl-new-half[data-where="tab"]').click();
    id = (await until(async () => { const f = await h.frontId(); return f && f !== was && /^ses_/.test(f) ? f : null; }, 30000)) || '';
    check(!!id, 'New in tab opens the temporary conversation in an editor tab', id);
    if (!id) return;
    check(await until(async () => (await pressed()) === 'false', 5000), 'the hourglass button turns off once the conversation has started', await pressed());
    check(await until(() => isTemporary(id), 10000), 'Agent Tower registers it from the create action\'s answer');

    // T2. After a message.
    await ext('return api.test.send(arg[0], arg[1]);', [id, 'Say: a question for a moment']);
    const replied = await until(async () => { const s = await ext('return api.test.snapshot(arg);', id); return s && s.activity === 'stopped' && s.lastReplyAt ? s : null; }, 30000);
    check(!!replied, 'the temporary conversation answers like any other');
    const renamed = await ext('return api.test.source.runSessionAction("rename", [arg[0]], { title: arg[1] });', [id, TITLE]);
    check(renamed && renamed.results && renamed.results[0].outcome === 'done', 'it is renamed', renamed);
    const label = await until(async () => { const l = await labelOf(id); return l === `${HOURGLASS} ${TITLE}` ? l : null; }, 15000);
    check(!!label, `its tab is titled "${HOURGLASS} ${TITLE}"`, await labelOf(id));
    const bar = await until(async () => { const b = await tempBarOf(id); return b && !b.hidden ? b : null; }, 10000);
    check(!!bar && bar.text.startsWith('Temporary conversation') && /Deleted \d+ minutes? after you close it/.test(bar.text),
      'its page says at its top that it is a temporary conversation and when it is deleted once closed', bar || await tempBarOf(id));
    check(!!bar && !!bar.sign && bar.sign[0] === 14 && bar.sign[1] === 14 && !bar.text.includes(HOURGLASS),
      'the bar starts with a drawn hourglass, not the emoji a machine without an emoji font shows as a box', bar);
    const rows = replied ? (await ext('return api.test.source.listSessions({ folders: [arg] });', replied.cwd)).sessions || [] : [];
    check(rows.some((r) => r.sessionId === id && r.title === TITLE), 'the source lists it as before, under its title without the hourglass', rows.map((r) => [r.sessionId, r.title]));
    await sleep(2500);
    const shown = await h.rows();
    check(!shown.some((r) => r.id === id), "Agent Tower's session list leaves it out", shown.map((r) => [r.id, r.title, r.section]));
    const reply = await ext('return api.test.replyFile(arg);', id);
    check(!!reply && fs.existsSync(reply), 'the latest reply file is written beside its plan', reply);
    await h.away();
    await shot('16-temporary', { features: ['temporary conversation'],
      expect: `An editor tab titled "${HOURGLASS} ${TITLE}" is in front, its page showing at its top a bar with an hourglass, "Temporary conversation" and "Deleted 10 minutes after you close it", then the message "Say: a question for a moment" and the reply. In the side bar Agent Tower's session list has no row titled "${TITLE}" (with no other conversation that has a message, it says "No conversations yet"); the hourglass button at the right end of its New bar, after New in tab and New in sidebar, is not pressed.` });

    // T3. Its tab is closed.
    await h.close(id);
    const closedText = `Temporary conversation "${TITLE}" was closed`;
    const told = await until(() => toast(closedText).isVisible().catch(() => false), 30000);
    const buttons = told ? (await toast(closedText).locator('.monaco-button').allTextContents()).map((b) => b.trim()) : [];
    const text = told ? (await toast(closedText).textContent()).trim() : '';
    check(told && /deleted in 10 minutes/.test(text) && ['Keep', 'Delete Now', 'Open'].every((x) => buttons.includes(x)),
      'after its tab closes, a notification says it is deleted in 10 minutes and offers Keep, Delete Now and Open', { text, buttons });
    check(await opencodeHas(id), 'OpenCode still has it during those 10 minutes');
    /* Closed and waiting to be deleted, it is the folder's latest conversation: the lists of the folder's conversations
       leave it out all the same (a new conversation's Recent sessions, Open Conversation). */
    const recent = (await ext('return api.test.recentSessions("");').catch(() => null)) || null;
    check(Array.isArray(recent) && !recent.some((r) => r.id === id), "a new conversation's Recent sessions leave it out while it waits to be deleted",
      Array.isArray(recent) ? recent.map((r) => [r.id, r.title]) : recent);
    await shot('16b-temporary-closed', { features: ['temporary conversation'],
      expect: `At the bottom right a notification reads "Temporary conversation "${TITLE}" was closed. It will be deleted in 10 minutes.", after the time in square brackets, with Keep, Delete Now and Open buttons. The "${HOURGLASS} ${TITLE}" tab is gone. The session list in the side bar has no row for it; a line at its top reads ""${TITLE}" will be deleted in 10 minutes." with Keep, Delete Now and Open buttons.` });

    // T4. Delete Now.
    if (told) {
      await toast(closedText).locator('.monaco-button', { hasText: 'Delete Now' }).first().click();
      const gone = await until(async () => !(await opencodeHas(id)), 30000);
      check(gone, 'after Delete Now OpenCode no longer has the conversation');
      check(!!reply && !fs.existsSync(reply), "its latest reply file is deleted", reply);
      check(await until(async () => !(await isTemporary(id)), 10000), 'Agent Tower no longer has it registered as temporary');
      if (gone) id = '';
    }

    // T5. The hourglass button beside Open in an editor's title bar: a temporary conversation of the agent the New bar
    //     shows, in a new tab of the group Open starts a new conversation in, which is that of the chat tabs.
    const shownButton = await page.waitForSelector(TITLE_BUTTON, { timeout: 15000 }).catch(() => null);
    check(!!shownButton, "the editor title bar has the hourglass button beside Open");
    if (shownButton) {
      const chatGroup = ((await groups()).find((g) => g.chats.length) || {}).column || 0;
      const had = await chatTabs();
      await viaUi('agentTower.chat.openTemporaryConversation', () => page.locator(TITLE_BUTTON).first().click());
      fromButton = (await until(async () => (await chatTabs()).find((x) => !had.includes(x)) || null, 30000)) || '';
      check(!!fromButton, 'the button opens a new conversation in an editor tab', fromButton);
      if (fromButton) {
        check(await until(() => isTemporary(fromButton), 10000), "Agent Tower has it registered as temporary under the chat's source, the New bar's agent");
        const label5 = await until(async () => { const l = await labelOf(fromButton); return l && l.startsWith(`${HOURGLASS} `) ? l : null; }, 15000);
        check(!!label5, 'its tab title starts with the hourglass', await labelOf(fromButton));
        const at = (await groups()).find((g) => g.chats.includes(fromButton));
        check(!!at && (!chatGroup || at.column === chatGroup), 'its tab is in the group of the chat tabs, where Open starts a new conversation', { chatGroup, groups: await groups() });
        const left = await until(async () => { const r = await h.rows(); return r.some((x) => x.id === fromButton) ? null : r; }, 10000);
        check(!!left, "Agent Tower's session list leaves it out", (await h.rows()).map((r) => [r.id, r.title, r.section]));
        await h.close(fromButton);
        const deleted = await until(async () => !(await opencodeHas(fromButton)), 30000);
        check(deleted, 'closed before it had a message, it is deleted at once');
        if (deleted) fromButton = '';
      }
    }
  } finally {
    /* What a check that failed may have left: a dialog the page of another agent's conversation asks in (a folder's
       trust), which would take the clicks of the steps after this one, and the tabs this step opened. */
    for (let i = 0; i < 3 && await page.locator('.monaco-dialog-box').count().catch(() => 0); i++) {
      await page.keyboard.press('Escape');
      await until(async () => !(await page.locator('.monaco-dialog-box').count().catch(() => 0)) || null, 3000);
    }
    for (const left of [id, fromButton].filter(Boolean)) {
      await h.close(left);
      await ext('return api.test.source.runSessionAction("delete", [arg], {});', left).catch(() => {});
    }
    if (tabsBefore) for (const left of (await chatTabs()).filter((x) => !tabsBefore.includes(x))) await h.close(left);
    if (h.sl && agentBefore && (await agentNow()) !== agentBefore) await pickAgent(agentBefore).catch(() => null);
    await call('await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => {});
  }
}

module.exports = { run };
