// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code conversation open in two processes at once, such as Claude Code's panel and Agent Tower, each writing
 * its own turns to the one transcript. The program records the record it goes on from in a last-prompt record as each
 * turn starts and ends and as it exits, and resumes from the one the last of those names, so two turns written after the
 * same place branch the transcript, and the branch kept is that of the process that wrote the last one. The replay
 * (history.js) gives that branch, whichever of the two typed messages comes first in the file, and leaves out every
 * record of the other, those written after the kept branch began too, and the notes of a model switch that began the
 * other branch; with no last-prompt record, the later message's branch, as after a rewind. userMessagesOf() lists the
 * same branch's messages.
 *
 * A turn that runs here while the other process sends a message (conversation.js noteKnown(), sentElsewhere): when the
 * other process writes after that turn has ended, the program here goes stale and exits, the next message waits while
 * that process has the conversation open, and its turn, the message among it, is given once it lets the conversation
 * go. The turn here, shown before, is then on the branch left: once the other process's turn has been given, the whole
 * replay follows in a historyReplaced event, without that turn, for the page to draw in place of what it shows. When the
 * other process wrote its whole turn before the turn here ended, the program here goes on with its own branch, the one
 * kept, nothing of the other is given and nothing is drawn again. The programs are stand-ins in this process; ids and
 * words are made up.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { EventEmitter } = require('events');
const { PassThrough } = require('stream');

const SID = '5e1b7a2c-4d3f-4e8a-9b6c-0f1e2d3c4b5a';
const MODEL = 'claude-fake-1';

/* Stand-in programs: each spawn() starts a new one, which answers the control requests the conversation sends, and
   ends its output and exits when its input ends or when it is killed. */
function programs() {
  const kids = [];
  const spawn = () => {
    const c = new EventEmitter();
    c.pid = 74000 + kids.length; c.stdin = new PassThrough(); c.stdout = new PassThrough(); c.stderr = new PassThrough(); c.input = []; c.gone = false;
    const exit = (code, signal) => { if (c.gone) return; c.gone = true; c.stdout.end(); c.stderr.end(); setImmediate(() => c.emit('exit', code, signal)); };
    c.say = (m) => { if (!c.gone) c.stdout.write(`${JSON.stringify(m)}\n`); };
    let buf = '';
    c.stdin.on('data', (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const m = JSON.parse(buf.slice(0, i));
        buf = buf.slice(i + 1);
        c.input.push(m);
        if (m.type !== 'control_request') continue;
        const sub = m.request && m.request.subtype;
        const response = sub === 'initialize' ? { commands: [], models: [{ value: 'default', resolvedModel: MODEL }], current_permission_mode: 'default' }
          : sub === 'get_settings' ? { applied: { model: MODEL, effort: 'medium' }, effective: {} } : {};
        c.say({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id, response } });
      }
    });
    c.stdin.on('finish', () => exit(0, null));
    c.kill = () => exit(null, 'SIGTERM');
    kids.push(c);
    return c;
  };
  return { kids, spawn };
}

