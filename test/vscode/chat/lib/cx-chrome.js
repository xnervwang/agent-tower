// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Codex's own chrome around a conversation, for test/vscode/chat/run.js after its other steps, in Codex conversations
 * whose program is the stand-in app-server (test/fake-codex-app-server.js with the parts under test/fake-codex/): each
 * step points agentTower.chat.codex.channels at it for a channel of its own and puts the window's settings back when it
 * ends. Nothing here starts Codex itself, signs in or reaches OpenAI.
 *
 *   cx-chrome           a Codex conversation's tab: no "Latest response" heading on the page of a new chat until its
 *                       first message; the hover of Local in Work locally's menu, Codex's tooltip at the row's right,
 *                       clear of the row and level with it, whole and inside the page, and the row led by Codex's
 *                       laptop and ended by Codex's check, both of one size and level with the row's name;
 *                       the header's Chat actions, with no hover, Copy alone before the first message and Rename, Copy
 *                       and Archive with lines between them after it, Rename and Archive doing what the tab's commands
 *                       of those names do; a wake-up's badge on a line of its own over the message's time; and Review
 *                       hooks, which goes from the open page once the hooks are trusted with the Trust command
 *   cx-chrome-signin    the sidebar's home page while Codex has no credentials: Codex's sign-in page laid out as the
 *                       Claude Code panel's new look lays out its own, the API key step, and a failed sign-in's reason
 *                       over the question
 *   cx-chrome-settings  the Codex Settings tab with a ChatGPT sign-in: the sections with their names and the button that
 *                       folds them, a folded section's name its tooltip, which the section refers to and which goes
 *                       when the list is drawn again, the choices as small buttons with a list, Speed in General,
 *                       Codex instructions, Reload hooks only in Hooks, which opened at a configuration layer shows that layer's lists open
 *                       and the others folded, Usage & billing as Codex's page has it; in groups 390 and 250 pixels
 *                       wide the list of sections still unfolded, narrowing in the narrower one, and no section
 *                       scrolling sideways or with a button past its column, Review delivery's Inline and Detached
 *                       under its label; the banner for a model being retired, naming it and its replacement as Codex's
 *                       composer does; and the tab opened from the Settings menu of a conversation whose group is
 *                       locked, in that group and as wide as it
 */
const fs = require('fs');
const path = require('path');
const ICONS = require('./cx-icons');
const { sideLeftAsFound } = require('./editor-room');
const { keysOf, pressRaw } = require('./box-edit-keys');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const FAKE = path.join(ROOT, 'test', 'fake-codex-app-server.js');
/* The parts of the stand-in a channel loads, in the order they answer. */
const parts = (...names) => names.map((n) => path.join(ROOT, 'test', 'fake-codex', `${n}.js`)).join(path.delimiter);
const WAKEUP = '[Wake-up set in this conversation: sent by its timer, not by the user, and not an answer to anything waiting for one.]\n';
const TRUST_ASK = 'Trust the work plan hooks in Codex?';
/* The models every channel here lists, in the shapes Codex 0.177's model/list gives them, named as model/list names
   them ("GPT-5.6-Sol"): the engine keeps one list for a while whichever channel gave it, so the channels list the same
   ones. `retiring` gives the first the speeds and the retirement a ChatGPT sign-in lists for it. */
function modelsOf({ retiring = false, now = Math.floor(Date.now() / 1000) } = {}) {
  const efforts = (...names) => names.map((reasoningEffort) => ({ reasoningEffort, description: '' }));
  return [
    { id: 'gpt-test', model: 'gpt-test', displayName: 'GPT-5.6-Sol', description: '', hidden: false, isDefault: true, inputModalities: ['text', 'image'], defaultReasoningEffort: 'medium',
      supportedReasoningEfforts: efforts('low', 'medium', 'high'), defaultServiceTier: null,
      serviceTiers: retiring ? [{ id: 'fast', name: 'Fast', description: '1.5x speed, increased usage' }] : [],
      upgrade: retiring ? 'gpt-6.2-sol' : null,
      upgradeInfo: retiring ? { model: 'gpt-6.2-sol', upgradeCopy: null, modelLink: null, migrationMarkdown: null, retirementAt: now + 30 * 86400 } : null },
    { id: 'gpt-6.2-sol', model: 'gpt-6.2-sol', displayName: 'GPT-6.2-Sol', description: '', hidden: false, isDefault: false, inputModalities: ['text'], defaultReasoningEffort: 'medium',
      supportedReasoningEfforts: efforts('low', 'medium', 'high'), serviceTiers: [], defaultServiceTier: null, upgrade: null, upgradeInfo: null },
  ];
}
/* A channel's stand-in parts with the model list above answered last, after `names`. */
const withModels = (...names) => ({ FAKE_CODEX_EXTRA: parts(...names, 'chatgpt'), FAKE_CODEX_CHATGPT_STATE: JSON.stringify({ models: modelsOf() }) });

/* Gives the user settings `values` ({ key: value }), and returns a function that puts back the values the window had. */
async function setFor(call, values) {
  const keys = Object.keys(values);
  const before = await call(`const c = vscode.workspace.getConfiguration();
    const out = {}; for (const k of arg) { const i = c.inspect(k); out[k] = i && i.globalValue !== undefined ? { v: i.globalValue } : null; } return out;`, keys);
  const put = (k, v) => call('await vscode.workspace.getConfiguration().update(arg.k, arg.v, vscode.ConfigurationTarget.Global); return true;', { k, v });
  for (const k of keys) await put(k, values[k]);
  return async () => {
    for (const k of keys) { const was = before && before[k]; await put(k, was ? was.v : undefined).catch(() => {}); }
  };
}

/* A channel of its own named `name` whose program is the stand-in with `env`, its requests logged to `log`. */
const channelOf = (name, env, log) => [{ name, program: process.execPath, args: [FAKE], env: { ...env, FAKE_CODEX_LOG: log } }];
/* The methods the stand-in was asked, in order. */
function asked(log) {
  try { return fs.readFileSync(log, 'utf8').split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l).method; } catch (_) { return '?'; } }); } catch (_) { return []; }
}

/* The conversation of the chat tab in front, or ''. */
const frontChat = (call) => call('const t = vscode.window.tabGroups.activeTabGroup.activeTab; return t && t.input instanceof vscode.TabInputCustom ? t.input.uri.path.split("/")[1] : "";').catch(() => '');
/* Closes the chat tab of conversation `id`, and the tabs whose label is `label`. */
const closeTabs = (call, { id = '', label = '' } = {}) => call(`const tabs = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((t) =>
    (arg.id && t.input instanceof vscode.TabInputCustom && t.input.uri.path.split("/")[1] === arg.id) || (arg.label && t.label === arg.label));
  await vscode.window.tabGroups.close(tabs); return tabs.length;`, { id, label }).catch(() => 0);

/* The text of the visible VS Code dialog, or ''. */
const dialogText = (page) => page.evaluate(() => { const b = [...document.querySelectorAll('.monaco-dialog-box')].find((e) => e.offsetParent); return b ? b.innerText : ''; }).catch(() => '');
/* Clicks the button named `label` of the visible VS Code dialog. */
const dialogButton = (page, label) => page.locator('.monaco-dialog-box .dialog-buttons .monaco-button', { hasText: new RegExp(`^${label}$`) }).first().click({ timeout: 5000 }).then(() => true, () => false);
/* The notifications on screen, by their message. */
const notices = (page) => page.evaluate(() => [...document.querySelectorAll('.notification-list-item')].filter((n) => n.offsetParent)
  .map((n) => (n.querySelector('.notification-list-item-message') || n).textContent.trim())).catch(() => []);

/* ---------- readers that run in the pages ---------- */

/* What a Codex page shows of its foot's heading, its headings, its header's Chat actions and Review hooks. */
function readCodexPage() {
  const shownEl = (e) => !!e && !e.closest('[hidden]') && getComputedStyle(e).display !== 'none' && e.getClientRects().length > 0;
  const latest = document.querySelector('#bottom .cx-latest');
  const heads = [...document.querySelectorAll('h1, h2, h3, h4, h5, h6, [role=heading]')].filter(shownEl).map((h) => (h.textContent || '').trim()).filter(Boolean);
  const more = document.querySelector('#pageHead .cx-actions');
  const hooks = document.querySelector('.cx-hooks-btn');
  return {
    agent: document.body.dataset.agent,
    latest: latest ? { hidden: latest.hidden, display: getComputedStyle(latest).display, first: !!latest.parentNode && latest.parentNode.firstElementChild === latest, tab: latest.tabIndex } : null,
    heads,
    more: more ? { label: more.getAttribute('aria-label'), title: more.getAttribute('title') || '', popup: more.getAttribute('aria-haspopup') } : null,
    hooks: hooks && shownEl(hooks) ? { label: hooks.getAttribute('aria-label'), title: hooks.title, dot: !!hooks.querySelector('.cx-hooks-dot') } : null,
    /* A Codex conversation's title is the header's button that renames it; a sub-agent's is a heading (the hidden
       .cx-page-child beside the button is that heading's place, empty on the conversation's own page). */
    title: ((document.querySelector('#pageHead .title-text .title-inner') || document.querySelector('#pageHead .page-title') || {}).textContent || '').trim(),
    users: document.querySelectorAll('#log .msg.user').length, replies: document.querySelectorAll('#log .msg.reply').length,
    status: document.body.dataset.status || '',
  };
}

/* The rows of the open Codex menu: a row's name with " ›" when it opens a submenu, "---" for a line between rows, a
   title row's words in brackets. */
function readCodexMenu() {
  const box = document.querySelector('.cx-pop:not(.cx-sub)');
  if (!box) return null;
  return [...box.children].map((c) => {
    if (c.classList.contains('cx-pop-sep')) return c.getAttribute('role') === 'separator' ? '---' : '--?';
    if (c.classList.contains('cx-pop-item')) return `${(c.querySelector('.cx-pop-name') || c).textContent.trim()}${c.querySelector('.codicon-chevron-right') ? ' ›' : ''}`;
    return `[${c.textContent.trim()}]`;
  });
}

function readLocalHover() {
  const row = [...document.querySelectorAll('.cx-pop .cx-pop-item')].find((b) => (b.querySelector('.cx-pop-name') || {}).textContent === 'Local');
  /* The page has a tooltip box for its own controls and one for the log's and the titles it lends (codex-timeline.js):
     the one shown. */
  const tip = [...document.querySelectorAll('.cx-tip[role=tooltip]')].find((t) => !t.hidden) || document.querySelector('.cx-tip[role=tooltip]');
  const box = (e) => { const r = e.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height }; };
  const name = row && row.querySelector('.cx-pop-name');
  const nameMid = name ? name.getBoundingClientRect().top + name.getBoundingClientRect().height / 2 : null;
  const mark = (s) => (s ? { html: s.innerHTML, width: s.getBoundingClientRect().width, height: s.getBoundingClientRect().height, opacity: getComputedStyle(s).opacity,
    first: s === row.firstElementChild, last: s === row.lastElementChild,
    off: nameMid === null ? null : Math.abs(s.getBoundingClientRect().top + s.getBoundingClientRect().height / 2 - nameMid) } : null);
  return {
    page: innerWidth, px: 1 / window.devicePixelRatio,
    row: row ? { ...box(row), title: row.getAttribute('title'), describedBy: row.getAttribute('aria-describedby') || '', current: row.classList.contains('current'),
      mark: mark(row.querySelector('.cx-pop-mark')), tick: mark(row.querySelector('.cx-pop-tick')), codicon: !!row.querySelector('.codicon') } : null,
    tip: tip ? { ...box(tip), text: tip.textContent.trim(), codex: tip.classList.contains('cx-tip-codex'), side: tip.dataset.side || '', id: tip.id, radius: getComputedStyle(tip).borderTopLeftRadius,
      cut: tip.scrollWidth > tip.clientWidth + 1 } : null,
  };
}

