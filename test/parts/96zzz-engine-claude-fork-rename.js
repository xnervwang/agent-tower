// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A copy of a whole Claude Code conversation made after a command the program ran by itself (/rename): the copy goes on
 * to what the command printed, as Claude Code's panel forks at its last message, so the copy still says "Session renamed
 * to: ..." (src/engines/claude/fork.js); the replies it copied show no figures in it, since the copy made none of those
 * model calls, while a turn of its own does (history.js, reply-figures.js, index.js copyOf). The transcript is shaped as
 * Claude Code 2.1.347 writes a turn and a /rename; the ids are made up.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root }) => {
  const F = require(path.join(root, 'src', 'engines', 'claude', 'fork.js'));
  const H = require(path.join(root, 'src', 'engines', 'claude', 'history.js'));
  const RF = require(path.join(root, 'src', 'engines', 'claude', 'reply-figures.js'));
  const SID = 'a7a7a7a7-1111-4222-8333-444444444444';
  const u = (n) => `0000000${n}-aaaa-4bbb-8ccc-${String(n).padStart(12, '0')}`;
  const at = (s) => `2026-12-03T08:00:${String(s).padStart(2, '0')}.000Z`;
  const base = (n, parent, s) => ({ uuid: u(n), parentUuid: parent ? u(parent) : null, timestamp: at(s), cwd: '/w', sessionId: SID, isSidechain: false });
  const typed = (n, parent, content, s, extra = {}) => ({ type: 'user', ...base(n, parent, s), message: { role: 'user', content }, ...extra });
  const said = (n, parent, text, s) => ({ type: 'assistant', ...base(n, parent, s),
    message: { model: 'claude-x', id: `msg-${n}`, role: 'assistant', content: [{ type: 'text', text }], stop_reason: 'end_turn', usage: { input_tokens: 900, output_tokens: 5 } } });
  const printedBy = (n, parent, content, s) => ({ type: 'system', subtype: 'local_command', ...base(n, parent, s), content, level: 'info', isMeta: false });
  const NOW = Date.parse('2026-12-04T10:00:00.000Z');
  const RENAME = '<command-name>/rename</command-name>\n            <command-message>rename</command-message>\n            <command-args>Kept name</command-args>';
  const lines = (recs) => `${recs.map((r) => JSON.stringify(r)).join('\n')}\n`;
  const readLines = (file) => fs.readFileSync(file, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  const shown = (recs) => recs.filter((r) => ['user', 'assistant', 'system'].includes(r.type));
  const transcript = (name, tail) => {
    const config = tmp(`fork-rename-${name}`);
    const proj = path.join(config, 'projects', 'p');
    fs.mkdirSync(proj, { recursive: true });
    const file = path.join(proj, `${SID}.jsonl`);
    fs.writeFileSync(file, lines([typed(1, 0, 'Say one word', 1), said(2, 1, 'Word', 3),
      typed(3, 2, '<local-command-caveat>The command below was run directly in Claude Code.</local-command-caveat>', 9, { isMeta: true }),
      typed(4, 3, RENAME, 8), ...tail, { type: 'custom-title', customTitle: 'Kept name', sessionId: SID }]));
    return { config, file };
  };

  /* ---------- the copy goes on to what the command printed ---------- */
  const renamed = transcript('stdout', [printedBy(5, 4, '<local-command-stdout>Session renamed to: Kept name</local-command-stdout>', 9)]);
  const whole = await F.writeCopy({ file: renamed.file, configDir: renamed.config, sourceId: SID, title: 'Kept name', custom: true, now: () => NOW });
  const recs = shown(readLines(whole.file));
  const leaf = recs[recs.length - 1];
  eq([recs.length, leaf.type, leaf.content, leaf.timestamp, leaf.uuid === whole.rows.get(u(5)), [...whole.times]],
    [5, 'system', '<local-command-stdout>Session renamed to: Kept name</local-command-stdout>', new Date(NOW).toISOString(), true, [[leaf.uuid, Date.parse(at(9))]]],
    'a copy of the whole conversation made after /rename ends with what /rename printed, stamped with the time of the copy, and hands back the time it had');

  const failed = transcript('stderr', [printedBy(5, 4, '<local-command-stderr>Could not rename the session</local-command-stderr>', 9)]);
  const withError = shown(readLines((await F.writeCopy({ file: failed.file, configDir: failed.config, sourceId: SID, now: () => NOW })).file));
  eq(withError[withError.length - 1].content, '<local-command-stderr>Could not rename the session</local-command-stderr>',
    'what a command printed as an error is gone on to as well');

  const silent = transcript('empty', [printedBy(5, 4, '<local-command-stdout>\u001b[2m \u001b[22m</local-command-stdout>', 9)]);
  const quiet = shown(readLines((await F.writeCopy({ file: silent.file, configDir: silent.config, sourceId: SID, now: () => NOW })).file));
  eq([quiet.length, quiet[quiet.length - 1].message && quiet[quiet.length - 1].message.content], [4, RENAME],
    'a command that printed nothing but terminal codes is not gone on to: the copy ends with the command, as the panel shows no reply for it');

  const before = await F.writeCopy({ file: renamed.file, configDir: renamed.config, sourceId: SID, before: u(4), now: () => NOW });
  eq(shown(readLines(before.file)).map((r) => `${r.type}${r.isMeta ? ' meta' : ''}`), ['user', 'assistant', 'user meta'],
    'a copy from before the /rename message still ends with the record above it, without the command or what it printed');

  /* ---------- the copy's replay ---------- */
  const times = new Map([...whole.times].map(([k, ms]) => [k, { contextUsed: null, contextWindow: null, costUsd: null, turnCostUsd: null, at: ms }]));
  const events = (h) => (Array.isArray(h) ? h : h.events);
  const pick = (evs) => evs.filter((e) => e.type === 'usage' || (e.type === 'other' && e.kind === 'localCommand') || e.type === 'turnEnd')
    .map((e) => (e.type === 'usage' ? ['usage', e.contextUsed || 0, e.costUsd ?? null] : e.type === 'turnEnd' ? ['end'] : ['line', e.title, new Date(e.at).toISOString()]));
  const handed = [];
  eq(pick(events(await H.historyOf(whole.file, { figures: times, onNewest: (f) => handed.push(f) }))),
    [['end'], ['line', 'Session renamed to: Kept name', at(9)], ['end']],
    'the copy shows "Session renamed to" at the time it had, and its first reply, copied from the original, with no figures');

  const config = path.dirname(path.dirname(path.dirname(whole.file)));
  const costState = { type: 'cost-state', sessionId: whole.id, totalCostUSD: 0.5,
    modelUsage: { 'claude-x': { inputTokens: 1000, outputTokens: 0, cacheReadInputTokens: 0, cacheCreationInputTokens: 0, costUSD: 0.002 } } };
  const costed = path.join(config, 'projects', 'p', 'costed.jsonl');
  fs.writeFileSync(costed, `${fs.readFileSync(whole.file, 'utf8')}${lines([costState])}`);
  await H.historyOf(costed, { figures: times, onNewest: (f) => handed.push(f) });
  eq(handed, [], 'with a cost recorded after it, the copied reply is still not worked out as the copy\'s newest nor handed over for keeping');

  const ownTurn = [{ ...typed(6, 0, 'Another word', 30), parentUuid: leaf.uuid, sessionId: whole.id }, { ...said(7, 6, 'Again', 32), sessionId: whole.id }];
  const grown = path.join(config, 'projects', 'p', 'grown.jsonl');
  fs.writeFileSync(grown, `${fs.readFileSync(whole.file, 'utf8')}${lines([...ownTurn, costState])}`);
  const later = pick(events(await H.historyOf(grown, { figures: times, onNewest: (f) => handed.push(f) })));
  eq([later.filter((e) => e[0] === 'usage' && e[1] > 0).length, later[later.length - 2][0], later[later.length - 2][1], handed.map((f) => f.id)],
    [1, 'usage', 905, [u(7)]],
    'a turn the copy ran itself is its newest: it alone shows the context in use, and its figures are handed over for keeping');

  /* ---------- the store: a fork takes the times only, a copy that takes the original's place the figures too ---------- */
  const ID = (n) => `${String(n).padStart(8, '0')}-5e5e-4f8f-9a9a-${String(n).padStart(12, '0')}`;
  const store = RF.create({ dir: path.join(tmp('fork-rename-store'), RF.DIR) });
  const T1 = Date.parse(at(9));
  store.keep(ID(1), { id: ID(11), contextUsed: 900, contextWindow: 200000, costUsd: 0.2, turnCostUsd: 0.1 });
  eq([store.copy(ID(1), ID(2), new Map([[ID(11), ID(21)]]), new Map([[ID(21), T1]]), { figures: false }), [...store.of([ID(2)]).entries()], RF.read(store.fileOf(ID(2)))],
    [true, [[ID(21), { contextUsed: null, contextWindow: null, costUsd: null, turnCostUsd: null, at: T1 }]], []],
    'a fork keeps the time its stamped record had and none of the original\'s figures');
  eq([store.copy(ID(1), ID(3), new Map([[ID(11), ID(31)]]), new Map([[ID(31), T1]])), store.of([ID(3)]).get(ID(31))],
    [true, { contextUsed: 900, contextWindow: 200000, costUsd: 0.2, turnCostUsd: 0.1, at: T1 }],
    'a copy that takes the original\'s place keeps the figures as well');
  const engineSource = fs.readFileSync(path.join(root, 'src', 'engines', 'claude', 'index.js'), 'utf8');
  eq(/figures\.copy\(id, written\.id, written\.rows, written\.times, \{ figures: takesPlace \}\)/.test(engineSource), true,
    'the engine gives a copy the original\'s figures only when the copy takes the original\'s place (a rewind)');
};
