// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Keeping conversations from Claude Code's transcript cleanup (src/engines/claude/retention.js): which retention is
 * read from which settings files, which files of a kept conversation get a later modification time and to what time,
 * and which conversations are left to the cleanup. The transcripts are shaped like those of Claude Code 2.1.346, with
 * made-up ids, in a Claude Code folder of the check's own.
 */
const fs = require('fs');
const path = require('path');

/* Every path a pass reads or moves is named; the default Claude Code folder is pointed at a folder of the check's own all
   the same, so that nothing here can reach the real one. */
module.exports = async (harness) => {
  const was = process.env.CLAUDE_CONFIG_DIR;
  process.env.CLAUDE_CONFIG_DIR = harness.tmp('default-claude-config');
  try { await run(harness); } finally {
    if (was === undefined) delete process.env.CLAUDE_CONFIG_DIR; else process.env.CLAUDE_CONFIG_DIR = was;
  }
};

async function run({ ok, bad, eq, tmp }) {
  const retention = require('../../src/engines/claude/retention');
  const { DAY } = retention;
  const NOW = Date.parse('2026-06-15T12:00:00Z');
  const ID = (n) => `${String(n).padStart(8, '0')}-1111-4222-8333-${String(n).padStart(12, '0')}`;
  const ageOf = (file) => (NOW - fs.statSync(file).mtimeMs) / DAY;
  const setAge = (file, days) => { const t = new Date(NOW - days * DAY); fs.utimesSync(file, t, t); };
  const line = (o) => JSON.stringify(o) + '\n';
  /* A transcript with one prompt and one reply; `first` adds fields to the first record. */
  const records = (id, first = {}) => line({ parentUuid: null, isSidechain: false, cwd: '/work/app', sessionId: id, version: '2.1.346',
    entrypoint: 'cli', type: 'user', message: { role: 'user', content: 'fix the retry delay' }, uuid: `u-${id}`,
    timestamp: new Date(NOW - 50 * DAY).toISOString(), origin: { kind: 'human' }, ...first })
    + line({ parentUuid: `u-${id}`, isSidechain: false, cwd: '/work/app', sessionId: id, version: '2.1.346', entrypoint: first.entrypoint || 'cli',
      type: 'assistant', message: { role: 'assistant', model: 'claude-x', content: [{ type: 'text', text: 'Done.' }] }, uuid: `a-${id}`,
      timestamp: new Date(NOW - 50 * DAY).toISOString() });
  const write = (file, body, days) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, body); setAge(file, days); return file; };
  const noManaged = tmp('no-managed');

  /* ── The retention read */
  {
    const config = tmp('config'), project = tmp('project');
    const days = (folders = []) => retention.retentionDays(retention.settingsFiles({ configDir: config, folders, managed: noManaged }));
    eq(days(), 30, 'with no settings file, the retention is Claude Code\'s default of 30 days');
    fs.writeFileSync(path.join(config, 'settings.json'), JSON.stringify({ cleanupPeriodDays: 20 }));
    eq(days(), 20, 'the user\'s cleanupPeriodDays is the retention');
    write(path.join(project, '.claude', 'settings.json'), JSON.stringify({ cleanupPeriodDays: 25 }), 0);
    eq(days([project]), 20, 'a project setting longer than the user\'s does not lengthen it');
    write(path.join(project, '.claude', 'settings.local.json'), JSON.stringify({ cleanupPeriodDays: 9 }), 0);
    eq(days([project]), 9, 'a folder\'s local setting shorter than the user\'s shortens it, since a process started there applies it to every project');
    eq(days(), 20, 'the settings of a folder not named are not read');
    for (const [v, what] of [[0, 'zero'], [-5, 'a negative number'], [2.5, 'a fraction'], ['3', 'a string']]) {
      fs.writeFileSync(path.join(config, 'settings.json'), JSON.stringify({ cleanupPeriodDays: v }));
      eq(days(), 30, `${what} is not a retention: Claude Code stops its cleanup rather than apply it`);
    }
    fs.writeFileSync(path.join(config, 'settings.json'), '{"cleanupPeriodDays": 4,');
    eq(days(), 30, 'a settings file that does not parse is passed over');
    fs.writeFileSync(path.join(config, 'settings.json'), JSON.stringify({ cleanupPeriodDays: 3650 }));
    eq(days(), 3650, 'a long retention is taken as it is');
    const managed = tmp('managed');
    fs.writeFileSync(path.join(managed, 'managed-settings.json'), JSON.stringify({ cleanupPeriodDays: 12 }));
    write(path.join(managed, 'managed-settings.d', '50-team.json'), JSON.stringify({ cleanupPeriodDays: 7 }), 0);
    eq(retention.retentionDays(retention.settingsFiles({ configDir: config, managed })), 7, 'the managed settings file and its drop-in folder are read too');
    eq(retention.managedDir('linux'), '/etc/claude-code', 'managed settings on Linux');
    eq(retention.managedDir('darwin'), '/Library/Application Support/ClaudeCode', 'managed settings on macOS');
  }

  /* ── The margin and the time given */
  {
    eq(retention.marginDays(30), 14, 'the margin is 14 days');
    eq(retention.marginDays(30, 20), 15, 'a margin is never more than half the retention');
    eq(retention.marginDays(30, 0), 14, 'a margin under a day is taken as the default');
    eq(retention.marginDays(1), 0.5, 'a one-day retention keeps half a day');
    const t = retention.timesFor(30, 14, NOW);
    eq([(NOW - t.floor) / DAY, (NOW - t.given) / DAY], [16, 15], 'with 30 days and a margin of 14, files older than 16 days are set to 15 days old');
    const short = retention.timesFor(1, 14, NOW);
    if (short.given < NOW && short.given > short.floor && short.floor > NOW - DAY) ok('with a retention of one day, the time given stays between the floor and now');
    else bad(`with a retention of one day the times are floor ${(NOW - short.floor) / DAY}, given ${(NOW - short.given) / DAY} days old`);
  }

  /* ── One pass */
  {
    const config = tmp('claude-config');
    const proj = path.join(config, 'projects', '-work-app');
    const other = path.join(config, 'projects', '-work-app-worktree');
    const tr = (n, dir = proj) => path.join(dir, `${ID(n)}.jsonl`);
    const old = write(tr(1), records(ID(1)), 40);
    const before = fs.readFileSync(old);
    const atime = new Date(NOW - 3 * DAY);
    fs.utimesSync(old, atime, new Date(NOW - 40 * DAY));
    write(tr(2), records(ID(2)), 5);
    write(tr(3), records(ID(3)), 20);
    write(tr(4), records(ID(4)), 15);
    write(tr(5), '', 40);
    write(tr(6), line({ type: 'custom-title', customTitle: 'Nothing yet', sessionId: ID(6) }), 40);
    write(tr(7), records(ID(7), { sessionKind: 'bg' }), 40);
    write(tr(8), records(ID(8), { entrypoint: 'sdk-cli' }), 40);
    write(tr(9), records(ID(9), { entrypoint: 'sdk-cli' }), 40);
    write(tr(10), records(ID(10)), 40);
    write(tr(11), records(ID(11)), -2);
    /* A kept transcript's tool outputs: the cleanup looks two levels down under tool-results, and not under subagents. */
    const side = (n, rel, days) => write(path.join(proj, ID(n), rel), 'output\n', days);
    const t1 = side(1, 'tool-results/a.txt', 40), t1sub = side(1, 'tool-results/call/b.txt', 40);
    const t1deep = side(1, 'tool-results/call/more/c.txt', 40), t1agent = side(1, 'subagents/agent-1.jsonl', 40);
    const t1new = side(1, 'tool-results/new.txt', 2);
    write(tr(12), records(ID(12)), 1);
    const t12 = side(12, 'tool-results/a.txt', 40);
    const t7 = side(7, 'tool-results/a.txt', 40);
    /* A copy of one conversation in a second project folder, as a worktree leaves. */
    write(tr(3, other), records(ID(3)), 30);
    const ours = new Set([ID(8)]);
    const ids = [1, 2, 3, 4, 5, 6, 7, 8, 9, 11, 12, 13].map(ID);
    const pass = () => retention.keep({ entries: ids.map((id) => ({ id, configDir: config })), days: 30, now: NOW, ours: (id) => ours.has(id), managed: noManaged });
    const r = await pass();
    const outcome = (n) => r.results.filter((x) => x.id === ID(n)).map((x) => x.outcome);
    const given = 15;
    const near = (file, days) => Math.abs(ageOf(file) - days) < 1e-6;

    if (near(old, given)) ok('a kept transcript 40 days old is set to 15 days old'); else bad(`a kept transcript 40 days old is now ${ageOf(old)} days old`);
    eq(Math.round(fs.statSync(old).atimeMs), Math.round(atime.getTime()), 'its access time is unchanged');
    if (fs.readFileSync(old).equals(before)) ok('its contents are unchanged'); else bad('its contents changed');
    eq(outcome(1), ['moved'], 'its outcome is moved');
    if (near(t1, given) && near(t1sub, given)) ok('its tool outputs older than the floor, one folder down too, are moved with it');
    else bad(`its tool outputs are ${ageOf(t1)} and ${ageOf(t1sub)} days old`);
    if (near(t1deep, 40) && near(t1agent, 40)) ok('files the cleanup does not look at, deeper under tool-results or under subagents, are left');
    else bad(`files the cleanup does not look at are ${ageOf(t1deep)} and ${ageOf(t1agent)} days old`);
    if (near(t1new, 2)) ok('a tool output newer than the floor is left'); else bad(`a new tool output is ${ageOf(t1new)} days old`);
    if (near(tr(2), 5) && near(tr(4), 15)) ok('kept transcripts newer than the floor (5 and 15 days old) are left'); else bad(`newer transcripts are ${ageOf(tr(2))} and ${ageOf(tr(4))} days old`);
    eq(outcome(2), ['fresh'], 'a new transcript\'s outcome is fresh');
    if (near(tr(3), given) && near(tr(3, other), given)) ok('every copy of a kept conversation in the Claude Code folder is moved');
    else bad(`the two copies are ${ageOf(tr(3))} and ${ageOf(tr(3, other))} days old`);
    if (near(tr(5), 40) && near(tr(6), 40)) ok('an empty transcript and one with no message are left to the cleanup'); else bad('a transcript with no message was moved');
    eq([outcome(5), outcome(6)], [['empty'], ['empty']], 'their outcome is empty');
    if (near(tr(7), 40) && near(t7, 40)) ok('a `claude --bg` session is left to the cleanup, its tool outputs too'); else bad('a background session was moved');
    eq(outcome(7), ['background'], 'its outcome is background');
    if (near(tr(8), given)) ok('a conversation of the chat page, written as a `claude -p` run is, is kept when `ours` names it'); else bad(`the chat page's conversation is ${ageOf(tr(8))} days old`);
    if (near(tr(9), 40)) ok('a `claude -p` run `ours` does not name is left to the cleanup'); else bad('a `claude -p` run was moved');
    if (near(tr(10), 40)) ok('a transcript not asked for is not touched'); else bad('a transcript not asked for was moved');
    if (near(tr(11), -2)) ok('a transcript with a time ahead of the clock is left'); else bad('a transcript ahead of the clock was moved');
    if (near(tr(12), 1) && near(t12, given)) ok('the old tool outputs of a kept transcript still being written are moved, the transcript is left');
    else bad(`a new transcript is ${ageOf(tr(12))} days old and its old tool output ${ageOf(t12)}`);
    eq(outcome(12), ['moved'], 'its outcome is moved');
    eq(outcome(13), ['missing'], 'an id with no transcript is missing');
    eq([r.moved, r.errors], [7, 0], 'the pass moved seven files and failed on none');

    const again = await pass();
    eq([again.moved, again.errors], [0, 0], 'a second pass changes nothing');
    const later = await retention.keep({ entries: [{ id: ID(1), file: old }], days: 30, now: NOW + 1.5 * DAY, managed: noManaged });
    if (later.moved === 3 && Math.abs((NOW + 1.5 * DAY - fs.statSync(old).mtimeMs) / DAY - given) < 1e-6) ok('a pass a day and a half later moves the file a day and a half on, with its two old tool outputs');
    else bad(`a pass a day and a half later moved ${later.moved} file(s)`);

    /* The retention of each Claude Code folder, from its own settings. */
    const short = tmp('claude-config-short');
    fs.writeFileSync(path.join(short, 'settings.json'), JSON.stringify({ cleanupPeriodDays: 10 }));
    const s = write(path.join(short, 'projects', '-work-app', `${ID(20)}.jsonl`), records(ID(20)), 6);
    const l = write(path.join(config, 'projects', '-work-app', `${ID(21)}.jsonl`), records(ID(21)), 6);
    await retention.keep({ entries: [{ id: ID(20), file: s }, { id: ID(21), file: l }], now: NOW, managed: noManaged });
    if (Math.abs(ageOf(s) - 4) < 1e-6 && near(l, 6)) ok('each Claude Code folder\'s own retention is read: 10 days moves a 6-day-old file to 4 days, 30 days leaves it');
    else bad(`with 10 and 30 days the 6-day-old files are now ${ageOf(s)} and ${ageOf(l)} days old`);
    const project = tmp('project-short');
    write(path.join(project, '.claude', 'settings.local.json'), JSON.stringify({ cleanupPeriodDays: 8 }), 0);
    await retention.keep({ entries: [{ id: ID(21), file: l }], folders: [project], now: NOW, managed: noManaged });
    if (Math.abs(ageOf(l) - 3) < 1e-6) ok('a folder\'s local settings named in `folders` shorten the retention of the Claude Code folder');
    else bad(`with a folder setting 8 days, the 6-day-old file is ${ageOf(l)} days old`);
  }

  /* ── The ids to keep, from the session list */
  {
    const due = { [ID(1)]: null, [ID(2)]: NOW + 20 * DAY, [ID(3)]: NOW - DAY, [ID(4)]: null };
    eq(retention.idsToKeep(due, { now: NOW, also: [ID(5), ID(3)], except: [ID(4)] }).sort(), [ID(1), ID(2), ID(5)].sort(),
      'kept: those the list does not delete, those it deletes later, and the store\'s others; not those already due or temporary');
    eq(retention.idsToKeep(null, { now: NOW }), [], 'no list, nothing kept');
  }
}