/* The last user message with a wake-up's badge: its badge, its time and its words, from the top of the box down. */
function readWake() {
  const msg = [...document.querySelectorAll('#log .msg.user')].reverse().find((m) => m.querySelector('.wake-badge'));
  if (!msg) return null;
  const badge = msg.querySelector('.wake-badge');
  const meta = msg.querySelector('.meta');
  const bubble = badge.closest('.bubble') || msg;
  const box = (e) => { if (!e) return null; const r = e.getBoundingClientRect(); return { left: Math.round(r.left * 10) / 10, right: Math.round(r.right * 10) / 10, top: Math.round(r.top * 10) / 10, bottom: Math.round(r.bottom * 10) / 10 }; };
  return { badge: { ...box(badge), text: badge.textContent.trim(), first: badge.parentNode.firstElementChild === badge, fits: badge.scrollWidth <= badge.clientWidth + 1, display: getComputedStyle(badge).display },
    meta: box(meta), metaAfterBadge: !!meta && badge.nextElementSibling === meta, bubble: box(bubble), words: bubble.textContent.replace(/\s+/g, ' ').trim() };
}

/* ---------- cx-chrome ---------- */

/* t: { page, call, ext, check, shot, until, sleep, frameWith, root } */
async function run(t) {
  const { page, call, ext, check, shot, until, sleep, frameWith } = t;
  const dir = path.join(t.root, 'cx-chrome');
  fs.mkdirSync(dir, { recursive: true });
  const log = path.join(dir, 'codex.jsonl');
  /* The settings stand-in lists the work plan plugin's hook and one of the user's own; the user's is trusted already,
     so the plugin's is the one Review hooks counts. */
  const settingsFile = path.join(dir, 'settings.json');
  fs.writeFileSync(settingsFile, JSON.stringify({ config: { hooks: { state: { 'user:hooks.json:stop:0:0': { trusted_hash: 'sha256:def' } } } } }));
  /* The stand-in's Codex home, with this build's copy of the plugin in its cache as Codex keeps a plugin it installed
     (the settings stand-in lists the plugin as installed): the window offers to trust the plugin's hooks only while
     Codex holds its own build's copy (src/engines/codex/plugin.js hookStatus `ours`). The copy is staged by the
     extension under test and copied as Codex's plugin/install copies it (test/fake-codex/plugin.js). */
  const codexHome = path.join(dir, 'codex-home');
  const held = await call(`const e = vscode.extensions.getExtension("xnervwang.agent-tower"); const P = require("path"), fs = require("fs");
    const plugin = require(P.join(e.extensionPath, "src", "engines", "codex", "plugin.js"));
    const names = require(P.join(e.extensionPath, "src", "engines", "codex", "plugin-names.js"));
    const stage = P.join(arg.dir, "codex-stage");
    plugin.stageMarketplace(stage);
    fs.cpSync(P.join(stage, names.PLUGIN), P.join(names.cacheDir(arg.home), plugin.pluginVersion()), { recursive: true });
    return plugin.installState(arg.home).current;`, { dir, home: codexHome }).catch((e) => String(e));
  check(held === true, 'the stand-in\'s Codex home holds this build\'s copy of the work plan plugin, as Codex holds one it installed', held);
  const restore = await setFor(call, { 'agentTower.chat.codex.channels': channelOf('Codex', { ...withModels('settings', 'account'), FAKE_CODEX_SETTINGS_FILE: settingsFile, CODEX_HOME: codexHome }, log) });
  let id = '';
  /* The Codex page. Its first message starts Codex's thread, and the tab then shows the page of that thread, a frame of
     its own: a call on a frame that went finds the page again and is made once more. */
  let chat = null;
  const find = async () => { const f = await frameWith(page, 'body[data-agent="Codex"] #input', 15000); if (f) chat = f; return f; };
  const gone = (e) => /closed|detached|destroyed/i.test(String((e && e.message) || e));
  const on = async (fn) => { try { return await fn(chat); } catch (e) { if (!gone(e) || !(await find())) throw e; return fn(chat); } };
  const ev = (fn, arg) => on((c) => c.evaluate(fn, arg));
  /* Before a picture: no notification over the page, and the focus in the message box, so that no button shows its
     focus ring. */
  const settle = async () => {
    await call('await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => {});
    await ev(() => { const i = document.getElementById('input'); if (i) i.focus(); }).catch(() => {});
  };
  try {
    await call('await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => {});
    /* The chat pages already open, so that the step picks the new conversation's page and not another Codex page
       still on screen. */
    const pagesNow = () => ext('return api.test.chatPages();').then((x) => x || [], () => []);
    const had = new Set(await pagesNow());
    void call('return vscode.commands.executeCommand("agentTower.chat.newCodexConversation");').catch(() => {});
    /* The window may ask in a dialog to trust the work plan's hooks before the conversation starts; it is left
       unanswered with Cancel, so that Review hooks is there to trust them later. */
    let askedFirst = '';
    let made = '';
    chat = await until(async () => {
      const d = await dialogText(page);
      if (d && d.includes(TRUST_ASK)) { askedFirst = d; await dialogButton(page, 'Cancel'); return null; }
      made = made || (await pagesNow()).find((x) => !had.has(x)) || '';
      const f = made ? await frameWith(page, 'body[data-agent="Codex"] #input', 1000, made) : null;
      return f || null;
    }, 45000);
    if (!check(!!chat, 'a Codex conversation opens in a tab, on the stand-in app-server', { asked: asked(log).slice(-20), notices: await notices(page), had: [...had] })) return;
    id = made || await frontChat(call);
    if (askedFirst) console.log(`  note  the window asked to trust the hooks as the conversation started: ${askedFirst.replace(/\s+/g, ' ').slice(0, 160)}`);

    /* 946: the page of a new chat has no "Latest response" heading. */
    const fresh = await until(() => ev(readCodexPage).then((r) => (r.latest && r.more ? r : null)), 10000);
    check(!!fresh && fresh.latest.hidden === true && fresh.latest.display === 'none' && fresh.latest.first && !fresh.heads.includes('Latest response'),
      'the page of a new Codex chat has no "Latest response" heading before its first message, as Codex\'s page of a new chat has no heading', fresh);
    /* 934: Chat actions has no hover, and before the first message only Copy. */
    check(!!fresh && fresh.more.label === 'Chat actions' && fresh.more.title === '' && fresh.more.popup === 'menu', '"Chat actions" in the header has no hover text', fresh && fresh.more);
    await on((c) => c.hover('#pageHead .cx-actions').catch(() => {}));
    await sleep(900);
    const hovered = await ev(() => ({ tip: !!document.querySelector('.cx-tip[role=tooltip]'), title: (document.querySelector('#pageHead .cx-actions') || {}).title || '' }));
    check(!hovered.tip && hovered.title === '', 'resting the pointer on Chat actions shows no tooltip, as on Codex\'s page', hovered);
    /* The header's gear is named by its title alone: the page draws it, as the browser does not show a webview's title in
       every VS Code, and gives the title back once the pointer leaves. */
    await on((c) => c.hover('#pageHead .cx-settings').catch(() => {}));
    const gearTip = await until(() => ev(() => { const t = [...document.querySelectorAll('.cx-tip[role=tooltip]')].find((x) => !x.hidden && x.textContent.trim() === 'Settings'); return t ? { text: t.textContent.trim(), title: document.querySelector('#pageHead .cx-settings').getAttribute('title') } : null; }), 5000);
    await on((c) => c.hover('#pageHead .cx-actions').catch(() => {}));
    const gearBack = await ev(() => (document.querySelector('#pageHead .cx-settings') || {}).title || '');
    check(!!gearTip && gearTip.title === null && gearBack === 'Settings', 'resting the pointer on the header\'s gear shows "Settings" in the page\'s tooltip, and its title comes back as the pointer leaves', { gearTip, gearBack });
    await on((c) => c.click('#pageHead .cx-actions'));
    const before = await until(() => ev(readCodexMenu), 5000);
    check(!!before && before.join(', ') === 'Copy ›', 'before the first message, Chat actions has only Copy ›', before);
    await page.keyboard.press('Escape');
    await settle();
    await shot('cxc1-codex-new-chat', { features: ['cx-chrome-latest-response', 'cx-chrome-chat-actions'], part: '#workbench\\.parts\\.editor',
      expect: 'The page of a new Codex conversation in a tab: the shared header at the top with no title yet and, among its buttons at the right, a "…" (Chat actions) and a gear before Bookmarks, history and +; the Codex mark and name in the middle of the empty page, with a Recent sessions list under them; the message box at the bottom with "Ask Codex anything. @ to use plugins or mention files" (cut with an ellipsis where it does not fit), and in its row of buttons a shield with a small yellow dot. No "Latest response" words anywhere, and no menu or tooltip open.' });

    /* 475, before: Review hooks counts the plugin's hook. */
    const shield = await until(() => ev(readCodexPage).then((r) => (r.hooks ? r.hooks : null)), 20000);
    check(!!shield && shield.label === 'Review hooks' && shield.title === 'Review hooks · 1 needs approval' && shield.dot,
      'Review hooks is in the message box with its dot while the work plan\'s hook waits for trust', shield || { asked: asked(log).slice(-20) });

    /* The first message, run by the stand-in. */
    await on((c) => c.fill('#input', 'Hello from the chrome step.'));
    await on((c) => c.press('#input', 'Enter'));
    const after = await until(() => ev(readCodexPage).then((r) => (r.users >= 1 && r.replies >= 1 && r.status === 'idle' ? r : null)), 30000);
    if (!check(!!after, 'the first message gets the stand-in\'s turn', { page: await ev(readCodexPage), asked: asked(log).slice(-20), notices: await notices(page) })) return;
    await find();
    id = (await frontChat(call)) || id;
    /* 946, after. */
    check(after.latest && after.latest.hidden === false && after.latest.display !== 'none' && after.latest.first && after.latest.tab === 0,
      'once the chat has its first message, "Latest response" is the first thing in the page\'s foot, for a screen reader, focusable', after.latest);

    /* 952: Local in Work locally's menu. The host says where the folder is; the page is told it is the branch main of a
       repository, as the host says for one. */
    await ev(() => window.postMessage({ type: 'cxChromeWhere', git: true, branch: 'main' }, '*'));
    await sleep(300);
    const where = await ev(() => { const b = document.querySelector('.cx-where-btn'); return b && !b.closest('[hidden]') ? { label: b.getAttribute('aria-label'), words: b.textContent.trim() } : null; });
    if (check(!!where && where.words === 'Work locally', 'Work locally is over the message box of a chat that has begun', where)) {
      await settle();
      await on((c) => c.click('.cx-where-btn'));
      const menu = await until(() => ev(readCodexMenu), 5000);
      check(!!menu && menu.join(', ') === '[Continue in], Local', 'its menu is "Continue in" over Local', menu);
      await on((c) => c.hover('.cx-pop .cx-pop-item'));
      const hover = await until(() => ev(readLocalHover).then((h) => (h.tip ? h : null)), 5000);
      check(!!hover && hover.tip.text === 'Work on main' && hover.tip.codex && hover.row.title === null && hover.row.describedBy === hover.tip.id,
        'Local\'s hover is Codex\'s tooltip "Work on main", read out with the row, and the row has no native title', hover);
      check(!!hover && hover.tip.side === 'right' && hover.tip.left >= hover.row.right - 0.5 && hover.tip.right <= hover.page + 0.5 && !hover.tip.cut
        && Math.abs((hover.tip.top + hover.tip.bottom) / 2 - (hover.row.top + hover.row.bottom) / 2) <= 1.5,
      'the tooltip is at the row\'s right, clear of it and level with its middle, inside the page with its words whole', hover);
      const lead = hover && hover.row.mark, end = hover && hover.row.tick;
      const d = Math.max(1, (hover && hover.px) || 1);
      check(!!lead && ICONS.against(lead.html, 'laptop').same && lead.first && lead.width > 0 && Number(lead.opacity) > 0
        && !!end && ICONS.against(end.html, 'tick').same && end.last && Number(end.opacity) > 0 && !hover.row.codicon
        && Math.abs(lead.width - end.width) <= d && Math.abs(lead.height - end.height) <= d && lead.off <= d && end.off <= d,
      'Local starts with Codex\'s laptop and ends with Codex\'s check, both of one size, showing under the pointer and level with the row\'s name, and has no codicon', hover && hover.row);
      await shot('cxc2-codex-local-hover', { features: ['cx-chrome-local-hover'], part: '#workbench\\.parts\\.editor',
        expect: 'Over the message box a small menu with "Continue in" in grey over one row, "Local" with a computer icon and a check, highlighted under the pointer; right of that row, close to it and level with it, a dark tooltip with round ends reading "Work on main". Nothing else covers the menu.' });
      await page.keyboard.press('Escape');
      /* The focus goes back to Work locally, whose own hover may then show; Local's is gone with the menu. */
      const gone = await until(() => ev(() => { const t = document.querySelector('.cx-tip[role=tooltip]'); return !document.querySelector('.cx-pop') && (!t || t.textContent.trim() !== 'Work on main') ? true : null; }), 5000);
      check(gone === true, 'Escape closes the menu, and Local\'s tooltip goes with it', await ev(readLocalHover));
    }

    /* 934: Chat actions once the chat has begun. */
    await settle();
    await on((c) => c.click('#pageHead .cx-actions'));
    const actions = await until(() => ev(readCodexMenu), 5000);
    check(!!actions && actions.join(', ') === 'Rename, ---, Copy ›, ---, Archive', 'once the chat has begun, Chat actions is Rename, Copy › and Archive, with a line between each two', actions);
    await shot('cxc3-codex-chat-actions', { features: ['cx-chrome-chat-actions'], part: '#workbench\\.parts\\.editor',
      expect: 'The header with the conversation\'s title at its left and, under its "…" button at the right, a menu of three rows, "Rename", "Copy" with an arrow at its right and "Archive", a thin line between each two rows; the conversation below with "Hello from the chrome step.", the reply "Running it." and the rows of its command, its edit and its plan. No tooltip by the "…" button.' });
    await ev(() => { const b = [...document.querySelectorAll('.cx-pop .cx-pop-item')].find((x) => /Rename/.test(x.textContent)); if (b) b.click(); });
    const box = await page.waitForSelector('.quick-input-widget input', { state: 'visible', timeout: 10000 }).then(() => page.evaluate(() => (document.querySelector('.quick-input-widget') || {}).innerText || ''), () => '');
    if (check(/A new title for this Codex conversation/.test(box), 'Rename opens the box the tab\'s Rename Conversation opens, for a Codex conversation', box)) {
      await page.fill('.quick-input-widget input', 'Chrome step chat');
      await page.keyboard.press('Enter');
      const renamed = await until(() => ev(readCodexPage).then((r) => (r.title === 'Chrome step chat' ? r.title : null)), 10000);
      const named = asked(log).includes('thread/name/set');
      check(renamed === 'Chrome step chat' && named, 'the new title is the page\'s, and Codex is told it (thread/name/set)', { title: (await ev(readCodexPage)).title, named });
    } else await page.keyboard.press('Escape');

    /* 561: a wake-up's message, as the engine gives one. */
    const at = Date.now();
    for (const e of [{ type: 'userMessage', text: `${WAKEUP}Check the build again.`, at }, { type: 'turnStart', turnId: 'cxw1', at }, { type: 'text', delta: 'The build passes.', at },
      { type: 'turnEnd', turnId: 'cxw1', reason: 'endTurn', at }]) {
      await ext('return api.test.dispatchTo(arg.id, arg.e);', { id, e });
    }
    const wake = await until(() => ev(readWake), 10000);
    check(!!wake && wake.badge.text === 'Scheduled wake-up' && wake.badge.first && wake.metaAfterBadge && wake.badge.fits,
      'a wake-up\'s message on a Codex page starts with its badge, the time right after it, and the badge holds its words', wake);
    check(!!wake && !!wake.meta && wake.badge.bottom <= wake.meta.top + 0.5 && Math.abs(wake.meta.left - wake.badge.left) <= 2 && /Check the build again\./.test(wake.words),
      'the badge is on a line of its own, over the time, which starts the next line with the words after it', wake);
    await settle();
    await ev(() => { const l = document.getElementById('log'); l.scrollTop = l.scrollHeight; });
    await shot('cxc4-codex-wake-badge', { features: ['cx-chrome-wake-badge'], part: '#workbench\\.parts\\.editor',
      expect: 'The last message box of the conversation: at its top, on a line of its own, a small rounded "Scheduled wake-up" badge with its words inside its border; on the line under it the message\'s time, then "Check the build again." after the time. The badge does not cover the time. The reply "The build passes." under the message. Scrolled to the end, the first message "Hello from the chrome step." stays pinned at the top of the log, the rows of its turn passing under it.' });

    /* 475: Trust the Work Plan Hooks in Codex, answered Trust them, and Review hooks goes from the open page. */
    void call('return vscode.commands.executeCommand("agentTower.chat.trustCodexWorkPlanHooks");').catch(() => {});
    const trusted = await until(async () => {
      const d = await dialogText(page);
      if (d && d.includes(TRUST_ASK)) return (await dialogButton(page, 'Trust them')) ? 'dialog' : null;
      const item = page.locator('.notification-list-item').filter({ hasText: TRUST_ASK }).first();
      if (await item.isVisible().catch(() => false)) {
        const b = item.locator('.monaco-button', { hasText: /^Trust them$/ }).first();
        if (await b.isVisible().catch(() => false)) { await b.click().catch(() => {}); return 'notification'; }
      }
      return null;
    }, 20000);
    check(!!trusted, 'the Trust command asks to trust the work plan\'s hook, and Trust them answers it', { notices: await notices(page), asked: asked(log).slice(-20) });
    const noShield = await until(() => ev(readCodexPage).then((r) => (!r.hooks ? true : null)), 20000);
    check(noShield === true, 'once trusted, Review hooks goes from the page open since before, without the page opening again', { page: await ev(readCodexPage), asked: asked(log).slice(-20) });
    await settle();
    await shot('cxc5-codex-hooks-trusted', { features: ['cx-chrome-hooks-trusted'], part: '#workbench\\.parts\\.editor',
      expect: 'The same Codex conversation after its hooks were trusted: in the row of buttons under the message box\'s text there is no shield button and no yellow dot beside the / button. The conversation above is as before, the first message pinned at the top of the log over the rows that pass under it.' });

    /* 934: Archive, which archives a Codex conversation that is not running without asking. */
    await on((c) => c.click('#pageHead .cx-actions'));
    await until(() => ev(readCodexMenu), 5000);
    await ev(() => { const b = [...document.querySelectorAll('.cx-pop .cx-pop-item')].find((x) => /Archive/.test(x.textContent)); if (b) b.click(); });
    const archived = await until(async () => {
      const d = await dialogText(page);
      if (d) return { dialog: d };
      const n = ((await ext('return api.test.told();').catch(() => [])) || []).find((x) => /^Archived /.test(x));
      return n ? { notice: n } : null;
    }, 15000);
    check(!!archived && !!archived.notice && /stays open here/.test(archived.notice),
      'Archive archives the idle conversation without asking, as the tab\'s Archive Conversation does, and the tab stays open', archived || await notices(page));
    if (archived && archived.dialog) await dialogButton(page, 'Cancel');
  } finally {
    if (id) await closeTabs(call, { id });
    await restore();
  }
}

/* ---------- cx-chrome-signin ---------- */

/* What the sidebar's sign-in page shows. */
function readSignIn() {
  const box = document.getElementById('cxSignIn');
  if (!box || box.hidden) return null;
  const text = (e) => (e ? e.textContent.replace(/\s+/g, ' ').trim() : '');
  const logo = box.querySelector('.signin-logo');
  const ways = [...box.querySelectorAll('.signin-method')].map((m) => {
    const b = m.querySelector('.signin-way');
    const note = b && document.getElementById(b.getAttribute('aria-describedby') || '');
    const cs = getComputedStyle(m);
    return { name: text(b), note: text(note), main: m.classList.contains('main'), bg: cs.backgroundColor, button: b && b.tagName };
  });
  /* The primary colour of the sign-in page, read inside its box: on Codex's pages codex-signin.css sets the theme's
     button colour to the page's green. */
  const probe = document.createElement('div');
  probe.style.background = 'var(--vscode-button-background)';
  box.append(probe);
  const primary = getComputedStyle(probe).backgroundColor;
  probe.remove();
  const key = box.querySelector('.cx-signin-key');
  const err = box.querySelector('.signin-error');
  const q = box.querySelector('.signin-question');
  return {
    logo: logo ? { words: text(logo), role: logo.getAttribute('role'), name: logo.getAttribute('aria-label') } : null,
    question: text(q), ways, primary, more: /More options/.test(box.textContent),
    busy: text(box.querySelector('.signin-busy')),
    key: key ? { label: text(key.querySelector('.cx-signin-label')).replace(/\s*$/, ''), hint: (key.querySelector('.cx-signin-input') || {}).placeholder || '',
      next: [...key.querySelectorAll('.signin-button')].map((b) => ({ text: text(b), off: b.disabled, main: b.classList.contains('primary'), bg: getComputedStyle(b).backgroundColor })), cloud: text(key.querySelector('.cx-signin-keynote')) } : null,
    error: err ? { text: text(err), role: err.getAttribute('role'), overQuestion: !!q && !!(err.compareDocumentPosition(q) & Node.DOCUMENT_POSITION_FOLLOWING) } : null,
  };
}

/* The rows the Command Palette lists for `words`, then closed again. */
async function paletteRows(page, call, until, words) {
  await call('await vscode.commands.executeCommand("workbench.action.showCommands"); return true;').catch(() => {});
  const box = await page.waitForSelector('.quick-input-widget input', { state: 'visible', timeout: 15000 }).catch(() => null);
  if (!box) return null;
  await page.keyboard.type(words);
  const rows = await until(async () => {
    const r = await page.evaluate(() => [...document.querySelectorAll('.quick-input-widget .quick-input-list .monaco-list-row')].filter((x) => x.offsetParent)
      .map((x) => x.innerText.replace(/\s+/g, ' ').trim()));
    return r.length ? r : null;
  }, 10000);
  await page.keyboard.press('Escape');
  return rows || [];
}

/*
 * Log Out of Codex where Codex's page offers no Log out (`label`): run anyway it says `words` with no "Log out?", asks
 * Codex no account/logout and leaves its configuration (`file`) as it was; then the Command Palette leaves it out,
 * Log Out of Claude Code still listed beside where it was.
 */
async function logOutRefused(t, { log, file, words, label }) {
  const { page, call, check, until } = t;
  const config = file ? fs.readFileSync(file, 'utf8') : '';
  await call('await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => {});
  void call('return vscode.commands.executeCommand("agentTower.chat.logOutOfCodex");').catch(() => {});
  /* A notification starts with the time it was given at, in brackets. */
  const seen = new Set();
  const said = await until(async () => { const n = await notices(page); n.forEach((x) => seen.add(x)); return n.some((x) => x.endsWith(words)) ? true : null; }, 15000);
  check(!!said && !(await dialogText(page)) && !asked(log).includes('account/logout') && (!file || fs.readFileSync(file, 'utf8') === config),
    `${label}: Log Out of Codex run anyway says "${words}", asks no "Log out?" and Codex no account/logout, and Codex's configuration stays as it was`,
    { notices: [...seen], dialog: await dialogText(page), asked: asked(log).slice(-12) });
  await call('await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => {});
  let rows = null;
  const gone = await until(async () => { rows = await paletteRows(page, call, until, 'Log Out of'); return rows && rows.some((r) => /Log Out of Claude Code/.test(r)) && !rows.some((r) => /Log Out of Codex/.test(r)) ? true : null; }, 10000);
  check(!!gone, `${label}: the Command Palette then has Log Out of Claude Code and no Log Out of Codex`, rows);
}

/* t: { page, call, ext, check, shot, until, sleep, root } */
async function runSignIn(t) {
  const { page, call, ext, check, shot, until, sleep } = t;
  const frameWith = t.frameWith || require('./window').frameWith;
  const dir = path.join(t.root, 'cx-chrome-signin');
  fs.mkdirSync(dir, { recursive: true });
  const log = path.join(dir, 'codex.jsonl');
  /* Codex with no credentials, whose provider takes an OpenAI sign-in; the stand-in has no sign-in of its own, so a
     sign-in started here fails with its reason. */
  const state = { account: { account: null, requiresOpenaiAuth: true } };
  const restore = await setFor(call, { 'agentTower.chat.codex.channels': channelOf('Codex sign-in', { ...withModels('account', 'settings'), FAKE_CODEX_ACCOUNT_STATE: JSON.stringify(state) }, log),
    'agentTower.chat.engine': 'codex' });
  try {
    const where = await ext('return api.test.sidebar();').catch(() => null);
    if (!check(!!where && !!where.viewId, 'the chat pages have a sidebar view', where)) return;
    const part = where.viewId === 'agentTower.chat.sidebar' ? '#workbench\\.parts\\.sidebar' : '#workbench\\.parts\\.auxiliarybar';
    await call('await vscode.commands.executeCommand("notifications.clearAll"); return vscode.commands.executeCommand(arg + ".focus");', where.viewId).catch(() => {});
    const inView = () => until(async () => {
      const area = await page.locator(part).first().boundingBox().catch(() => null);
      if (!area) return null;
      for (const fr of page.frames()) {
        try {
          if (!(await fr.$('#cxSignIn:not([hidden])'))) continue;
          let top = fr;
          while (top.parentFrame() && top.parentFrame().parentFrame()) top = top.parentFrame();
          const el = top.parentFrame() ? await top.frameElement() : null;
          const b = el && (await el.isVisible()) ? await el.boundingBox() : null;
          if (b && b.x + b.width / 2 >= area.x && b.x + b.width / 2 <= area.x + area.width) return fr;
        } catch (_) { /* detached */ }
      }
      return null;
    }, 30000);
    const home = await inView();
    if (!check(!!home, 'with Codex signed out and new conversations Codex\'s, the sidebar shows Codex\'s sign-in page', { asked: asked(log).slice(-20), sidebar: await ext('return api.test.sidebar();').catch(() => null) })) return;
    const first = await until(() => home.evaluate(readSignIn).then((s) => (s && s.ways.length ? s : null)), 10000);
    check(!!first && !!first.logo && first.logo.words === 'Codex' && first.logo.role === 'heading' && first.logo.name === 'Sign in to Codex' && first.question === 'How do you want to sign in?',
      'the page has the Codex wordmark, read as "Sign in to Codex", over the question "How do you want to sign in?"', first);
    check(!!first && first.ways.map((w) => w.name).join(', ') === 'Sign in with ChatGPT, Use API Key, Use device code' && first.ways.every((w) => w.note && w.button === 'BUTTON') && !first.more,
      'all three ways in are listed, each a button with the line under it that says what it does, none kept under More options', first && first.ways);
    check(!!first && first.ways[0].main && first.ways[0].bg === first.primary && first.ways.slice(1).every((w) => !w.main && w.bg !== first.primary),
      'Sign in with ChatGPT is a card in the primary colour, the other two plain cards under it', first && { ways: first.ways, primary: first.primary });
    await shot('cxs1-codex-signin', { features: ['cx-chrome-signin'], part,
      expect: 'The chat sidebar\'s whole view is Codex\'s sign-in page: "Codex" as a wordmark at the top, the bold question "How do you want to sign in?", a card in the Codex page\'s green with "Sign in with ChatGPT" and "Use your ChatGPT plan and its rate limits" under it, and below that a framed list of two cards, "Use API Key" (Pay for API usage with an OpenAI API key) and "Use device code" (Sign in with ChatGPT by entering a code in the browser, ...). No "More options", no message box.' });
    /* While it shows, the view's title bar keeps Session History and New Session, as on the view's other pages: they
       are the way off the sign-in page. */
    const titleButton = (label) => page.locator(`${part} .title-actions .action-label[aria-label="${label}"]`).count().catch(() => -1);
    const kept = await until(async () => ((await titleButton('Session History')) === 1 && (await titleButton('New Session')) === 1 ? true : null), 10000);
    check(!!kept, 'while the sidebar shows Codex\'s sign-in page its title bar keeps Session History and New Session',
      { history: await titleButton('Session History'), newSession: await titleButton('New Session') });
    /* In an editor tab, a new Codex conversation shows this sign-in page too, like Codex's own page. */
    const signInTab = () => until(async () => {
      const area = await page.locator('#workbench\\.parts\\.editor').first().boundingBox().catch(() => null);
      if (!area) return null;
      for (const fr of page.frames()) {
        try {
          if (!(await fr.$('body[data-agent="Codex"] #cxSignIn:not([hidden])'))) continue;
          let top = fr;
          while (top.parentFrame() && top.parentFrame().parentFrame()) top = top.parentFrame();
          const fe = top.parentFrame() ? await top.frameElement() : null;
          const b = fe && (await fe.isVisible()) ? await fe.boundingBox() : null;
          if (b && b.x + b.width / 2 >= area.x && b.x + b.width / 2 <= area.x + area.width) return fr;
        } catch (_) { /* detached */ }
      }
      return null;
    }, 30000);
    const pagesBefore = new Set((await ext('return api.test.chatPages();').catch(() => null)) || []);
    void call('return vscode.commands.executeCommand("agentTower.chat.newCodexConversation");').catch(() => {});
    const inTab = await until(async () => { const d = await dialogText(page); if (d && d.includes(TRUST_ASK)) { await dialogButton(page, 'Cancel'); return null; } return signInTab(); }, 45000);
    const tabSign = inTab ? await until(() => inTab.evaluate(readSignIn).then((s) => (s && s.ways.length ? s : null)), 10000) : null;
    const boxShown = inTab ? await inTab.evaluate(() => { const i = document.getElementById('input'); return !!i && i.getClientRects().length > 0 && getComputedStyle(i).visibility !== 'hidden'; }).catch(() => null) : null;
    check(!!tabSign && tabSign.question === 'How do you want to sign in?' && tabSign.ways.map((w) => w.name).join(', ') === 'Sign in with ChatGPT, Use API Key, Use device code' && boxShown === false,
      'with Codex signed out, a new Codex conversation in an editor tab shows Codex\'s sign-in page with its three ways in, and no message box to type in', { tabSign, boxShown, asked: asked(log).slice(-12) });
    check(!!first && !!tabSign && tabSign.ways[0].main && tabSign.ways[0].bg === tabSign.primary && first.ways[0].bg === tabSign.ways[0].bg,
      'Sign in with ChatGPT is filled with the same colour in the sidebar as in an editor tab', { sidebar: first && first.ways[0].bg, tab: tabSign && tabSign.ways[0].bg, tabPrimary: tabSign && tabSign.primary });
    if (inTab) {
      await shot('cxs1b-codex-signin-tab', { features: ['cx-chrome-signin'], part: '#workbench\\.parts\\.editor',
        expect: 'An editor tab of a new Codex conversation whose whole page is Codex\'s sign-in page: the "Codex" wordmark, the bold question "How do you want to sign in?", the "Sign in with ChatGPT" card in the same green as in the sidebar and under it "Use API Key" and "Use device code". No message box, no conversation and no "Recent sessions" list.' });
    }
    /* Closes the tab that command opened, whatever it showed. */
    const opened = await until(async () => (((await ext('return api.test.chatPages();').catch(() => null)) || []).some((x) => !pagesBefore.has(x)) ? true : null), 5000);
    if (opened) await call('return vscode.commands.executeCommand("workbench.action.closeActiveEditor");').catch(() => {});
    await until(async () => (!((await ext('return api.test.chatPages();').catch(() => null)) || []).some((x) => !pagesBefore.has(x)) ? true : null), 10000);

    /* The API key step, and a key the stand-in does not take. */
    await home.evaluate(() => { const b = [...document.querySelectorAll('#cxSignIn .signin-way')].find((x) => x.textContent.trim() === 'Use API Key'); if (b) b.click(); });
    const keyStep = await until(() => home.evaluate(readSignIn).then((s) => (s && s.key ? s : null)), 5000);
    check(!!keyStep && keyStep.key.label === 'Enter your OpenAI API key' && keyStep.key.hint === 'sk-...' && /Cloud chats disabled with API key/.test(keyStep.key.cloud) && /Get API Key/.test(keyStep.key.cloud)
      && keyStep.key.next.map((b) => `${b.text}${b.off ? ' (off)' : ''}`).join(', ') === 'Continue (off), Back',
    'Use API Key is a step of the same page: the key\'s box, Cloud chats disabled with API key and Get API Key, Continue dimmed until a key is typed, and Back', keyStep && keyStep.key);
    await home.fill('#cxSignIn .cx-signin-input', 'sk-window-step');
    await home.evaluate(() => { const b = [...document.querySelectorAll('#cxSignIn .signin-button')].find((x) => x.textContent.trim() === 'Continue'); if (b) b.click(); });
    const refused = await until(() => home.evaluate(readSignIn).then((s) => (s && s.error ? s : null)), 15000);
    check(!!refused && /^Sign-in failed: /.test(refused.error.text) && refused.error.role === 'alert' && !!refused.key
      && refused.key.next.map((b) => `${b.text}${b.off ? ' (off)' : ''}`).join(', ') === 'Continue, Back' && !(await notices(page)).some((n) => /Sign-in failed/.test(n)),
    'a key Codex does not take leaves the step open with the reason in the page, Continue and Back ready, and no notification for it', { refused, notices: await notices(page) });
    const go = refused && refused.key && refused.key.next.find((b) => b.text === 'Continue');
    check(!!go && go.main && !!first && go.bg === first.ways[0].bg,
      'with a key typed in, the API key step\'s Continue is filled with the colour of the first step\'s Sign in with ChatGPT card', { continue: go, card: first && first.ways[0].bg });
    await shot('cxs2-codex-signin-key', { features: ['cx-chrome-signin'], part,
      expect: 'The sign-in page\'s API key step under the "Codex" wordmark: "Enter your OpenAI API key" over a box holding "sk-window-step", the line "Cloud chats disabled with API key" with a "Get API Key" link, a line with a red error mark beginning "Sign-in failed:", then a Continue in the same green as the first step\'s Sign in with ChatGPT card, and a Back button, each button as wide as its label. No error notification at the bottom right of the window.' });
    await home.evaluate(() => { const b = [...document.querySelectorAll('#cxSignIn .signin-button')].find((x) => x.textContent.trim() === 'Back'); if (b) b.click(); });
    const back = await until(() => home.evaluate(readSignIn).then((s) => (s && !s.key && s.ways.length === 3 ? s : null)), 5000);
    check(!!back, 'Back goes to the three ways in again', back);

    /* Sign in with ChatGPT, which the stand-in cannot start: the reason goes over the question. */
    await home.evaluate(() => { const b = [...document.querySelectorAll('#cxSignIn .signin-way')].find((x) => x.textContent.trim() === 'Sign in with ChatGPT'); if (b) b.click(); });
    const failed = await until(() => home.evaluate(readSignIn).then((s) => (s && s.error && s.ways.length ? s : null)), 15000);
    check(!!failed && /^Sign-in failed: /.test(failed.error.text) && failed.error.overQuestion && failed.question === 'How do you want to sign in?',
      'a sign-in that could not start says why over the question, the three ways still under it', { failed, notices: await notices(page) });
    await shot('cxs3-codex-signin-failed', { features: ['cx-chrome-signin'], part,
      expect: 'The sign-in page\'s first step again under the "Codex" wordmark, with a line marked by a red error icon reading "Sign-in failed: ..." above the question "How do you want to sign in?", and the three cards under the question as before. No "Signing in…" and no notification for the failure.' });

    /* Log Out of Codex while Codex is signed out, then on a channel whose model provider takes no OpenAI sign-in:
       Codex's page offers no Log out for either. */
    await logOutRefused(t, { log, words: 'Codex is not signed in.', label: 'signed out' });
    const ownLog = path.join(dir, 'codex-own-provider.jsonl');
    const ownFile = path.join(dir, 'own-provider-settings.json');
    fs.writeFileSync(ownFile, JSON.stringify({ config: { model_provider: 'ollama', model_providers: { ollama: { name: 'Ollama' } } } }));
    await call('await vscode.workspace.getConfiguration().update("agentTower.chat.codex.channels", arg, vscode.ConfigurationTarget.Global); return true;',
      channelOf('Codex own provider', { ...withModels('account', 'settings'), FAKE_CODEX_ACCOUNT_STATE: JSON.stringify({ account: { account: null, requiresOpenaiAuth: false } }),
        FAKE_CODEX_SETTINGS_FILE: ownFile }, ownLog));
    await logOutRefused(t, { log: ownLog, file: ownFile, words: 'Codex uses Ollama, which takes no OpenAI sign-in, so there is nothing to log out of.', label: 'a model provider that takes no OpenAI sign-in' });

    /* Signed in with an API key, the sidebar shows a new conversation's page; Log Out of Codex, said yes to, has it show
       Codex's sign-in page, as Codex's page goes to its sign-in page after Log out. */
    const keyLog = path.join(dir, 'codex-api-key.jsonl');
    /* The file the stand-in Sign In runs in its terminal writes as it signs in (test/fake-codex/authrow.js). */
    const signedInFile = path.join(dir, 'codex-signed-in');
    fs.rmSync(signedInFile, { force: true });
    await call('await vscode.workspace.getConfiguration().update("agentTower.chat.codex.channels", arg, vscode.ConfigurationTarget.Global); return true;',
      channelOf('Codex API key', { FAKE_CODEX_EXTRA: parts('authrow', 'chatgpt'), FAKE_CODEX_CHATGPT_STATE: JSON.stringify({ models: modelsOf(), account: { account: { type: 'apiKey' }, requiresOpenaiAuth: true } }),
        FAKE_CODEX_AUTHROW_SIGNIN: signedInFile }, keyLog));
    await call('const c = vscode.workspace.getConfiguration(); await c.update("agentTower.chat.engine", "claude", vscode.ConfigurationTarget.Global); await c.update("agentTower.chat.engine", "codex", vscode.ConfigurationTarget.Global); return vscode.commands.executeCommand(arg + ".focus");', where.viewId).catch(() => {});
    const codexPageIn = () => until(async () => { const f = await frameWith(page, 'body[data-agent="Codex"] #input', 1000); return f || null; }, 30000);
    const signedIn = await codexPageIn();
    check(!!signedIn && !(await frameWith(page, '#cxSignIn:not([hidden])', 1000)), 'signed in with an API key, the sidebar shows a new Codex conversation\'s page, not the sign-in page',
      { asked: asked(keyLog).slice(-20), sidebar: await ext('return api.test.sidebar();').catch(() => null) });
    /* A Codex conversation in an editor tab with a message in it, before Log out. */
    const editorArea = () => page.locator('#workbench\\.parts\\.editor').first().boundingBox().catch(() => null);
    const tabFrame = () => until(async () => {
      const area = await editorArea();
      if (!area) return null;
      for (const fr of page.frames()) {
        try {
          if (!(await fr.$('body[data-agent="Codex"] #input'))) continue;
          let top = fr;
          while (top.parentFrame() && top.parentFrame().parentFrame()) top = top.parentFrame();
          const fe = top.parentFrame() ? await top.frameElement() : null;
          const b = fe && (await fe.isVisible()) ? await fe.boundingBox() : null;
          if (b && b.x + b.width / 2 >= area.x && b.x + b.width / 2 <= area.x + area.width && b.y + b.height / 2 >= area.y && b.y + b.height / 2 <= area.y + area.height) return fr;
        } catch (_) { /* detached */ }
      }
      return null;
    }, 30000);
    void call('return vscode.commands.executeCommand("agentTower.chat.newCodexConversation");').catch(() => {});
    const trusted = await until(async () => { const d = await dialogText(page); if (d && d.includes(TRUST_ASK)) { await dialogButton(page, 'Cancel'); return null; } return tabFrame(); }, 45000);
    let tab = trusted;
    let tabId = '';
    if (check(!!tab, 'signed in, a Codex conversation opens in an editor tab', { asked: asked(keyLog).slice(-20) })) {
      tabId = await frontChat(call);
      await tab.fill('#input', 'hello');
      await tab.press('#input', 'Enter');
      const said = await until(() => (asked(keyLog).filter((m) => m === 'turn/start').length >= 1 ? true : null), 15000);
      check(!!said, 'its first message starts a turn', { asked: asked(keyLog).slice(-20) });
      await sleep(1500);
    }
    await call('await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => {});
    void call('return vscode.commands.executeCommand("agentTower.chat.logOutOfCodex");').catch(() => {});
    const askedOut = await until(async () => ((await dialogText(page)).includes('Log out?') ? true : null), 15000);
    const yes = !!askedOut && (await dialogButton(page, 'Log out'));
    check(yes, 'Log Out of Codex asks "Log out?" for an API key sign-in, and Log out is said', { dialog: await dialogText(page), notices: await notices(page) });
    const out = yes ? await inView() : null;
    check(!!out && asked(keyLog).includes('account/logout'), 'once Codex logs out, the sidebar shows Codex\'s sign-in page in place of the new conversation\'s page',
      { asked: asked(keyLog).slice(-20), sidebar: await ext('return api.test.sidebar();').catch(() => null) });
    if (out) {
      await shot('cxs4-codex-logged-out', { features: ['cx-chrome-signin'], part,
        expect: 'After Log Out of Codex, the chat sidebar\'s whole view is Codex\'s sign-in page again: the "Codex" wordmark, "How do you want to sign in?" and the three ways in. No message box and no conversation.' });
    }

    /* Logged out, the next message of the conversation in the tab gets Codex's 401: its error row says Codex is not
       signed in and offers Sign in, which opens Codex's sign-in. */
    if (tab && tabId) {
      await call('await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => {});
      tab = (await tabFrame()) || tab;
      await tab.fill('#input', 'after log out');
      await tab.press('#input', 'Enter');
      const row = await until(() => tab.evaluate(() => {
        const n = document.querySelector('.cx-auth-note:not([hidden])');
        if (!n) return null;
        const w = n.querySelector('.cx-auth-words');
        const b = n.querySelector('button.cx-auth-signin');
        const err = n.closest('.notice');
        return { words: w ? w.textContent.trim() : '', button: b ? b.textContent.trim() : '', error: err ? err.textContent.replace(/\s+/g, ' ').trim().slice(0, 200) : '' };
      }).catch(() => null), 20000);
      check(!!row && row.words === 'Codex is not signed in.' && row.button === 'Sign in' && /401/.test(row.error),
        'logged out, the next message in a Codex conversation with messages ends in an error row that says "Codex is not signed in." with Sign in under the 401', { row, asked: asked(keyLog).slice(-20) });
      if (row) {
        await shot('cxs5-codex-auth-row', { features: ['cx-chrome-signin'], part: '#workbench\\.parts\\.editor',
          expect: 'A Codex conversation in an editor tab: your message "hello" and its reply, then your message "after log out" and under it a red error row with "unexpected status 401 Unauthorized ...", and under the error the line "Codex is not signed in." and a framed "Sign in" button.' });
        const before = await call('return vscode.window.terminals.map((x) => x.name);').catch(() => []);
        await tab.evaluate(() => { const b = document.querySelector('.cx-auth-note:not([hidden]) button.cx-auth-signin'); if (b) b.click(); });
        const opened = await until(() => call('return vscode.window.terminals.map((x) => x.name);').then((names) => names.find((x) => /^Codex: Sign In\b/.test(x) && !(before || []).includes(x)) || null).catch(() => null), 15000);
        check(!!opened, 'Sign in opens Codex\'s sign-in, as Codex\'s Account & usage does: a terminal "Codex: Sign In (...)"', { opened, before, now: await call('return vscode.window.terminals.map((x) => x.name);').catch(() => []) });
        /* Signed in in that terminal, which Codex's app-server takes in without saying so: once the terminal closes, the
           window reads Codex's account again, and the error's line and Sign in go, with no message sent after it. */
        const signed = opened ? await until(() => (fs.existsSync(signedInFile) ? true : null), 15000) : null;
        await call('for (const x of vscode.window.terminals) if (/^Codex: Sign In\\b/.test(x.name)) x.dispose(); return true;').catch(() => {});
        const gone = signed ? await until(() => tab.evaluate(() => {
          const n = document.querySelector('.cx-auth-note');
          const err = [...document.querySelectorAll('#log .notice')].some((x) => /401/.test(x.textContent));
          return (!n || n.hidden) && err ? true : null;
        }).catch(() => null), 15000) : null;
        check(!!signed && !!gone, 'signed in in that terminal, once it closes the error row keeps its 401 and loses "Codex is not signed in." and Sign in, before any next message',
          { signed, gone, asked: asked(keyLog).slice(-12) });
      }
      /* The tab shows the conversation of the thread its first message started, by an id other than the one the tab
         opened with: both are closed, so that the steps after this one find no page of it. */
      const shownId = await tab.evaluate(() => document.body.dataset.conversation || '').catch(() => '');
      if (shownId && shownId !== tabId) await closeTabs(call, { id: shownId });
      await closeTabs(call, { id: tabId });
      const mine = [tabId, shownId].filter(Boolean);
      const left = await until(async () => { const open = ((await ext('return api.test.chatPages();').catch(() => null)) || []).filter((x) => mine.includes(x)); return open.length ? null : []; }, 5000)
        || ((await ext('return api.test.chatPages();').catch(() => null)) || []).filter((x) => mine.includes(x));
      check(!left.length, 'the step closes its conversation\'s tab and leaves no page of it for the next step',
        { tabId, shownId, left });
    }
  } finally {
    await restore();
  }
}

/* ---------- cx-chrome-settings ---------- */

/* What the Codex Settings tab shows: its sections down the left, the one picked and its parts. */
function readSettings() {
  const text = (e) => (e ? e.textContent.replace(/\s+/g, ' ').trim() : '');
  const nav = document.querySelector('nav, .nav');
  const fold = document.querySelector('.nav-fold');
  const items = [...document.querySelectorAll('.nav-item')];
  const head = document.querySelector('header.head');
  const navBox = nav ? nav.getBoundingClientRect() : null;
  return {
    fold: fold ? { label: fold.getAttribute('aria-label'), expanded: fold.getAttribute('aria-expanded') } : null,
    sections: items.map((b) => ({ label: b.getAttribute('aria-label'), name: text(b.querySelector('.nav-name')), title: b.getAttribute('title') || '', on: b.getAttribute('aria-current') === 'page' })),
    navWidth: navBox ? Math.round(navBox.width) : 0,
    title: text(head && head.querySelector('h1')), subtitle: text(head && head.querySelector('.subtitle')),
    refresh: head ? [...head.querySelectorAll('.icon-btn')].map((b) => b.getAttribute('aria-label')) : [],
    rows: [...document.querySelectorAll('main .row .row-title, .main .row .row-title')].map(text),
    picks: [...document.querySelectorAll('button.pick')].map((b) => ({ label: b.getAttribute('aria-label'), now: text(b.querySelector('.pick-now')), popup: b.getAttribute('aria-haspopup') })),
    selects: document.querySelectorAll('main select, .main select').length,
    loading: /Loading…/.test(text(document.querySelector('main, .main'))), error: text(document.querySelector('.error')),
  };
}
/* Usage & billing's parts, with where each part of a limit's row is. */
function readUsage() {
  const text = (e) => (e ? e.textContent.replace(/\s+/g, ' ').trim() : '');
  const box = (e) => { if (!e) return null; const r = e.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom }; };
  const groups = [...document.querySelectorAll('.group-head h2')].map(text);
  const cards = [...document.querySelectorAll('.limit-card')].map((c) => [...c.querySelectorAll('.limit')].map((l) => ({
    title: text(l.querySelector('.limit-title')), when: text(l.querySelector('.limit-when')), left: text(l.querySelector('.limit-left')),
    at: { title: box(l.querySelector('.limit-title')), when: box(l.querySelector('.limit-when')), left: box(l.querySelector('.limit-left')), bar: box(l.querySelector('.bar')) } })));
  return { groups, descs: [...document.querySelectorAll('.group-desc')].map(text), cards, available: text(document.querySelector('.reset-count')),
    resets: [...document.querySelectorAll('.row .row-title')].map(text) };
}
/* In the Codex Settings tab: whether the page scrolls sideways; what of the section shown sticks out past its column or
   the page (its buttons, choices, switches, fields and the conversation it is for); the list's width and whether it is
   unfolded; and in Review delivery's row, where the choice and its buttons are and how wide the row's words are. */
function readNarrow() {
  const se = document.scrollingElement || document.documentElement;
  const room = document.documentElement.clientWidth;
  const main = document.getElementById('main');
  const nav = document.getElementById('nav');
  if (!main || !nav) return null;
  const m = main.getBoundingClientRect();
  const out = [];
  for (const e of main.querySelectorAll('button, .seg, .pick, select, input, .switch, .for')) {
    const r = e.getBoundingClientRect();
    if (!r.width) continue;
    if (r.left < m.left - 1 || r.right > m.right + 1 || r.right > room + 0.5) out.push(`${String(e.className || e.tagName).slice(0, 24)} "${(e.textContent || '').trim().slice(0, 20)}" ${Math.round(r.left)}-${Math.round(r.right)}`);
  }
  const box = (e) => { const r = e.getBoundingClientRect(); return { left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top), bottom: Math.round(r.bottom) }; };
  const row = [...main.querySelectorAll('.row')].find((r) => { const t = r.querySelector('.row-title'); return t && t.textContent === 'Review delivery'; });
  const seg = row && row.querySelector('.seg');
  const fold = document.querySelector('.nav-fold');
  return { page: innerWidth, scroll: se.scrollWidth > se.clientWidth + 1, column: { left: Math.round(m.left), right: Math.round(m.right) }, nav: Math.round(nav.getBoundingClientRect().width),
    unfolded: !!fold && fold.getAttribute('aria-expanded') === 'true', names: document.querySelectorAll('.nav-item .nav-name').length,
    title: (main.querySelector('header.head h1') || {}).textContent || '', loading: /Loading…/.test(main.textContent),
    out, review: row && seg ? { row: box(row), words: box(row.querySelector('.row-text')), seg: box(seg), items: [...seg.querySelectorAll('.seg-item')].map(box) } : null };
}

/* Checks the Codex Settings tab `tab` in a group 390 pixels wide and then in one 250 pixels wide, with an empty
   group beside it. The tab has its list of sections unfolded when it opens, as Codex's page keeps its list unfolded
   at any width, and makes room for the section by laying out its rows and head again; the list narrows where the
   page is too narrow for it and 160px of section. `visit(label)` shows a section and waits for it. */
async function narrowSettings(t, tab, visit) {
  const { page, call, check, until, sleep } = t;
  const EDITOR = '#workbench\\.parts\\.editor';
  const layout = (left) => call('await vscode.commands.executeCommand("vscode.setEditorLayout", { orientation: 0, groups: [{ size: arg }, { size: 1 - arg }] }); return true;', left);
  /* Sizes the tab's group to the share of the editor area that leaves its page `want` pixels wide. */
  const widthTo = async (want) => {
    const area = await page.evaluate((s) => { const e = document.querySelector(s); return e ? e.getBoundingClientRect().width : 0; }, EDITOR);
    let share = area > 0 ? Math.min(0.85, Math.max(0.1, want / area)) : 0.3;
    let w = 0;
    for (let i = 0; i < 4; i++) {
      await layout(share);
      w = await until(async () => { const x = await tab.evaluate(() => innerWidth); return Math.abs(x - share * area) < share * area * 0.2 ? x : null; }, 5000, 200) || await tab.evaluate(() => innerWidth);
      if (Math.abs(w - want) <= 2) break;
      share = Math.min(0.85, Math.max(0.1, share * want / w));
    }
    await sleep(400);
    return w;
  };
  const shown = async (label) => { await visit(label); await sleep(200); return tab.evaluate(readNarrow); };
  const clear = (n) => !!n && !n.scroll && !n.out.length;
  const inRow = (r) => !!r && r.seg.left >= r.row.left - 1 && r.seg.right <= r.row.right + 1 && r.items.every((i) => i.left >= r.row.left - 1 && i.right <= r.row.right + 1);
  try {
    const at390 = await widthTo(390);
    if (!check(Math.abs(at390 - 390) <= 2, 'the Codex Settings tab in a group 390 pixels wide', { page: at390 })) return;
    const general = await shown('General');
    check(!!general && general.unfolded && general.names > 0 && general.nav >= 140,
      'at 390 pixels the list of sections is unfolded, its names beside its icons, as Codex\'s list is at any width', general && { unfolded: general.unfolded, names: general.names, nav: general.nav });
    check(clear(general) && inRow(general.review) && general.review.seg.top >= general.review.words.bottom - 1 && general.review.words.right - general.review.words.left >= 150,
      'at 390 pixels General does not scroll sideways, and Review delivery\'s Inline and Detached sit in its row below its label, which spans the row', general);
    const sections = {};
    for (const label of ['Configuration', 'Personalization', 'Usage & billing', 'MCP servers', 'Hooks', 'Plugins']) sections[label] = await shown(label);
    check(Object.values(sections).every(clear), 'at 390 pixels no section scrolls sideways or has a button past its column', sections);
    const at250 = await widthTo(250);
    if (!check(Math.abs(at250 - 250) <= 2, 'the Codex Settings tab in a group 250 pixels wide', { page: at250 })) return;
    const plugins = await shown('Plugins');
    check(clear(plugins) && plugins.unfolded && plugins.nav < general.nav && plugins.column.right - plugins.column.left >= 150,
      'at 250 pixels Plugins does not scroll sideways, Browse directory and Add in its column; the list stays unfolded but narrower than at 390, and the section\'s column is at least 150px wide', plugins);
    const narrow = await shown('General');
    check(clear(narrow) && inRow(narrow.review), 'at 250 pixels General does not scroll sideways and Review delivery\'s choice is in its row', narrow);
    const rest = {};
    for (const label of ['Configuration', 'Personalization', 'Usage & billing', 'MCP servers', 'Hooks']) rest[label] = await shown(label);
    check(Object.values(rest).every(clear), 'at 250 pixels no section scrolls sideways or has a button past its column', rest);
  } finally {
    await call('await vscode.commands.executeCommand("vscode.setEditorLayout", { orientation: 0, groups: [{}] }); return true;').catch(() => {});
    await sleep(400);
  }
}

/* The retiring model's banner on a Codex page. */
function readUpgrade() {
  const b = document.querySelector('.cx-upgrade');
  if (!b || b.closest('[hidden]')) return null;
  const text = (e) => (e ? e.textContent.replace(/\s+/g, ' ').trim() : '');
  return { title: text(b.querySelector('.cx-upgrade-title')), desc: text(b.querySelector('.cx-upgrade-desc')), buttons: [...b.querySelectorAll('button')].map((x) => text(x) || x.getAttribute('aria-label')) };
}

/* The search field of MCP servers and of Plugins, with the keys of the test machine's system: words that find nothing,
   then other letters typed over them selected, the section showing the same as they are typed; one Undo takes back all
   those letters, Redo brings them back and Select All selects the field's words alone, in the same field throughout,
   the one with the keyboard. `visit(label)` shows a section and waits for it. */
async function searchKeys(t, tab, visit) {
  const { page, check, until } = t;
  const KEYS = keysOf(process.platform);
  const cdp = KEYS.mac ? await page.context().newCDPSession(page) : null;
  const press = async (combo) => { if (cdp && KEYS.raw.includes(combo)) await pressRaw(cdp, combo); else await page.keyboard.press(combo); };
  const FIELD = '.tabs-row .search input';
  const field = () => tab.evaluate((s) => {
    const i = document.querySelector(s);
    return i ? { value: i.value, start: i.selectionStart, end: i.selectionEnd, same: i.dataset.cxTyped === '1', keys: document.hasFocus() && document.activeElement === i } : null;
  }, FIELD).catch((e) => ({ error: e.message }));
  const held = (want, ms = 3000) => until(() => field().then((f) => (f && !f.error && want(f) ? f : null)), ms, 50);
  try {
    for (const label of ['MCP servers', 'Plugins']) {
      if (!check(!!await visit(label), `${label} shows, for its search field`)) continue;
      await tab.evaluate((s) => { const i = document.querySelector(s); if (i) { i.dataset.cxTyped = '1'; i.focus(); } }, FIELD);
      await page.keyboard.type('zqx', { delay: 10 });
      const none = await held((f) => f.value === 'zqx');
      await press(KEYS.selectAll);
      await page.keyboard.type('xjqzk', { delay: 10 });
      const typed = await held((f) => f.value === 'xjqzk');
      await press(KEYS.undo);
      const undone = await held((f) => f.value === 'zqx') || await field();
      check(!!none && !!typed && !!undone && undone.value === 'zqx' && undone.same && undone.keys,
        `${label}'s search: one Undo (${KEYS.undo}) takes back all the letters typed over the words selected, in the field they were typed in`, { none, typed, undone });
      await press(KEYS.redo);
      const redone = await held((f) => f.value === 'xjqzk') || await field();
      check(redone.value === 'xjqzk' && redone.same, `${label}'s search: Redo (${KEYS.redo}) brings them back`, redone);
      await press(KEYS.selectAll);
      const all = await held((f) => f.start === 0 && f.end === f.value.length && f.value === 'xjqzk') || await field();
      check(all.start === 0 && all.end === 'xjqzk'.length && all.same && all.keys, `${label}'s search: Select All (${KEYS.selectAll}) selects the field's words alone`, all);
      await page.keyboard.press('Backspace');
      await held((f) => f.value === '');
    }
  } finally {
    if (cdp) await cdp.detach().catch(() => {});
  }
}

/* t: { page, call, ext, check, shot, until, sleep, frameWith, root } */
async function runSettings(t) {
  const { page, call, check, shot, until, sleep, frameWith } = t;
  const dir = path.join(t.root, 'cx-chrome-settings');
  fs.mkdirSync(dir, { recursive: true });
  const log = path.join(dir, 'codex.jsonl');
  const settingsFile = path.join(dir, 'settings.json');
  fs.writeFileSync(settingsFile, JSON.stringify({ config: {} }));
  /* A ChatGPT sign-in whose limits Usage & billing draws, with a reset to use, and models in the shapes Codex 0.177's
     model/list gives for one: the one in use has speeds, and is retiring for another, both named in model/list as
     "GPT-5.6-Sol" and "GPT-6.2-Sol" are. */
  const now = Math.floor(Date.now() / 1000);
  const limit = { limitId: 'codex', limitName: null, planType: 'plus', rateLimitReachedType: null, spendControlReached: null, individualLimit: null, credits: null,
    primary: { usedPercent: 42, windowDurationMins: 300, resetsAt: now + 2 * 3600 + 30 * 60 }, secondary: { usedPercent: 7, windowDurationMins: 10080, resetsAt: now + 4 * 86400 } };
  const state = {
    account: { account: { type: 'chatgpt', email: 'someone@example.com', planType: 'plus', workspaceName: null }, requiresOpenaiAuth: true, userId: 'user-1' },
    rateLimits: { accountId: 'acct-1', rateLimits: limit, rateLimitsByLimitId: { codex: limit }, ordinaryUsageAllowed: true,
      rateLimitResetCredits: { availableCount: 1, credits: [{ id: 'rc-1', resetType: 'codexRateLimits', status: 'available', grantedAt: now - 86400, expiresAt: now + 7 * 86400,
        title: 'Weekly reset', description: 'Restores your 5-hour and weekly limits' }] }, rateLimitUpsell: null },
    usage: { summary: { lifetimeTokens: 52340000, peakDailyTokens: 900000, currentStreakDays: 3, longestStreakDays: 9, longestRunningTurnSec: 1200 }, dailyUsageBuckets: [] },
    models: modelsOf({ retiring: true, now }),
  };
  const restore = await setFor(call, { 'agentTower.chat.codex.channels': channelOf('Codex ChatGPT', { FAKE_CODEX_EXTRA: parts('chatgpt', 'settings'), FAKE_CODEX_CHATGPT_STATE: JSON.stringify(state),
    FAKE_CODEX_SETTINGS_FILE: settingsFile }, log) });
  let id = '';
  try {
    await call('await vscode.commands.executeCommand("notifications.clearAll"); return vscode.commands.executeCommand("agentTower.chat.openCodexSettings");').catch(() => {});
    const tab = await frameWith(page, '.nav-fold', 30000);
    if (!check(!!tab, 'Codex Settings opens its tab', { asked: asked(log).slice(-20), notices: await notices(page) })) return;
    /* The tab opens beside the conversation; the pictures take it across the whole editor area. */
    await call('await vscode.commands.executeCommand("workbench.action.joinAllGroups"); return true;').catch(() => {});
    await sleep(800);
    const general = await until(() => tab.evaluate(readSettings).then((s) => (s.title === 'General' && !s.loading && s.picks.length ? s : null)), 15000);
    if (!check(!!general, 'the tab opens on General, read from Codex', await tab.evaluate(readSettings))) return;
    const names = general.sections.map((s) => s.name);
    check(general.fold && general.fold.label === 'Collapse settings navigation' && general.fold.expanded === 'true'
      && names.join(', ') === 'General, Configuration, Personalization, Usage & billing, MCP servers, Hooks, Plugins' && general.sections.every((s) => !s.title),
    'the sections are listed down the left with their icons and names, Usage & billing among them with a ChatGPT sign-in, under the button that folds the list', general);
    check(general.selects === 0 && general.picks.every((p) => p.popup === 'menu') && general.picks.some((p) => /^App language: /.test(p.label)),
      'General\'s choices are small buttons that show the choice in use, not native drop-downs', general.picks);
    check(general.rows.includes('Speed') && general.picks.some((p) => /^Speed: /.test(p.label)), 'with a model that has speeds, General has a Speed row', general.rows);
    const speedPick = general.picks.find((p) => /^Speed: /.test(p.label));
    if (speedPick) {
      await tab.evaluate((label) => { const b = [...document.querySelectorAll('button.pick')].find((x) => x.getAttribute('aria-label') === label); if (b) b.click(); }, speedPick.label);
      const list = await until(() => tab.evaluate(() => { const m = document.querySelector('.menu.choices'); return m ? [...m.querySelectorAll('.choice')].map((c) => ({ name: (c.querySelector('.choice-name') || {}).textContent, desc: (c.querySelector('.choice-desc') || {}).textContent || '', on: c.getAttribute('aria-checked') === 'true' })) : null; }), 5000);
      check(!!list && list.map((c) => c.name).join(', ') === 'Standard, Fast' && list.some((c) => c.on) && /faster speed|1\.5x/i.test((list.find((c) => c.name === 'Fast') || {}).desc || ''),
        'Speed opens its list under it: Standard and Fast, each with what it does, the one in use checked', list);
      await shot('cxt1-codex-settings-general', { features: ['cx-chrome-settings'], part: '#workbench\\.parts\\.editor',
        expect: 'The Codex Settings tab: down the left a button with a sidebar icon, then the sections each with its icon and name (General highlighted, Configuration, Personalization, Usage & billing, MCP servers, Hooks, Plugins). On the right "General" with its subtitle, rows with their descriptions, each choice a small button with its value and a chevron, among them a "Speed" row whose list is open under its button: "Standard" and "Fast" each with a line under it, one with a check. The rows\' descriptions are not squeezed into narrow columns.' });
      await tab.press('.menu.choices .choice', 'Escape').catch(() => {});
      const closed = await until(() => tab.evaluate(() => (!document.querySelector('.menu.choices') ? true : null)), 3000);
      check(closed === true, 'Escape closes the list', closed);
    }
    /* The list folded to its icons, then unfolded again. */
    await tab.click('.nav-fold');
    const folded = await until(() => tab.evaluate(readSettings).then((s) => (s.fold && s.fold.expanded === 'false' ? s : null)), 3000);
    check(!!folded && folded.fold.label === 'Expand settings navigation' && folded.sections.every((s) => !s.name && s.title === s.label) && folded.navWidth < general.navWidth,
      'the button folds the list to its icons, each section\'s name then its hover', folded && { fold: folded.fold, sections: folded.sections, width: [general.navWidth, folded.navWidth] });
    await shot('cxt2-codex-settings-folded', { features: ['cx-chrome-settings'], part: '#workbench\\.parts\\.editor',
      expect: 'The same Codex Settings tab with the list down the left folded to a narrow column of icons, no section names, the button at its top showing the sidebar-off icon; General still on the right, wider now.' });
    /* Folded, a section's name is its hover, drawn as Codex's tooltip (codex-settings.js): the section refers to it while
       it shows, and the list drawn again under the pointer leaves no tip that no control refers to. */
    const csTip = () => tab.evaluate(() => {
      const t = document.querySelector('.cs-tip');
      if (!t || t.hidden) return { shown: false };
      const by = t.id ? [...document.querySelectorAll('[aria-describedby]')].filter((e) => e.getAttribute('aria-describedby').split(/\s+/).includes(t.id))
        .map((e) => e.getAttribute('aria-label') || e.className) : [];
      return { shown: true, words: t.textContent, by };
    });
    await tab.hover('.nav-item >> nth=1', { timeout: 5000 }).catch(() => {});
    const navTip = await until(async () => { const x = await csTip(); return x.shown ? x : null; }, 3000) || await csTip();
    check(navTip.shown && navTip.words === 'Configuration' && navTip.by.includes('Configuration'),
      'the pointer on a folded section shows its name as Codex\'s tooltip, which the section refers to with aria-describedby', navTip);
    await tab.evaluate(() => {
      for (const b of document.querySelectorAll('.nav-item')) b.dataset.cxDrawnBefore = '1';
      const on = document.querySelector('.nav-item[aria-current="page"]');
      if (on) on.click();
    });
    const navLeft = await until(async () => {
      const fresh = await tab.evaluate(() => !document.querySelector('.nav-item[data-cx-drawn-before]'));
      const x = await csTip();
      return fresh && (!x.shown || x.by.length) ? x : null;
    }, 3000) || await csTip();
    check(!navLeft.shown || navLeft.by.length > 0, 'the list drawn again under the pointer leaves no tip that no control refers to', navLeft);
    await tab.click('.nav-fold');
    /* Personalization, Hooks and the rest: Reload hooks is in Hooks alone. */
    const visit = async (label) => {
      await tab.evaluate((l) => { const b = [...document.querySelectorAll('.nav-item')].find((x) => x.getAttribute('aria-label') === l); if (b) b.click(); }, label);
      return until(() => tab.evaluate(readSettings).then((s) => (s.title === label && !s.loading ? s : null)), 10000);
    };
    await visit('Personalization');
    const personal = await tab.evaluate(() => {
      const head = document.querySelector('.instructions-head');
      return { title: head ? (head.querySelector('h2') || {}).textContent : '', save: head ? [...head.querySelectorAll('button')].map((b) => b.textContent.trim()) : [],
        box: !!document.querySelector('textarea.instructions'), source: /View source|View preview/.test(document.body.textContent) };
    });
    check(personal.title === 'Codex instructions' && personal.save.includes('Save') && personal.box && !personal.source,
      'Personalization has Codex instructions, a box of AGENTS.md\'s text with Save, and no View source', personal);
    const heads = {};
    for (const label of ['Configuration', 'MCP servers', 'Hooks', 'Plugins']) { const s = await visit(label); heads[label] = s ? s.refresh : null; }
    check(heads.Hooks && heads.Hooks.join(', ') === 'Reload hooks' && ['Configuration', 'MCP servers', 'Plugins'].every((l) => heads[l] && !heads[l].length),
      'Reload hooks is in the head of Hooks alone, the other sections having no refresh button', heads);
    await searchKeys(t, tab, visit);
    /* Opened at one layer of Codex's configuration (Hook feedback opens it at the layer of the hooks that sent the
       feedback), Hooks opens that layer's lists and folds the others: first the user's layer, then the plugins'. */
    const hookFolds = () => tab.evaluate(() => {
      const text = (e) => (e ? e.textContent.replace(/\s+/g, ' ').trim() : '');
      return { title: text(document.querySelector('header.head h1')), folds: [...document.querySelectorAll('main button.fold')].map((b) => [text(b.querySelector('.row-title')), b.getAttribute('aria-expanded')]) };
    });
    const atLayer = async (source, want) => {
      await call('return vscode.commands.executeCommand("agentTower.chat.openCodexSettings", arg);', { section: 'hooks', source }).catch(() => {});
      return until(() => hookFolds().then((f) => (f.title === 'Hooks' && f.folds.length && f.folds.every(([n, x]) => (x === 'true') === want(n)) ? f : null)), 10000);
    };
    const userLayer = await atLayer('user', (n) => n === 'User config');
    check(!!userLayer && userLayer.folds.length === 2, "Codex Settings shown at the user's layer has User config's hooks open and the plugin's folded", userLayer || await hookFolds());
    const pluginLayer = await atLayer('plugin', (n) => n !== 'User config');
    check(!!pluginLayer, "and shown at the plugins' layer, the plugin's hooks open and User config folded", pluginLayer || await hookFolds());

    /* Usage & billing, as Codex's page has it for a ChatGPT sign-in. */
    const usageHead = await visit('Usage & billing');
    check(!!usageHead && usageHead.subtitle === 'Track your usage and check your limits', 'Usage & billing\'s subtitle is Codex\'s', usageHead && usageHead.subtitle);
    const usage = await until(() => tab.evaluate(readUsage).then((u) => (u.cards.length ? u : null)), 10000);
    if (check(!!usage, 'Usage & billing draws the plan\'s limits', usage || await tab.evaluate(readUsage))) {
      /* A plan that can be upgraded has Codex's link to do it after those words. */
      check(usage.groups.includes('Plan limits') && usage.descs.some((d) => d.startsWith('Shared across Codex, Work, Workspace Agents, and ChatGPT for Excel. Chat conversations are not included.')),
        'Plan limits says what shares the plan, in Codex\'s words', { groups: usage.groups, descs: usage.descs });
      const rows = usage.cards[0];
      check(rows.map((r) => r.title).join(', ') === '5-hour limit, Weekly limit' && rows.every((r) => /^Resets in /.test(r.when) && /^\d+% left$/.test(r.left)) && rows[0].left === '58% left',
        'each window is a row of one framed box: its name, then Resets in at the left and the share left at the right', rows);
      check(rows.every((r) => r.at.when && r.at.left && r.at.bar && r.at.title && r.at.when.left < r.at.left.left && Math.abs(r.at.when.top - r.at.left.top) <= 2
        && r.at.title.bottom <= r.at.when.top + 1 && r.at.when.bottom <= r.at.bar.top + 1),
      'in each row the name is over that line, and the bar is under it', rows.map((r) => r.at));
      check(usage.available === 'Available 1' && usage.groups.includes('Usage limit resets') && usage.resets.includes('Weekly reset'),
        'Usage limit resets counts the resets on hand, "Available 1", over the reset to use', { available: usage.available, resets: usage.resets });
      await tab.evaluate(() => { const m = document.querySelector('main, .main'); if (m) m.scrollTop = 0; });
      await shot('cxt3-codex-usage-billing', { features: ['cx-chrome-usage-billing'], part: '#workbench\\.parts\\.editor',
        expect: 'Usage & billing in the Codex Settings tab: under the title the subtitle "Track your usage and check your limits"; "Plan limits" with the grey line "Shared across Codex, Work, Workspace Agents, and ChatGPT for Excel. Chat conversations are not included. To increase usage, upgrade your plan" under it, the last three words a link; one framed box with two rows, "5-hour limit" and "Weekly limit", each its name, then a line with "Resets in ..." at the left and "58% left" or "93% left" at the right, then a bar under that line. Then "Your plan" with "ChatGPT Plus" and View plans, and "Usage limit resets" with its grey line, an "Available 1" pill, and a "Weekly reset" row with its expiry and a Use reset button.' });
    }
    /* The tab in narrow groups, as when it is dragged into one beside the conversation. */
    await narrowSettings(t, tab, visit);
    await closeTabs(call, { label: 'Codex Settings' });

    /* The banner of the retiring model on a Codex page. */
    void call('return vscode.commands.executeCommand("agentTower.chat.newCodexConversation");').catch(() => {});
    const chat = await until(async () => {
      const d = await dialogText(page);
      if (d && d.includes(TRUST_ASK)) { await dialogButton(page, 'Cancel'); return null; }
      return frameWith(page, 'body[data-agent="Codex"] #input', 1000);
    }, 45000);
    if (!check(!!chat, 'a Codex conversation opens on the ChatGPT sign-in', { asked: asked(log).slice(-20) })) return;
    id = await frontChat(call);
    const banner = await until(() => chat.evaluate(readUpgrade), 15000);
    check(!!banner && /^GPT-5\.6 Sol retires on [A-Z][a-z]+ \d{1,2}$/.test(banner.title) && banner.desc === 'This conversation will automatically switch to GPT-6.2 Sol',
      'the banner names the retiring model and the one the conversation switches to as Codex\'s composer names them, GPT-5.6 Sol and GPT-6.2 Sol', banner || { asked: asked(log).slice(-20) });
    await sleep(300);
    await shot('cxt4-codex-retire-banner', { features: ['cx-chrome-retire-banner'], part: '#workbench\\.parts\\.editor',
      expect: 'A new Codex conversation\'s page with, right over its message box, a banner: an icon, "GPT-5.6 Sol retires on <a month and a day>" and under it "This conversation will automatically switch to GPT-6.2 Sol", a "Switch now" button and a close button. The model names have a space before "Sol", not a hyphen.' });

    /* Codex settings from the header's Settings menu of a conversation whose group is locked: the tab opens in that
       group, as wide as the conversation's page, as Codex's own panel opens its settings in the group of the page that
       asked; not in a new narrow group beside it. */
    const lockOf = () => page.evaluate(() => {
      const g = document.querySelector('#workbench\\.parts\\.editor .editor-group-container.active');
      return g ? { locked: g.classList.contains('locked') || !!g.querySelector('[aria-label^="Unlock Group"]'), width: Math.round(g.getBoundingClientRect().width) } : null;
    }).catch(() => null);
    const placeOf = () => call(`const all = vscode.window.tabGroups.all;
      const at = (pred) => { const g = all.find((x) => x.tabs.some(pred)); return g ? g.viewColumn : 0; };
      return { groups: all.length, chat: at((t) => t.input instanceof vscode.TabInputCustom && t.input.uri.path.split("/")[1] === arg),
        settings: at((t) => t.label === "Codex Settings") };`, id).catch(() => null);
    const wasLocked = await lockOf();
    await call('await vscode.commands.executeCommand("workbench.action.lockEditorGroup"); return true;').catch(() => {});
    const locked = await until(() => lockOf().then((l) => (l && l.locked ? l : null)), 5000);
    const before = await placeOf();
    const chatWidth = await chat.evaluate(() => window.innerWidth);
    if (check(!!locked && !!before && before.chat > 0, 'the conversation\'s group is locked', { was: wasLocked, now: await lockOf(), place: before })) {
      await chat.click('button[data-act="settings"]');
      const rows = await until(() => chat.evaluate(readCodexMenu), 5000);
      await chat.evaluate(() => { const b = [...document.querySelectorAll('.cx-pop .cx-pop-item')].find((x) => (x.querySelector('.cx-pop-name') || x).textContent.trim() === 'Codex settings'); if (b) b.click(); });
      const opened = await frameWith(page, '.nav-fold', 30000);
      const after = await until(() => placeOf().then((p) => (p && p.settings ? p : null)), 10000);
      check(!!opened && !!after && after.settings === before.chat && after.groups === before.groups,
        'Codex settings from the Settings menu opens its tab in the conversation\'s locked group, with no new group beside it', { menu: rows, before, after });
      const width = opened ? await opened.evaluate(() => window.innerWidth).catch(() => 0) : 0;
      check(Math.abs(width - chatWidth) <= 2, 'and the tab is as wide as the conversation\'s page in that group', { chat: chatWidth, settings: width, group: await lockOf() });
    }
    if (wasLocked && !wasLocked.locked && locked) await call('await vscode.commands.executeCommand("workbench.action.unlockEditorGroup"); return true;').catch(() => {});
  } finally {
    if (id) await closeTabs(call, { id });
    await closeTabs(call, { label: 'Codex Settings' });
    await restore();
  }
}

/* The sign-in step focuses the chat's sidebar view, and when that view sits in the secondary side bar, focusing it
   opens the side bar. Later steps lay out the editor area by width, which an open side bar narrows. */
module.exports = { run, runSignIn: sideLeftAsFound(runSignIn), runSettings, readCodexPage, readCodexMenu, readLocalHover, readWake, readSignIn, readSettings, readUsage, readUpgrade };
