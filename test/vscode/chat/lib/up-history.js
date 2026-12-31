// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Up in the message box of a new Claude Code conversation (step claude-up-history) or a new OpenCode conversation (step
 * opencode-up-history) brings back what was typed before in another conversation of the same kind, never what was
 * typed in a conversation of the other kind (src/host/prompt-recall.js, media/prompt-recall.js), for
 * test/vscode/chat/run.js. Claude Code runs on the stand-in claude program (helper/claude-stand-in.js), OpenCode on the
 * fake backend.
 *
 *   UH1  a message is sent in a Claude Code conversation and one in an OpenCode conversation; for the OpenCode step,
 *        OpenCode's own prompt history (the file its terminal UI keeps) has a prompt typed there, a command only its
 *        terminal UI has and a shell command;
 *   UH2  in a new conversation of the step's kind, Up in the empty box brings back the message sent in the other
 *        conversation of its kind; Up again and again goes through older ones, none of them the message sent in the
 *        conversation of the other kind; for OpenCode, the terminal's prompt is among them, its terminal UI's own command
 *        and shell command are not;
 *   UH3  once that conversation has a message of its own, Up brings that back first and the next Up the other
 *        conversation's, as the programs' terminal UIs go on to their other sessions' prompts;
 *   UH4  a message sent in another conversation of the step's kind just before the window reloads, before the window
 *        has written it to its global state, is the first Up brings back in a new conversation after the reload.
 *
 * The tabs it opened are closed and the channel setting put back. OpenCode's prompt history file is written only where
 * the run's home has none, and emptied at the end. Words are made up.
 */
const fs = require('fs');
const path = require('path');
const { kit, STAND_IN, EDITOR } = require('./t1-menu');

const SENT = Object.freeze({
  claude: { ask: 'Reply with the single word KEPTCLAUDE.', reply: 'KEPTCLAUDE', own: 'Reply with the single word OWNCLAUDE.', ownReply: 'OWNCLAUDE',
    last: 'Reply with the single word LASTCLAUDE.', lastReply: 'LASTCLAUDE' },
  opencode: { ask: 'Say: kept in OpenCode', reply: 'kept in OpenCode', own: 'Say: own in OpenCode', ownReply: 'own in OpenCode',
    last: 'Say: last before the reload', lastReply: 'last before the reload' },
});
const AGENT = Object.freeze({ claude: 'Claude Code', opencode: 'OpenCode' });
/* OpenCode's prompt history, as its terminal UI writes it: one prompt typed there, one of its own commands, a shell command. */
const TERMINAL = 'Explain the build script, from the terminal';
const TERMINAL_ONLY = '/themes';
const SHELL = 'ls -la build';

/* In the page: the box, the rows of the log and whether a turn runs. */
function readPage() {
  const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  const box = document.getElementById('input');
  return { value: box ? box.value : null, users: [...document.querySelectorAll('#log .msg.user')].map(text),
    replies: [...document.querySelectorAll('#log .msg.reply')].map(text), status: document.body.dataset.status || '',
    focused: document.activeElement === box };
}

