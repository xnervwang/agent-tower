// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The supervisors while Agent Tower keeps them (src/supervisors/service.js, relay.js, notices.js), with a stand-in
 * session table and stand-ins for what a window does: a supervisor's request confirmed by its own source and carried
 * out, signed with the line that names the supervisor, once per call; refused when the source does not confirm it, when
 * another supervisor leads, and for a list change the user did not ask for or that names a title more than one
 * conversation has, each of those then named by its key and folder; a take-over asked, agreed and handed over; a
 * close, a handoff, and a move whose call does not match, refused; the notices of a turn the supervisor started and of a wait; the switches; and
 * what the core's stewardsOf() and managedBy() are given.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const S = (n) => `${String(n).repeat(8)}-0000-4000-8000-${String(n).repeat(12)}`;
const M = S(4), N = S(5), CL = S(1);
const SUP = 'codex:Sup01', OBS = 'codex:Obs02';

module.exports = async ({ eq, tmp, root, wait }) => {
  const service = require(path.join(root, 'src', 'supervisors', 'service.js'));
  const table = require(path.join(root, 'src', 'supervisors', 'table.js'));
  const line = require(path.join(root, 'src', 'supervisor-line.js'));
  let clock = 1e12;
  const worlds = [];
  const done = () => { for (const w of worlds.splice(0)) w.svc.dispose(); };
  const world = (name, at = '', more = {}) => {
    done();
    const dir = at || tmp(`sup-service-${name}`);
    const w = { dir, delivered: [], closed: [], confirms: [], yes: true, sessions: [], acts: new Set([SUP, OBS, CL]), typed: new Map() };
    w.add = (key, over = {}) => { w.sessions = w.sessions.filter((c) => c.key !== key).concat([Object.assign({ key, title: key, activity: 'stopped', open: true, running: true }, over)]); };
    worlds.push(w);
    w.svc = service.create({ dir, pid: process.pid, now: () => clock, sessions: () => w.sessions, actsFor: (k) => w.acts.has(k),
      deliver: async (k, text) => { w.delivered.push([k, text]); return { outcome: 'submitted', reason: '' }; },
      rename: async () => ({ outcome: 'done', reason: '' }),
      close: async (k, confirmed) => { w.closed.push([k, confirmed]); return confirmed ? { outcome: 'closed', reason: '' } : { outcome: 'busy', reason: 'it is working' }; },
      resume: async () => ({ outcome: 'opened', reason: '', opened: true }),
      open: async () => ({ outcome: 'submitted', reason: '' }), setModel: async () => ({ outcome: 'set', reason: '' }),
      draft: async () => ({ outcome: 'drafted', reason: '' }), archive: async () => [], lastTyped: (k) => w.typed.get(k) || null,
      confirm: async (...a) => { w.confirms.push(a); return w.yes; }, ...more });
    return w;
  };
  const request = (w, req) => {
    const id = crypto.randomUUID();
    fs.mkdirSync(path.join(w.dir, 'relay'), { recursive: true });
    fs.writeFileSync(path.join(w.dir, 'relay', `${id}.v4.json`), JSON.stringify(Object.assign({ id, at: clock, seq: 1 }, req)));
    return id;
  };
  const answer = (w, id) => { try { return JSON.parse(fs.readFileSync(path.join(w.dir, 'relay', `${id}.result.json`), 'utf8')); } catch (_) { return null; } };
  const send = (who, to, text, term) => ({ action: 'send', to, text, steward: who, term, caller: who, via: 'tool',
    call: { tool: 'supervise_relay', text, to, action: 'send', asked: false } });
  const termOf = (w, k) => table.state(w.dir).leads[k].term;

  /* ── A lead's own message through send(), where the place gives one ── */
  {
    const sent = [];
    const w = world('send-wakes', '', { send: async (k, text) => { sent.push(k); return { outcome: 'submitted', reason: '' }; } });
    w.add(SUP, { title: 'Codex supervisor' }); w.add(M, { title: 'Fix the build', open: false, running: false });
    table.setManaged(SUP, [M], { [M]: 'Fix the build' }, { dir: w.dir, title: 'Codex supervisor', now: 1 });
    const id = request(w, send(SUP, M, 'Go on.', termOf(w, M)));
    await w.svc.pass();
    eq([answer(w, id) && answer(w, id).outcome, sent, w.delivered], ['submitted', [M], []],
      'a lead\'s send goes through send() where the place gives one, as the conversation host does to open a conversation it let go of first, and not through deliver()');
  }

  /* ── A message for the user ── */
  {
    const w = world('send');
    w.add(SUP, { title: 'Codex supervisor' }); w.add(OBS, { title: 'Night supervisor' }); w.add(M, { title: 'Fix the build' });
    table.setManaged(SUP, [M], { [M]: 'Fix the build' }, { dir: w.dir, title: 'Codex supervisor', now: 1 });
    table.setManaged(OBS, [M], { [M]: 'Fix the build' }, { dir: w.dir, title: 'Night supervisor', now: 2 });
    const id = request(w, send(SUP, M, 'Run the tests.', termOf(w, M)));
    await w.svc.pass();
    eq([answer(w, id) && answer(w, id).outcome, w.delivered, w.confirms[0] && w.confirms[0].slice(0, 4), w.confirms[0] && w.confirms[0][4].via],
      ['submitted', [[M, line.firstLine({ title: 'Codex supervisor', key: SUP }) + '\nRun the tests.']], ['codex', 'Sup01', 'relay', 'Run the tests.'], 'tool'],
      'a send its source confirms reaches the conversation, signed with the line that names the supervisor');
    const again = request(w, send(SUP, M, 'Run the tests.', termOf(w, M)));
    await w.svc.pass();
    eq([answer(w, again).outcome, /already been carried out/.test(answer(w, again).reason), w.delivered.length], ['refused', true, 1], 'the same call is carried out once');
    const sends = JSON.parse(fs.readFileSync(path.join(w.dir, 'relay', 'sends.json'), 'utf8'));
    eq([sends[M] && sends[M][0].steward, sends[M] && sends[M][0].text], [SUP, 'Run the tests.'], 'the message is recorded for the other supervisors to see');
    const obs = request(w, send(OBS, M, 'Stop.', termOf(w, M)));
    await w.svc.pass();
    eq([answer(w, obs).outcome, /is led by "Codex supervisor"; you observe it/.test(answer(w, obs).reason)], ['refused', true], 'an observer\'s send is refused, naming the lead');
    w.yes = false;
    const unconfirmed = request(w, Object.assign(send(SUP, M, 'Other.', termOf(w, M)), { at: clock + 1 }));
    await w.svc.pass();
    eq([answer(w, unconfirmed).outcome, /does not confirm/.test(answer(w, unconfirmed).reason)], ['refused', true], 'a request its source does not confirm is refused');
    w.yes = true;
    const bare = request(w, { action: 'send', to: M, text: 'x', steward: SUP, term: termOf(w, M) });
    await w.svc.pass();
    eq([answer(w, bare).outcome, /does not carry its caller/.test(answer(w, bare).reason)], ['refused', true], 'a request without the call it came from is refused');
    w.acts.delete(SUP);
    const elsewhere = request(w, send(SUP, M, 'Later.', termOf(w, M)));
    await w.svc.pass();
    eq([answer(w, elsewhere), fs.existsSync(path.join(w.dir, 'relay', `${elsewhere}.v4.json`))], [null, true], 'a request of a supervisor this place does not act for is left for the place that does');
    w.acts.add(SUP);
    await w.svc.pass();
    eq([w.svc.stewardsOf(M).map((s) => [s.key, s.lead]), w.svc.managedBy(SUP), w.svc.managedBy(OBS).observes.map((x) => x.key)],
      [[[SUP, true], [OBS, false]], { leads: [{ key: M, title: 'Fix the build' }], observes: [] }, [M]],
      'stewardsOf() puts the lead first, and managedBy() splits a list into the conversations led and observed');
  }

  /* ── A change of the supervisor's own list, which only the user may ask for ── */
  {
    const w = world('manage');
    w.add(SUP, { title: 'Codex supervisor', lastUserAt: clock - 60000 }); w.add(M, { title: 'Fix the build' }); w.add(N, { title: 'Docs pass' });
    table.setManaged(SUP, [M], { [M]: 'Fix the build' }, { dir: w.dir, now: 1 });
    const manage = (op, key, value = '') => ({ action: op, to: value || key, text: '', steward: SUP, caller: SUP, via: 'tool', call: { tool: 'supervise_manage', op, key, value } });
    const take = request(w, manage('take', 'Docs pass'));
    await w.svc.pass();
    eq([answer(w, take).outcome, table.read(w.dir)[SUP].manages], ['submitted', [M, N]], 'a conversation named by its title is ticked when the user asked for it in the supervisor');
    w.add(SUP, { title: 'Codex supervisor', lastUserAt: clock - 40 * 60000 });
    clock += 1000;
    const drop = request(w, manage('drop', M));
    await w.svc.pass();
    eq([answer(w, drop).outcome, /more than 30 minutes older/.test(answer(w, drop).reason), table.read(w.dir)[SUP].manages], ['refused', true, [M, N]],
      'a list change is refused when the user last typed there more than 30 minutes before');
    /* A title more than one conversation has: the supervisor has no other way to learn the key of one off its list. */
    const L = S(8);
    w.add(S(6), { title: 'Release notes', cwd: '/w/app' }); w.add(S(7), { title: 'Release notes', cwd: '/w/docs' });
    table.setManaged(SUP, [M, N, L], { [M]: 'Fix the build', [N]: 'Docs pass', [L]: 'Release notes' }, { dir: w.dir, now: 1 });
    w.svc.refresh();
    const twice = w.svc.list(SUP, 'take', 'Release notes');
    eq([twice.outcome, twice.reason], ['refused', `3 conversations have the title "Release notes": ${S(6)} (in /w/app), ${S(7)} (in /w/docs), `
      + `${L} (folder not known); name one by its key`],
    'a title more than one conversation has is refused with the key and the folder of each, the folder of one known only by its name on the list not known');
  }

  /* ── Taking a conversation over, with the user's yes, and the hand-over ── */
  {
    const w = world('take-lead');
    w.add(SUP, { title: 'Codex supervisor' }); w.add(OBS, { title: 'Night supervisor' }); w.add(M, { title: 'Fix the build' });
    table.setManaged(SUP, [M], {}, { dir: w.dir, now: 1 });
    table.setManaged(OBS, [M], {}, { dir: w.dir, now: 2 });
    const takeLead = (ask) => ({ action: 'take-lead', to: M, text: '', steward: OBS, ask, caller: OBS, via: 'tool', call: { tool: 'supervise_take_lead', key: M, ask } });
    const asked = request(w, takeLead(true));
    await w.svc.pass();
    eq([answer(w, asked).outcome, /^Should I \("Night supervisor"\) take over "Fix the build"\?/.test(answer(w, asked).question)], ['ask', true],
      'asking returns the question for the user');
    clock += 5000;
    w.add(OBS, { title: 'Night supervisor', lastUserAt: clock - 1000 });
    const yes = request(w, Object.assign(takeLead(false), { at: clock }));
    await w.svc.pass();
    const note = w.delivered.find(([k, t]) => k === SUP && /hand "Fix the build" over to "Night supervisor"/.test(t));
    eq([answer(w, yes).outcome, table.state(w.dir).leads[M].pending && table.state(w.dir).leads[M].pending.to, !!note], ['pending', OBS, true],
      'the user\'s yes after the question has the open lead asked to hand the conversation over');
    clock += 1000;
    const hand = request(w, { action: 'hand-over', to: M, text: 'Night supervisor takes over.', steward: SUP, caller: SUP, via: 'tool',
      call: { tool: 'supervise_hand_over', key: M, text: 'Night supervisor takes over.' }, at: clock });
    await w.svc.pass();
    const handed = w.delivered.find(([k]) => k === M);
    eq([answer(w, hand).outcome, table.state(w.dir).leads[M].lead, handed && handed[1].split('\n').slice(1)],
      ['submitted', OBS, ['From your lead supervisor "Codex supervisor": from now on your lead supervisor is "Night supervisor".', 'Night supervisor takes over.']],
      'the hand-over note reaches the conversation and the other supervisor leads it');
    eq(w.delivered.some(([k, t]) => k === OBS && /you now lead "Fix the build"/.test(t)), true, 'the new lead is told that it leads the conversation');
  }

  /* ── The user's yes counts as soon as it reaches the supervisor, before its source writes it into its record ── */
  {
    const w = world('take-lead-fresh-yes');
    w.add(SUP, { title: 'Codex supervisor' }); w.add(OBS, { title: 'Night supervisor', lastUserAt: clock - 60000 }); w.add(M, { title: 'Fix the build' });
    table.setManaged(SUP, [M], {}, { dir: w.dir, now: 1 });
    table.setManaged(OBS, [M], {}, { dir: w.dir, now: 2 });
    const takeLead = (ask) => ({ action: 'take-lead', to: M, text: '', steward: OBS, ask, caller: OBS, via: 'tool', call: { tool: 'supervise_take_lead', key: M, ask } });
    const asked = request(w, takeLead(true));
    await w.svc.pass();
    clock += 2000;
    const early = request(w, Object.assign(takeLead(false), { at: clock }));
    await w.svc.pass();
    clock += 2000;
    w.typed.set(OBS, { text: 'Yes, take it over.', at: clock - 1000 });
    const yes = request(w, Object.assign(takeLead(false), { at: clock }));
    await w.svc.pass();
    eq([answer(w, asked).outcome, answer(w, early).outcome, /has not answered since you asked/.test(answer(w, early).reason), answer(w, yes).outcome,
      table.state(w.dir).leads[M].pending && table.state(w.dir).leads[M].pending.to],
    ['ask', 'refused', true, 'pending', OBS],
    'a yes typed after the question counts while the supervisor\'s listed time still names the message before it');
  }

  /* ── Close, a handoff, and a move ── */
  {
    const w = world('close');
    w.add(CL, { title: 'Release supervisor' }); w.add(M, { title: 'Fix the build' });
    table.setManaged(CL, [M], {}, { dir: w.dir, now: 1 });
    const close = (confirmed) => ({ action: 'close', to: M, text: '', steward: CL, term: termOf(w, M), caller: CL, via: 'command',
      call: { tool: 'steward-relay.py', text: '', to: M, confirmed }, confirmed });
    const busy = request(w, close(false));
    await w.svc.pass();
    const done = request(w, Object.assign(close(true), { at: clock + 1 }));
    await w.svc.pass();
    eq([answer(w, busy).outcome, /^busy: it is working; ask the user/.test(answer(w, busy).reason), answer(w, done).outcome, w.closed, w.confirms.map((c) => c[2])],
      ['refused', true, 'submitted', [[M, false], [M, true]], ['close', 'close']],
      'a close of a working conversation is refused until it is confirmed, and each is confirmed by the supervisor\'s source under its own kind');
    const byNode = request(w, Object.assign(close(true), { at: clock + 2, call: { tool: 'steward-relay.js', text: '', to: M, confirmed: true } }));
    const byOther = request(w, Object.assign(close(true), { at: clock + 3, call: { tool: 'steward-peek.js', text: '', to: M, confirmed: true } }));
    await w.svc.pass();
    eq([answer(w, byNode).outcome, answer(w, byOther).outcome, /does not ask for what the request says/.test(answer(w, byOther).reason), w.closed.length],
      ['submitted', 'refused', true, 3], 'a call that steward-relay.js made counts as one of steward-relay.py, and one another script made does not');
    const handoff = request(w, { action: 'handoff', to: CL, text: 'This belongs to the docs.', from: M, caller: M, via: 'command',
      call: { tool: 'steward-relay.py', text: 'This belongs to the docs.' } });
    w.acts.add(M);
    await w.svc.pass();
    const got = w.delivered.find(([k, t]) => k === CL && t.startsWith('Handoff from "Fix the build"'));
    eq([answer(w, handoff).outcome, answer(w, handoff).steward, !!got], ['submitted', CL, true], 'a handoff reaches the conversation\'s lead as a notice');
    const move = request(w, { action: 'transfer', to: S(7), ids: [M], text: '', steward: CL, caller: CL, via: 'command', call: { tool: 'steward-relay.py', text: '' } });
    await w.svc.pass();
    eq([answer(w, move).outcome, /does not ask for what the request says/.test(answer(w, move).reason)], ['refused', true],
      'a move whose call does not name the conversations it moves is refused (64l carries one out)');
  }

  /* ── Notices ── */
  {
    const w = world('notices');
    w.add(SUP, { title: 'Codex supervisor' }); w.add(OBS, { title: 'Night supervisor' }); w.add(M, { title: 'Fix the build', activity: 'stopped' });
    table.setManaged(SUP, [M], {}, { dir: w.dir, now: 1 });
    table.setManaged(OBS, [M], {}, { dir: w.dir, now: 2 });
    await w.svc.pass();
    const id = request(w, send(SUP, M, 'Run the tests.', termOf(w, M)));
    await w.svc.pass();
    w.add(M, { title: 'Fix the build', activity: 'working', lastActiveAt: clock });
    clock += 1000; await w.svc.pass();
    w.add(M, { title: 'Fix the build', activity: 'stopped', lastActiveAt: clock });
    clock += 1000; await w.svc.pass();
    clock += 3000; await w.svc.pass();
    const turn = w.delivered.filter(([k, t]) => t.startsWith('Supervisor notice from Agent Tower') && /finished its turn/.test(t));
    eq([answer(w, id).outcome, turn.map(([k]) => k), /\(4{8}-0000-4000-8000-4{12}\) finished its turn/.test(turn[0] ? turn[0][1] : ''), /supervise_peek/.test(turn[0] ? turn[0][1] : '')],
      ['submitted', [SUP], true, true],
      'the end of a turn the supervisor started is told to that supervisor alone, worded for its tools, once the stop has held');
    w.delivered.length = 0;
    clock += 61000;
    w.add(M, { title: 'Fix the build', activity: 'waiting', waitingFor: { kind: 'permission', tool: 'Bash', input: 'npm   test' } });
    await w.svc.pass();
    const waits = w.delivered.filter(([, t]) => /is waiting for the user/.test(t));
    eq([waits.map(([k]) => k), (/  Waiting on .*/.exec(waits[0] ? waits[0][1] : '') || [''])[0]], [[SUP], '  Waiting on the user\'s answer to a permission prompt for Bash: npm test'],
      'a wait is told to the lead alone, naming the call it asks to approve with its command');
    w.delivered.length = 0;

    /* The supervisor is not told of a turn the user typed in the conversation after the supervisor's message, whether
       or not the conversation asks the user something; the question is told on its own. */
    const planFile = path.join(w.dir, `${M}.json`);
    const turnByUser = async (text, asks) => {
      fs.writeFileSync(planFile, JSON.stringify({ nodes: [asks ? { title: 'Parser', state: 'discussing', waitingOn: 'user', question: 'Option A or B?' }
        : { title: 'Parser', state: 'done' }] }));
      clock += 61000;
      w.add(M, { title: 'Fix the build', activity: 'stopped', plan: planFile }); await w.svc.pass();
      w.delivered.length = 0;
      clock += 61000;
      const typedAt = clock;
      w.add(M, { title: 'Fix the build', activity: 'working', lastActiveAt: clock, lastUserAt: typedAt, plan: planFile }); await w.svc.pass();
      clock += 1000;
      fs.writeFileSync(planFile.replace(/\.json$/, '.reply.json'), JSON.stringify({ format: 1, at: clock, lastUserAt: typedAt, said: [{ text, at: typedAt }], reply: 'B it is.' }));
      w.add(M, { title: 'Fix the build', activity: 'stopped', lastActiveAt: clock, lastUserAt: typedAt, plan: planFile }); await w.svc.pass();
      clock += 3000; await w.svc.pass();
      return w.delivered.filter(([k, t]) => k === SUP && /finished/.test(t)).map(([, t]) => t);
    };
    eq(await turnByUser('Use option B, please.\nThanks.', true), [], 'the supervisor is not told of a turn the user typed, even while the conversation asks the user something');
    eq(await turnByUser('Thanks, all done.', false), [], 'once it asks nothing, the supervisor whose message started an earlier turn is not told of a turn the user typed');
    w.delivered.length = 0;
    w.add(M, { title: 'Fix the build', activity: 'stopped' });
    w.add(M, { title: 'Fix the build', activity: 'stopped' });
    clock += 61000;
    w.acts.delete(SUP); w.add(SUP, { title: 'Codex supervisor', open: false });
    w.add(M, { title: 'Fix the build', activity: 'waiting' });
    await w.svc.pass();
    eq(w.delivered.filter(([k]) => k === SUP).length, 0, 'a supervisor no window shows is sent nothing');
  }

  /* ── The switches ── */
  {
    const w = world('switches');
    w.add(SUP, { title: 'Codex supervisor' }); w.add(M, { title: 'Fix the build' });
    table.setManaged(SUP, [M], {}, { dir: w.dir, now: 1 });
    await w.svc.pass();
    w.svc.panel.setSwitch(SUP, 'new', true);
    w.add(N, { title: 'Docs pass', createdAt: clock + 1000 });
    await w.svc.pass();
    const t = table.read(w.dir)[SUP];
    eq([t.manages, t.byNew, w.svc.panel.tick(SUP, N, false).outcome, table.read(w.dir)[SUP].newSkip], [[M, N], [N], 'unticked', [N]],
      'New conversations ticks a conversation that started after it was turned on, and one unticked then stays off');
    await w.svc.pass();
    eq(table.read(w.dir)[SUP].manages, [M], 'and is not added again');
    w.svc.panel.setSwitch(SUP, 'all', true);
    await w.svc.pass();
    eq([table.read(w.dir)[SUP].all, table.read(w.dir)[SUP].manages.slice().sort()], [true, [M, N].sort()], 'All manages every conversation a window shows');
    w.add(S(6), { title: 'Closed before', open: false, lastActiveAt: 1 });
    await w.svc.pass();
    eq(table.read(w.dir)[SUP].manages.includes(S(6)), false, 'and not one no window shows');
    /* M was on the list before All was on; once no window shows it, it leaves after GONE_MS, and not before. */
    w.add(M, { title: 'Fix the build', open: false });
    clock += service.GONE_MS - 1000; await w.svc.pass();
    const still = table.read(w.dir)[SUP].manages.includes(M);
    clock += 2000; await w.svc.pass();
    eq([still, table.read(w.dir)[SUP].manages], [true, [N]], 'a conversation that closed stays for a while, then leaves, though it was ticked before All was on');
  }
  /* ── A request the plugin's shared scripts write ── */
  {
    const cp = require('child_process');
    {
      const w = world('scripts');
      clock = Date.now();
      w.add(SUP, { title: 'Codex supervisor' }); w.add(M, { title: 'Fix the build' });
      table.setManaged(SUP, [M], { [M]: 'Fix the build' }, { dir: w.dir, now: 1 });
      /* The window's first pass makes the supervisor the conversation's lead, a new lead term; a request the scripts
         wrote under the term before would be refused as written under another lead. */
      await w.svc.pass();
      const hooks = path.join(tmp('sup-service-hooks'), 'hooks');
      fs.mkdirSync(hooks, { recursive: true });
      for (const sub of ['hooks', 'claude']) {
        for (const f of fs.readdirSync(path.join(root, 'shared', 'plugin', sub)).filter((x) => x.endsWith('.js'))) fs.copyFileSync(path.join(root, 'shared', 'plugin', sub, f), path.join(hooks, f));
      }
      fs.copyFileSync(path.join(root, 'shared', 'plugin', 'codex', 'plan_agent.js'), path.join(hooks, 'plan_agent.js'));
      fs.copyFileSync(path.join(root, 'shared', 'host', 'text-width.js'), path.join(hooks, 'text-width.js'));
      const child = cp.spawn(process.execPath, ['-e', `const S = require(${JSON.stringify(path.join(hooks, 'supervising.js'))});\n`
        + `const r = S.request_relay(${JSON.stringify(SUP)}, ${JSON.stringify(M)}, "Run the tests.", { wait: 10, claimed_wait: 10 });\n`
        + 'process.stdout.write(JSON.stringify([r.outcome, S.describe(r, "relay")]));'],
      { env: Object.assign({}, process.env, { AGENT_TOWER_SUPERVISORS: w.dir }), stdio: ['ignore', 'pipe', 'pipe'] });
      let out = '';
      child.stdout.on('data', (d) => { out += d; });
      let ended = false;
      child.on('close', () => { ended = true; });
      for (let i = 0; i < 300 && !ended; i++) { clock = Date.now(); await w.svc.pass(); await wait(50); }
      let got = null;
      try { got = JSON.parse(out); } catch (_) { got = out; }
      eq([got && got[0], w.delivered.map(([k]) => k)], ['submitted', [M]], 'a request written by the shared scripts\' request_relay is confirmed, carried out and answered');
    }
  }
  /* ── A temporary conversation with its tab closed ── */
  {
    const shared = tmp('sup-service-temp-shared');
    const w = world('temp', path.join(shared, 'supervisors'));
    w.add(SUP, { title: 'Codex supervisor' }); w.add(M, { title: 'Scratch work' });
    table.setManaged(SUP, [M], { [M]: 'Scratch work' }, { dir: w.dir, title: 'Codex supervisor', now: 1 });
    const store = require(path.join(root, 'src', 'session-store.js'));
    const rec = store.createStore({ dir: path.join(shared, store.STORE_DIR), key: '0123456789abcdef', now: () => clock });
    rec.setTemp([['claude-code', M]], { by: 'user', addedAt: clock - 60000, closedAt: clock - 1000, deleteAt: clock + 599000 });
    rec.flush();
    const id = request(w, send(SUP, M, 'Carry on.', termOf(w, M)));
    await w.svc.pass();
    eq([answer(w, id) && answer(w, id).outcome, answer(w, id) && /temporary conversation is closed and waiting to be deleted/.test(answer(w, id).reason), w.delivered],
      ['notReceived', true, []], 'a message to it is not delivered, and the supervisor is told the conversation is closed and waiting to be deleted');
    rec.setTemp([['claude-code', M]], null);
    rec.flush();
    rec.dispose();
    clock += 1000;
    const again = request(w, Object.assign(send(SUP, M, 'Carry on.', termOf(w, M)), { at: clock }));
    await w.svc.pass();
    eq([answer(w, again) && answer(w, again).outcome, w.delivered.length], ['submitted', 1], 'once kept, it receives messages again');
  }
  done();
  await wait(1);
};
