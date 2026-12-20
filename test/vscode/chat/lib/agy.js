// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Antigravity conversations in a window of test/vscode/chat/run.js, on the stand-in agy (test/fake-agy.js): the
 * channel of agentTower.chat.antigravity.channels that runs it as `node test/fake-agy.js`, its environment choosing
 * what it plays (FAKE_AGY_* as the file's head lists them), and the pages of its conversations. A prompt's first word
 * names what its turn does (text, tools, permission, form, steer, hold); FAKE_AGY_LOG gets each line agy reads.
 *
 * kit(t) on { page, call, until } gives:
 *   channel(env)     the setting with that one channel, `env` its environment; FAKE_AGY_FIRST is set unless `env` has
 *                    it, so that no two stand-ins of a run give a conversation the same id
 *   was()            the setting as it is before the step, for putBack(was)
 *   open()           New Antigravity Conversation: { id, f } of its tab and page, id '' when none opened
 *   pageOf(id)       the chat page of conversation `id`, whichever frame it is in
 *   answered(words)  the Antigravity page that shows your message `words` and a reply after it, or null
 *   send(f, words)   types `words` into the box of page `f` and sends them with Enter
 *   read(log)        the messages agy read, parsed, from FAKE_AGY_LOG `log`
 *   prompts(log)     the words of each session/prompt agy read
 *   tabs()           the chat tabs: { id, label, active }
 *   close(id)        closes the tab of conversation `id`
 *
 * And for a supervisor (lead(call, ...)): Agent Tower's list of every conversation kept current, each conversation's
 * source id there, and the supervisors' table of this window's Agent Tower written as the Supervisor panel writes it,
 * one lead managing the conversations it names; unlead(call) empties it.
 */
const fs = require('fs');
const path = require('path');
const { helpers } = require('./window');

const FAKE_AGY = path.join(__dirname, '..', '..', '..', 'fake-agy.js');
const SETTING = 'agentTower.chat.antigravity.channels';
const VIEW = 'agentTower.chat.chat';
const NAME = 'Antigravity';

function read(log) {
  let text = '';
  try { text = fs.readFileSync(log, 'utf8'); } catch (_) { return []; }
  return text.split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch (_) { return {}; } });
}
const prompts = (log) => read(log).filter((m) => m.method === 'session/prompt')
  .map((m) => ((m.params && m.params.prompt) || []).map((b) => (b && b.type === 'text' ? b.text : '')).join(''));

const CORE = 'const e = vscode.extensions.getExtension("xnervwang.agent-tower"); const ap = (e.isActive ? e.exports : await e.activate()).agentTower;';
/* Agent Tower keeps allConversations() current only while something listens. */
const LISTEN = `${CORE} const g = globalThis.__agentTowerAgyTest = globalThis.__agentTowerAgyTest || {};
  if (!g.sub) g.sub = ap.onDidChangeAllConversations(() => {}); return true;`;
const UNLISTEN = 'const g = globalThis.__agentTowerAgyTest; if (g && g.sub) { g.sub.dispose(); g.sub = null; } return true;';
/* The conversation `id` as Agent Tower lists it: { sourceId, steward, title }, or null. */
const listed = (call, id) => call(`${CORE} const c = ap.allConversations().find((x) => x.sessionId === arg);
  return c ? { sourceId: c.sourceId, steward: c.steward === true, title: c.title } : null;`, id);
/* Agent Tower's supervisors' table in this window's home (src/supervisors/window.js). */
const tableFile = async (call) => path.join(await call('const p = require("path"), os = require("os"); return p.join(process.env.AGENT_WORK_PLAN_HOME || p.join(os.homedir(), ".agent-work-plan"), "supervisors");'), 'stewards.json');
/* Writes the table: `lead` ({ key, title }) managing each of `managed` ([{ key, name, plan }]). */
async function lead(call, { key, title }, managed) {
  const at = Date.now();
  const file = await tableFile(call);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  require('../../../../src/files').writeAtomic(file, JSON.stringify({ version: 5,
    stewards: { [key]: { manages: managed.map((m) => m.key), at, title, names: Object.fromEntries(managed.map((m) => [m.key, m.name])), paths: Object.fromEntries(managed.map((m) => [m.key, m.plan])) } },
    leads: Object.fromEntries(managed.map((m) => [m.key, { lead: key, term: 1, at, why: 'first' }])), tickets: {} }));
}
async function unlead(call) {
  const file = await tableFile(call);
  if (fs.existsSync(file)) require('../../../../src/files').writeAtomic(file, JSON.stringify({ version: 5, stewards: {}, leads: {}, tickets: {} }));
}

/* A number for the first conversation of a stand-in started now, well apart from any other's: the time in tenths of a
   second, times a thousand, within the twelve digits of idOf. */
const firstId = () => String((Math.floor(Date.now() / 100) % 1e8) * 1000 + 1);

function kit(t) {
  const { page, call, until } = t;
  const { setting } = helpers(call);
  const tabs = () => call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.viewType === "${VIEW}")
    .map((x) => ({ id: x.input.uri.path.split("/")[1], label: x.label, active: x.isActive }));`);
  const pageOf = async (id) => {
    for (const f of page.frames()) {
      try { if (await f.evaluate((x) => !!document.getElementById('input') && document.body.dataset.conversation === x, id)) return f; } catch (_) { /* not ready */ }
    }
    return null;
  };
  const answered = async (words) => {
    for (const f of page.frames()) {
      try {
        if (await f.evaluate((x) => document.body.dataset.agent === x.name && !!document.getElementById('input')
          && [...document.querySelectorAll('#log .msg.user .bubble')].some((b) => b.textContent.includes(x.words)) && !!document.querySelector('#log .msg.reply'),
        { name: NAME, words })) return f;
      } catch (_) { /* not ready */ }
    }
    return null;
  };
  return {
    setting, tabs, pageOf, answered, read, prompts,
    channel: (env = {}) => setting('agentTower.chat.antigravity.channels', [{ name: 'Stand-in agy', program: process.execPath, args: [FAKE_AGY], env: { FAKE_AGY_FIRST: firstId(), ...env } }]),
    was: () => call(`return vscode.workspace.getConfiguration().inspect("${SETTING}").globalValue;`),
    putBack: (was) => setting('agentTower.chat.antigravity.channels', was),
    open: async () => {
      const known = ((await tabs()) || []).map((x) => x.id);
      await call('return vscode.commands.executeCommand("agentTower.chat.newAntigravityConversation");');
      const id = await until(async () => { const x = ((await tabs()) || []).find((y) => y.active && !known.includes(y.id)); return x ? x.id : null; }, 30000);
      if (!id) return { id: '', f: null };
      return { id, f: await until(() => pageOf(id), 30000) };
    },
    send: async (f, words) => { await f.fill('#input', words); await f.press('#input', 'Enter'); },
    close: (id) => (id ? call(`await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg)); return true;`, id).catch(() => false) : false),
  };
}

module.exports = { kit, read, prompts, lead, unlead, listed, LISTEN, UNLISTEN, CORE, FAKE_AGY, SETTING, NAME };