module.exports = async ({ eq, tmp, root, wait }) => {
  const H = require(path.join(root, 'src', 'engines', 'claude', 'history.js'));
  const C = require(path.join(root, 'src', 'engines', 'claude', 'conversation.js'));
  const S = require(path.join(root, 'src', 'engines', 'claude', 'sessions.js'));
  const until = async (f, ms = 3000) => { const end = Date.now() + ms; for (;;) { const v = f(); if (v) return v; if (Date.now() > end) return null; await wait(20); } };
  let clock = Date.parse('2026-03-02T10:00:00.000Z');
  const at = () => new Date(clock += 1000).toISOString();
  const id = () => crypto.randomUUID();
  /* Records as the program writes them. */
  const user = (parent, content, more = {}) => ({ parentUuid: parent, isSidechain: false, type: 'user', message: { role: 'user', content }, uuid: id(), timestamp: at(), sessionId: SID, ...more });
  const reply = (parent, text) => ({ parentUuid: parent, isSidechain: false, type: 'assistant', uuid: id(), timestamp: at(), sessionId: SID,
    message: { model: MODEL, id: `msg_${id().slice(0, 8)}`, role: 'assistant', type: 'message', content: [{ type: 'text', text }], stop_reason: 'end_turn', usage: { input_tokens: 10, output_tokens: 2 } } });
  const attachment = (parent) => ({ parentUuid: parent, isSidechain: false, type: 'attachment', attachment: { type: 'deferred_tools_delta', added: [] }, uuid: id(), timestamp: at(), sessionId: SID });
  const leafAt = (r, words) => ({ type: 'last-prompt', lastPrompt: words, leafUuid: r.uuid, sessionId: SID });
  /* The notes Claude Code writes for a model switch a panel made (set_model), as a local command. */
  const modelSwitch = (parent) => {
    const caveat = user(parent, '<local-command-caveat>Caveat: the command below was run directly.</local-command-caveat>', { isMeta: true });
    const cmd = user(caveat.uuid, '<command-name>/model</command-name>\n<command-message>model</command-message>\n<command-args>small</command-args>', { noCommandRan: true });
    const out = user(cmd.uuid, '<local-command-stdout>Set model to small</local-command-stdout>');
    return [caveat, cmd, out];
  };
  const write = (file, recs) => fs.writeFileSync(file, recs.map((r) => JSON.stringify(r)).join('\n') + '\n');
  const read = async (file) => {
    const evs = await H.historyOf(file);
    return { users: evs.filter((e) => e.type === 'userMessage').map((e) => e.text), replies: evs.filter((e) => e.type === 'text').map((e) => e.delta) };
  };
  const dir = tmp('both-open-replay');

  /* The first turn, then the place two processes each went on from: an attachment after the reply. */
  const start = () => {
    const first = user(null, 'First question');
    const a = reply(first.uuid, 'First answer');
    const after = attachment(a.uuid);
    return { recs: [first, a, after], place: after.uuid };
  };

  // 1. Two messages after one place, the replies mixed in the file: the replay gives the branch the last last-prompt
  //    names, whichever message came first, and nothing of the other.
  {
    const s = start();
    const mine = user(s.place, 'Asked in the panel');
    const theirs = user(s.place, 'Asked in Agent Tower');
    const mineAtt = attachment(mine.uuid);
    const theirReply = reply(theirs.uuid, 'Answer in Agent Tower');
    const myReply = reply(mineAtt.uuid, 'Answer in the panel');
    const body = [...s.recs, mine, leafAt(mineAtt, 'Asked in the panel'), theirs, mineAtt, theirReply, leafAt(theirReply, 'Asked in Agent Tower'), myReply];
    const earlier = path.join(dir, 'earlier-kept.jsonl');
    write(earlier, [...body, leafAt(myReply, 'Asked in the panel')]);
    eq(await read(earlier), { users: ['First question', 'Asked in the panel'], replies: ['First answer', 'Answer in the panel'] },
      'the branch of the earlier message, whose turn ended last, is the one replayed, without the later message or its reply');
    eq((await H.userMessagesOf(earlier)).map((m) => m.text), ['First question', 'Asked in the panel'], 'its messages are the ones listed');
    const later = path.join(dir, 'later-kept.jsonl');
    write(later, [...body, leafAt(theirReply, 'Asked in Agent Tower')]);
    eq(await read(later), { users: ['First question', 'Asked in Agent Tower'], replies: ['First answer', 'Answer in Agent Tower'] },
      'the branch of the later message, when its turn ended last, without the reply the other process wrote after it');
    eq((await H.userMessagesOf(later)).map((m) => m.text), ['First question', 'Asked in Agent Tower'], 'and its messages are the ones listed');
  }

  // 2. A branch that began with a model switch the panel made: left out with its notes, or kept with them.
  {
    const s = start();
    const tower = user(s.place, 'Asked in Agent Tower');
    const notes = modelSwitch(s.place);
    const panel = user(notes[2].uuid, 'Asked in the panel');
    const panelReply = reply(panel.uuid, 'Answer in the panel');
    const towerReply = reply(tower.uuid, 'Answer in Agent Tower');
    const body = [...s.recs, tower, ...notes, panel, panelReply, leafAt(panelReply, 'Asked in the panel'), towerReply];
    const towers = path.join(dir, 'switch-left.jsonl');
    write(towers, [...body, leafAt(towerReply, 'Asked in Agent Tower')]);
    const evs = await H.historyOf(towers);
    eq([(await read(towers)).users, (await read(towers)).replies, evs.some((e) => /\/model|Set model/.test(JSON.stringify(e)))],
      [['First question', 'Asked in Agent Tower'], ['First answer', 'Answer in Agent Tower'], false],
      'a branch the panel began with a model switch is left out with the switch\'s notes when the other turn ended last');
    const panels = path.join(dir, 'switch-kept.jsonl');
    write(panels, [...body, leafAt(panelReply, 'Asked in the panel')]);
    eq(await read(panels), { users: ['First question', 'Asked in the panel'], replies: ['First answer', 'Answer in the panel'] },
      'and kept, without the other branch, when its turn ended last');
  }

  // 3. A rewind, with and without a last-prompt record: the message sent after it, which has the parent of the message
  //    rewound to (the engine's rewind goes on from there), keeps its branch.
  {
    const s = start();
    const old = user(s.place, 'Before the rewind');
    const oldReply = reply(old.uuid, 'Old answer');
    const again = user(s.place, 'After the rewind');
    const againReply = reply(again.uuid, 'New answer');
    const plain = path.join(dir, 'rewind.jsonl');
    write(plain, [...s.recs, old, oldReply, again, againReply]);
    const marked = path.join(dir, 'rewind-leaf.jsonl');
    write(marked, [...s.recs, old, oldReply, leafAt(oldReply, 'Before the rewind'), again, againReply, leafAt(againReply, 'After the rewind')]);
    const want = { users: ['First question', 'After the rewind'], replies: ['First answer', 'New answer'] };
    eq([await read(plain), await read(marked)], [want, want], 'a rewind replays the branch it went on with, with or without a last-prompt record');
  }

  /* A conversation of this process whose program is a stand-in, `open` naming the other process while it has the
     conversation open, and the transcript written with explicit parents. */
  const setup = (label) => {
    const config = tmp(`both-open-${label}-config`);
    const cwd = fs.realpathSync(tmp(`both-open-${label}-cwd`));
    const env = { ...process.env, CLAUDE_CONFIG_DIR: config };
    for (const k of ['CLAUDECODE', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_ENTRYPOINT']) delete env[k];
    const pdir = path.join(S.projectsDir(env), S.projectName(cwd));
    fs.mkdirSync(pdir, { recursive: true });
    const file = path.join(pdir, `${SID}.jsonl`);
    const t = { open: null, events: [], prog: programs(), file, cwd };
    t.add = (...recs) => { for (const r of recs) fs.appendFileSync(file, `${JSON.stringify({ cwd, ...r })}\n`); return recs[recs.length - 1]; };
    t.conv = C.createConversation({
      ctx: { env, log: () => {}, channels: () => [{ name: 'Claude Code', program: '/fake/claude', args: [], env: {} }], claudeSettings: () => ({}) },
      cwd, sessionId: SID, unsent: true, spawn: t.prog.spawn, program: async () => '/fake/claude', elsewhere: () => t.open, staleSettleMs: 0,
      exitWaitMs: 200, relaunchSettleMs: 50, switchWaitMs: 400, elsewhereLookMs: 50,
    });
    t.conv.on((ev) => t.events.push(ev));
    /* Program `k` takes its latest message after `parent`: it writes and prints the message and its reply, and the turn
       ends with its result. Resolves with the reply's record. */
    t.turn = async (k, parent, text) => {
      const m = k.input.filter((x) => x.type === 'user').pop();
      const rec = t.add({ ...user(parent, m.message.content), uuid: m.uuid });
      k.say({ type: 'system', subtype: 'init', model: MODEL, permissionMode: 'default', tools: [], cwd, session_id: SID });
      k.say({ type: 'user', message: m.message, parent_tool_use_id: null, session_id: SID, uuid: m.uuid, isReplay: true });
      t.add(leafAt(rec, text));
      const a = reply(rec.uuid, text);
      t.add(a, leafAt(a, text));
      k.say({ type: 'assistant', message: a.message, parent_tool_use_id: null, session_id: SID, uuid: a.uuid });
      k.say({ type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', num_turns: 1, total_cost_usd: 0, usage: {}, session_id: SID });
      return a;
    };
    t.wrote = (k, words) => !!k && k.input.some((m) => m.type === 'user' && JSON.stringify(m.message).includes(words));
    t.held = (words) => t.events.some((e) => e.type === 'userMessage' && e.held === true && String(e.text).includes(words));
    t.waits = () => t.events.filter((e) => e.type === 'sendWait').map((e) => e.reason);
    return t;
  };
  const PANEL = { pid: 4251, kind: 'interactive', entrypoint: 'claude-vscode' };
  /* The first turn here, then the panel opens the conversation. */
  const opened = async (t) => {
    const first = t.conv.send('First here');
    const k = await until(() => t.prog.kids[0] && t.wrote(t.prog.kids[0], 'First here') && t.prog.kids[0]);
    const a = await t.turn(k, null, 'First reply');
    await first;
    t.open = PANEL;
    return { k, a };
  };

  // 4. The panel sends a message while a turn runs here, and its turn ends last: once the panel writes after the turn
  //    here has ended, the program here goes stale and exits, the next message waits for the panel, and the panel's
  //    turn, which the message the turn here counted as seen began, is given first.
  {
    const t = setup('theirs');
    const { k, a } = await opened(t);
    const mine = t.conv.send('Second here');
    await until(() => t.wrote(k, 'Second here'));
    const theirs = t.add(user(a.uuid, 'From the panel'));
    await t.turn(k, a.uuid, 'Second reply');
    await mine;
    await wait(30);
    const theirReply = t.add(reply(theirs.uuid, 'Panel reply'));
    t.add(leafAt(theirReply, 'From the panel'));
    await t.conv.catchUp();
    eq(!!await until(() => k.gone, 2000), true, 'theirs: once the turn here has ended, the program here, which does not know the panel\'s message, exits');
    const next = t.conv.send('Third here');
    await until(() => t.held('Third here'), 2000);
    eq([t.held('Third here'), t.waits().pop(), t.prog.kids.length], [true, 'elsewhere', 1], 'theirs: the next message waits while the panel has the conversation, and no program starts');
    t.open = null;
    await t.conv.catchUp();
    const k2 = await until(() => t.prog.kids[1] && t.wrote(t.prog.kids[1], 'Third here') && t.prog.kids[1], 3000);
    const given = t.events.findIndex((e) => e.type === 'userMessage' && String(e.text).includes('From the panel'));
    const sent = t.events.findIndex((e) => e.type === 'userMessage' && !e.held && String(e.text).includes('Third here'));
    eq([!!k2, given >= 0, given < sent], [true, true, true], 'theirs: once the panel lets the conversation go, its turn is given, then the message goes to a new program');
    const redraws = t.events.filter((e) => e.type === 'historyReplaced');
    const redraw = t.events.indexOf(redraws[0]);
    const users = redraws[0] ? redraws[0].events.filter((e) => e.type === 'userMessage') : [];
    eq([redraws.length, redraw > given, redraw < sent, users.filter((e) => !e.held).map((e) => e.text), users.filter((e) => e.held).map((e) => e.text)],
      [1, true, true, ['First here', 'From the panel'], ['Third here']],
      'theirs: the turn shown here is on the branch left, so the whole replay follows the panel\'s turn, without it, the message that waits held at its end, before the message goes');
    if (k2) { await t.turn(k2, theirReply.uuid, 'Third reply'); await next; }
  }

  // 5. The panel sends a message and ends its turn while a turn runs here: the turn here ends last, so the program here,
  //    which knows its own branch, goes on with it. As the panel exits it writes a last-prompt record naming its own
  //    branch, and writes nothing else: the next message still goes to the program here, whose turn's end makes its
  //    branch the one kept again, and nothing of the panel's branch is given.
  {
    const t = setup('mine');
    const { k, a } = await opened(t);
    const mine = t.conv.send('Second here');
    await until(() => t.wrote(k, 'Second here'));
    const theirs = t.add(user(a.uuid, 'From the panel'));
    const theirReply = t.add(reply(theirs.uuid, 'Panel reply'));
    t.add(leafAt(theirReply, 'From the panel'));
    const second = await t.turn(k, a.uuid, 'Second reply');
    await mine;
    await wait(30);
    await t.conv.catchUp();
    t.open = null;
    t.add(leafAt(theirReply, 'From the panel'));
    await t.conv.catchUp();
    await wait(100);
    eq(k.gone, false, 'mine: the program here goes on, though the panel wrote its turn while the turn here ran and wrote where it is as it exited');
    const next = t.conv.send('Third here');
    eq(!!await until(() => t.wrote(k, 'Third here'), 2000), true, 'mine: the next message goes to the program here, which knows the branch it goes on with');
    await t.turn(k, second.uuid, 'Third reply');
    await next;
    eq([t.prog.kids.length, t.events.some((e) => e.type === 'userMessage' && String(e.text).includes('From the panel')), t.events.some((e) => e.type === 'historyReplaced')], [1, false, false],
      'mine: no other program starts, nothing of the panel\'s branch is given, and nothing is drawn again');
    eq((await t.conv.history()).filter((e) => e.type === 'userMessage').map((e) => e.text), ['First here', 'Second here', 'Third here'],
      'mine: the conversation\'s history is the branch kept');
  }
};
