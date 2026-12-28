// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * OpenCode's two source ids in the shared scripts (shared/plugin/hooks/source_ids.js): "opencode-plus", OpenCode's
 * earlier id, and "opencode". Every reader treats them as one source and maps both to the id in use: the one
 * source-ids.json in the shared folder names, or AGENT_TOWER_OPENCODE_ID in a process the chat pages started. The
 * scripts run in copies of the Claude Code and OpenCode plugins (which node build/copies.js makes from shared/plugin/).
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

const S = (n) => `${String(n).repeat(8)}-0000-4000-8000-${String(n).repeat(12)}`;
const LEAD = S(1);
const OLD = 'opencode-plus:ses_Managed07', NEW = 'opencode:ses_Managed07';
const OLD_SUP = 'opencode-plus:ses_SuperVisor08', NEW_SUP = 'opencode:ses_SuperVisor08';

module.exports = async ({ eq, tmp, root }) => {
  const plugin = (agent, name) => {
    const dir = tmp(name);
    fs.cpSync(path.join(root, 'chat', `${agent}-plugin`, 'agent-work-plan'), dir, { recursive: true });
    return path.join(dir, 'hooks');
  };
  const hooks = plugin('claude', 'ids-plugin');
  const opencode = plugin('opencode', 'ids-opencode');
  /* `body` run by Node with m(name) the module `name` of hooks folder `dir`, and its arguments in process.argv.slice(1);
     what it prints with out() is read as JSON. */
  const js = (body, home, env = {}, dir = hooks, args = []) => {
    const r = cp.spawnSync(process.execPath, ['-e', `const fs = require('fs');
const path = require('path');
const m = (name) => require(path.join(${JSON.stringify(dir)}, name + '.js'));
const out = (v) => process.stdout.write(JSON.stringify(v));
${body}`, ...args], { encoding: 'utf8', env: { ...process.env, AGENT_WORK_PLAN_HOME: home, ...env } });
    try { return JSON.parse(r.stdout); } catch (_) { return { status: r.status, err: (r.stderr || r.stdout || '').slice(-600) }; }
  };
  const home = (ids) => {
    const d = tmp('ids-home');
    if (ids !== undefined) fs.writeFileSync(path.join(d, 'source-ids.json'), typeof ids === 'string' ? ids : JSON.stringify(ids));
    return d;
  };
  const SWITCHED = { format: 1, opencode: 'opencode', at: 1 };

  /* ── The id in use ── */
  const probe = `
const s = m('source_ids');
out([s.opencode_id(), s.canonical_source('opencode'), s.canonical_source('opencode-plus'), s.canonical_source('codex'),
  s.canonical_key('${NEW}'), s.canonical_key('${OLD}'), s.canonical_key('codex:t1'), s.canonical_key('${LEAD}'), s.canonical_key(null)]);`;
  eq(js(probe, home()), ['opencode-plus', 'opencode-plus', 'opencode-plus', 'codex', OLD, OLD, 'codex:t1', LEAD, null],
    'without source-ids.json both ids, and both forms of a key, give the earlier id; other keys are left as they are');
  eq(js(probe, home(SWITCHED)), ['opencode', 'opencode', 'opencode', 'codex', NEW, NEW, 'codex:t1', LEAD, null],
    'once source-ids.json names "opencode", both give the new id');
  for (const [bad, why] of [['{"format": 1, "opencode": "oc"}', 'an unknown id'], ['{"format": 2, "opencode": "opencode"}', 'another format'],
    ['not json', 'a file that is not JSON'], ['[]', 'a file whose JSON is not an object']]) {
    eq(js(probe, home(bad))[0], 'opencode-plus', `source-ids.json with ${why} counts as the earlier id`);
  }
  eq(js(probe, home(SWITCHED), { AGENT_TOWER_OPENCODE_ID: 'opencode-plus' })[0], 'opencode-plus',
    'AGENT_TOWER_OPENCODE_ID wins over the file');
  eq(js(probe, home(), { AGENT_TOWER_OPENCODE_ID: 'opencode' })[0], 'opencode', 'AGENT_TOWER_OPENCODE_ID gives the new id without the file');
  eq(js(probe, home(SWITCHED), { AGENT_TOWER_OPENCODE_ID: 'other' })[0], 'opencode', 'an AGENT_TOWER_OPENCODE_ID that is neither id is ignored');
  eq(js(`
const s = m('source_ids');
out([s.file_names('opencode__ses_A'), s.file_names('opencode-plus__ses_A'), s.file_names('codex__t'), s.file_names('${LEAD}')]);`, home()),
  [['opencode__ses_A', 'opencode-plus__ses_A'], ['opencode-plus__ses_A', 'opencode__ses_A'], ['codex__t'], [LEAD]],
  'file_names() gives both names of a file kept for an OpenCode key, the given one first');
  {
    const h = home();
    const r = js(`
const s = m('source_ids');
const first = s.opencode_id();
fs.writeFileSync(path.join(process.env.AGENT_WORK_PLAN_HOME, 'source-ids.json'), '{"format": 1, "opencode": "opencode", "written": "later"}');
out([first, s.opencode_id()]);`, h);
    eq(r, ['opencode-plus', 'opencode'], 'a process that runs on after the file is written reads the new id');
  }

  /* ── OpenCode's own keys ── */
  const own = `
const A = m('plan_agent'), C = m('plan_common');
out([A.SOURCE_ID, C.own_key('/plans/ses_Own09.json'), C.conversation_key('${OLD}'), C.conversation_key('${NEW}')]);`;
  eq(js(own, home(), {}, opencode), ['opencode-plus', 'opencode-plus:ses_Own09', OLD, OLD],
    "before the move OpenCode's plan_agent.SOURCE_ID is the earlier id, and a key given in either form reads as it");
  eq(js(own, home(SWITCHED), {}, opencode), ['opencode', 'opencode:ses_Own09', NEW, NEW], 'after it, the new id');

  /* ── A stewards table from before the move ── */
  {
    const d = tmp('ids-table');
    /* The table keeps only absolute plan paths; this one has a drive on Windows. */
    const PLAN = path.resolve('/plans/ses_Managed07.json');
    fs.writeFileSync(path.join(d, 'stewards.json'), JSON.stringify({ version: 5,
      stewards: {
        [LEAD]: { manages: [OLD], names: { [OLD]: 'Old form' }, paths: { [OLD]: PLAN }, since: { [OLD]: 5 }, at: 1,
          title: 'Release supervisor' },
        [OLD_SUP]: { manages: [S(4)], at: 2, title: 'Written before' },
        [NEW_SUP]: { manages: [S(5)], at: 3, title: 'Written after' },
      },
      leads: { [OLD]: { lead: LEAD, term: 3, at: 1, why: 'first' }, [S(5)]: { lead: OLD_SUP, term: 1, at: 1, why: 'first', was: OLD_SUP } },
      tickets: { [`${OLD_SUP} ${OLD}`]: { at: 4, term: 3 } } }));
    /* A table's own keys are the stewards' ids; its leads and tickets are beside them (steward_table.js Table). */
    const read = `
const t = m('steward_table');
const table = t.read(process.argv[1]);
const e = table['${LEAD}'];
out([Object.keys(table).sort(), e.manages, e.names, e.paths, e.since, t.lead_of(table, '${OLD}'), t.lead_of(table, '${NEW}'),
  t.term_of(table, '${NEW}'), (table.leads['${S(5)}'] || {}).was, Object.keys(table.tickets).sort(), t.name_of(table, '${NEW_SUP}'),
  t.managed_id('${OLD}'), t.steward_key('${OLD_SUP}'), t.file_name('${OLD}'), t.label_of('${NEW}'), t.allowed('${NEW}'), t.is_other('${NEW}')]);`;
    const before = js(read, home(), {}, hooks, [d]);
    eq(before, [[S(1), OLD_SUP].sort(), [OLD], { [OLD]: 'Old form' }, { [OLD]: PLAN }, { [OLD]: 5 }, LEAD, LEAD, 3, OLD_SUP,
      [`${OLD_SUP} ${OLD}`], `"Written before" (${OLD_SUP})`, OLD, OLD_SUP, 'opencode-plus__ses_Managed07', 'OpenCode', true, true],
    'before the move the table reads every key with the earlier id; one written with the new id is the same conversation, and of two entries for one supervisor the one under the key in use is kept');
    const after = js(read, home(SWITCHED), {}, hooks, [d]);
    eq(after, [[S(1), NEW_SUP].sort(), [NEW], { [NEW]: 'Old form' }, { [NEW]: PLAN }, { [NEW]: 5 }, LEAD, LEAD, 3, NEW_SUP,
      [`${NEW_SUP} ${NEW}`], `"Written after" (${NEW_SUP})`, NEW, NEW_SUP, 'opencode__ses_Managed07', 'OpenCode', true, true],
    'after it, the same table reads every key with the new id, and the entry written after the move is kept');
  }

  /* ── Files kept for a key ── */
  {
    const d = tmp('ids-kept');
    fs.writeFileSync(path.join(d, 'opencode-plus__ses_Kept10.steward-seen'), '{"written": "before"}');
    const kept = `
const t = m('steward_table');
const p = t.kept_path(process.argv[1], 'opencode-plus:ses_Kept10', '.steward-seen');
out([path.basename(p), fs.readdirSync(process.argv[1]).sort(), fs.readFileSync(p, 'utf8')]);`;
    eq(js(kept, home(), {}, hooks, [d]), ['opencode-plus__ses_Kept10.steward-seen', ['opencode-plus__ses_Kept10.steward-seen'], '{"written": "before"}'],
      'before the move a kept file stays under the earlier name');
    eq(js(kept, home(SWITCHED), {}, hooks, [d]), ['opencode__ses_Kept10.steward-seen', ['opencode__ses_Kept10.steward-seen'], '{"written": "before"}'],
      'after it, the first lookup moves the file to the new name with its content');
    fs.writeFileSync(path.join(d, 'opencode-plus__ses_Kept10.steward-seen'), '{"written": "by an older build"}');
    eq(js(kept, home(SWITCHED), {}, hooks, [d]), ['opencode__ses_Kept10.steward-seen',
      ['opencode-plus__ses_Kept10.steward-seen', 'opencode__ses_Kept10.steward-seen'], '{"written": "before"}'],
    'a file an older build writes again under the earlier name leaves the one under the new name as it is');
  }

  /* ── A told record that names the lead with the earlier id ── */
  {
    const data = tmp('ids-told-data');
    fs.writeFileSync(path.join(data, 'stewards.json'), JSON.stringify({ version: 5,
      stewards: { [OLD_SUP]: { manages: [S(6)], at: 1, title: 'OpenCode supervisor' } },
      leads: { [S(6)]: { lead: OLD_SUP, term: 1, at: 1, why: 'first' } } }));
    const own = tmp('ids-told-own');
    fs.mkdirSync(path.join(own, 'stewards-told'), { recursive: true });
    fs.writeFileSync(path.join(own, 'stewards-told', `${S(6)}.json`), JSON.stringify({ lead: OLD_SUP, term: 1, title: 'OpenCode supervisor', tell: '', compacted: '' }));
    const r = js(`
const steward = m('steward'), t = m('steward_table');
const table = t.read(process.argv[1]);
out(steward.managed_note(process.argv[2], '${S(6)}', table, ''));`, home(SWITCHED), {}, hooks, [data, own]);
    eq(typeof r === 'string' && !/is now/.test(r) && r.length > 0, true,
      'after the move the conversation is not told its lead changed');
  }
};
