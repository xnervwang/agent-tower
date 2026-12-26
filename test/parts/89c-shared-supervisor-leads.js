// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The lead of a managed conversation in the shared scripts: steward_table.js reads it from stewards.json of version 4,
 * and steward-relay.js writes each request with the conversation's lead term and a sequence number, refuses before
 * writing one what another supervisor leads, asks the window to take a conversation over or hand it over, sends a
 * hand-off only to the lead, and prints the window's reasons as they are. A small stand-in for a window answers the
 * requests, as Agent Tower's window would.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

const S = (n) => `${String(n).repeat(8)}-0000-4000-8000-${String(n).repeat(12)}`;
const LEAD = S(1), OBS = S(2), OBS2 = S(3), M = S(4), M2 = S(5), NOBODY = S(9);
const TITLES = { [LEAD]: 'Release supervisor', [OBS]: 'Night supervisor', [OBS2]: 'Docs supervisor' };
const NAME = (s) => `"${TITLES[s]}" (${s})`;
const NOT_HANDED = ' Say in your reply where it seems to belong, so the user decides.';

module.exports = async ({ eq, tmp, root }) => {
  /* A line break the scripts print on Windows may be \r\n. */
  const lf = (s) => String(s).replace(/\r\n/g, '\n');
  const shared = path.join(root, 'shared', 'plugin');
  const hooks = path.join(tmp('leads-plugin'), 'hooks');
  fs.mkdirSync(hooks, { recursive: true });
  for (const f of fs.readdirSync(path.join(shared, 'hooks'))) fs.copyFileSync(path.join(shared, 'hooks', f), path.join(hooks, f));
  for (const f of fs.readdirSync(path.join(shared, 'claude')).filter((x) => x.endsWith('.js'))) {
    fs.copyFileSync(path.join(shared, 'claude', f), path.join(hooks, f));
  }
  fs.copyFileSync(path.join(root, 'shared', 'host', 'text-width.js'), path.join(hooks, 'text-width.js'));
  const config = tmp('leads-config');
  const env = { ...process.env, CLAUDE_CONFIG_DIR: config };
  /* `body` run by Node with need(name) giving the script `name` of the hooks folder; it prints its answer as JSON. */
  const js = (body) => {
    const r = cp.spawnSync(process.execPath, ['-e', `const need = (n) => require(require('path').join(${JSON.stringify(hooks)}, n + '.js'));\n`
      + `const out = (v) => process.stdout.write(JSON.stringify(v));\n${body}`], { encoding: 'utf8', env });
    try { return JSON.parse(r.stdout); } catch (_) { return { status: r.status, err: (r.stderr || '').slice(-600) }; }
  };

  /* The managed conversations joined the lists just now, so each is active and gets its line in a list (steward.js active_of). */
  const joined = Date.now();
  const stewards = () => ({
    [LEAD]: { manages: [M, M2], at: 1, title: TITLES[LEAD], names: { [M]: 'Fix the build', [M2]: 'Port the parser' }, since: { [M]: joined, [M2]: joined } },
    [OBS]: { manages: [M, M2], at: 2, title: TITLES[OBS], names: { [M]: 'Fix the build', [M2]: 'Port the parser' }, since: { [M]: joined, [M2]: joined } },
    [OBS2]: { manages: [M], at: 3, title: TITLES[OBS2], names: { [M]: 'Fix the build' }, since: { [M]: joined } },
  });
  const leads = (over = {}) => ({ [M]: Object.assign({ lead: LEAD, term: 3, at: 1, why: 'first' }, over),
    [M2]: { lead: OBS, term: 1, at: 1, why: 'first' } });
  /* A data directory with a table, and a window entry of this process listing the conversations in `showing`. The
     scripts are told it is the folder of the table (AGENT_TOWER_SUPERVISORS). */
  const world = ({ version = 4, lead = {}, tickets, showing = [LEAD, OBS, OBS2], noLeads = false } = {}) => {
    const d = tmp('leads-data');
    const t = { version, stewards: stewards() };
    if (!noLeads) t.leads = leads(lead);
    if (tickets) t.tickets = tickets;
    fs.writeFileSync(path.join(d, 'stewards.json'), JSON.stringify(t));
    fs.mkdirSync(path.join(d, 'windows'), { recursive: true });
    fs.writeFileSync(path.join(d, 'windows', `${process.pid}.json`),
      JSON.stringify({ pid: process.pid, at: Date.now(), name: 'Main', folders: [], sessions: showing }));
    fs.mkdirSync(path.join(d, 'relay'), { recursive: true });
    return d;
  };
  /* Input from a file, like a here-document. Node's own pipe is a socket, which the script does not read. */
  const fromFile = (input) => {
    const f = path.join(tmp('leads-input'), 'input.txt');
    fs.writeFileSync(f, input);
    return fs.openSync(f, 'r');
  };
  /* Runs steward-relay.js as `as`; `answer(request)` plays the window and answers each request it writes. With `serve`,
     Agent Tower's own service answers instead: each request is noted as it is written and serve() is called to take it.
     With `open`, standard input is a socket that never ends, like the agent's own input, and the run is stopped after
     20 seconds. */
  const relay = async (data, as, args, { input = '', answer, serve, skip = [], open = false } = {}) => {
    const dir = path.join(data, 'relay');
    const fd = open ? null : fromFile(input);
    const kid = cp.spawn(process.execPath, [path.join(hooks, 'steward-relay.js'), ...args, data],
      { env: { ...env, CLAUDE_CODE_SESSION_ID: as, AGENT_TOWER_SUPERVISORS: data }, stdio: [open ? 'pipe' : fd, 'pipe', 'pipe'] });
    if (fd !== null) fs.closeSync(fd);
    let out = '', err = '', stuck = false;
    kid.stdout.on('data', (d) => { out += d; });
    kid.stderr.on('data', (d) => { err += d; });
    const stop = open ? setTimeout(() => { stuck = true; kid.kill(); }, 20000) : null;
    const asked = [];
    let serving = false;
    const timer = setInterval(() => {
      let names = [];
      try { names = fs.readdirSync(dir); } catch (_) { return; }
      for (const n of names) {
        /* The service renames a request it takes to <id>.taken-<pid>-<machine>, then .doing-, keeping its text. */
        const m = (serve ? /^([0-9a-f-]{36})(?:(\.v4)?\.json|\.(?:taken|doing)-.*)$/ : /^([0-9a-f-]{36})(\.v4)?\.json$/).exec(n);
        if (!m || skip.includes(m[1])) continue;
        let req;
        try { req = JSON.parse(fs.readFileSync(path.join(dir, n), 'utf8')); } catch (_) { continue; }
        if (serve) { if (req && req.id && !asked.some((x) => x.id === req.id)) asked.push(Object.assign({ file: n }, req)); continue; }
        fs.unlinkSync(path.join(dir, n));
        asked.push(Object.assign({ file: n }, req));
        fs.writeFileSync(path.join(dir, m[1] + '.result.json'), JSON.stringify(answer ? answer(req) : { outcome: 'submitted' }));
      }
      /* Only once a request is noted, so that none is taken before it is. */
      if (serve && asked.length && !serving) { serving = true; Promise.resolve(serve()).catch(() => {}).then(() => { serving = false; }); }
    }, 40);
    const code = await new Promise((r) => kid.on('close', r));
    clearInterval(timer);
    clearTimeout(stop);
    return { code, out: lf(out), err: lf(err), asked, stuck };
  };

  /* The skill describes taking over and handing over, and no longer mentions --anyway, --to or the 30-minute hold. */
  {
    const skill = require(path.join(root, 'shared', 'build', 'sync-shared.js')).render(
      fs.readFileSync(path.join(shared, 'skills', 'supervisor', 'SKILL.md'), 'utf8'), fs.readFileSync(path.join(shared, 'claude', 'supervisor-skill.txt'), 'utf8'));
    const script = fs.readFileSync(path.join(shared, 'claude', 'steward-relay.js'), 'utf8');
    const used = [...new Set([...skill.matchAll(/steward-relay\.js((?: --[a-z-]+)+)/g)].flatMap((m) => m[1].trim().split(' ')))];
    eq([/--anyway|--to\b|last 30 minutes|the user last typed to/.test(skill),
      ['--take-lead <session id> --ask', '--take-lead <session id>\n', '--hand-over <session id> <<\'EOF\'', 'word for word',
        'Only a clear yes', 'Never use `SendMessage` with a conversation you observe', 'A handoff goes to the conversation\'s lead']
        .filter((x) => !skill.includes(x)),
      used.length > 0, used.filter((o) => !script.includes(`'${o}'`))],
    [false, [], true, []],
    'the supervisor skill has the take-over question, the hand-over note, hand-offs to the lead and no SendMessage from observers, '
      + 'and names no option the script does not take');
  }

  /* Reading the table. */
  {
    const read = (file) => {
      const d = tmp('leads-read');
      fs.writeFileSync(path.join(d, 'stewards.json'), JSON.stringify(file));
      return js([
        "const t = need('steward_table');",
        `const table = t.read(${JSON.stringify(d)});`,
        `out([t.lead_of(table, "${M}"), t.role_of(table, "${LEAD}", "${M}"), t.role_of(table, "${OBS}", "${M}"),`,
        `  t.role_of(table, "${NOBODY}", "${M}"), t.term_of(table, "${M}"), t.lead_entry(table, "${M}"), table.tickets, table.version,`,
        `  Object.keys(table).sort(), t.lead_of(table, "${OBS}")]);`,
      ].join('\n'));
    };
    const v4 = read({ version: 4, stewards: stewards(), rev: 7,
      leads: { [M]: { lead: LEAD.toUpperCase(), term: 3, at: 10, why: 'takeover', was: OBS, pending: { to: OBS2, at: 20, by: 'consent' },
        tell: { kind: 'handover', from: OBS, text: 'Keep the tests running.', at: 30 } } },
      tickets: { [`${OBS} ${M}`]: { at: 40, term: 3 }, [OBS]: { at: 1, term: 1 }, [`nobody ${M}`]: { at: 1, term: 1 } } });
    eq(v4, [LEAD, 'lead', 'observer', '', 3,
      { lead: LEAD, term: 3, at: 10, why: 'takeover', was: OBS, pending: { to: OBS2, at: 20, by: 'consent' },
        tell: { kind: 'handover', from: OBS, text: 'Keep the tests running.', at: 30 } },
      { [`${OBS} ${M}`]: { at: 40, term: 3 } }, 4, [LEAD, OBS, OBS2].sort(), ''],
    'a version 4 table gives each conversation its lead (in lower case), term, pending hand-over and note not yet shown; '
      + 'the other supervisors observe it, a supervisor that does not manage it has no role, and malformed take-over questions are skipped');

    const v3 = read({ version: 3, stewards: stewards() });
    eq(v3.slice(0, 8), ['', 'observer', 'observer', '', 0, null, {}, 3],
      'a version 3 table has no leads or terms, so every supervisor observes the conversations it manages until a window assigns a lead');

    const v5 = read({ version: 5, stewards: stewards(), leads: { [M]: { lead: OBS, term: 9, at: 1, why: 'something new', extra: 1 } } });
    eq([v5[0], v5[2], v5[4], v5[5].why, v5[7]], [OBS, 'lead', 9, 'first', 5],
      'a table of a later version still gives its leads, and a reason this build does not know reads as "first"');

    const settle = (people, lead) => read({ version: 4, stewards: people, leads: { [M]: { lead, term: 2, at: 1, why: 'first' } } })[0];
    const gone = stewards(); gone[LEAD].manages = [M2];
    const notOne = stewards(); delete notOne[LEAD];
    const managedNow = stewards(); managedNow[LEAD] = { manages: [], at: 0 }; managedNow[OBS].manages = [M, LEAD];
    eq([settle(gone, LEAD), settle(notOne, LEAD), settle(managedNow, LEAD), settle(stewards(), 'not-an-id'), settle(stewards(), OBS)],
      ['', '', '', '', OBS],
      'a lead that no longer has the conversation on its list, is no supervisor, or is now itself a managed conversation, '
      + 'and a lead that is not a session id: none of them counts as a lead');

    const odd = read({ version: 4, stewards: stewards(),
      leads: { [M]: { lead: LEAD, term: '3', at: -1, why: 7, pending: { to: 'x', at: 1 }, tell: { kind: 'shout', text: 'x' } },
        [OBS]: { lead: LEAD, term: 1 } } });
    eq([odd[0], odd[4], odd[5], odd[9]], [LEAD, 0, { lead: LEAD, term: 0, at: 0, why: 'first', was: '' }, ''],
      'a lead entry\'s bad fields are dropped (a term or time that is not a positive number, an unknown reason, a hand-over to no '
      + 'session, a note of an unknown kind), and a supervisor has no lead, whatever the table says');
  }

  /* Flags that are gone. */
  {
    const d = world();
    const anyway = await relay(d, LEAD, ['--anyway', M], { input: 'Ship it.' });
    const to = await relay(d, M, ['--handoff', '--to', OBS], { input: 'This belongs to the docs work.' });
    eq([anyway.code, anyway.out.split('\n')[0], anyway.asked.length, to.code, to.out.split('\n')[0], to.asked.length],
      [2, 'usage error: --anyway is gone: only a conversation\'s lead sends it messages.', 0,
        2, 'usage error: --to is gone: a hand-off always goes to the conversation\'s lead supervisor.', 0],
      '--anyway and --to fail with a usage error saying the flag is gone, before any request reaches a window');
  }

  /* A lead's request: the new file name, its lead term and its sequence number. */
  {
    const d = world();
    const dir = path.join(d, 'relay');
    const [a, b, c, e] = ['a', 'b', 'c', 'e'].map((x) => `${x.repeat(8)}-1111-4111-8111-${x.repeat(12)}`);
    fs.writeFileSync(path.join(dir, `${a}.taken-123`), JSON.stringify({ id: a, to: M, seq: 6 }));
    fs.writeFileSync(path.join(dir, `${e}.doing-123`), JSON.stringify({ id: e, to: M, seq: 8 }));
    fs.writeFileSync(path.join(dir, `${b}.v4.json`), JSON.stringify({ id: b, to: M, seq: 4 }));
    fs.writeFileSync(path.join(dir, `${c}.v4.json`), JSON.stringify({ id: c, to: M2, seq: 9 }));
    const sent = await relay(d, LEAD, [M], { input: 'Run the tests again.\n', skip: [b, c] });
    const r = sent.asked[0] || {};
    eq([sent.code, sent.out.trim(), sent.asked.length, /^[0-9a-f-]{36}\.v4\.json$/.test(r.file || ''), r.action, r.to, r.steward, r.text, r.term, r.seq],
      [0, 'Sent: it reached the conversation as the user\'s message.', 1, true, 'send', M, LEAD,
        'Run the tests again.', 3, 9],
      'the lead\'s message is written as <id>.v4.json with the conversation\'s lead term and a sequence number above every '
      + 'request for that conversation, including those already taken or being carried out');
    /* A panel that did not answer: the window keeps the message to send it later, which is no failure. */
    const queued = await relay(world(), LEAD, [M], { input: 'Run the tests again.\n',
      answer: () => ({ outcome: 'queued', reason: 'the panel showing it did not answer within 10 seconds' }) });
    eq([queued.code, queued.out.trim()], [0, 'Queued, not sent yet: the panel showing it did not answer within 10 seconds.'],
      'a message the window queued because its panel did not answer is reported as queued, and the script exits 0');
    const replaced = await relay(world(), LEAD, [M], { input: 'Run the tests again.\n', answer: () => ({ outcome: 'submitted', dropped: ['Wait for the build.'] }) });
    eq([replaced.code, replaced.out.trim().split('\n')], [0, ['Sent: it reached the conversation as the user\'s message.',
      'This message replaces your earlier one, which the panel had not taken yet: "Wait for the build.".']],
    'a message sent while an earlier one waited for its panel says that the earlier one is dropped');
    const first = await relay(world({ noLeads: true }), LEAD, [M2], { input: 'Carry on.' });
    eq([first.asked[0] && first.asked[0].term, first.asked[0] && first.asked[0].seq], [0, 1],
      'a request for a conversation with no lead entry yet carries term 0, and the first request for a conversation gets sequence number 1');
  }

  /* An observer is refused before a request is written, whatever it asks. */
  {
    const d = world();
    const why = `"Fix the build" is led by ${NAME(LEAD)}; you observe it. To act on it, run steward-relay.js --take-lead ${M} --ask and ask the user.`;
    const runs = [
      await relay(d, OBS, [M], { input: 'Stop and wait.' }),
      await relay(d, OBS, ['--rename', M], { input: 'Build fix' }),
      await relay(d, OBS, ['--close', M]),
      await relay(d, OBS, ['--resume', M], { input: 'Go on.' }),
      await relay(d, OBS, ['--archive', M, M2]),
    ];
    eq(runs.map((r) => [r.code, r.out.trim().split('\n')[0]]), [
      [1, `Not sent: ${why}`], [1, `Not done: ${why}`], [1, `Not done: ${why}`], [1, `Not done: ${why}`],
      [1, `Not archived: "Fix the build" (${M}): ${why}`]],
    'an observer\'s message, rename, close, resume and archive are refused with the window\'s reason, which names the lead');
    eq([runs.slice(0, 4).every((r) => r.asked.length === 0), runs[4].asked.map((r) => [r.action, r.ids, r.terms])],
      [true, [['archive', [M2], { [M2]: 1 }]]],
      'only the archive writes a request, for the conversations it leads, each with its lead term');
    const pending = world({ lead: { pending: { to: OBS, at: Date.now(), by: 'consent' } } });
    const waiting = await relay(pending, OBS, [M], { input: 'Stop and wait.' });
    eq([waiting.code, waiting.out.trim(), waiting.asked.length],
      [1, `Not sent: "Fix the build" is being handed over from ${NAME(LEAD)} to you; send it nothing until a notice says you lead it.`, 0],
      'the supervisor taking the conversation over is told to wait until the hand-over is done');
  }

  /* The window's reasons are printed as they are. Each reason gets a data directory of its own, so the reasons run at
     once, and its four requests run one after another. */
  {
    const reasons = [
      `"Fix the build" is led by ${NAME(OBS)}; you observe it. To act on it, run steward-relay.py --take-lead ${M} --ask and ask the user.`,
      `"Fix the build" has no lead supervisor now; run steward-relay.py --take-lead ${M} --ask and ask the user.`,
      `The lead of "Fix the build" changed after you wrote this request; it is ${NAME(OBS)} now.`,
      `"Fix the build" is being handed over from ${NAME(LEAD)} to ${NAME(OBS2)}.`,
      `"Fix the build" is being handed over from ${NAME(LEAD)} to you; send it nothing until a notice says you lead it.`,
      `The take-over question for "Fix the build" was asked more than 30 minutes ago. Ask the user again with --take-lead ${M} --ask.`,
      `Only ${NAME(LEAD)}, the lead handing "Fix the build" over, can run --hand-over.`,
    ];
    const each = await Promise.all(reasons.map(async (reason) => {
      const d = world();
      const refuse = () => ({ outcome: 'refused', reason });
      return [
        (await relay(d, LEAD, [M], { input: 'Go on.', answer: refuse })).out.trim(),
        (await relay(d, LEAD, ['--rename', M], { input: 'Build fix', answer: refuse })).out.trim(),
        (await relay(d, OBS, ['--take-lead', M, '--ask'], { answer: refuse })).out.trim(),
        (await relay(d, LEAD, ['--hand-over', M], { input: 'Over to the night supervisor.', answer: refuse })).out.trim(),
      ];
    }));
    const [sends, renames, takes, gives] = [0, 1, 2, 3].map((i) => each.map((r) => r[i]));
    eq([sends, renames, takes, gives],
      [reasons.map((r) => `Not sent: ${r}`), reasons.map((r) => `Not done: ${r}`), reasons.map((r) => `Not done: ${r}`),
        reasons.map((r) => `Not done: ${r}`)],
      'a window\'s reason for refusing a message, a rename, a take-over or a hand-over is printed word for word after "Not sent" or "Not done"');
  }

  /* Taking a conversation over. */
  {
    const question = `Should I (${NAME(OBS)}) take over "Fix the build"? It is led by ${NAME(LEAD)} now. If you agree, ${NAME(LEAD)} becomes an observer and I go on with what you asked.`;
    const d = world();
    const ask = await relay(d, OBS, ['--take-lead', M, '--ask'], { answer: () => ({ outcome: 'ask', question }) });
    const r = ask.asked[0] || {};
    eq([ask.code, r.action, r.ask, r.to, r.steward, r.term, r.seq, /\.v4\.json$/.test(r.file || ''), ask.out.split('\n').includes(question),
      /^Ask the user this, word for word, and end your turn/.test(ask.out), ask.out.includes(`Then run steward-relay.js --take-lead ${M}, without --ask.`)],
    [0, 'take-lead', true, M, OBS, 3, 1, true, true, true, true],
    '--take-lead --ask writes a take-lead request with ask set, the lead term and a sequence number, and prints the window\'s question '
      + 'on its own line, then how to go on after the user\'s answer');

    const again = ` Ask the user again with --take-lead ${M} --ask.`;
    const none = await relay(d, OBS, ['--take-lead', M]);
    const old = await relay(world({ tickets: { [`${OBS} ${M}`]: { at: Date.now() - 31 * 60000, term: 3 } } }), OBS, ['--take-lead', M]);
    const moved = await relay(world({ tickets: { [`${OBS} ${M}`]: { at: Date.now() - 60000, term: 2 } } }), OBS, ['--take-lead', M]);
    eq([none, old, moved].map((x) => [x.code, x.out.trim(), x.asked.length]), [
      [1, `Not done: you have not asked the user whether to take over "Fix the build".${again}`, 0],
      [1, `Not done: you asked the user about taking over "Fix the build" more than 30 minutes ago.${again}`, 0],
      [1, `Not done: the lead of "Fix the build" changed after you asked the user.${again}`, 0]],
    '--take-lead is refused before any request is written, with a note to ask the user again, when no question was asked, the '
      + 'question is older than 30 minutes, or the lead changed since');

    const asked = { tickets: { [`${OBS} ${M}`]: { at: Date.now() - 60000, term: 3 } } };
    const agreed = await relay(world(asked), OBS, ['--take-lead', M], { answer: () => ({ outcome: 'pending', lead: LEAD }) });
    const now = await relay(world(asked), OBS, ['--take-lead', M], { answer: () => ({ outcome: 'lead' }) });
    const busy = await relay(world({ ...asked, lead: { pending: { to: OBS2, at: Date.now(), by: 'consent' } } }), OBS, ['--take-lead', M]);
    const mine = await relay(world(), LEAD, ['--take-lead', M, '--ask']);
    const t = agreed.asked[0] || {};
    eq([t.action, t.ask, t.to, t.term, agreed.code, agreed.out.trim().startsWith(`Agreed: ${NAME(LEAD)} is asked to hand "Fix the build" over to you`),
      now.code, now.out.trim().startsWith('You lead "Fix the build" now. A notice asks you to tell the conversation so'),
      busy.code, busy.out.trim(), busy.asked.length, mine.code, mine.out.trim(), mine.asked.length],
    ['take-lead', false, M, 3, 0, true, 0, true,
      1, `Not done: "Fix the build" is being handed over from ${NAME(LEAD)} to ${NAME(OBS2)}.`, 0,
      0, 'You already lead "Fix the build"; act on it as the user asked.', 0],
    'after the user agreed, --take-lead writes a take-lead request without ask and says the lead is asked to hand it over, or that '
      + 'this supervisor leads it now; one being handed over to another supervisor is refused, and its lead is told it already leads it');
  }

  /* Handing a conversation over. */
  {
    const handing = { lead: { pending: { to: OBS, at: Date.now(), by: 'consent' } } };
    const stranger = await relay(world(handing), OBS2, ['--hand-over', M], { input: 'Over to the docs supervisor.' });
    const taker = await relay(world(handing), OBS, ['--hand-over', M], { input: 'I take over.' });
    const why = `Not done: Only ${NAME(LEAD)}, the lead handing "Fix the build" over, can run --hand-over.`;
    eq([stranger.code, stranger.out.trim(), stranger.asked.length, taker.code, taker.out.trim(), taker.asked.length],
      [1, why, 0, 1, why, 0],
      '--hand-over is refused before a request is written when it comes from any supervisor but the lead handing the conversation over, even the one it goes to');
    const note = 'You were fixing the flaky build test. The night supervisor takes over.';
    const done = await relay(world(handing), LEAD, ['--hand-over', M], { input: note + '\n', answer: () => ({ outcome: 'submitted', lead: OBS }) });
    const kept = await relay(world(handing), LEAD, ['--hand-over', M], { input: note, answer: () => ({ outcome: 'kept', lead: OBS }) });
    const after = `The hand-over of "Fix the build" is finished; ${NAME(OBS)} leads it now.`;
    const late = await relay(world({ lead: { lead: OBS, term: 4, was: LEAD } }), LEAD, ['--hand-over', M],
      { input: note, answer: () => ({ outcome: 'refused', reason: after }) });
    const h = done.asked[0] || {};
    eq([h.action, h.to, h.text, h.steward, h.term, done.code, done.out.trim(), kept.code, kept.out.trim().startsWith('Handed over: the note did not reach "Fix the build" now, so it is shown the note at its next turn'),
      late.code, late.out.trim(), late.asked.length],
    ['hand-over', M, note, LEAD, 3, 0, `Handed over: the note was sent to "Fix the build", and ${NAME(OBS)} leads it now; you observe it.`, 0, true,
      1, `Not done: ${after}`, 1],
    'the lead\'s --hand-over writes a hand-over request with the note from standard input and says who leads the conversation now, '
      + 'also when the note waits for the conversation\'s next turn; a second hand-over after that is refused by the window, and the refusal is printed');
  }

  /* A hand-off from a managed conversation goes to its lead only. */
  {
    const project = path.join(config, 'projects', 'p');
    fs.mkdirSync(project, { recursive: true });
    fs.writeFileSync(path.join(project, `${M}.jsonl`), JSON.stringify({ type: 'user', message: {
      content: `Sent by the supervisor "Night supervisor" (${OBS}) for the user:\nDeploy the docs.` } }) + '\n');
    const words = 'The user asked for the docs deploy, which the docs conversation owns.';
    const handed = await relay(world(), M, ['--handoff'], { input: words,
      answer: (req) => ({ outcome: 'submitted', steward: req.to, stewardTitle: TITLES[req.to] }) });
    const h = handed.asked[0] || {};
    eq([handed.code, h.action, h.to, h.from, h.term, h.text, handed.out.trim().startsWith(`Handed off to your lead supervisor ${NAME(LEAD)}, marked as not from the user.`),
      [TITLES[OBS], TITLES[OBS2], OBS, OBS2].some((x) => handed.out.includes(x))],
    [0, 'handoff', LEAD, M, 3, words, true, false],
    '--handoff asks for the conversation\'s lead, with its lead term, even when another supervisor\'s message started the turn, and '
      + 'names only the lead');
    const away = await relay(world({ showing: [OBS, OBS2] }), M, ['--handoff'], { input: words });
    const leaderless = await relay(world({ lead: { lead: '' } }), M, ['--handoff'], { input: words });
    const old = await relay(world({ version: 3, noLeads: true }), M, ['--handoff'], { input: words });
    eq([away, leaderless, old].map((x) => [x.code, x.out.trim(), x.asked.length]), [
      [1, `Not done: its lead supervisor is not open in a VS Code window.${NOT_HANDED}`, 0],
      [1, `Not done: the supervisors of this conversation only observe it now.${NOT_HANDED}`, 0],
      [1, `Not done: the supervisors of this conversation only observe it now.${NOT_HANDED}`, 0]],
    'a hand-off is refused without a request when the lead is not open in a window, even with its observers open, and when the '
      + 'conversation has no lead; the observers are not named');
  }

  /* No window takes the request. Each run waits out its second, so the four run at once. */
  {
    const quick = (data, as, argv, input) => new Promise((resolve) => {
      const fd = fromFile(input);
      const kid = cp.spawn(process.execPath, ['-e', [
        "const path = require('path');",
        "const m = require(process.argv[1]), { run_cli } = require(path.join(path.dirname(process.argv[1]), 'pycompat.js'));",
        'm.WAIT_SECONDS = m.OTHER_WAIT_SECONDS = 1;',
        'run_cli(m.main, { argv: process.argv.slice(2) });'].join('\n'), path.join(hooks, 'steward-relay.js'), ...argv, data],
      { env: { ...env, CLAUDE_CODE_SESSION_ID: as, AGENT_TOWER_SUPERVISORS: data }, stdio: [fd, 'pipe', 'pipe'] });
      fs.closeSync(fd);
      let out = '', err = '';
      kid.stdout.on('data', (d) => { out += d; });
      kid.stderr.on('data', (d) => { err += d; });
      kid.on('close', (status) => resolve([status, lf(out || err).trim(), fs.readdirSync(path.join(data, 'relay')).length]));
    });
    const said = 'Not done: nothing took the request within 1 second. Agent Tower\'s background process carries out such requests only while '
      + 'agentTower.chat.runInBackground is on and every conversation on this machine belongs to Agent Tower\'s own chat pages; '
      + 'otherwise a VS Code window that shows this supervisor carries them out, so it has to be open in a VS Code window.';
    const runs = await Promise.all([quick(world(), LEAD, [M], 'Go on.'), quick(world({ showing: [LEAD, M] }), LEAD, [M], 'Go on.'),
      quick(world({ showing: [M] }), OBS, ['--take-lead', M, '--ask'], ''), quick(world({ showing: [OBS] }), OBS, ['--take-lead', M, '--ask'], '')]);
    eq(runs, runs.map(() => [1, said, 0]),
      'a request no window took is withdrawn, and the script says the supervisor has to be open in a VS Code window, where its requests are carried out');
  }

  /* The answer for a new or reopened conversation. */
  {
    const d = world();
    const folder = tmp('leads-folder');
    const opened = await relay(d, LEAD, ['--open', folder], { input: 'Port the reader.',
      answer: () => ({ outcome: 'submitted', ticked: true, sessionId: S(6) }) });
    const resumed = js([
      "const m = need('steward-relay');",
      'out(m.resume_said({ outcome: "submitted", ticked: true }, "Go on."));',
    ].join('\n'));
    eq([opened.code, opened.out.split('\n')[0], resumed[0].endsWith('It is now ticked for you in the Supervisor panel. You are its lead supervisor.')],
      [0, 'Opened: a new conversation was started and its first message sent. It is now ticked for you in the Supervisor panel. You are its lead supervisor.', true],
      'after --open or --resume the script says this supervisor now leads the conversation');

    const roomed = await relay(d, LEAD, ['--open', folder], { input: 'Port the reader.',
      answer: () => ({ outcome: 'submitted', ticked: true, sessionId: S(7), madeRoom: { key: NOBODY, title: 'Old notes' } }) });
    const roomedResume = js([
      "const m = need('steward-relay');",
      'const r = (room) => m.resume_said({ outcome: "submitted", ticked: true, madeRoom: room }, "")[0];',
      `out([r({ key: "${NOBODY}" }), r({ key: 7, title: "Old notes" }), r("${NOBODY}")]);`,
    ].join('\n'));
    const tail = 'It is now ticked for you in the Supervisor panel.';
    eq([roomed.out.split('\n')[0], roomedResume.map((l) => l.slice(l.indexOf(tail)))],
      [`Opened: a new conversation was started and its first message sent. ${tail} To make room, the window unticked "Old notes" `
        + `(${NOBODY}), the inactive conversation on your list that had been idle longest: your list held 1000 conversations, the most it can hold. `
        + 'You are its lead supervisor.',
      [`${tail} To make room, the window unticked ${NOBODY}, the inactive conversation on your list that had been idle longest: your list held 1000 `
        + 'conversations, the most it can hold. You are its lead supervisor.',
        `${tail} You are its lead supervisor.`, `${tail} You are its lead supervisor.`]],
      'the answer names the conversation the window unticked to make room, by its key alone when it has no title; '
        + 'a madeRoom without a string key adds nothing');

    const full = await relay(d, LEAD, ['--open', folder], { input: 'Port the reader.',
      answer: () => ({ outcome: 'submitted', ticked: false, tickedReason: 'your list has 100 conversations.', sessionId: S(7) }) });
    const unsaid = await relay(d, LEAD, ['--open', folder], { input: 'Port the reader.',
      answer: () => ({ outcome: 'submitted', sessionId: S(8) }) });
    const resumedAs = js([
      "const m = need('steward-relay');",
      'out([m.resume_said({ outcome: "submitted", ticked: false }, "Go on.")[0],',
      '  m.resume_said({ outcome: "submitted" }, "Go on.")[0]]);',
    ].join('\n'));
    /* The tools' words for the same answers (supervising.js describe()). */
    const toolSaid = js([
      "const s = need('supervising');",
      'const local = { answered: true, via: "tool" };',
      'out([s.describe({ outcome: "submitted", ticked: false, tickedReason: "your list has 100 conversations.", sessionId: "x", local }, "open").split("\\n")[0],',
      '  s.describe({ outcome: "submitted", ticked: false, local }, "resume")]);',
    ].join('\n'));
    /* --drop and supervise_manage's drop need the user's own request, so the room is the user's to make. */
    const room = 'ask the user to untick one in the Supervisor panel, or wait until one is no longer active';
    const notTicked = (why) => (why ? ` It was not ticked for you in the Supervisor panel (${why}), so you do not manage it. `
      + `Act on the reason in brackets, then run --take for this one; when your list has 100 active conversations, first ${room}.`
      : ' It was not ticked for you in the Supervisor panel, so you do not manage it; the window gave no reason. '
        + `If your list has 100 active conversations, ${room}; then run --take for this one.`);
    const notTickedTool = (why) => (why ? ` It was not ticked for you in the Supervisor panel (${why}), so you do not manage it. `
      + `Act on the reason in brackets, then tick it with supervise_manage, op take; when your list has 100 active conversations, first ${room}.`
      : ' It was not ticked for you in the Supervisor panel, so you do not manage it; the window gave no reason. '
        + `If your list has 100 active conversations, ${room}; then tick this one with supervise_manage, op take.`);
    eq([full.code, full.out.split('\n')[0], unsaid.out.split('\n')[0], resumedAs, toolSaid],
      [0, `Opened: a new conversation was started and its first message sent.${notTicked('your list has 100 conversations')}`,
        'Opened: a new conversation was started and its first message sent.',
        [`Opened: the conversation was opened in a VS Code window, and the message was sent as the user's message.${notTicked('')}`,
          'Opened: the conversation was opened in a VS Code window, and the message was sent as the user\'s message.'],
        [`Opened: a new conversation was started and its first message sent.${notTickedTool('your list has 100 conversations')}`,
          `Opened: the conversation was opened in a VS Code window.${notTickedTool('')}`]],
      'an answer with ticked false gives the reason and the commands to take the conversation, the script\'s and the tools\', and leaves '
        + 'making room to the user; one without ticked names no lead');
  }

  /* Input that never ends, as the agent's own is when another command on the line has a here-document. On Linux and
     macOS that is a socket, which the script leaves unread. On Windows it is a named pipe, which looks like a
     here-document, so only --take with a conversation named is checked there. */
  {
    const socket = process.platform !== 'win32';
    const runs = await Promise.all([relay(world(), LEAD, ['--take', M], { open: true }),
      ...(socket ? [relay(world(), LEAD, ['--take'], { open: true }), relay(world(), LEAD, [M], { open: true })] : [])]);
    eq([[runs[0].stuck, runs[0].code, runs[0].asked.map((r) => [r.action, r.to])], ...runs.slice(1).map((r) => [r.stuck, r.code, r.out.trim(), r.asked.length])],
      [[false, 0, [['take', M]]], ...(socket ? [[false, 1, 'Not done: no conversation was named.', 0], [false, 1, 'Not done: nothing on standard input.', 0]] : [])],
      'with input that never ends, --take naming a conversation goes ahead, and --take naming none or a message stops at once '
        + 'and says what is missing');
  }

  /* A temporary conversation: --temp goes with --open only, the request carries it, and the answer says whether the window
     made the conversation temporary. */
  {
    const d = world();
    const folder = tmp('leads-folder');
    const made = await relay(d, LEAD, ['--open', folder, '--temp'], { input: 'Check the disk use once.',
      answer: () => ({ outcome: 'submitted', ticked: true, sessionId: S(6), temporary: true }) });
    const notMade = await relay(d, LEAD, ['--open', folder, '--temp'], { input: 'Check the disk use once.',
      answer: () => ({ outcome: 'submitted', ticked: true, sessionId: S(7), temporary: false, temporaryReason: 'Agent Tower has no temporary conversations' }) });
    const plain = await relay(d, LEAD, ['--open', folder], { input: 'Port the reader.', answer: () => ({ outcome: 'submitted', sessionId: S(8) }) });
    const misused = await relay(d, LEAD, ['--rename', M, '--temp'], { input: 'A title' });
    eq([made.code, made.asked.map((r) => r.temp), made.out.split('\n')[0].endsWith('You are its lead supervisor. It is a temporary conversation: the session list '
      + 'does not show it, and it is deleted from disk a while after it is closed.'),
    notMade.out.split('\n')[0].endsWith(' It could not be made temporary (Agent Tower has no temporary conversations).'),
    plain.asked.map((r) => 'temp' in r), /temporary/.test(plain.out), misused.code, misused.asked.length],
    [0, [true], true, true, [false], false, 2, 0],
    '--open --temp asks the window for a temporary conversation and says whether it is one; without --temp the request has no temp, '
      + 'and --temp with any other action is a usage error that writes no request');
  }

  /* --transfer: the script refuses what this supervisor does not lead before it writes a request, names the user's
     message by --said-at, and prints the answer a line per conversation. The answer is Agent Tower's own
     (src/supervisors/service.js, relay.js), so the line naming the user's message is the one it gives back. */
  {
    const d = world(), T = S(7), said = Math.floor((Date.now() - 60000) / 1000) * 1000;
    const stamp = new Date(said).toISOString().replace('T', ' ').replace(/\.\d+Z$/, ' UTC');
    const words = { text: 'Give the build work to a new supervisor', at: said };
    const service = require(path.join(root, 'src', 'supervisors', 'service.js'));
    const rows = [[LEAD, TITLES[LEAD]], [OBS, TITLES[OBS]], [OBS2, TITLES[OBS2]], [M, 'Fix the build'], [M2, 'Port the parser'], [T, 'Build supervisor']]
      .map(([key, title]) => ({ key, title, activity: 'stopped', running: true, open: true, lastUserAt: said }));
    const svc = service.create({ dir: d, pid: process.pid, sessions: () => rows, actsFor: (k) => k === LEAD,
      deliver: async () => ({ outcome: 'submitted', reason: '' }), confirm: async () => true,
      lastTyped: (k) => (k === LEAD ? words : null), typedAt: (k, at) => (k === LEAD && Math.abs(at - said) < 1000 ? words : null), knows: () => true });
    let some;
    try {
      await svc.pass();
      some = await relay(d, LEAD, ['--transfer', T, M, M2, NOBODY, '--said-at', stamp], { serve: () => svc.take() });
    } finally { svc.dispose(); }
    const r = some.asked[0] || {};
    eq([some.code, some.out.trim().split('\n'), some.asked.length, r.action, r.to, r.ids, r.saidAt, r.terms, r.steward],
      [1, [`Not moved: "Port the parser" (${M2}): it is led by ${NAME(OBS)}; you observe it.`,
        `Not moved: ${NOBODY}: it is not on your list.`,
        `The user's message that asked for it: ${stamp}, "Give the build work to a new supervisor"`,
        `Moved: "Fix the build" (${M}).`, `"Build supervisor" (${T}) is a supervisor now and leads it; Agent Tower sent it one notice that lists it.`],
      1, 'transfer', T, [M], said, { [M]: 3 }, LEAD],
      '--transfer refuses what another supervisor leads and what is not on the list before writing the request, which names '
        + 'the target, the conversations with their lead terms and the user\'s message, and prints Agent Tower\'s answer, '
        + 'the user\'s message that asked for the move first');
    const answer = (req) => ({ outcome: 'submitted', results: req.ids.map((k) => ({ key: k, title: '', outcome: 'moved' })) });
    const all = await relay(world(), LEAD, ['--transfer', T], { input: `${M}\n${M}\n`, answer });
    const none = await relay(d, LEAD, ['--transfer', T], { input: '' });
    const bad = await Promise.all([
      relay(d, LEAD, ['--transfer', 'opencode-plus:ses_1', M]), relay(d, LEAD, ['--transfer', LEAD, M]),
      relay(d, LEAD, ['--transfer', T, M, '--said-at', 'yesterday']), relay(d, LEAD, ['--transfer', T, T])]);
    eq([all.code, all.asked.map((x) => [x.ids, x.saidAt]), none.code, none.out.trim(),
      bad.map((x) => [x.code, x.out.trim().split('\n')[0], x.asked.length])],
    [0, [[[M], 0]], 1, 'Not done: no conversation was named.', [
      [1, 'Not done: opencode-plus:ses_1 is not a Claude Code session id; only a Claude Code conversation can be a supervisor.', 0],
      [1, 'Not done: the target is this supervisor itself.', 0],
      [2, 'Not done: --said-at takes a time as steward-peek.js --said prints it, such as "2026-01-15 09:30:00 UTC".', 0],
      [1, `Not moved: ${T}: it is the target.`, 0]]],
    '--transfer takes the conversations from a here-document once each, leaves the user\'s message to the window without '
      + '--said-at, and refuses another agent\'s conversation as the target, the supervisor itself, a time it cannot read and '
      + 'the target among the conversations');
  }

  /* "allSkip": a supervisor with "All, including new ones" on does not manage the conversations moved away from it. */
  {
    const d = tmp('leads-read');
    const people = stewards();
    people[LEAD] = { manages: [M2], ticked: [], all: true, allSkip: [M], at: 1, title: TITLES[LEAD], names: {} };
    people[OBS2].allSkip = [M];
    fs.writeFileSync(path.join(d, 'stewards.json'), JSON.stringify({ version: 4, stewards: people }));
    const got = js([
      "const t = need('steward_table');",
      `const table = t.read(${JSON.stringify(d)});`,
      `out([t.manages(table, "${LEAD}", "${M}"), t.manages(table, "${LEAD}", "${NOBODY}"), t.stewards_of(table, "${M}"),`,
      `  table["${LEAD}"].allSkip, table["${OBS2}"].allSkip, t.manages(table, "${OBS2}", "${M}")]);`,
    ].join('\n'));
    eq(got, [false, true, [OBS, OBS2], [M], [], true],
      'a supervisor with "all" on manages every conversation but the ones in its "allSkip", which is read only with "all" on');
  }

  /* Reading stewards.json while a window writes it: on Windows the file can be missing or unreadable for a moment while
     the window holds its lock directory, and steward_table waits that out instead of taking it for no table. */
  {
    const file = path.join(tmp('leads-read'), 'stewards.json');
    const timed = (before) => js([
      "const steward_table = need('steward_table');",
      `const f = ${JSON.stringify(file)};`,
      before,
      'const t0 = process.hrtime.bigint(); const got = steward_table.read_whole(f); const took = Number(process.hrtime.bigint() - t0) / 1e9;',
      'out([got, took]);',
    ].join('\n'));
    const none = timed('');
    fs.mkdirSync(file + '.lock');
    const stuck = timed('');
    /* A thread of its own writes the file and takes the lock away after 0.05 s, while read_whole() waits. */
    const late = timed([
      "const { Worker } = require('worker_threads');",
      'new Worker(`setTimeout(() => { const fs = require("fs"); fs.writeFileSync(${JSON.stringify(f)}, JSON.stringify({ version: 4 })); '
        + 'fs.rmdirSync(${JSON.stringify(f)} + ".lock"); }, 50);`, { eval: true });',
    ].join('\n'));
    fs.writeFileSync(file, '{"version": 4, "stew');
    const broken = timed('');
    eq([none[0], none[1] < 0.05, stuck[0], stuck[1] >= 0.19 && stuck[1] < 1, late[0], broken[0], broken[1] < 0.05],
      [null, true, null, true, { version: 4 }, null, true],
      'steward_table reads stewards.json at once when there is no lock; while a window holds the lock it waits up to 0.2 s for the '
        + 'file the window writes; a broken file with no lock reads as no table');
  }

  /* --draft: the lead's suggested answer to one row goes to the window that shows the lead, which puts it in its Answer view;
     the script says what the window answered, and refuses an observer, a malformed row and a missing text. */
  {
    const d = world();
    const ok = await relay(d, LEAD, ['--draft', M, '2.1'], { input: 'Yes, merge it.\n', answer: () => ({ outcome: 'drafted' }) });
    const kept = await relay(d, LEAD, ['--draft', M, '2.1'], { input: 'No.', answer: () => ({ outcome: 'kept', reason: 'the user has written their own answer to it' }) });
    const gone = await relay(d, LEAD, ['--draft', M, '3'], { input: 'No.',
      answer: () => ({ outcome: 'notAsked', reason: "row 3 of that conversation's plan is not waiting for the user's answer" }) });
    const observer = await relay(d, OBS, ['--draft', M, '2.1'], { input: 'No.' });
    const badRow = await relay(d, LEAD, ['--draft', M, 'two'], { input: 'No.' });
    const noRow = await relay(d, LEAD, ['--draft', M], { input: 'No.' });
    const noText = await relay(d, LEAD, ['--draft', M, '1'], { input: '' });
    const req = ok.asked[0] || {};
    eq([ok.code, /^Drafted: /.test(ok.out), /Nothing was sent/.test(ok.out), req.action, req.to, req.row, req.text, req.steward, req.term,
      kept.code, kept.out.trim(), gone.code, gone.out.trim(), observer.code, observer.asked.length, /led by/.test(observer.out),
      badRow.code, noRow.code, noText.code, noText.asked.length],
    [0, true, true, 'draft', M, '2.1', 'Yes, merge it.', LEAD, 3,
      1, 'Not drafted: the user has written their own answer to it there, and that stays.',
      1, "Not drafted: row 3 of that conversation's plan is not waiting for the user's answer.", 1, 0, true,
      2, 2, 1, 0],
    'a draft request carries the row, the text, the lead and its term; the script reports drafted, kept and not asked, and writes no '
      + 'request for an observer, a malformed or missing row, or an empty text');
    /* Where the conversation host put it in a window that does not show the lead, the script says which window took it. */
    const mine = await relay(d, LEAD, ['--draft', M, '2.1'], { input: 'Yes.', answer: () => ({ outcome: 'drafted', where: 'steward' }) });
    const theirs = await relay(d, LEAD, ['--draft', M, '2.1'], { input: 'Yes.', answer: () => ({ outcome: 'drafted', where: 'conversation' }) });
    const another = await relay(d, LEAD, ['--draft', M, '2.1'], { input: 'Yes.', answer: () => ({ outcome: 'drafted', where: 'other' }) });
    eq([mine.code, / in the VS Code window that shows you\./.test(mine.out), theirs.code, /in the VS Code window that shows that conversation, since no VS Code window shows you\./.test(theirs.out),
      /window that shows you\./.test(theirs.out), another.code, /in a VS Code window that shows neither you nor that conversation/.test(another.out), /Answer view of another VS Code window\./.test(another.out)],
    [0, true, 0, true, false, 0, true, true],
    'a draft the window showing the lead took says so; one taken by the window of that conversation, or by another window, says that instead');
  }
};
