// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A message typed and sent with Enter as soon as a new conversation's tab shows its message box, for
 * test/vscode/chat/run.js on the fake backend. The step finds the new tab's page the moment the box is in it, which is
 * before the page's scripts have run or before the page has heard the host's commands and settings, and at once
 * types and presses Enter, a new tab each round:
 *
 *  - in a Claude Code conversation on the stand-in claude program (helper/claude-stand-in.js), started at once in some
 *    rounds and three seconds late (CLAUDE_STAND_IN_START_MS) in the others: the message reaches the program, shows in
 *    the conversation and leaves the box empty, with no new line kept in it and no note that it was not sent;
 *  - /tasks in a Claude Code conversation: the Agent map opens, as the page's own command, and the program gets no
 *    message;
 *  - in an OpenCode conversation on the fake backend: "Say: <words>" shows and is answered with the words.
 *
 * Where Enter came, before the page's scripts ran, before it heard the host or after, is up to how fast the window is;
 * each kind runs until one of its rounds came before the scripts ran, or its last round, and a note says where each
 * came. The tab is closed after each round and the channel setting put back at the end.
 */
const fs = require('fs');
const path = require('path');

const STAND_IN = path.join(__dirname, '..', 'helper', 'claude-stand-in.js');
const EDITOR = '#workbench\\.parts\\.editor';
const LATE_MS = 3000;
const NOT_SENT = /wasn.t sent|weren.t sent/;

/* In the page, at once: whether its scripts have all run. */
const scriptsRan = () => document.readyState !== 'loading';
/* In the page: keeps the type of each message the host posts from now on, to tell whether Enter came before the page
   had heard the host's settings. */
