// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Where an OpenCode page keeps a change made on it or in its settings, and which conversations, pages and agents it
 * applies to, for test/vscode/chat/run.js on the run's fake backend (lib/opencode-turns.js). Each part changes one
 * thing in one conversation, or one setting, and reads it back in another conversation, in the settings, after the tab
 * is shown again, after a reload of the page or the window, or after the tab is closed and the conversation reopened:
 *   LM1  the model menu: agentTower.chat.openCodeModels (application scope) set to show lists OpenCode's own free
 *        model, and set to auto leaves it out; a model picked in one conversation leaves another conversation's model
 *        as it was, and agentTower.chat.openCodeNewConversationModel as the user set it; the menu's last row, Set as
 *        default for new conversations, writes the model in use into that setting; the pairs of model and effort picked
 *        are listed under Recent models, the latest first, as Codex's page lists its own, leaving out a pair whose
 *        model the list no longer has until the list has it again; the Effort label goes on past the last level back to
 *        OpenCode's Default, which is no mark of the slider; the / list has none of them
 *   LM2  agentTower.chat.opencode.askPermissions (machine scope) off turns the page's mode into Build, on
 *        brings Ask before edits and Edit automatically back
 *   LM3  the settings of the OpenCode program and of Amazon Bedrock are of machine scope, and no setting holds the
 *        Bedrock key, which the secret storage keeps (Set Amazon Bedrock API Key)
 *   LM4  the time zone a page reports is written for the work plan plugin
 *   LM5  agentTower.chat.attachOpenFile and agentTower.chat.attachSelection (application scope, shared by the three
 *        agents' pages): with them on, a message goes with the file open beside the conversation and with its
 *        selection; with them off, it goes without them
 *   LM6  the commands of the / list are kept in the workspace's state, in a record that belongs to OpenCode alone
 *   LM7  agentTower.sentOnce in the pages' local storage: set by a message sent from an OpenCode page, read by other
 *        OpenCode pages and by a Claude Code page, and the box's hint then names the key that focuses it
 *   LM8  a folded permission request stays folded in its conversation only, and stays so when the tab is shown again
 *        and the page reloads
 *   LM9  a call's card and a thinking row opened or closed stay so when the tab is shown again, and return to how the
 *        page first draws them once the page reloads
 *   LM10 the log's scroll: kept when the tab is shown again; after a reload of the window the log opens at its end;
 *        agentTower.chat.scrollToBottomOnSend and agentTower.chat.pinPrompt are of application scope, and with the first
 *        off a message sent while the log is scrolled up leaves it there
 *   LM11 a reply's bookmark, after the tab is closed and the conversation opened again (once, as the conversation keeps
 *        it: chat/src/host/bookmark-store.js), and after a reload of the window
 *   LM12 after a reload of the window a chat tab behind another has no page until it is shown, as there is no setting to
 *        load such tabs at once
 *   LM13 /new sent twice from the page, the second time before the first new conversation is up, starts only one
 *        conversation (the page's header has no New session of its own); New Conversation run once starts one, run
 *        twice two
 *   LM14 a model picked on the page just before the window reloads, before the moment a pick waits out has passed
 *        (chat/src/host/recent-models.js PICK_QUIET_MS), is after the reload the one new OpenCode conversations start
 *        on and the first of Recent models
 * The settings changed and the tabs opened are put back as they were.
 */
const fs = require('fs');
const path = require('path');
const oc = require('./opencode-turns');
const common = require('./t3-replies-common');
const { modelChoices, pickModel } = require('./window');
const { storageOf } = require('../../lib/cc-earlier');

const EDITOR = oc.EDITOR;
const ID = 'xnervwang.agent-tower';
const FILLER = Array.from({ length: 50 }, (_, i) => `- Memory note ${i + 1}, a line to fill the log.`).join('\n');
/* A permission request waiting on an edit, as the fake backend's first turn has one (chat/test/ui/fake-conversation.js). */
const asking = (n) => [
  { type: 'toolCall', id: `mm-e${n}`, name: 'edit_file', input: { path: `memo-${n}.js`, old_string: 'a - b', new_string: 'a + b' } },
  { type: 'permission', requestId: `mm-perm-${n}`, toolId: `mm-e${n}`,
    request: { kind: 'edit', tool: 'edit_file', summary: `Edit memo-${n}.js`, path: `memo-${n}.js`, diff: { path: `memo-${n}.js`, before: 'module.exports = (a, b) => a - b;\n', after: 'module.exports = (a, b) => a + b;\n' } } },
  { type: 'toolResult', id: `mm-e${n}`, content: `Edited memo-${n}.js (1 replacement).`, isError: false },
];
const OPEN_ASK = '#log .permission:not(.settled)';
/* Whether `x` names the folder `y`: a conversation runs in the folder VS Code gives (chat/src/host/new-folder.js), on
   Windows with its drive letter in lower case (c:\a\ws), and the step has the folder as the runner made it (C:\a\ws). */
const samePath = (x, y) => {
  const n = (v) => path.resolve(v).replace(/^[a-z]:/, (d) => d.toUpperCase());
  return typeof x === 'string' && x !== '' && n(x) === n(y);
};
/* The commands the fake backend's OpenCode has (chat/test/vscode/fake-backend.js COMMANDS). */
const OPENCODE_COMMANDS = Object.freeze([
  { name: 'compact', description: 'Summarize the conversation to make room in the context window' },
  { name: 'init', description: 'Write an AGENTS.md for this project' },
  { name: 'review', description: 'Review the changes in the working tree' },
]);

/* t: { page, call, ext, check, shot, until, sleep, frameWith, reload, folder, root, home, chatHome, user, chatUris, front } */
async function run(t) {
  const { page, call, ext, check, shot, until, sleep, frameWith, reload, folder, home, chatHome, user, front } = t;
  const { setting } = require('./window').helpers(call);
  const away = () => page.mouse.move(2, 450).catch(() => {});
  const part = async (what, body) => {
    try { await body(); } catch (e) { check(false, `${what} runs to its end`, (e && e.stack) || String(e)); }
  };
  const tabs = () => call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.viewType === "agentTower.chat.chat")
    .map((x) => ({ id: x.input.uri.path.split("/")[1], active: x.isActive }));`);
  const closeTab = (id) => call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg)); return true;', id).catch(() => false);
  const gone = (id) => until(async () => (((await tabs()) || []).some((x) => x.id === id) ? null : true), 15000);
  const show = (id) => front(`agenttowerchat-session:/${id}`);
  const openIt = (id) => call('return vscode.commands.executeCommand("agentTower.chat.openConversation", arg);', id);
  const pageOf = (id, ms = 30000) => until(async () => {
    for (const f of page.frames()) {
      try { if (await f.evaluate((x) => !!document.getElementById('input') && document.body.dataset.conversation === x && !!document.body.dataset.status, id)) return f; } catch (_) { /* not ready */ }
    }
    return null;
  }, ms);
  const reloaded = async () => { await reload(); return until(() => ext('return !!(api && api.test);'), 60000); };
  /* The records of the commands each agent listed, in this workspace's state as VS Code keeps it on disk
     (<user data>/User/workspaceStorage/<workspace>/state.vscdb, the extension's state one JSON value under its id):
     { records } with each chat.knownCommands.<agent> key, or { error }. The workspace's folder there is the one whose
     workspace.json names this folder, which on Windows VS Code writes with the drive letter in lower case
     (file:///c%3A/...): storageOf reads it as the folder it names, whatever the case and the separators. */
  const knownRecords = async () => {
    const dir = storageOf(user, folder);
    if (!dir) return { error: 'no state.vscdb for the workspace' };
    const file = path.join(dir, 'state.vscdb');
    const r = await call(`let sqlite; try { sqlite = require("node:sqlite"); } catch (e) { return { error: "node:sqlite: " + e.message }; }
      const d = new sqlite.DatabaseSync(arg.file, { readOnly: true });
      try { const r = d.prepare("SELECT value FROM ItemTable WHERE key = ?").get(arg.id); return r ? { value: String(r.value) } : { error: "no row" }; } finally { d.close(); }`, { file, id: ID }).catch((e) => ({ error: e.message }));
    if (!r || !r.value) return r;
    let v = null;
    try { v = JSON.parse(r.value); } catch (e) { return { error: e.message }; }
    return { records: Object.fromEntries(Object.entries(v).filter(([k]) => /^chat\.knownCommands\./.test(k))) };
  };
  /* Closes the text editors of file `file`, and the group they leave empty. */
  const closeText = (file) => call(`const u = vscode.Uri.file(arg).toString();
    await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputText && x.input.uri.toString() === u));
    await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;`, file).catch(() => false);
  /* The contributed settings `keys` with their scope as VS Code takes it: window where none is given. */
  const scopes = (keys) => call(`const p = vscode.extensions.getExtension(${JSON.stringify(ID)}).packageJSON;
    const all = Object.assign({}, ...[].concat(p.contributes.configuration).map((c) => c.properties || {}));
    return Object.fromEntries(arg.map((k) => [k, all[k] ? (all[k].scope || "window") : null]));`, keys);
  const OC_MODEL = 'agentTower.chat.openCodeNewConversationModel';
  const OC_EFFORT = 'agentTower.chat.openCodeNewConversationEffort';
  const globalOf = (key) => call('const i = vscode.workspace.getConfiguration().inspect(arg); return i ? (i.globalValue === undefined ? null : i.globalValue) : null;', key);
  const answered = (f, word, ms = 30000) => until(() => f.evaluate((w) => (document.body.dataset.status === 'idle' && [...document.querySelectorAll('#log .msg.reply')].some((m) => m.innerText.includes(w))) || null, word).catch(() => null), ms);
  const lastReply = (f) => f.evaluate(() => { const r = [...document.querySelectorAll('#log .msg.reply')].pop(); return r ? r.innerText : ''; });
  /* One more OpenCode conversation in a tab beside the ones open, as lib/opencode-turns.js gives one but without
     closing the other tabs: { id, f, play, ended, close }, or null. */
  const newTab = async () => {
    const known = ((await tabs()) || []).map((z) => z.id);
    await call('return vscode.commands.executeCommand("agentTower.chat.newConversation");');
    const id = await until(async () => { const z = ((await tabs()) || []).find((w) => w.active && !known.includes(w.id)); return z ? z.id : null; }, 30000);
    if (!check(!!id, 'New Conversation opens one more tab', await tabs())) return null;
    const o = { id, f: await pageOf(id) };
    o.play = async (steps, done, words) => {
      await o.f.fill('#input', `${words}\nPlay: ${JSON.stringify(done ? [...steps, { type: 'text', delta: done }] : steps)}`);
      await o.f.press('#input', 'Enter');
    };
    o.ended = (last, ms = 60000) => until(() => o.f.evaluate((w) => (document.body.dataset.status === 'idle' && document.getElementById('log').textContent.includes(w)) || null, last).catch(() => null), ms);
    o.close = () => closeTab(id);
    return o;
  };
  const was = {};
  for (const k of ['openCodeModels', 'opencode.askPermissions', 'attachOpenFile', 'attachSelection', 'scrollToBottomOnSend']) was[k] = await globalOf(`agentTower.chat.${k}`);

  const x = await oc.open(t);
  if (!x) return;
  const X = x.id;
  let y = null;
  try {
    await x.play([{ type: 'text', delta: FILLER }], 'The memory notes are listed.', 'List the memory notes.');
    check(!!(await x.ended('The memory notes are listed.')), 'a first conversation has a turn', await x.state().catch(() => null));

    // LM1. The model menu.
    await part('LM1', async () => {
      const sc = await scopes(['agentTower.chat.openCodeModels']);
      /* A user setting: while conversations run in the background one OpenCode process serves every window and starts
         with it (docs/opencode.md). */
      check(sc['agentTower.chat.openCodeModels'] === 'application', 'agentTower.chat.openCodeModels is a user setting, of application scope', sc);
      const menuIds = async (f) => {
        if (await f.evaluate(() => document.getElementById('modelMenu').hidden)) await f.click('#model');
        await f.waitForSelector('#modelMenu [data-model-id]', { state: 'attached', timeout: 10000 }).catch(() => {});
        const m = await modelChoices(f);
        const words = await f.evaluate(() => document.getElementById('modelMenu').innerText);
        await page.keyboard.press('Escape').catch(() => {});
        if (!(await f.evaluate(() => document.getElementById('modelMenu').hidden))) await f.click('#model').catch(() => {});
        return { ids: m.groups.flatMap((g) => g.ids), labels: m.groups.map((g) => g.label), actions: m.actions, words };
      };
      await setting('agentTower.chat.openCodeModels', 'show');
      await sleep(800);
      const shown = await until(async () => { const m = await menuIds(x.f); return m.ids.includes('opencode/fake-free') ? m : null; }, 15000);
      await setting('agentTower.chat.openCodeModels', 'auto');
      await sleep(800);
      const left = await until(async () => { const m = await menuIds(x.f); return m.ids.length && !m.ids.includes('opencode/fake-free') ? m : null; }, 15000);
      check(!!shown && !!left, "set to show, the model menu lists OpenCode's own free model; set to auto with another provider connected, it leaves it out",
        { show: shown && shown.ids, auto: left && left.ids, now: await menuIds(x.f).catch(() => null) });
      await setting('agentTower.chat.openCodeModels', was.openCodeModels === null ? undefined : was.openCodeModels);

      y = await newTab();
      if (!y || !y.f) return;
      await y.play([{ type: 'text', delta: 'The second conversation is here.' }], null, 'Say that the second conversation is here.');
      await y.ended('The second conversation is here.');
      const yModel = await y.f.evaluate(() => document.getElementById('model').dataset.current);
      const setBefore = await globalOf(OC_MODEL);
      const effortBefore = await globalOf(OC_EFFORT);
      await show(X);
      x.f = await pageOf(X);
      await pickModel(x.f, 'fake/fake-large');
      await until(() => x.f.evaluate(() => document.getElementById('model').dataset.current === 'fake/fake-large' || null).catch(() => null), 15000);
      await pickModel(x.f, 'fake/fake-small');
      await until(() => x.f.evaluate(() => document.getElementById('model').dataset.current === 'fake/fake-small' || null).catch(() => null), 15000);
      await pickModel(x.f, 'fake/fake-large');
      const xModel = await until(() => x.f.evaluate(() => (document.getElementById('model').dataset.current === 'fake/fake-large' ? 'fake/fake-large' : null)).catch(() => null), 15000);
      await sleep(800);
      const setAfter = await globalOf(OC_MODEL);
      await show(y.id);
      y.f = await pageOf(y.id);
      const yAfter = await y.f.evaluate(() => document.getElementById('model').dataset.current);
      /* The run's user settings set the model of new OpenCode conversations (run.js MODEL), which a pick on a page leaves
         as it is. */
      check(xModel === 'fake/fake-large' && setAfter === setBefore && yAfter === yModel,
        "a model picked on one conversation's model button leaves the other conversation's model as it was, and the model set for new OpenCode conversations as the user set it",
        { picked: xModel, setting: [setBefore, setAfter], other: [yModel, yAfter] });
      /* Set as default for new conversations, the menu's last row: the model in use becomes the one set. The first
         conversation's tab comes forward again, its page the one in front. The run's settings name the model of new
         OpenCode conversations, so the row over it says so (lib/new-fixed-row.js). */
      await show(X);
      x.f = await pageOf(X);
      if (await x.f.evaluate(() => document.getElementById('modelMenu').hidden)) await x.f.click('#model');
      const rowWords = await until(() => x.f.evaluate(() => {
        const r = document.querySelector('#modelMenu .model-new-default .model-action');
        return r && !r.closest('[hidden]') && r === [...document.querySelectorAll('#modelMenu .menu-item')].filter((e) => !e.closest('[hidden]')).pop() ? r.textContent : null;
      }).catch(() => null), 10000);
      await shot('mem-03-set-as-default', { features: ['set as default'], part: EDITOR,
        expect: 'The model menu of an OpenCode page, open: the model list with Fake Large checked, the effort row under it, and at its bottom, set apart by a thin line above them, a row "New conversations:" and a model, with "Set in Settings" in grey at its right end, then as its last row "Set as default for new conversations", both in the same type as the menu\'s other rows, not cut off.' }).catch(() => {});
      await x.f.click('#modelMenu .model-new-default .model-action').catch(() => {});
      const setNow = await until(async () => { const v = await globalOf(OC_MODEL); return v === 'fake/fake-large' ? v : null; }, 10000);
      const said = await until(() => x.f.evaluate(() => (document.getElementById('log').innerText.includes('New OpenCode conversations start on fake/fake-large') ? true : null)).catch(() => null), 10000);
      check(/Set as default for new conversations/.test(rowWords || '') && setNow === 'fake/fake-large' && !!said,
        'the model menu\'s last row, Set as default for new conversations, writes the model in use into the model setting of new OpenCode conversations, and the page says so',
        { rowWords, setNow, said });
      await setting('agentTower.chat.openCodeNewConversationModel', setBefore === null ? undefined : setBefore);
      await setting('agentTower.chat.openCodeNewConversationEffort', effortBefore === null ? undefined : effortBefore);
      await show(X);
      x.f = await pageOf(X);
      /* Recent models over the list (chat/media/recent-models.js): a combination is kept once nothing else has been
         picked for a moment (chat/src/host/recent-models.js PICK_QUIET_MS), and only then is the page sent them. */
      const recentOf = (f) => f.evaluate(() => {
        const box = document.querySelector('#modelMenu .model-recent');
        const label = box && !box.hidden ? box.querySelector('.model-group-label') : null;
        return { label: label ? label.textContent : '', rows: box && !box.hidden ? [...box.querySelectorAll('.model-recent-row')].map((r) => ({ model: r.dataset.recentModel,
          effort: r.dataset.recentEffort, name: r.querySelector('.menu-name').textContent, desc: r.querySelector('.menu-desc').textContent })) : [] };
      });
      const menuOpen = async (f) => { if (await f.evaluate(() => document.getElementById('modelMenu').hidden)) await f.click('#model'); };
      /* A level pressed on the slider: at OpenCode's Default its knob sits on the first level (chat/media/effort-slider.js),
         and a press that lands on the knob takes the level under it. */
      const effortTo = async (f, value) => { await menuOpen(f); await f.click(`#modelMenu .model-effort-steps .effort-step[data-effort="${value}"]`, { force: true }); };
      const recentUntil = (f, ok, ms = 15000) => until(async () => { await menuOpen(f); const r = await recentOf(f); return ok(r.rows) ? r : null; }, ms);
      const is = (r, model, effort) => !!r && r.model === model && r.effort === effort;
      const backendList = (body, arg) => call(`const fb = require(process.env.AGENT_TOWER_CHAT_TEST_BACKEND); ${body}`, arg);
      await effortTo(x.f, 'high');
      const one = await recentUntil(x.f, (r) => is(r[0], 'fake/fake-large', 'high'));
      await pickModel(x.f, 'fake/fake-small');
      await until(() => x.f.evaluate(() => document.getElementById('model').dataset.current === 'fake/fake-small' || null).catch(() => null), 15000);
      await effortTo(x.f, 'low');
      const two = await recentUntil(x.f, (r) => is(r[0], 'fake/fake-small', 'low') && r.some((z) => is(z, 'fake/fake-large', 'high')));
      check(!!one && !!two && two.label === 'Recent models' && two.rows[0].name === 'Fake Small' && /^Low · /.test(two.rows[0].desc)
        && two.rows.some((z) => is(z, 'fake/fake-large', 'high') && z.name === 'Fake Large' && /^High · /.test(z.desc)),
        'with two combinations of model and effort picked, the model menu lists them under Recent models, the latest first, each by its model\'s name with its effort',
        { first: one, second: two, now: await recentOf(x.f).catch(() => null) });
      /* Fake Large is removed from the fake backend's list, which Reload the model list reads again. */
      const dropped = await backendList('const i = fb.MODELS.findIndex((m) => m.id === arg); return i < 0 ? null : { i, m: fb.MODELS.splice(i, 1)[0] };', 'fake/fake-large').catch(() => null);
      let without = null;
      let again = null;
      try {
        if (dropped) {
          await pickModel(x.f, 'reload');
          without = await recentUntil(x.f, (r) => is(r[0], 'fake/fake-small', 'low') && !r.some((z) => z.model === 'fake/fake-large'));
        }
      } finally {
        if (dropped) await backendList('if (!fb.MODELS.some((m) => m.id === arg.m.id)) fb.MODELS.splice(arg.i, 0, arg.m); return true;', dropped).catch(() => {});
      }
      if (dropped) {
        await pickModel(x.f, 'reload').catch(() => {});
        again = await recentUntil(x.f, (r) => r.some((z) => is(z, 'fake/fake-large', 'high')));
      }
      check(!!dropped && !!without && !!again, 'a combination whose model the list no longer has is left out of Recent models, and comes back once the list has the model again',
        { dropped: dropped && dropped.m ? dropped.m.id : null, without, again, now: await recentOf(x.f).catch(() => null) });
      /* Back to Default with the Effort label, which goes up the levels and after the last one to OpenCode's 'default'
         (chat/media/composer.js nextEffort): Default is no mark of the slider, whose knob is then on the first level. */
      const effortWords = (f) => f.evaluate(() => (document.querySelector('#modelMenu .model-effort-now') || {}).textContent || '');
      let back = null;
      await menuOpen(x.f);
      for (let i = 0; i < 8; i++) {
        const was = await effortWords(x.f);
        if (was === '(Default)') { back = was; break; }
        await x.f.click('#modelMenu .model-effort-label').catch(() => {});
        await until(async () => ((await effortWords(x.f)) !== was || null), 10000);
      }
      const drawn = await x.f.evaluate(() => {
        const s = document.querySelector('#modelMenu .model-effort-steps');
        return { marks: s ? [...s.querySelectorAll('.effort-step')].map((m) => m.dataset.effort) : null, at: s ? s.getAttribute('aria-valuenow') : null,
          pill: (document.querySelector('#model .model-effort') || {}).textContent || '' };
      }).catch(() => null);
      check(back === '(Default)' && !!drawn && Array.isArray(drawn.marks) && drawn.marks.length > 1 && !drawn.marks.includes('default') && drawn.at === '1' && /Default/.test(drawn.pill),
        "the Effort label goes on past the last level back to OpenCode's Default, which is no mark of the slider: its knob is on the first level", { back, drawn });
      await page.keyboard.press('Escape').catch(() => {});
      if (!(await x.f.evaluate(() => document.getElementById('modelMenu').hidden))) await x.f.click('#model').catch(() => {});
      await x.f.fill('#input', '/');
      await until(() => x.f.evaluate(() => (!document.getElementById('menu').hidden ? true : null)).catch(() => null), 5000);
      const slash = await x.f.evaluate(() => document.getElementById('menu').innerText);
      await x.f.fill('#input', '');
      await x.f.press('#input', 'Escape').catch(() => {});
      check(!/recent models/i.test(slash), 'the / list has no Recent models: they are in the model menu', { slash: slash.slice(0, 400) });
    });

    // LM2. Build under OpenCode's own rules.
    await part('LM2', async () => {
      const sc = await scopes(['agentTower.chat.opencode.askPermissions']);
      check(sc['agentTower.chat.opencode.askPermissions'] === 'machine', 'agentTower.chat.opencode.askPermissions is of machine scope', sc);
      const modes = () => x.f.evaluate(() => { const s = document.getElementById('mode'); return s && !s.hidden ? [...s.options].map((o) => o.textContent) : null; });
      await setting('agentTower.chat.opencode.askPermissions', true);
      const asks = await until(async () => { const m = await modes(); return m && m.includes('Ask before edits') ? m : null; }, 10000);
      await setting('agentTower.chat.opencode.askPermissions', false);
      const bypass = await until(async () => { const m = await modes(); return m && m.includes('Build') && !m.includes('Bypass permissions') && !m.includes('Ask before edits') ? m : null; }, 10000);
      await setting('agentTower.chat.opencode.askPermissions', true);
      const back = await until(async () => { const m = await modes(); return m && m.includes('Ask before edits') && m.includes('Edit automatically') ? m : null; }, 10000);
      await setting('agentTower.chat.opencode.askPermissions', was['opencode.askPermissions'] === null ? undefined : was['opencode.askPermissions']);
      check(!!asks && !!bypass && !!back, "with it off, the OpenCode page's mode is Build instead of Ask before edits and Edit automatically, and turning it on brings those back",
        { on: asks, off: bypass, back, now: await modes() });
    });

    // LM3. The settings of the OpenCode program and of Amazon Bedrock.
    await part('LM3', async () => {
      const keys = ['agentTower.chat.opencode.path', 'agentTower.chat.opencode.environment', 'agentTower.chat.opencode.askPermissions', 'agentTower.chat.bedrock.profile', 'agentTower.chat.bedrock.region'];
      const sc = await scopes(keys);
      check(keys.every((k) => sc[k] === 'machine'), 'the OpenCode program and Amazon Bedrock settings all have machine scope', sc);
      const secretish = await call(`const p = vscode.extensions.getExtension(${JSON.stringify(ID)}).packageJSON;
        const all = Object.assign({}, ...[].concat(p.contributes.configuration).map((c) => c.properties || {}));
        return { settings: Object.keys(all).filter((k) => /bedrock/i.test(k) && /key|token|secret/i.test(k)), commands: p.contributes.commands.map((c) => c.command).filter((c) => /BedrockApiKey/.test(c)) };`);
      check(!secretish.settings.length && secretish.commands.includes('agentTower.chat.setBedrockApiKey') && secretish.commands.includes('agentTower.chat.clearBedrockApiKey'),
        'no setting holds the Bedrock key, which its own commands keep in the secret storage', secretish);
    });

    // LM4. The time zone.
    await part('LM4', async () => {
      const zone = await x.f.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone || '');
      const file = await ext('return api.test.zoneFile();');
      const kept = await until(() => { try { const s = fs.readFileSync(file, 'utf8'); return s.includes(zone) ? s : null; } catch (_) { return null; } }, 10000);
      const copies = [];
      const look = (dir, depth) => {
        if (depth > 8) return;
        let names = [];
        try { names = fs.readdirSync(dir, { withFileTypes: true }); } catch (_) { return; }
        for (const n of names) {
          const p = path.join(dir, n.name);
          if (n.isDirectory()) look(p, depth + 1);
          else if (n.name === 'client-time-zone.json') { let s = ''; try { s = fs.readFileSync(p, 'utf8'); } catch (_) { /* gone */ } copies.push([p, s.includes(zone)]); }
        }
      };
      for (const d of [home, chatHome]) look(d, 0);
      if (file && !copies.some(([p]) => p === file)) copies.push([file, !!kept]);
      console.log(`  note  opencode-memory: the time zone ${zone} is in ${copies.length} plan folders: ${copies.map(([p, ok]) => `${path.relative(path.dirname(home), p)}${ok ? '' : ' (another zone)'}`).join(', ')}`);
      check(!!zone && !!kept, "the time zone the page reports is written for OpenCode's work plan plugin", { zone, file, kept });
      check(copies.length >= 1 && copies.every(([, ok]) => ok), 'every plan folder it is written in has that zone', copies);
    });

    // LM5. A message sent with the file open beside the conversation and its selection.
    await part('LM5', async () => {
      const sc = await scopes(['agentTower.chat.attachOpenFile', 'agentTower.chat.attachSelection']);
      /* User settings, as the Claude Code extension's settings of the same effect are (docs/settings.md). */
      check(Object.values(sc).every((s) => s === 'application'), 'agentTower.chat.attachOpenFile and agentTower.chat.attachSelection are user settings, of application scope', sc);
      const notes = path.join(folder, 'notes.txt');
      await call('const d = await vscode.workspace.openTextDocument(vscode.Uri.file(arg)); await vscode.window.showTextDocument(d, { viewColumn: vscode.ViewColumn.Two, preserveFocus: false, preview: false }); return true;', notes);
      await sleep(500);
      await show(X);
      x.f = await pageOf(X);
      /* The pill under the box for what goes from the editor: its kind and its file's path, or ''. */
      const pill = () => x.f.evaluate(() => { const p = document.getElementById('ctxPill'); return p && !p.hidden && p.getClientRects().length ? `${p.className} ${p.title}` : ''; }).catch(() => '');
      const replies = () => x.f.evaluate(() => document.querySelectorAll('#log .msg.reply').length);
      const sendWord = async (word) => {
        const n = await replies();
        await x.f.fill('#input', `Reply with only the word ${word}.`);
        await x.f.press('#input', 'Enter');
        await until(() => x.f.evaluate((k) => (document.body.dataset.status === 'idle' && document.querySelectorAll('#log .msg.reply').length > k) || null, n).catch(() => null), 30000);
        await sleep(300);
        return lastReply(x.f);
      };
      const filePill = await until(async () => { const p = await pill(); return /ctx-file/.test(p) && /notes\.txt/.test(p) ? p : null; }, 10000);
      const withFile = await sendWord('ctxfile');
      await setting('agentTower.chat.attachOpenFile', false);
      const noPill = await until(async () => { const p = await pill(); return /notes\.txt/.test(p) ? null : (p || 'none'); }, 10000);
      const without = await sendWord('ctxnone');
      check(!!filePill && /notes\.txt reads: Some notes/.test(withFile) && !!noPill && !/notes\.txt reads/.test(without),
        "on, the OpenCode page names the file open beside it and a message goes with it; with agentTower.chat.attachOpenFile off, neither", { filePill, withFile, noPill, without });
      await setting('agentTower.chat.attachOpenFile', was.attachOpenFile === null ? undefined : was.attachOpenFile);
      await call('const e = vscode.window.visibleTextEditors.find((x) => x.document.uri.toString() === vscode.Uri.file(arg).toString()); if (!e) return false; e.selection = new vscode.Selection(0, 0, 0, 10); return true;', notes);
      const selPill = await until(async () => { const p = await pill(); return /ctx-selection/.test(p) ? p : null; }, 10000);
      const withSel = await sendWord('ctxsel');
      await setting('agentTower.chat.attachSelection', false);
      await sleep(800);
      const withoutSel = await sendWord('ctxnosel');
      check(!!selPill && /The selection notes\.txt:1 reads/.test(withSel) && !/The selection/.test(withoutSel),
        'a selection in that file goes with a message; with agentTower.chat.attachSelection off it does not', { selPill, withSel, withoutSel });
      await setting('agentTower.chat.attachSelection', was.attachSelection === null ? undefined : was.attachSelection);
      await closeText(notes);
    });

    // LM6. The commands of the / list, kept in the workspace's state.
    await part('LM6', async () => {
      await show(X);
      x.f = await pageOf(X);
      /* OpenCode lists its commands once its session has started (chat/src/opencode/index.js, a 'commands' event); the
         fake backend gives them with the session, so the page is given that event as the engine sends it. */
      const given = await ext('return api.test.dispatchTo(arg.id, arg.ev);', { id: X, ev: { type: 'commands', commands: OPENCODE_COMMANDS } });
      await x.f.fill('#input', '/');
      const listed = await until(() => x.f.evaluate(() => { const m = document.getElementById('menu'); return m && !m.hidden && /compact/.test(m.innerText) ? m.innerText : null; }).catch(() => null), 10000);
      await x.f.fill('#input', '');
      await x.f.press('#input', 'Escape').catch(() => {});
      const kept = await until(async () => { const v = await knownRecords(); return v && v.records['chat.knownCommands.opencode'] ? v : null; }, 20000);
      const rec = kept ? kept.records['chat.knownCommands.opencode'] : null;
      const names = rec && Array.isArray(rec.commands) ? rec.commands.map((c) => c && c.name) : [];
      check(given === true && !!listed && OPENCODE_COMMANDS.every((c) => names.includes(c.name)) && !!rec && samePath(rec.folder, folder) && Date.now() - Number(rec.savedAt) < 3600000,
        "the commands OpenCode lists for the / list are kept in the workspace's state, in a record for OpenCode with the folder it ran in", { given, listed: listed && listed.slice(0, 200), rec, read: kept ? null : await knownRecords() });
    });

    // LM7. The mark of a message sent once.
    await part('LM7', async () => {
      await show(X);
      x.f = await pageOf(X);
      await x.f.evaluate(() => window.localStorage.removeItem('agentTower.sentOnce'));
      const markOf = (f) => f.evaluate(() => window.localStorage.getItem('agentTower.sentOnce')).catch((e) => `unread: ${e.message}`);
      const before = await markOf(x.f);
      await x.f.fill('#input', 'Reply with only the word sentonce.');
      await x.f.press('#input', 'Enter');
      await answered(x.f, 'sentonce');
      const after = await markOf(x.f);
      const other = y && y.f ? await markOf(await pageOf(y.id, 5000).catch(() => y.f) || y.f) : null;
      const claude = await common.open(t, 'opencode-memory');
      let inClaude = null;
      if (claude) {
        inClaude = await markOf(claude.f);
        await claude.f.fill('#input', '/').catch(() => {});
        await until(() => claude.f.evaluate(() => { const m = document.getElementById('menu'); return m && !m.hidden ? true : null; }).catch(() => null), 10000);
        await claude.f.fill('#input', '').catch(() => {});
        await claude.close();
      }
      /* The Claude Code page's own commands, if its program listed them, are in a record of their own. */
      const recs = await until(async () => { const v = await knownRecords(); return v && v.records && v.records['chat.knownCommands.opencode'] ? v : null; }, 10000);
      const own = recs ? recs.records : {};
      const open = own['chat.knownCommands.opencode'];
      const others = Object.keys(own).filter((k) => k !== 'chat.knownCommands.opencode');
      console.log(`  note  opencode-memory: the workspace's state has the command records ${Object.keys(own).join(', ') || 'none'}`);
      check(!!open && others.every((k) => JSON.stringify(own[k].commands) !== JSON.stringify(open.commands)) && open.commands.every((c) => OPENCODE_COMMANDS.some((o) => o.name === c.name)),
        "each agent's commands have a record of their own: OpenCode's record holds only OpenCode's commands, and no other agent's record holds them", { keys: Object.keys(own), opencode: open && open.commands.map((c) => c.name), others: others.map((k) => [k, (own[k].commands || []).length]) });
      await show(X);
      x.f = await pageOf(X);
      await call('const d = await vscode.workspace.openTextDocument(vscode.Uri.file(arg)); await vscode.window.showTextDocument(d, { viewColumn: vscode.ViewColumn.Two, preserveFocus: false }); return true;', path.join(folder, 'README.md'));
      await sleep(800);
      const hint = await x.f.evaluate(() => { const k = document.querySelector('.input-hint-keys'); return k && k.getClientRects().length ? k.textContent : ''; }).catch(() => '');
      await closeText(path.join(folder, 'README.md'));
      check(before === null && after === 'true', "a message sent from an OpenCode page sets agentTower.sentOnce in the page's local storage", { before, after });
      check(other === 'true' && inClaude === 'true', "another OpenCode page and a Claude Code page read the same mark", { other, claude: inClaude });
      check(/to focus$/.test(hint), "with the page unfocused, the box hint names the key that focuses the box", hint);
    });

    // LM8. A folded permission request.
    await part('LM8', async () => {
      await show(X);
      x.f = await pageOf(X);
      await x.play([...asking(1), { type: 'text', delta: 'The first request is answered.' }], null, 'Ask for the first edit.');
      const xAsk = await until(() => x.f.$(`${OPEN_ASK} .perm-fold`), 15000);
      await xAsk.click();
      const folded = (f) => f.evaluate((sel) => { const p = document.querySelector(sel); return p ? p.classList.contains('folded') : null; }, OPEN_ASK).catch(() => null);
      const xFolded = await until(async () => ((await folded(x.f)) === true ? true : null), 5000);
      await show(y.id);
      y.f = await pageOf(y.id);
      await y.play([...asking(2), { type: 'text', delta: 'The second request is answered.' }], null, 'Ask for the second edit.');
      const yAsk = await until(() => y.f.$(`${OPEN_ASK} .perm-fold`), 15000);
      const yFolded = yAsk ? await folded(y.f) : null;
      await show(X);
      x.f = await pageOf(X);
      const xBack = await folded(x.f);
      await x.f.evaluate(() => { window.__mmBefore = true; });
      await call('await vscode.commands.executeCommand("workbench.action.webview.reloadWebviewAction"); return true;');
      x.f = await until(async () => {
        const f = await frameWith(page, '#input', 5000, X).catch(() => null);
        return f && await f.evaluate((sel) => !window.__mmBefore && !!document.querySelector(sel), OPEN_ASK).catch(() => false) ? f : null;
      }, 30000);
      const xReloaded = x.f ? await until(async () => ((await folded(x.f)) === true ? true : null), 10000) : null;
      check(!!xFolded && yFolded === false && xBack === true && xReloaded === true,
        "a permission request folded in one conversation stays folded there when the tab is shown again and its page reloads, and another conversation's is not folded",
        { folded: xFolded, other: yFolded, shownAgain: xBack, reloaded: xReloaded });
      await away();
      await shot('mem-01-folded-request', { features: ['folded permission request kept'], part: EDITOR,
        expect: 'An OpenCode conversation whose last rows are an edit_file row of memo-1.js with its one-line change, then right above the message box a raised permission card folded to its one title row "Make this edit to memo-1.js?" with a small arrow at its right pointing up; no answers or View diff under that title.' });
      if (x.f) {
        await x.f.click(`${OPEN_ASK} .perm-fold`).catch(() => {});
        await x.f.click(`${OPEN_ASK} button[data-decision="allowOnce"]`).catch(() => {});
        await answered(x.f, 'The first request is answered.');
      }
      await show(y.id);
      y.f = await pageOf(y.id);
      await y.f.click(`${OPEN_ASK} button[data-decision="allowOnce"]`).catch(() => {});
      await answered(y.f, 'The second request is answered.');
    });

    // LM9. A call's card and a thinking row opened.
    await part('LM9', async () => {
      await show(X);
      x.f = await pageOf(X);
      await x.play([{ type: 'reasoning', delta: 'Think about the files first.', replyId: 'mm-think' }, { wait: 100 },
        { type: 'toolCall', id: 'mm-ls', name: 'bash', input: { command: 'ls', description: 'List the files' } }, { wait: 100 },
        { type: 'toolResult', id: 'mm-ls', content: 'a.txt\nb.txt\nc.txt', isError: false }], 'The files are a, b and c.', 'List the files and think first.');
      await x.ended('The files are a, b and c.');
      const opened = () => x.f.evaluate(() => {
        const card = [...document.querySelectorAll('#log .tool')].pop();
        const think = [...document.querySelectorAll('#log details.reasoning')].pop();
        return { card: card ? card.classList.contains('open') : null, think: think ? think.open : null };
      }).catch(() => null);
      /* Each as the page first draws it; then each is toggled. */
      const first = await opened();
      await x.f.evaluate(() => { const c = [...document.querySelectorAll('#log .tool')].pop(); if (c) c.querySelector('.tool-head').click(); });
      await x.f.evaluate(() => { const d = [...document.querySelectorAll('#log details.reasoning')].pop(); if (d) d.querySelector('summary').click(); });
      const turned = (o) => !!o && !!first && o.card === !first.card && o.think === !first.think;
      const open = await until(async () => { const o = await opened(); return turned(o) ? o : null; }, 5000);
      await show(y.id);
      await sleep(600);
      await show(X);
      x.f = await pageOf(X);
      const shownAgain = await opened();
      await x.f.evaluate(() => { window.__mmBefore2 = true; });
      await call('await vscode.commands.executeCommand("workbench.action.webview.reloadWebviewAction"); return true;');
      x.f = await until(async () => {
        const f = await frameWith(page, '#input', 5000, X).catch(() => null);
        return f && await f.evaluate(() => !window.__mmBefore2 && document.querySelectorAll('#log .tool').length > 0).catch(() => false) ? f : null;
      }, 30000);
      await sleep(500);
      const reloaded = x.f ? await opened() : null;
      console.log(`  note  opencode-memory: the page draws the call's card ${first && first.card ? 'open' : 'closed'} and the thinking row ${first && first.think ? 'open' : 'closed'} at first`);
      check(!!first && first.card !== null && first.think !== null && !!open && turned(shownAgain),
        "a call's card and a thinking row keep their open or closed state when the tab is shown again after another tab", { first, turned: open, shownAgain });
      check(!!reloaded && reloaded.card === first.card && reloaded.think === first.think, 'and after a page reload they are back to how the page first draws them', { first, reloaded });
    });

    // LM10. The log's scroll.
    await part('LM10', async () => {
      const sc = await scopes(['agentTower.chat.scrollToBottomOnSend', 'agentTower.chat.pinPrompt']);
      check(Object.values(sc).every((s) => s === 'application'), 'agentTower.chat.scrollToBottomOnSend and agentTower.chat.pinPrompt are of application scope', sc);
      await show(X);
      x.f = await pageOf(X);
      const scroll = () => x.f.evaluate(() => { const l = document.getElementById('log'); return { top: Math.round(l.scrollTop), end: Math.round(l.scrollHeight - l.scrollTop - l.clientHeight) }; });
      await x.f.evaluate(() => { const l = document.getElementById('log'); l.scrollTop = Math.round(l.scrollHeight / 3); l.dispatchEvent(new Event('scroll')); });
      await sleep(500);
      const set = await scroll();
      await show(y.id);
      await sleep(800);
      await show(X);
      x.f = await pageOf(X);
      await sleep(500);
      const back = await scroll();
      console.log(`  note  opencode-memory: the log scrolled to ${set.top}px is at ${back.top}px with its tab shown again`);
      check(set.end > 100 && Math.abs(back.top - set.top) <= 2, 'the log stays scrolled where it was when the tab is shown again after another tab', { set, back });
      await setting('agentTower.chat.scrollToBottomOnSend', false);
      await sleep(500);
      await x.f.evaluate(() => { const l = document.getElementById('log'); l.scrollTop = Math.round(l.scrollHeight / 3); l.dispatchEvent(new Event('scroll')); });
      await sleep(400);
      const up = await scroll();
      await x.f.fill('#input', 'Reply with only the word stayup.');
      await x.f.press('#input', 'Enter');
      await answered(x.f, 'stayup');
      await sleep(300);
      const stayed = await scroll();
      await setting('agentTower.chat.scrollToBottomOnSend', was.scrollToBottomOnSend === null ? undefined : was.scrollToBottomOnSend);
      await sleep(500);
      await x.f.evaluate(() => { const l = document.getElementById('log'); l.scrollTop = Math.round(l.scrollHeight / 3); l.dispatchEvent(new Event('scroll')); });
      await sleep(400);
      await x.f.fill('#input', 'Reply with only the word godown.');
      await x.f.press('#input', 'Enter');
      await answered(x.f, 'godown');
      await sleep(500);
      const down = await scroll();
      check(Math.abs(stayed.top - up.top) <= 2 && stayed.end > 100 && down.end <= 2,
        'with agentTower.chat.scrollToBottomOnSend off, a message sent from a log scrolled up leaves it there; on, the log goes to its end', { up, stayed, down });
    });

    // LM11, LM12. A reply's bookmark across a closed tab and a reload; a tab behind another after a reload.
    await part('LM11', async () => {
      await show(X);
      x.f = await pageOf(X);
      const mark = (f) => f.evaluate(() => { const b = [...document.querySelectorAll('#log .msg.reply .reply-mark')].pop(); return b ? b.getAttribute('aria-pressed') : null; }).catch(() => null);
      await x.f.evaluate(() => { const b = [...document.querySelectorAll('#log .msg.reply .reply-mark')].pop(); if (b) b.click(); });
      const on = await until(async () => ((await mark(x.f)) === 'true' ? true : null), 5000);
      await sleep(500);
      await closeTab(X);
      await gone(X);
      await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;');
      await openIt(X);
      x.f = await pageOf(X);
      await until(() => x.f.evaluate(() => document.querySelectorAll('#log .msg.reply .reply-mark').length > 0 || null).catch(() => null), 10000);
      await sleep(500);
      const reopened = await mark(x.f);
      const pressed = await x.f.evaluate(() => [...document.querySelectorAll('#log .reply-mark')].filter((b) => b.getAttribute('aria-pressed') === 'true').length).catch(() => null);
      const kept = await ext('return api.test.keptBookmarks(arg);', X).catch(() => null);
      console.log(`  note  opencode-memory: the bookmark after the tab was closed and the conversation opened again: ${reopened}`);
      check(on === true && reopened === 'true', "a reply's bookmark is still there after the conversation's tab is closed and the conversation opened again", { on, reopened });
      check(pressed === 1 && Array.isArray(kept) && kept.length === 1, 'and it is there once: one reply shows it, and the conversation keeps one bookmark', { pressed, kept });
      if (reopened !== 'true') await x.f.evaluate(() => { const b = [...document.querySelectorAll('#log .msg.reply .reply-mark')].pop(); if (b) b.click(); });
      await until(async () => ((await mark(x.f)) === 'true' ? true : null), 5000);
      await sleep(500);
      const xScroll = await x.f.evaluate(() => { const l = document.getElementById('log'); l.scrollTop = Math.round(l.scrollHeight / 3); l.dispatchEvent(new Event('scroll')); return Math.round(l.scrollTop); });
      await sleep(500);
      /* Y's tab goes behind X's, in the same group, for LM12. */
      await call('await vscode.commands.executeCommand("workbench.action.closeOtherEditors"); return true;').catch(() => {});
      await openIt(y.id);
      await sleep(500);
      await show(X);
      await sleep(800);
      await reloaded();
      await ext('return api.test.startTabs ? api.test.startTabs() : true;', undefined, 60000).catch(() => null);
      x.f = await pageOf(X, 40000);
      await until(() => x.f.evaluate(() => document.querySelectorAll('#log .msg.reply .reply-mark').length > 0 || null).catch(() => null), 15000);
      await sleep(800);
      const afterReload = await mark(x.f);
      const scrollAfter = await x.f.evaluate(() => { const l = document.getElementById('log'); return { top: Math.round(l.scrollTop), end: Math.round(l.scrollHeight - l.scrollTop - l.clientHeight) }; });
      console.log(`  note  opencode-memory: after a reload the bookmark is ${afterReload}; the log scrolled to ${xScroll}px opens at ${scrollAfter.top}px, ${scrollAfter.end}px from its end`);
      check(afterReload === 'true', "a reply's bookmark is still there after a reload of the window", afterReload);
      check(scrollAfter.end <= 2, 'after a reload of the window the log opens at its end, not where it was scrolled', { before: xScroll, after: scrollAfter });
      await away();
      await shot('mem-02-bookmark-after-reload', { features: ['bookmark across a reload'], part: EDITOR,
        expect: 'An OpenCode conversation after a reload of the window, scrolled to its end; under its last reply the Copy and Bookmark buttons, the Bookmark one filled in as pressed.' });

      // LM12.
      const sc = await call(`const p = vscode.extensions.getExtension(${JSON.stringify(ID)}).packageJSON;
        return Object.keys(Object.assign({}, ...[].concat(p.contributes.configuration).map((c) => c.properties || {}))).filter((k) => /restored|loadRestored/i.test(k));`);
      await sleep(5000);
      const pages = await ext('return api.test.chatPages();').catch(() => null);
      const listed = ((await tabs()) || []).map((z) => z.id);
      check(!sc.length && listed.includes(y.id) && Array.isArray(pages) && !pages.includes(y.id) && pages.includes(X),
        'after a reload of the window a chat tab behind another has no page until it is shown, and no setting loads such tabs at once', { settings: sc, tabs: listed, pages });
      await show(y.id);
      y.f = await pageOf(y.id);
      check(!!y.f, 'shown, it builds its page', { id: y.id });
    });

    // LM13. /new twice from the page, New Conversation once and twice.
    await part('LM13', async () => {
      await show(X);
      await call('await vscode.commands.executeCommand("workbench.action.closeOtherEditors"); return true;').catch(() => {});
      x.f = await pageOf(X);
      const ids = async () => ((await tabs()) || []).map((z) => z.id);
      const before = await ids();
      /* Two /new from the page in one go, before the first has started its conversation: typed, and taken from the /
         menu with Enter, as the user does it (a bare /new submitted past the menu goes to the agent as words). */
      const typed = await x.f.evaluate(() => {
        const box = document.getElementById('input');
        const said = [];
        for (let i = 0; i < 2; i++) {
          box.focus();
          box.value = '/new';
          box.setSelectionRange(4, 4);
          box.dispatchEvent(new Event('input', { bubbles: true }));
          const menu = document.getElementById('menu');
          const lit = menu && !menu.hidden ? ((menu.querySelector('.active, [aria-selected="true"]') || {}).textContent || '').trim().slice(0, 40) : null;
          box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true, cancelable: true }));
          said.push({ lit, left: box.value });
        }
        return said;
      });
      await until(async () => ((await ids()).length > before.length ? true : null), 20000);
      await sleep(4000);
      const twice = (await ids()).filter((z) => !before.includes(z));
      console.log(`  note  opencode-memory: /new sent twice opened ${twice.length} conversations`);
      check(twice.length === 1, 'two /new commands sent before the first new conversation has started open only one conversation', { opened: twice, typed });
      for (const z of twice) await closeTab(z);
      const b2 = await ids();
      await call('return vscode.commands.executeCommand("agentTower.chat.newConversation");');
      await until(async () => ((await ids()).length > b2.length ? true : null), 20000);
      await sleep(3000);
      const once = (await ids()).filter((z) => !b2.includes(z));
      for (const z of once) await closeTab(z);
      const b3 = await ids();
      await call('await Promise.all([vscode.commands.executeCommand("agentTower.chat.newConversation"), vscode.commands.executeCommand("agentTower.chat.newConversation")]); return true;');
      await until(async () => ((await ids()).length >= b3.length + 2 ? true : null), 30000);
      await sleep(3000);
      const two = (await ids()).filter((z) => !b3.includes(z));
      for (const z of two) await closeTab(z);
      check(once.length === 1 && two.length === 2, 'New Conversation run once starts one conversation, run twice two', { once, twice: two });
    });

    // LM14. A model picked just before the window reloads.
    await part('LM14', async () => {
      /* What Agent Tower keeps as OpenCode's last pick, which new OpenCode conversations start on
         (src/engines/start-choice.js KEPT_FILE), and the time it was written. */
      const keptFile = path.join(chatHome, 'new-conversations.json');
      const kept = () => { try { return { model: JSON.parse(fs.readFileSync(keptFile, 'utf8')).opencode.model || '', at: fs.statSync(keptFile).mtimeMs }; } catch (_) { return { model: '', at: 0 }; } };
      const current = (f) => f.evaluate(() => document.getElementById('model').dataset.current).catch(() => '');
      const menuOpen = async (f) => { if (await f.evaluate(() => document.getElementById('modelMenu').hidden)) await f.click('#model'); };
      const firstRecent = (f) => f.evaluate(() => { const r = document.querySelector('#modelMenu .model-recent:not([hidden]) .model-recent-row'); return r ? r.dataset.recentModel : ''; });
      const other = (m) => (m === 'fake/fake-large' ? 'fake/fake-small' : 'fake/fake-large');
      const setBefore = await globalOf(OC_MODEL);
      /* With the model setting empty, a model picked on a page is the one new conversations start on. */
      await setting(OC_MODEL, undefined);
      try {
        await show(X);
        await call('await vscode.commands.executeCommand("workbench.action.closeOtherEditors"); return true;').catch(() => {});
        x.f = await pageOf(X);
        /* First the page's model becomes the one kept as the last pick, once nothing else has been picked for a moment
           (chat/src/host/recent-models.js PICK_QUIET_MS), so that the next pick changes both. */
        const a = other(await current(x.f));
        await pickModel(x.f, a);
        await until(async () => ((await current(x.f)) === a ? true : null), 15000);
        const settled = await until(() => (kept().model === a ? true : null), 15000);
        await until(async () => { await menuOpen(x.f); return (await firstRecent(x.f)) === a ? true : null; }, 15000);
        await page.keyboard.press('Escape').catch(() => {});
        const b = other(a);
        const asked = Date.now();
        await pickModel(x.f, b);
        await until(async () => ((await current(x.f)) === b ? true : null), 15000);
        const shown = Date.now();
        await reloaded();
        await ext('return api.test.startTabs ? api.test.startTabs() : true;', undefined, 60000).catch(() => null);
        x.f = await pageOf(X, 40000);
        const after = kept();
        const recent = await until(async () => { await menuOpen(x.f); const r = await firstRecent(x.f); return r || null; }, 15000);
        await page.keyboard.press('Escape').catch(() => {});
        const timing = { pickedToShownMs: shown - asked, keptAfterShownMs: after.at ? Math.round(after.at - shown) : null };
        console.log(`  note  opencode-memory: picked ${b} ${timing.pickedToShownMs} ms before the page showed it; after the reload the kept pick is ${after.model || 'none'} (written ${timing.keptAfterShownMs} ms after it showed) and Recent models starts with ${recent || 'nothing'}`);
        check(!!settled && after.model === b, 'a model picked on a page just before the window reloads is the one new OpenCode conversations start on after the reload', { picked: b, kept: after.model, before: a, timing });
        check(recent === b, 'and it is first in Recent models after the reload', { picked: b, recent, timing });
      } finally {
        await setting(OC_MODEL, setBefore === null ? undefined : setBefore).catch(() => {});
      }
    });
  } finally {
    for (const [k, v] of Object.entries(was)) await setting(`agentTower.chat.${k}`, v === null ? undefined : v).catch(() => {});
    if (y) await y.close();
    await x.close();
  }
}

module.exports = { run };
