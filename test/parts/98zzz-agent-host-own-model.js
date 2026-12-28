// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a conversation the conversation host opens or starts says on its page about the model and effort it opened or
 * started with, as a window gets it: the host's snapshot of the conversation carries its startNotes and openNotes
 * (src/agent-host/host.js snapOf), and a window's view of it gives them (src/agent-host/remote.js), so that a page
 * shows them as it does for a conversation of the window's own (chat/index.js startNotes). In a real host, with the
 * Claude Code engine on the stand-in program of 96b-engine-claude.js: a conversation the engine kept nothing for opens
 * on its transcript's last reply's model, and says that it had no effort of its own; another host, as after the host
 * was started again or handed over, opens it again on the same model, the user settings naming another one since.
 * A stand-in client checks the fields themselves, a conversation with none giving none. Ids are made up.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, bad, tmp, root, wait }) => {
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const { dirs } = H('dirs.js');
  const remote = H('remote.js');

  /* ---------- the fields, with a stand-in host ---------- */
  {
    const said = ['Codex doesn\'t list the model set for new conversations, gpt-x (agentTower.chat.codexNewConversationModel), on this machine: this conversation starts on the model you used last.'];
    const opened = ['No effort was kept for this conversation, so it opens at Claude Code\'s default effort for its model.'];
    const made = { key: 'codex:7e000000-0000-4000-8000-0000000000a1', id: '7e000000-0000-4000-8000-0000000000a1', engine: 'codex', epoch: 1, seq: 0, snap: { cwd: '/w', status: 'idle', startNotes: said } };
    const reopened = { key: 'claude:7e000000-0000-4000-8000-0000000000a2', id: '7e000000-0000-4000-8000-0000000000a2', engine: 'claude', epoch: 1, seq: 0, snap: { cwd: '/w', status: 'idle', openNotes: opened } };
    const plain = { key: 'claude:7e000000-0000-4000-8000-0000000000a3', id: '7e000000-0000-4000-8000-0000000000a3', engine: 'claude', epoch: 1, seq: 0, snap: { cwd: '/w', status: 'idle' } };
    const client = {
      connected: true, hello: { capabilities: ['yield', 'received'] },
      request: async (method, params) => {
        if (method === 'createSession') return made;
        if (method === 'open') return params.id === reopened.id ? reopened : plain;
        return null;
      },
      onNotification: () => ({ dispose() {} }), onReconnect: () => ({ dispose() {} }), onDisconnect: () => ({ dispose() {} }),
      ensure: async () => {}, close: () => {}, nudge: () => {},
    };
    const w = remote.createBackend({ dirs: dirs(tmp('own-model-fields')), version: 't', start: () => {}, makeClient: () => client, log: () => {},
      engines: { codex: { channels: () => [], storageDir: tmp('own-model-fields-codex') }, claude: { channels: () => [], storageDir: tmp('own-model-fields-claude') } } });
    try {
      const a = await w.createSession('/w', { engine: 'codex' });
      const b = await w.session(reopened.id, {});
      const c = await w.session(plain.id, {});
      eq([a.startNotes, b.openNotes, c.startNotes, c.openNotes], [said, opened, undefined, undefined],
        'a window gets what the host says a conversation started or opened with, as the host\'s snapshot carries it, and nothing for one that says nothing');
    } finally { await w.dispose(); }
  }

  /* ---------- a real host ---------- */
  const { createHost } = H('host.js');
  const { createRunners } = H('runners.js');
  const { createBackend: createRouter } = require(path.join(root, 'src', 'engines', 'index.js'));
  const { projectName } = require(path.join(root, 'src', 'engines', 'claude', 'sessions.js'));
  const C = require(path.join(root, 'src', 'engines', 'claude', 'choices.js'));
  const { fakeProgram } = require('./96b-engine-claude.js');
  const fake = path.join(tmp('own-model-fake'), 'fake-claude.js');
  fs.writeFileSync(fake, `'use strict';\n(${fakeProgram.toString()})();\n`);
  const chan = { name: 'Fake', program: process.execPath, args: [fake], env: { FAKE_CHANNEL: 'Fake' } };
  const config = tmp('own-model-config');
  const env = { ...process.env, CLAUDE_CONFIG_DIR: config };
  for (const k of ['CLAUDECODE', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_ENTRYPOINT']) delete env[k];
  const cwd = tmp('own-model-cwd');
  const proj = path.join(config, 'projects', projectName(cwd));
  fs.mkdirSync(proj, { recursive: true });
  fs.mkdirSync(path.join(config, 'sessions'), { recursive: true });
  const ID = '7e000000-0000-4000-8000-0000000000b1';
  fs.writeFileSync(path.join(proj, `${ID}.jsonl`), [
    { type: 'user', message: { role: 'user', content: 'Before' }, uuid: '7e000000-0000-4000-8000-0000000000c1', parentUuid: null, timestamp: '2026-12-05T10:00:00.000Z', cwd, sessionId: ID, entrypoint: 'cli', version: '2.1.346', origin: { kind: 'human' } },
    { type: 'assistant', message: { role: 'assistant', model: 'claude-fake-2', content: [{ type: 'text', text: 'Yes.' }], stop_reason: 'end_turn' }, uuid: '7e000000-0000-4000-8000-0000000000c2',
      parentUuid: '7e000000-0000-4000-8000-0000000000c1', timestamp: '2026-12-05T10:00:02.000Z', cwd, sessionId: ID, entrypoint: 'cli', version: '2.1.346' },
  ].map((r) => JSON.stringify(r)).join('\n') + '\n');
  /* Another conversation's pick saved since. */
  fs.writeFileSync(path.join(config, 'settings.json'), JSON.stringify({ model: 'claude-fake-9' }));
  const store = tmp('own-model-store');
  /* A host and a window's view of it; `base` its folders. */
  const start = async (base) => {
    const d = dirs(base);
    const hostLog = [];
    const runners = createRunners({ d, node: process.execPath, log: (l) => hostLog.push(l) });
    const host = createHost({ d, version: 't', log: (l) => hostLog.push(l), runners, idleConversationMs: 600000, idleHostMs: 600000,
      makeBackend: () => createRouter({ engines: { claude: { channels: () => [chan], env, storageDir: store, spawn: runners.spawn, log: (l) => hostLog.push(l), idleStopMs: 600000 } } }),
      modules: [], runsUnasked: () => false });
    await host.listen();
    const w = remote.createBackend({ dirs: d, version: 't', start: () => {}, reconnectMs: 100, connectMs: 3000, engines: { claude: { channels: () => [chan], storageDir: base } } });
    return { host, w, hostLog, close: async () => { await w.dispose(); await host.close({}); await wait(200); } };
  };
  let one = null, two = null;
  try {
    one = await start(tmp('own-model-host-1'));
    const conv = await one.w.session(ID, { cwd });
    eq([conv.openNotes, one.host.records.get(`claude:${ID}`).conv.getModel()],
      [['No effort was kept for this conversation, so it opens at Claude Code\'s default effort for its model.'], 'claude/claude-fake-2'],
      'the host opens one the engine kept nothing for on its transcript\'s last reply\'s model, not the user settings\', and the window gets what its page says of the effort');
    await one.close();
    one = null;
    /* As after the host was started again, or another took its conversations over: the model is kept for it now, or read
       from its transcript again. */
    C.createChoices({ dir: store }).set(ID, { effort: 'high' });
    two = await start(tmp('own-model-host-2'));
    const again = await two.w.session(ID, { cwd });
    const rec = two.host.records.get(`claude:${ID}`);
    eq([rec.conv.getModel(), (rec.conv.options().find((o) => o.id === 'effort') || {}).value, again.openNotes],
      ['claude/claude-fake-2', 'high', undefined], 'another host opens it again on its own model and effort, saying nothing');
  } catch (e) {
    bad(`a host's conversation with no model of its own kept: ${(e && e.stack) || e}; host log: ${((one || two || { hostLog: [] }).hostLog).slice(-8).join(' | ').slice(0, 1200)}`);
  } finally {
    if (one) await one.close();
    if (two) await two.close();
  }
};
