// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The model and effort a Claude Code conversation starts with when nothing is kept for it here
 * (src/engines/claude/choices.js): those Claude Code Plus kept for it in its own storage folder, read and never
 * written, field by field; else its transcript's last reply's model; else, saying so on its page, those of new
 * conversations (src/engines/claude/index.js chosenFor). One kept here, the program's own Default too, is passed
 * whatever the user settings name since. Also each line the engine logs, which names the engine once in the window's
 * log and in the conversation host's. Against the stand-in program of 96b-engine-claude.js, with made-up ids, in
 * folders of the check's own.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root }) => {
  const C = require(path.join(root, 'src', 'engines', 'claude', 'choices.js'));
  const S = require(path.join(root, 'src', 'engines', 'claude', 'sessions.js'));
  const { createEngine } = require(path.join(root, 'src', 'engines', 'claude', 'index.js'));
  const { createContexts } = require(path.join(root, 'src', 'agent-host', 'context.js'));
  const { fakeProgram } = require('./96b-engine-claude.js');
  const ID = (n) => `${String(n).padStart(8, '0')}-7777-4888-9999-${String(n).padStart(12, '0')}`;
  const withTimeout = (p, ms, what) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`${what} timed out`)), ms))]);
  const brief = (k) => ({ model: k.model, effort: k.effort });
  /* A VS Code global storage folder holding this extension's engine folder, with Claude Code Plus's beside it. */
  const storage = (name) => {
    const store = path.join(tmp(name), 'User', 'globalStorage');
    const dir = path.join(store, 'xnervwang.agent-tower', 'claude');
    fs.mkdirSync(dir, { recursive: true });
    return { dir, plus: path.join(store, C.PLUS) };
  };
  /* Claude Code Plus's files for conversation `id`, as its src/model-memory.js and src/effort-memory.js write them. */
  const plusKeeps = (plus, id, { model, effort } = {}, at = 1796000000000) => {
    for (const [field, value] of [['model', model], ['effort', effort]]) {
      if (value === undefined) continue;
      const dir = path.join(plus, C.PLUS_FILES[field]);
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, `${id.toLowerCase()}.json`), JSON.stringify({ v: 1, [field]: value, at }));
    }
  };
  /* Every file under `dir`, with its content and modification time. */
  const snapshot = (dir) => {
    const out = {};
    const walk = (d) => {
      for (const n of fs.readdirSync(d).sort()) {
        const p = path.join(d, n);
        const st = fs.statSync(p);
        if (st.isDirectory()) walk(p);
        else out[path.relative(dir, p)] = [fs.readFileSync(p, 'utf8'), st.mtimeMs];
      }
    };
    walk(dir);
    return out;
  };

  /* ---------- where Claude Code Plus's folder is ---------- */
  {
    const s = storage('plus-where');
    eq([C.plusFolderOf(s.dir), C.plusFolderOf(tmp('plus-not-storage')), C.plusFolderOf('')], [s.plus, '', ''],
      'Claude Code Plus\'s folder is looked for beside this extension\'s in VS Code\'s global storage, and nowhere else');
  }

  /* ---------- what is read from it ---------- */
  {
    const s = storage('plus-read');
    plusKeeps(s.plus, ID(1), { model: 'global.anthropic.claude-opus-5-5[1m]', effort: 'xhigh' });
    plusKeeps(s.plus, ID(2), { model: 'default', effort: 'auto' });
    fs.writeFileSync(path.join(s.plus, C.PLUS_FILES.model, `${ID(3)}.json`), '{"v":1,"model":');
    plusKeeps(s.plus, ID(3), { effort: 'HIGH' });
    plusKeeps(s.plus, ID(4), { model: 'opus\nsonnet', effort: 'low' });
    const none = { model: '', effort: '' };
    eq(C.plusChoice(s.plus, ID(1)), { model: 'global.anthropic.claude-opus-5-5[1m]', effort: 'xhigh' }, 'the model as Claude Code\'s picker names it and the effort level are read');
    eq(C.plusChoice(s.plus, ID(1).toUpperCase()), C.plusChoice(s.plus, ID(1)), 'a session id is looked for in lower case, as Claude Code Plus names its files');
    eq(C.plusChoice(s.plus, ID(2)), none, 'its "default" model is the program\'s own, and a level Claude Code does not have is none');
    eq([C.plusChoice(s.plus, ID(3)), C.plusChoice(s.plus, ID(4))], [none, { model: '', effort: 'low' }], 'a file that is not JSON, a level in capitals and a model with a line break give nothing');
    eq([C.plusChoice(s.plus, '../../x'), C.plusChoice(path.join(s.plus, 'gone'), ID(1)), C.plusChoice('', ID(1))], [none, none, none],
      'nothing for what is not a session id, or without the folder');
  }

  /* ---------- the choices kept here, with Claude Code Plus's under them ---------- */
  {
    const s = storage('plus-get');
    plusKeeps(s.plus, ID(10), { model: 'opus', effort: 'high' });
    plusKeeps(s.plus, ID(11), { model: 'sonnet', effort: 'low' });
    plusKeeps(s.plus, ID(12), { model: 'haiku', effort: 'max' });
    const before = snapshot(s.plus);
    const logged = [];
    const ch = C.createChoices({ dir: s.dir, log: (l) => logged.push(l) });
    eq(brief(ch.get(ID(10))), { model: 'opus', effort: 'high' }, 'a conversation with nothing kept here gets the model and effort Claude Code Plus kept for it');
    eq(fs.existsSync(path.join(s.dir, C.FILE)), false, 'reading them writes nothing here');
    ch.set(ID(11), { effort: 'medium', mode: 'plan' });
    eq([brief(ch.get(ID(11))), ch.get(ID(11)).mode], [{ model: 'sonnet', effort: 'medium' }, 'plan'], 'an effort kept here is its own, and the model it never had here is still Claude Code Plus\'s');
    ch.set(ID(12), { model: '' });
    eq(brief(ch.get(ID(12))), { model: '', effort: 'max' }, 'the program\'s own model, picked here as such, is not replaced by Claude Code Plus\'s');
    eq([ch.get(ID(12)).has, ch.get(ID(10)).has, ch.get(ID(13)).has], [{ model: true, effort: true }, { model: true, effort: true }, { model: false, effort: false }],
      'it says which of the two a conversation has of its own: kept here, the program\'s own picked as such too, or Claude Code Plus\'s');
    eq(ch.keepShown(ID(10), { model: 'opus', effort: 'high' }), true, 'the model and effort it is first shown with are kept here');
    eq([ch.keepShown(ID(10), { mode: 'acceptEdits' }), ch.get(ID(10)).mode], [true, 'acceptEdits'], 'and the mode it is first shown in, which it had no record of');
    eq([ch.keepShown(ID(11), { mode: 'default' }), ch.get(ID(11)).mode], [false, 'plan'], 'a mode chosen for it before is not replaced');
    eq(snapshot(s.plus), before, 'Claude Code Plus\'s files are left as they were');
    plusKeeps(s.plus, ID(10), { model: 'sonnet', effort: 'low' }, 1796000001000);
    eq(brief(ch.get(ID(10))), { model: 'opus', effort: 'high' }, 'once kept here, a later change in Claude Code Plus\'s files does not change them');
    eq(logged.filter((l) => l.includes(ID(10))).length, 1, 'the log says once that a conversation starts with what Claude Code Plus kept for it');
    const gone = storage('plus-gone');
    eq(brief(C.createChoices({ dir: gone.dir }).get(ID(11))), { model: '', effort: '' }, 'with Claude Code Plus\'s folder gone, nothing is taken from it');
  }

  /* ---------- the engine: a conversation opened here starts with them ---------- */
  const fakeDir = tmp('choices-fake');
  const fake = path.join(fakeDir, 'fake-claude.js');
  fs.writeFileSync(fake, `'use strict';\n(${fakeProgram.toString()})();\n`);
  const config = tmp('choices-config');
  fs.mkdirSync(path.join(config, 'sessions'), { recursive: true });
  const cwd = tmp('choices-cwd');
  const pdir = path.join(config, 'projects', S.projectName(cwd));
  fs.mkdirSync(pdir, { recursive: true });
  const runs = path.join(tmp('choices-runs'), 'starts.jsonl');
  const chan = { name: 'Fake', program: process.execPath, args: [fake], env: { FAKE_CLAUDE_LOG: runs, FAKE_CHANNEL: 'Fake' } };
  const env = { ...process.env, CLAUDE_CONFIG_DIR: config };
  for (const k of ['CLAUDECODE', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_ENTRYPOINT']) delete env[k];
  const starts = () => (fs.existsSync(runs) ? fs.readFileSync(runs, 'utf8').trim().split('\n').map((x) => JSON.parse(x)).filter((r) => r.args) : []);
  const transcript = (id) => fs.writeFileSync(path.join(pdir, `${id}.jsonl`), [
    { parentUuid: null, isSidechain: false, cwd, sessionId: id, version: '2.1.346', entrypoint: 'cli', type: 'user', message: { role: 'user', content: 'Before' },
      uuid: ID(900 + Number(id.slice(0, 8))), timestamp: '2026-12-05T10:00:00.000Z', origin: { kind: 'human' } },
    { parentUuid: ID(900 + Number(id.slice(0, 8))), isSidechain: false, cwd, sessionId: id, version: '2.1.346', entrypoint: 'cli', type: 'assistant',
      message: { role: 'assistant', model: 'claude-fake-1', content: [{ type: 'text', text: 'Yes.' }], stop_reason: 'end_turn' }, uuid: ID(950 + Number(id.slice(0, 8))), timestamp: '2026-12-05T10:00:02.000Z' },
  ].map((r) => JSON.stringify(r) + '\n').join(''));
  /* The arguments of the start a message to conversation `id` makes, and the conversation. */
  const argsOfSend = async (engine, id) => {
    const c = await engine.session(id, { cwd });
    const n = starts().length;
    const end = await withTimeout(c.send('again'), 20000, 'the turn');
    const a = (starts()[n] || { args: [] }).args;
    const arg = (k) => (a.includes(k) ? a[a.indexOf(k) + 1] : '');
    return { c, end, resume: arg('--resume'), model: arg('--model'), effort: arg('--effort') };
  };
  {
    const s = storage('plus-engine');
    transcript(ID(20));
    plusKeeps(s.plus, ID(20), { model: 'claude-fake-2', effort: 'high' });
    const before = snapshot(s.plus);
    const logged = [];
    const engine = createEngine({ env, storageDir: s.dir, channels: () => [chan], log: (l) => logged.push(l) });
    try {
      const r = await argsOfSend(engine, ID(20));
      eq([r.end.reason, r.resume, r.model, r.effort, r.c.getModel()], ['endTurn', ID(20), 'claude-fake-2', 'high', 'claude/claude-fake-2'],
        'a conversation Claude Code Plus kept a model and effort for starts with them here');
      const kept = JSON.parse(fs.readFileSync(path.join(s.dir, C.FILE), 'utf8'))[ID(20)] || {};
      eq([kept.model, kept.effort], ['claude-fake-2', 'high'], 'and from then on they are kept here');
      eq(snapshot(s.plus), before, 'Claude Code Plus\'s files are only read');
      r.c.dispose();
    } finally { await engine.dispose(); }
  }
  /* ---------- the engine: what a conversation it kept nothing for opens with ---------- */
  /* A transcript whose replies are `replies`, [{ model, held }], `held` the context tokens of the reply's request. */
  const transcriptOf = (id, replies) => fs.writeFileSync(path.join(pdir, `${id}.jsonl`), [
    { parentUuid: null, isSidechain: false, cwd, sessionId: id, version: '2.1.346', entrypoint: 'cli', type: 'user', message: { role: 'user', content: 'Before' },
      uuid: ID(900 + Number(id.slice(0, 8))), timestamp: '2026-12-05T10:00:00.000Z', origin: { kind: 'human' } },
    ...replies.map((r, i) => ({ parentUuid: ID(900 + Number(id.slice(0, 8))), isSidechain: false, cwd, sessionId: id, version: '2.1.346', entrypoint: 'cli', type: 'assistant',
      message: { role: 'assistant', model: r.model, content: [{ type: 'text', text: 'Yes.' }], stop_reason: 'end_turn', usage: { input_tokens: 10, cache_read_input_tokens: r.held || 0, output_tokens: 5 } },
      uuid: ID(960 + i + Number(id.slice(0, 8))), timestamp: `2026-12-05T10:00:0${2 + i}.000Z` })),
  ].map((r) => JSON.stringify(r) + '\n').join(''));
  {
    const s = storage('own-engine');
    const settings = { newModel: '', newEffort: '' };
    /* Another conversation's pick saved since, as a pick on a page saves it (index.js setModel). */
    fs.writeFileSync(path.join(config, 'settings.json'), JSON.stringify({ model: 'claude-fake-9', effortLevel: 'max' }));
    const C2 = C.createChoices({ dir: s.dir });
    transcriptOf(ID(21), [{ model: 'claude-fake-1' }, { model: 'claude-fake-2' }, { model: '<synthetic>' }]);
    transcriptOf(ID(22), [{ model: 'claude-fake-1' }]);
    C2.set(ID(22), { model: '', effort: 'low' });
    transcriptOf(ID(23), [{ model: 'claude-fake-1' }]);
    C2.set(ID(23), { model: 'claude-fake-5', effort: 'medium' });
    transcriptOf(ID(24), []);
    transcriptOf(ID(25), [{ model: 'claude-fake-4', held: 250000 }]);
    transcriptOf(ID(26), []);
    transcriptOf(ID(27), []);
    const engine = createEngine({ env, storageDir: s.dir, channels: () => [chan], log: () => {}, claudeSettings: () => settings });
    try {
      const a = await argsOfSend(engine, ID(21));
      eq([a.end.reason, a.model, a.effort, a.c.openNotes], ['endTurn', 'claude-fake-2', '',
        ['No effort was kept for this conversation, so it opens at Claude Code\'s default effort for its model.']],
        'one kept nothing for opens on its transcript\'s last reply\'s model, Claude Code\'s own replies apart, not the one the user settings name, and its page says it has no effort of its own');
      a.c.dispose();
      const b = await argsOfSend(engine, ID(22));
      eq([b.model, b.effort, b.c.openNotes], ['default', 'low', undefined],
        'Default kept for it opens as the program\'s own default model, not the one another conversation saved in the user settings, and its page says nothing');
      b.c.dispose();
      const c = await argsOfSend(engine, ID(23));
      eq([c.model, c.effort, c.c.openNotes], ['claude-fake-5', 'medium', undefined], 'a model and an effort kept for it are passed whatever the user settings name and its transcript says');
      c.c.dispose();
      const d = await argsOfSend(engine, ID(25));
      eq(d.model, 'claude-fake-4[1m]', 'a last reply whose request held more than the standard window ran with the million-token one');
      d.c.dispose();
      Object.assign(settings, { newModel: 'default', newEffort: 'high' });
      const e = await argsOfSend(engine, ID(24));
      eq([e.model, e.effort, e.c.openNotes], ['default', 'high', [
        'No model was kept for this conversation, so it opens on the model set for new Claude Code conversations, default (agentTower.chat.claudeNewConversationModel).',
        'No effort was kept for this conversation, so it opens at the effort set for new Claude Code conversations, high (agentTower.chat.claudeNewConversationEffort).']],
        'one with neither of its own, nor a reply to take the model from, opens with the settings of new conversations, and its page says so');
      e.c.dispose();
      Object.assign(settings, { newModel: 'claude-fake-3', newEffort: '' });
      const g = await argsOfSend(engine, ID(27));
      eq([g.model, g.c.openNotes.length, /doesn't list the model set for new conversations, claude-fake-3/.test(g.c.openNotes[0])], ['', 3, true],
        'a model set for new conversations that Claude Code no longer lists is passed over as for a new conversation, which its page says too');
      g.c.dispose();
      Object.assign(settings, { newModel: '', newEffort: '' });
      const f = await argsOfSend(engine, ID(26));
      eq([f.model, f.effort, f.c.openNotes], ['', '', [
        'No model was kept for this conversation, so it opens on Claude Code\'s default model.',
        'No effort was kept for this conversation, so it opens at Claude Code\'s default effort for its model.']],
        'with those settings empty, it opens on Claude Code\'s own default, which its page says');
      f.c.dispose();
      eq(typeof engine.setRemember, 'undefined', 'nothing turns keeping a conversation\'s own model and effort off');
    } finally { await engine.dispose(); fs.rmSync(path.join(config, 'settings.json'), { force: true }); }
  }
  /* ---------- the engine: the program's own effort, when it names none, is the conversation's own ---------- */
  {
    const s = storage('no-effort-engine');
    const quiet = { ...chan, env: { ...chan.env, FAKE_NO_EFFORT: '1' } };
    transcriptOf(ID(28), [{ model: 'claude-fake-1' }]);
    const keptOf = (id) => (JSON.parse(fs.existsSync(path.join(s.dir, C.FILE)) ? fs.readFileSync(path.join(s.dir, C.FILE), 'utf8') : '{}')[id] || {});
    const first = createEngine({ env, storageDir: s.dir, channels: () => [quiet], log: () => {}, claudeSettings: () => ({ newModel: '', newEffort: '' }) });
    let r = null;
    let madeId = '';
    try {
      r = await argsOfSend(first, ID(28));
      for (let i = 0; i < 50 && typeof keptOf(ID(28)).effort !== 'string'; i++) await new Promise((done) => setTimeout(done, 100));
      eq([r.c.openNotes, keptOf(ID(28)).effort], [['No effort was kept for this conversation, so it opens at Claude Code\'s default effort for its model.'], ''],
        'one kept nothing for says once that it has no effort of its own; its program then names none, and the program\'s own is kept as its own');
      r.c.dispose();
      /* A new conversation made here, as New Claude Code Conversation makes one, whose program names no effort either. */
      const made = await first.createSession(cwd, {});
      madeId = made.id;
      await withTimeout(made.send('first'), 20000, 'the first turn of the new conversation');
      for (let i = 0; i < 50 && typeof keptOf(madeId).effort !== 'string'; i++) await new Promise((done) => setTimeout(done, 100));
      eq(keptOf(madeId).effort, '', 'a new conversation whose program names no effort keeps the program\'s own as its own after its first turn');
      made.dispose();
    } finally { await first.dispose(); }
    /* Its transcript, as the program writes one for the turn (the stand-in program writes none). */
    fs.writeFileSync(path.join(pdir, `${madeId}.jsonl`), [
      { parentUuid: null, isSidechain: false, cwd, sessionId: madeId, version: '2.1.346', entrypoint: 'sdk-cli', type: 'user', message: { role: 'user', content: 'first' },
        uuid: ID(980), timestamp: '2026-12-05T11:00:00.000Z' },
      { parentUuid: ID(980), isSidechain: false, cwd, sessionId: madeId, version: '2.1.346', entrypoint: 'sdk-cli', type: 'assistant',
        message: { role: 'assistant', model: 'claude-fake-1', content: [{ type: 'text', text: 'echo: first' }], stop_reason: 'end_turn' }, uuid: ID(981), timestamp: '2026-12-05T11:00:02.000Z' },
    ].map((x) => JSON.stringify(x) + '\n').join(''));
    const again = createEngine({ env, storageDir: s.dir, channels: () => [quiet], log: () => {}, claudeSettings: () => ({ newModel: 'default', newEffort: 'high' }) });
    try {
      const b = await argsOfSend(again, ID(28));
      eq([b.effort, b.c.openNotes], ['', undefined], 'opened again, as after a reload, it runs at the program\'s own effort, not the one set for new conversations, and its page says nothing of it');
      b.c.dispose();
      const m = await argsOfSend(again, madeId);
      eq([m.resume, m.effort, m.c.openNotes], [madeId, '', undefined],
        'and so does the new conversation: opened again after a reload, it resumes at the program\'s own effort, and its page says nothing of an effort it has none of');
      m.c.dispose();
    } finally { await again.dispose(); }
  }

  /* ---------- the log: the engine's name once at the start of each line ---------- */
  {
    const leftOut = path.join(pdir, `${ID(30)}.jsonl`);
    fs.mkdirSync(leftOut, { recursive: true });
    /* The window's context names the engine as chat/index.js engineContext does. */
    const windowLog = [];
    const inWindow = createEngine({ env, storageDir: '', channels: () => [chan], log: (l) => windowLog.push(`Claude Code: ${l}`) });
    /* The conversation host's context, as src/agent-host/context.js gives it. */
    const hostLog = [];
    const contexts = createContexts({ log: (l) => hostLog.push(l) });
    contexts.update({ engines: { claude: { channels: [{ ...chan, env: { ...chan.env, CLAUDE_CONFIG_DIR: config } }], storageDir: '' } } });
    const inHost = createEngine(contexts.contexts().claude);
    try {
      await inWindow.listSessions({ folders: [cwd] });
      const w = windowLog.filter((l) => l.includes(leftOut));
      eq([w.length, w.every((l) => /^Claude Code: (?!Claude Code:)/.test(l))], [1, true], 'in the window\'s log a line of the engine names it once');
      /* sessions.js tells each file it leaves out once per process, so the host's engine is shown another. */
      const other = path.join(pdir, `${ID(31)}.jsonl`);
      fs.mkdirSync(other, { recursive: true });
      await inHost.listSessions({ folders: [cwd] });
      const h = hostLog.filter((l) => l.includes(other));
      eq([h.length, h.every((l) => /^Claude Code: (?!Claude Code:)/.test(l))], [1, true], 'in the conversation host\'s log too');
    } finally {
      await inWindow.dispose();
      await inHost.dispose();
    }
  }
};