function hear() {
  if (window.__b44Heard) return;
  const heard = [];
  window.__b44Heard = heard;
  window.addEventListener('message', (e) => heard.push(String((e.data || {}).type || '')));
}
/* In the page: the box, what the log says, the note under it, the Agent map and what the page has heard. */
function pageNow() {
  const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  const bg = document.getElementById('background');
  const note = document.getElementById('note');
  const dlg = bg ? bg.querySelector('.map-dialog') : null;
  return { value: (document.getElementById('input') || { value: null }).value, log: text(document.getElementById('log')),
    users: [...document.querySelectorAll('#log .msg.user')].map(text), replies: [...document.querySelectorAll('#log .msg.reply')].map(text),
    note: note && !note.hidden ? text(note) : '', status: document.body.dataset.status || '',
    map: !!bg && !bg.hidden && bg.open, mapCards: dlg ? [...dlg.querySelectorAll('.map-card')].map(text) : [],
    heard: (window.__b44Heard || []).slice(0, 80) };
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, sleep, folder, root } = t;
  const setting = (key, value) => call('await vscode.workspace.getConfiguration().update(arg.key, arg.value, vscode.ConfigurationTarget.Global); return true;', { key, value });
  const was = await call('return vscode.workspace.getConfiguration().inspect("agentTower.chat.claude.channels").globalValue;');
  const log = path.join(root, 'b44-earlysend-stand-in.jsonl');
  const received = () => { try { return fs.readFileSync(log, 'utf8').trim().split('\n').map((l) => JSON.parse(l)).filter((l) => typeof l.received === 'string').map((l) => l.received); } catch (_) { return []; } };
  const trust = await call(`const e = vscode.extensions.getExtension("xnervwang.agent-tower");
    const t = require(require("path").join(e.extensionPath, "src", "engines", "claude", "trust.js")).trustFolder(arg);
    return { trusted: t.trusted };`, folder);
  if (!check(!!trust && trust.trusted, 'early send: the workspace folder is trusted for Claude Code, as Claude Code records it', trust)) return;
  /* The conversations whose pages are open already, so that a new one is told from them. */
  const known = new Set();
  for (const fr of page.frames()) {
    try { const id = await fr.evaluate(() => document.body.dataset.conversation || ''); if (id) known.add(id); } catch (_) { /* no page */ }
  }
  /* The page of a tab of `agent` opened since, as soon as its box is in it. */
  const fresh = async (agent) => {
    for (const fr of page.frames()) {
      try {
        const id = await fr.evaluate((a) => (document.getElementById('input') && document.body.dataset.agent === a ? document.body.dataset.conversation || '' : ''), agent);
        if (id && !known.has(id)) return { fr, id };
      } catch (_) { /* not ready */ }
    }
    return null;
  };
  const closeTab = (id) => call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg)); return true;', id).catch(() => false);
  let startMs = -1;
  const channel = async (ms) => {
    if (ms === startMs) return;
    await setting('agentTower.chat.claude.channels', [{ name: 'Stand-in', program: process.execPath, args: [STAND_IN],
      env: { CLAUDE_STAND_IN_LOG: log, ...(ms ? { CLAUDE_STAND_IN_START_MS: String(ms) } : {}) } }]);
    startMs = ms;
    await sleep(300);
  };
  /*
   * One round: a new tab of `agent` opened with `command`, `text` typed and sent with Enter at once. Resolves to
   * { f, id, when } (when Enter came: 'before the scripts ran', 'before the host's settings' or 'after'), or null with a
   * failed check.
   */
  const round = async (label, agent, command, text) => {
    const opening = call(`return vscode.commands.executeCommand(${JSON.stringify(command)});`).catch(() => null);
    const got = await until(() => fresh(agent), 30000, 20);
    if (!got) { await opening; check(false, `early send: ${label} opens a new ${agent} tab with its page`); return null; }
    known.add(got.id);
    const f = got.fr;
    await f.evaluate(hear).catch(() => {});
    await f.fill('#input', text);
    await f.press('#input', 'Enter');
    const ran = await f.evaluate(scriptsRan).catch(() => true);
    const heard = ran ? (await f.evaluate(() => (window.__b44Heard || []).slice()).catch(() => [])) : [];
    await opening;
    return { f, id: got.id, when: !ran ? 'before the scripts ran' : heard.includes('composer') ? 'after' : "before the host's settings" };
  };
  const where = [];
  const kinds = [
    { kind: 'claude', most: 6, least: 2 },
    { kind: 'tasks', most: 4, least: 1 },
    { kind: 'opencode', most: 4, least: 1 },
  ];
  try {
    for (const { kind, most, least } of kinds) {
      let early = false;
      let pictured = false;
      for (let n = 1; n <= most && !(early && n > least); n++) {
        const last = n === most;
        if (kind === 'claude') {
          await channel(n % 2 ? 0 : LATE_MS);
          const words = `Early message ${n}`;
          const before = received().length;
          const r = await round(`Claude Code round ${n}`, 'Claude Code', 'agentTower.chat.newClaudeConversation', words);
          if (!r) continue;
          const reached = await until(() => (received().slice(before).includes(words) ? true : null), 30000, 100);
          const ended = await until(async () => { const s = await r.f.evaluate(pageNow); return s.status === 'idle' && s.log.includes('All three calls ran.') ? s : null; }, 30000, 200);
          const s = ended || await r.f.evaluate(pageNow);
          check(!!reached && s.users.some((u) => u.includes(words)) && s.value === '' && !NOT_SENT.test(s.note),
            `early send: a Claude Code message typed and sent with Enter as soon as a new tab shows its box reaches the program, shows in the conversation and leaves the box empty (round ${n}, the program started ${startMs ? 'three seconds late' : 'at once'})`,
            { when: r.when, reached: !!reached, page: s, received: received().slice(before) });
          where.push(`claude ${n}: ${r.when}${startMs ? ', program late' : ''}`);
          if (r.when === 'before the scripts ran') early = true;
          if (!pictured && (r.when === 'before the scripts ran' || last)) {
            pictured = true;
            await shot('b44-early-claude', { features: ['chat-early-send'], part: EDITOR,
              expect: `A Claude Code chat tab whose conversation starts with your message "${words}", then the stand-in's turn: "I will list the source folder, read the README and ask a subagent to look around.", rows for Bash, Read and Agent, and the closing "All three calls ran." on a line that starts with its time and grey figures. The tab is named after the message. The message box under it is empty, showing its "Ask Claude" placeholder, and the send button is dimmed. There is no note that the message was not sent, the words are not left in the box, and the box has no empty line in it.` });
          }
          await closeTab(r.id);
        } else if (kind === 'tasks') {
          await channel(0);
          const before = received().length;
          const r = await round(`/tasks round ${n}`, 'Claude Code', 'agentTower.chat.newClaudeConversation', '/tasks');
          if (!r) continue;
          const opened = await until(async () => { const s = await r.f.evaluate(pageNow); return s.map ? s : null; }, 15000, 100);
          await sleep(1500);
          const s = await r.f.evaluate(pageNow);
          const toProgram = received().slice(before);
          check(!!opened && s.map && !toProgram.includes('/tasks') && !s.users.length && s.value === '',
            `early send: /tasks typed and sent with Enter as soon as a new Claude Code tab shows its box opens the Agent map and sends the program nothing (round ${n})`,
            { when: r.when, page: s, received: toProgram });
          where.push(`tasks ${n}: ${r.when}`);
          if (r.when === 'before the scripts ran') early = true;
          if (!pictured && (r.when === 'before the scripts ran' || last)) {
            pictured = true;
            await shot('b44-early-tasks', { features: ['chat-early-send'], part: EDITOR,
              expect: 'A Claude Code chat tab with the Agent map open near its top: the title "Agent map", a close cross, and with no section heading one row "This session" whose second line starts with "Main agent". Behind the map the conversation is empty: no message "/tasks" and no reply of the stand-in. The message box is empty.' });
          }
          await closeMap(r);
        } else {
          const words = `Early reply ${n}`;
          const r = await round(`OpenCode round ${n}`, 'OpenCode', 'agentTower.chat.newConversation', `Say: ${words}`);
          if (!r) continue;
          const answered = await until(async () => { const s = await r.f.evaluate(pageNow); return s.status === 'idle' && s.replies.some((x) => x.includes(words)) ? s : null; }, 30000, 200);
          const s = answered || await r.f.evaluate(pageNow);
          check(!!answered && s.users.some((u) => u.includes(`Say: ${words}`)) && s.value === '' && !NOT_SENT.test(s.note),
            `early send: an OpenCode message typed and sent with Enter as soon as a new tab shows its box shows in the conversation, is answered and leaves the box empty (round ${n})`,
            { when: r.when, page: s });
          where.push(`opencode ${n}: ${r.when}`);
          if (r.when === 'before the scripts ran') early = true;
          if (!pictured && (r.when === 'before the scripts ran' || last)) {
            pictured = true;
            await shot('b44-early-opencode', { features: ['chat-early-send'], part: EDITOR,
              expect: `An OpenCode chat tab whose conversation has your message "Say: ${words}" and under it the reply "${words}". The message box is empty, showing its placeholder. There is no note that the message was not sent, and the words are not left in the box.` });
          }
          await closeTab(r.id);
        }
        await sleep(300);
      }
    }
  } finally {
    console.log(`  note  early send: where each Enter came: ${where.join('; ') || 'none'}`);
    await setting('agentTower.chat.claude.channels', was).catch(() => {});
  }

  /* The map's tab closes with its map open. */
  async function closeMap(r) {
    await r.f.click('#background .map-close').catch(() => {});
    await closeTab(r.id);
  }
}

module.exports = { run };
