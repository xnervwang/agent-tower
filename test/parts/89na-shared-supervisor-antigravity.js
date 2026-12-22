// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Antigravity conversations and the supervisors, whose table stays at version 5: src/supervisors/keys.js and table.js,
 * and the shared scripts (steward_table.js, agent_states.js hosted()), take "antigravity:<session id>" as another
 * agent's conversation, labelled Antigravity. Its session id is a UUID, the shape of a Claude Code session id, so the
 * prefix is what tells them apart, and a bare id the supervisor's list holds only as an Antigravity conversation is
 * read as that one's key, as for Codex (steward_table.key_for). Antigravity is not held back as Codex is in a table
 * older than version 5: "all" covers its conversations in either version.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

const S = (n) => `${String(n).repeat(8)}-0000-4000-8000-${String(n).repeat(12)}`;
const SUP = S(1), M = S(4), M2 = S(5);
const AGID = 'a9c0e1d2-3b4f-4a6b-9c8d-7e6f5a4b3c2d', AG = `antigravity:${AGID}`;
const AG2 = 'antigravity:b8d1f2e3-4c5a-4b7c-8d9e-0f1a2b3c4d5e';
const CXID = '019b2c3d-4e5f-7a8b-9c0d-1e2f3a4b5c6d', CX = `codex:${CXID}`;