/* t: { page, call, ext, check, shot, until, sleep, reload, folder, root }; kind 'claude' or 'opencode'. */
async function run(t, kind) {
  const { call, ext, check, shot, until, sleep, reload, folder, root } = t;
  const k = kit(t);
  const other = kind === 'claude' ? 'opencode' : 'claude';
  const name = `${kind}-up-history`;
  const was = await k.channels();
  const log = path.join(root, `${name}.jsonl`);
  const opened = [];
  let file = '';
  let made = false;
  /* A new conversation of `which`: { id, f } of its tab and page. */
  const open = async (which) => {
    const known = ((await k.tabs()) || []).map((x) => x.id);
    await call(which === 'claude' ? 'return vscode.commands.executeCommand("agentTower.chat.newClaudeConversation");'
      : 'return vscode.commands.executeCommand("agentTower.chat.newConversation");').catch(() => {});
    const id = await until(async () => { const x = ((await k.tabs()) || []).find((y) => y.active && !known.includes(y.id)); return x ? x.id : null; }, 30000);
    if (!id) return { id: '', f: null };
    opened.push(id);
    const f = await until(async () => { const p = await k.pageOf(id); return p && (await p.evaluate(() => document.body.dataset.agent)) === AGENT[which] ? p : null; }, 30000);
    return { id, f };
  };
  /* Sends `words` from page `f` and waits for the turn answering it with `reply` to end. */
  const sendAndWait = async (f, words, reply) => {
    await f.fill('#input', words);
    await f.press('#input', 'Enter');
    return until(async () => { const s = await f.evaluate(readPage); return s.status === 'idle' && s.users.some((u) => u.includes(words)) && s.replies.some((r) => r.includes(reply)) ? s : null; }, 45000, 200);
  };
  /* Up in the box of page `f`, and what the box then holds once it changed (or after `ms`). */
  const up = async (f, ms = 1500) => {
    const before = (await f.evaluate(readPage)).value;
    await f.press('#input', 'ArrowUp');
    const after = await until(async () => { const v = (await f.evaluate(readPage)).value; return v !== before ? { v } : null; }, ms, 50);
    return after ? after.v : before;
  };
  try {
    await k.setting('agentTower.chat.claude.channels', [{ name: 'Stand-in up history', program: process.execPath, args: [STAND_IN], env: { CLAUDE_STAND_IN_LOG: log } }]);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, `${name}: the workspace folder is trusted for Claude Code, as Claude Code records it`, trust);
    if (kind === 'opencode') {
      /* Where OpenCode keeps it for the window's environment: its state folder, XDG_STATE_HOME or ~/.local/state. */
      const env = await call('return { state: process.env.XDG_STATE_HOME || "", home: require("os").homedir() };');
      file = env ? path.join(env.state || path.join(env.home, '.local', 'state'), 'opencode', 'prompt-history.jsonl') : '';
      if (check(!!file, `${name}: the window's home is known, where OpenCode keeps its prompt history`, env) && !fs.existsSync(file)) {
        const line = (o) => JSON.stringify({ files: [], agents: [], skills: [], pasted: [], mode: 'normal', ...o });
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, [line({ text: TERMINAL }), line({ text: TERMINAL_ONLY }), line({ text: SHELL, mode: 'shell' })].join('\n') + '\n');
        made = true;
      }
    }

    // UH1. A message in a conversation of each kind, the other kind's first.
    for (const which of [other, kind]) {
      const c = await open(which);
      if (!check(!!c.f, `${name}: a new ${AGENT[which]} conversation opens in a tab of its own`, c.id)) return;
      const s = await sendAndWait(c.f, SENT[which].ask, SENT[which].reply);
      check(!!s, `${name}: the message sent in the ${AGENT[which]} conversation is answered`, s || await c.f.evaluate(readPage));
      await sleep(300);
    }

    // UH2. A new conversation of the step's kind: Up brings back its kind's message, never the other kind's.
    const fresh = await open(kind);
    if (!check(!!fresh.f, `${name}: another new ${AGENT[kind]} conversation opens`, fresh.id)) return;
    const f = fresh.f;
    await f.click('#input').catch(() => {});
    const first = await up(f, 8000);
    check(first === SENT[kind].ask, `${name}: Up in the empty box of a new ${AGENT[kind]} conversation brings back the message sent last in a ${AGENT[kind]} conversation`, { first, page: await f.evaluate(readPage) });
    const look = { features: [name], part: EDITOR,
      expect: `A new ${AGENT[kind]} chat tab with no message in its conversation; its message box holds "${SENT[kind].ask}", brought back by Up from another ${AGENT[kind]} conversation. Not: "${SENT[other].ask}", which was sent in a ${AGENT[other]} conversation; an empty box; an error line.` };
    if (kind === 'claude') await shot('claude-up-history-01-new', look);
    else await shot('opencode-up-history-01-new', look);
    const seen = [first];
    for (let n = 0; n < 160; n++) {
      const v = await up(f, 600);
      if (v === seen[seen.length - 1]) break;
      seen.push(v);
    }
    check(!seen.includes(SENT[other].ask), `${name}: going on with Up never brings back the message sent in the ${AGENT[other]} conversation`, seen);
    if (kind === 'opencode') {
      check(seen.includes(TERMINAL), `${name}: it goes on to the prompts of OpenCode's own prompt history, typed in its terminal UI`, seen);
      check(!seen.includes(TERMINAL_ONLY) && !seen.includes(SHELL), `${name}: but not a command only OpenCode's terminal UI has, nor a shell command typed there`, seen);
    }
    await f.fill('#input', '');

    // UH3. With a message of its own, Up brings that back first, then goes on to the other conversation's.
    const own = await sendAndWait(f, SENT[kind].own, SENT[kind].ownReply);
    check(!!own, `${name}: a message sent in the new conversation is answered`, own || await f.evaluate(readPage));
    await f.click('#input').catch(() => {});
    const a = await up(f, 3000);
    const b = await up(f, 3000);
    check(a === SENT[kind].own && b === SENT[kind].ask, `${name}: then Up brings back the conversation's own message first and the next Up the one sent in the other ${AGENT[kind]} conversation`, { a, b });
    await f.fill('#input', '');

    // UH4. A message sent just before the window reloads, while the window has not yet written it to its global state.
    if (reload && ext) {
      /* What was typed so far is written now (src/host/prompt-recall.js flush()), so that the next message is the only
         one waiting for the next write, which comes FLUSH_MS after it, long after the reload. */
      const wrote = await ext('return api.test.flushPrompts();').catch((e) => ({ error: e.message }));
      check(typeof wrote === 'number', `${name}: the messages typed so far are written`, wrote);
      const last = await open(kind);
      if (!check(!!last.f, `${name}: one more new ${AGENT[kind]} conversation opens`, last.id)) return;
      const s = await sendAndWait(last.f, SENT[kind].last, SENT[kind].lastReply);
      check(!!s, `${name}: the message sent in it is answered`, s || await last.f.evaluate(readPage));
      await reload();
      const back = await until(() => ext('return !!(api && api.test);').catch(() => false), 60000);
      check(!!back, `${name}: Agent Tower is up again after the reload`, back);
      const after = await open(kind);
      if (!check(!!after.f, `${name}: a new ${AGENT[kind]} conversation opens after the reload`, after.id)) return;
      await after.f.click('#input').catch(() => {});
      const got = await up(after.f, 8000);
      check(got === SENT[kind].last, `${name}: after the window reloads, Up in a new ${AGENT[kind]} conversation brings back first the message sent just before the reload`,
        { got, sent: SENT[kind].last, page: await after.f.evaluate(readPage) });
      await after.f.fill('#input', '');
    }
  } finally {
    for (const id of opened) await k.close(id);
    await k.putBack(was).catch(() => {});
    if (made && file) { try { fs.writeFileSync(file, ''); } catch (_) { /* the run's home goes with it */ } }
  }
}

module.exports = { run, readPage, SENT };