module.exports = async ({ eq, tmp, root }) => {
  const keys = require(path.join(root, 'src', 'supervisors', 'keys.js'));
  const table = require(path.join(root, 'src', 'supervisors', 'table.js'));

  /* ── Keys ── */
  eq([keys.OTHER_SOURCES, keys.LABELS.antigravity, keys.keyOf('antigravity', AGID), keys.parse(AG), keys.isClaude(AG), keys.isOther(AG),
    keys.allowed(AG), keys.labelOf(AG), keys.fileNameOf(AG), keys.managedId(AG), keys.parse(AGID).sourceId],
  [['codex', 'antigravity', 'opencode', 'opencode-plus'], 'Antigravity', AG, { sourceId: 'antigravity', sessionId: AGID }, false, true,
    true, 'Antigravity', `antigravity__${AGID}`, AG, 'claude-code'],
  'an Antigravity conversation is keyed antigravity:<session id>, a source supervisors reach, after Codex and before OpenCode, labelled Antigravity and '
    + 'its files named antigravity__<session id>; its session id alone is a Claude Code one\'s');

  /* ── The table ── */
  {
    const dir = tmp('agy-table');
    table.setManaged(SUP, [AG, M], { [AG]: 'Port the parser' }, { dir, title: 'Lead', now: 1000 });
    const d = JSON.parse(fs.readFileSync(path.join(dir, table.FILE), 'utf8'));
    eq([table.VERSION, d.version, d.stewards[SUP].manages, d.stewards[SUP].names, table.stewardsOf(table.read(dir), AG)],
      [5, 5, [AG, M], { [AG]: 'Port the parser' }, [SUP]],
      'a supervisor\'s list takes an Antigravity conversation with its title, and the table is written at version 5 as before');
  }
  {
    /* A table that a build which knows no Antigravity conversations wrote keeps their keys; this build reads them as
       Antigravity's, and rewrites the table without dropping them. */
    const dir = tmp('agy-table-kept');
    const plan = path.join(dir, `${AGID}.json`);
    fs.writeFileSync(path.join(dir, table.FILE), JSON.stringify({ version: 5,
      stewards: { [SUP]: { manages: [AG, M], all: true, at: 1, title: 'Lead', names: { [AG]: 'Port the parser' }, paths: { [AG]: plan } } },
      leads: { [AG]: { lead: SUP, term: 2, at: 1, why: 'first' } } }));
    table.tick(dir, SUP, M2, { now: 2000 });
    const d = JSON.parse(fs.readFileSync(path.join(dir, table.FILE), 'utf8'));
    const t = table.read(dir);
    eq([d.version, d.stewards[SUP].manages, d.stewards[SUP].names, d.stewards[SUP].paths, d.leads[AG] && d.leads[AG].lead,
      table.stewardsOf(t, AG), table.stewardsOf(t, AG2)],
    [5, [AG, M, M2], { [AG]: 'Port the parser' }, { [AG]: plan }, SUP, [SUP], [SUP]],
    'rewritten, a version 5 table keeps an Antigravity conversation\'s place, title, plan and lead, and its "all" covers one not on the list');
  }
  {
    const d4 = tmp('agy-all-4'), d5 = tmp('agy-all-5');
    const stewards = { [SUP]: { manages: [M], all: true, at: 1, title: 'Lead' } };
    fs.writeFileSync(path.join(d4, table.FILE), JSON.stringify({ version: 4, stewards }));
    fs.writeFileSync(path.join(d5, table.FILE), JSON.stringify({ version: 5, stewards }));
    const each = (dir) => { const t = table.read(dir); return [AG2, CX].map((k) => table.stewardsOf(t, k)); };
    eq([each(d5), each(d4)], [[[SUP], [SUP]], [[SUP], []]],
      '"all" covers an Antigravity conversation in a version 5 table and in an older one; a Codex one only in version 5, as before');
  }

  /* ── The shared scripts ── */
  const shared = path.join(root, 'shared', 'plugin');
  const hooks = path.join(tmp('agy-plugin'), 'hooks');
  fs.mkdirSync(hooks, { recursive: true });
  for (const f of fs.readdirSync(path.join(shared, 'hooks'))) fs.copyFileSync(path.join(shared, 'hooks', f), path.join(hooks, f));
  for (const f of fs.readdirSync(path.join(shared, 'claude')).filter((x) => x.endsWith('.js'))) fs.copyFileSync(path.join(shared, 'claude', f), path.join(hooks, f));
  fs.copyFileSync(path.join(root, 'shared', 'host', 'text-width.js'), path.join(hooks, 'text-width.js'));
  /* `body` run by Node with `args` after it (process.argv[1] on), need(name) giving the script `name` of the hooks
     folder; it prints its answer as JSON with out(). */
  const js = (body, args = [], env = {}) => {
    const r = cp.spawnSync(process.execPath, ['-e', `const need = (n) => require(require('path').join(${JSON.stringify(hooks)}, n + '.js'));\n`
      + `const out = (v) => process.stdout.write(JSON.stringify(v));\n${body}`, ...args],
    { encoding: 'utf8', env: { ...process.env, ...env } });
    try { return JSON.parse(r.stdout); } catch (_) { return { status: r.status, err: (r.stderr || r.stdout || '').slice(-900) }; }
  };

  eq(js(`
const t = need('steward_table');
const k = process.argv[1];
out([[...t.OTHER_SOURCES], [...t.NEW_IN_5], t.LABELS.antigravity, t.parse(k), t.parse(process.argv[2]), t.managed_id(k),
  t.is_other(k), t.allowed(k), t.label_of(k), t.file_name(k), t.steward_key(k)]);`, [AG, AGID]),
  [['opencode', 'opencode-plus', 'codex', 'antigravity'], ['codex'], 'Antigravity', ['antigravity', AGID], ['claude-code', AGID], AG,
    true, true, 'Antigravity', `antigravity__${AGID}`, AG],
  'steward_table.js takes antigravity:<session id> as another agent\'s key, of a source supervisors reach, labelled Antigravity; '
    + 'NEW_IN_5 is Codex alone; the session id alone is a Claude Code one\'s');

  {
    const d4 = tmp('agy-py-4'), d5 = tmp('agy-py-5');
    const stewards = { [SUP]: { manages: [M, AG], all: true, at: 1, title: 'Lead' } };
    fs.writeFileSync(path.join(d4, 'stewards.json'), JSON.stringify({ version: 4, stewards }));
    fs.writeFileSync(path.join(d5, 'stewards.json'), JSON.stringify({ version: 5, stewards }));
    eq(js(`
const t = need('steward_table');
out(process.argv.slice(1, 3).map((d) => {
  const table = t.read(d);
  return [table.version, t.stewards_of(table, "${AG}"), t.stewards_of(table, "${AG2}"), t.manages(table, "${SUP}", "${AG2}"),
    t.stewards_of(table, "${CX}")];
}));`, [d5, d4]),
    [[5, [SUP], [SUP], true, [SUP]], [4, [SUP], [SUP], true, []]],
    'steward_table.js: a supervisor manages an Antigravity conversation on its list, and by "all" in a version 5 table and an older one; '
      + 'a Codex one by "all" only in version 5, as before');
  }

  {
    /* Bare ids of a Claude Code session id's shape. BOTH is on the list as a Claude Code and an Antigravity conversation,
       BOTHC as a Claude Code and a Codex one, TWO as a Codex and an Antigravity one, TRIO all three ways. */
    const BOTH = S(6), BOTHC = S(7), TWO = S(8), TRIO = S(9);
    const d = tmp('agy-bare');
    fs.writeFileSync(path.join(d, 'stewards.json'), JSON.stringify({ version: 5,
      stewards: { [SUP]: { manages: [M, AG, CX, BOTH, `antigravity:${BOTH}`, BOTHC, `codex:${BOTHC}`, `codex:${TWO}`, `antigravity:${TWO}`,
        TRIO, `codex:${TRIO}`, `antigravity:${TRIO}`], at: 1,
        title: 'Lead' } } }));
    const got = js(`
const t = need('steward_table');
const table = t.read(process.argv[1]);
out(JSON.parse(process.argv[2]).map((g) => [...t.key_for(table, "${SUP}", g)]));`,
    [d, JSON.stringify([AGID, AGID.toUpperCase(), CXID, M, BOTH, BOTHC, TWO, TRIO, AG, S(3)])]);
    eq(got, [[AG, ''], [AG, ''], [CX, ''], [M, ''],
      ['', `${BOTH} is on your list both as a Claude Code conversation and as antigravity:${BOTH}; name the Antigravity one antigravity:${BOTH}`],
      ['', `${BOTHC} is on your list both as a Claude Code conversation and as codex:${BOTHC}; name the Codex one codex:${BOTHC}`],
      ['', `${TWO} is on your list both as codex:${TWO} and as antigravity:${TWO}; name the Codex one codex:${TWO} and the Antigravity one antigravity:${TWO}`],
      ['', `${TRIO} is on your list as a Claude Code conversation, as codex:${TRIO} and as antigravity:${TRIO}; name the Codex one codex:${TRIO} `
        + `and the Antigravity one antigravity:${TRIO}`],
      [AG, ''], [S(3), '']],
    'key_for(): a bare id the list holds only as an Antigravity conversation, in any case, names that one, as a Codex one\'s names it; one held '
      + 'two ways is refused, saying how to name each; a Claude Code session id, a key and an id the list does not hold read as before');
    /* BARE_HINT is a template with one %s, which the script fills with the id it was given. */
    const hint = js(`
out(need('steward-relay').BARE_HINT.replace('%s', 'X'));`);
    eq(hint, ' X was read as a Claude Code session id; name a Codex conversation codex:<thread id>, an Antigravity one antigravity:<session id> '
      + 'and an OpenCode one opencode:<session id>.', 'and the line for a bare id read as a Claude Code session id says how to name an Antigravity conversation too');
  }

  {
    /* The conversation host runs an Antigravity conversation with no window showing it. */
    const { dirs } = require(path.join(root, 'src', 'agent-host', 'dirs.js'));
    const base = tmp('agy-host');
    const hostHome = path.join(base, 'agent-tower'), home = path.join(base, 'agent-work-plan');
    fs.mkdirSync(path.join(home, 'supervisors', 'windows'), { recursive: true });
    const inst = path.join(dirs(hostHome).instances, 'live');
    fs.mkdirSync(inst, { recursive: true });
    const row = (engine, id, state) => ({ [`${engine}:${id}`]: { engine, id, state, title: id, cwd: '/w', attached: 0, lastActiveAt: 1 } });
    fs.writeFileSync(path.join(inst, 'state.json'), JSON.stringify({ format: 1, instanceId: 'live', pid: process.pid, startedAt: 1, at: 1,
      conversations: { ...row('antigravity', AGID, 'working'), ...row('codex', CXID, 'background'), ...row('claude', M, 'stopped') } }));
    eq(js(`
const agent_states = need('agent_states');
const found = agent_states.hosted();
out(JSON.parse(process.argv[1]).map((k) => (k in found ? found[k] : null)).concat([agent_states.in_host("${AG}"), agent_states.in_host("${AGID}")]));`,
    [JSON.stringify([AG, CX, M])], { AGENT_TOWER_HOST_HOME: hostHome, AGENT_WORK_PLAN_HOME: home, CLAUDE_CONFIG_DIR: path.join(base, 'claude') }),
    [{ activity: 'working', waitingFor: null }, { activity: 'background', waitingFor: null }, { activity: 'stopped', waitingFor: null }, true, false],
    'agent_states.hosted() names the host\'s Antigravity conversation by its antigravity: key, beside the Codex and Claude Code ones as before; '
      + 'its session id alone is not one the host runs');
  }
};
