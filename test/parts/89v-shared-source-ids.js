// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * OpenCode's two source ids in the shared Python (shared/plugin/hooks/source_ids.py): "opencode-plus", the extension's
 * earlier name, and "opencode". Every reader takes them as one source and gives both as the one in use, which
 * source-ids.json in the shared folder names, or AGENT_PLUS_OPENCODE_ID for a process OpenCode Agent Plus started.
 * Covered: the id in use with and without the file, keys and file names, a stewards table written with the old id
 * read after the switch, files kept for a key moved to the name in use, the attention files read for a key in either
 * form, and OpenCode's plan_agent.SOURCE_ID.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

const S = (n) => `${String(n).repeat(8)}-0000-4000-8000-${String(n).repeat(12)}`;
const LEAD = S(1);
const OLD = 'opencode-plus:ses_Managed07', NEW = 'opencode:ses_Managed07';
const OLD_SUP = 'opencode-plus:ses_SuperVisor08', NEW_SUP = 'opencode:ses_SuperVisor08';

module.exports = async ({ eq, note, tmp, root }) => {
  const python = ['python3', 'python'].find((p) => cp.spawnSync(p, ['-c', 'import sys; assert sys.version_info >= (3, 7)']).status === 0);
  if (!python) { note('no Python 3.7 or later here: the OpenCode source id checks were not run'); return; }
  const shared = path.join(root, 'shared', 'plugin');
  const hooks = path.join(tmp('ids-plugin'), 'hooks');
  fs.mkdirSync(hooks, { recursive: true });
  for (const f of fs.readdirSync(path.join(shared, 'hooks'))) fs.copyFileSync(path.join(shared, 'hooks', f), path.join(hooks, f));
  for (const f of fs.readdirSync(path.join(shared, 'claude')).filter((x) => x.endsWith('.py'))) fs.copyFileSync(path.join(shared, 'claude', f), path.join(hooks, f));
  const opencode = path.join(tmp('ids-opencode'), 'hooks');
  fs.mkdirSync(opencode, { recursive: true });
  for (const f of fs.readdirSync(hooks)) fs.copyFileSync(path.join(hooks, f), path.join(opencode, f));
  fs.copyFileSync(path.join(shared, 'opencode', 'plan_agent.py'), path.join(opencode, 'plan_agent.py'));
  const py = (body, home, env = {}, dir = hooks, args = []) => {
    const r = cp.spawnSync(python, ['-B', '-c', `import json, os, sys\nsys.path.insert(0, ${JSON.stringify(dir)})\n${body}`, ...args],
      { encoding: 'utf8', env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1', AGENT_WORK_PLAN_HOME: home, ...env } });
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
import source_ids as s
print(json.dumps([s.opencode_id(), s.canonical_source("opencode"), s.canonical_source("opencode-plus"), s.canonical_source("codex"),
  s.canonical_key("${NEW}"), s.canonical_key("${OLD}"), s.canonical_key("codex:t1"), s.canonical_key("${LEAD}"), s.canonical_key(None)]))`;
  eq(py(probe, home()), ['opencode-plus', 'opencode-plus', 'opencode-plus', 'codex', OLD, OLD, 'codex:t1', LEAD, null],
    'without source-ids.json the earlier id is in use: both ids and both forms of a key give it, and other keys pass unchanged');
  eq(py(probe, home(SWITCHED)), ['opencode', 'opencode', 'opencode', 'codex', NEW, NEW, 'codex:t1', LEAD, null],
    'once source-ids.json names "opencode", both give the new id');
  for (const [bad, why] of [['{"format": 1, "opencode": "oc"}', 'an unknown id'], ['{"format": 2, "opencode": "opencode"}', 'another format'],
    ['not json', 'a file that is not JSON'], ['[]', 'a file that is no object']]) {
    eq(py(probe, home(bad))[0], 'opencode-plus', `source-ids.json with ${why} counts as the earlier id`);
  }
  eq(py(probe, home(SWITCHED), { AGENT_PLUS_OPENCODE_ID: 'opencode-plus' })[0], 'opencode-plus',
    'AGENT_PLUS_OPENCODE_ID, which OpenCode Agent Plus sets for the processes it starts, wins over the file');
  eq(py(probe, home(), { AGENT_PLUS_OPENCODE_ID: 'opencode' })[0], 'opencode', 'and gives the new id without the file');
  eq(py(probe, home(SWITCHED), { AGENT_PLUS_OPENCODE_ID: 'other' })[0], 'opencode', 'an AGENT_PLUS_OPENCODE_ID that is neither id is ignored');
  eq(py(`
import source_ids as s
print(json.dumps([s.file_names("opencode__ses_A"), s.file_names("opencode-plus__ses_A"), s.file_names("codex__t"), s.file_names("${LEAD}")]))`, home()),
  [['opencode__ses_A', 'opencode-plus__ses_A'], ['opencode-plus__ses_A', 'opencode__ses_A'], ['codex__t'], [LEAD]],
  'file_names() gives a name kept for an OpenCode key with each of the two ids, the given one first');
  {
    const h = home();
    const r = py(`
import source_ids as s
first = s.opencode_id()
with open(os.path.join(os.environ["AGENT_WORK_PLAN_HOME"], "source-ids.json"), "w") as f:
    f.write('{"format": 1, "opencode": "opencode", "written": "later"}')
print(json.dumps([first, s.opencode_id()]))`, h);
    eq(r, ['opencode-plus', 'opencode'], 'a process that runs on after the file is written reads the new id');
  }

  /* ── OpenCode's own plugin names its conversations with the id in use ── */
  const own = `
import plan_agent as A, plan_common as C
print(json.dumps([A.SOURCE_ID, C.own_key("/plans/ses_Own09.json"), C.conversation_key("${OLD}"), C.conversation_key("${NEW}")]))`;
  eq(py(own, home(), {}, opencode), ['opencode-plus', 'opencode-plus:ses_Own09', OLD, OLD],
    "before the switch OpenCode's plan_agent.SOURCE_ID is the earlier id, and a key given in either form reads as it");
  eq(py(own, home(SWITCHED), {}, opencode), ['opencode', 'opencode:ses_Own09', NEW, NEW], 'after it, the new id');

  /* ── A stewards table written before the switch, read after it ── */
  {
    const d = tmp('ids-table');
    fs.writeFileSync(path.join(d, 'stewards.json'), JSON.stringify({ version: 5,
      stewards: {
        [LEAD]: { manages: [OLD], names: { [OLD]: 'Old form' }, paths: { [OLD]: '/plans/ses_Managed07.json' }, since: { [OLD]: 5 }, at: 1,
          title: 'Release supervisor' },
        [OLD_SUP]: { manages: [S(4)], at: 2, title: 'Written before' },
        [NEW_SUP]: { manages: [S(5)], at: 3, title: 'Written after' },
      },
      leads: { [OLD]: { lead: LEAD, term: 3, at: 1, why: 'first' }, [S(5)]: { lead: OLD_SUP, term: 1, at: 1, why: 'first', was: OLD_SUP } },
      tickets: { [`${OLD_SUP} ${OLD}`]: { at: 4, term: 3 } } }));
    const read = `
import steward_table as t
table = t.read(sys.argv[1])
e = table["${LEAD}"]
print(json.dumps([sorted(table), e["manages"], e["names"], e["paths"], e["since"], t.lead_of(table, "${OLD}"), t.lead_of(table, "${NEW}"),
  t.term_of(table, "${NEW}"), table.leads.get("${S(5)}", {}).get("was"), sorted(table.tickets), t.name_of(table, "${NEW_SUP}"),
  t.managed_id("${OLD}"), t.steward_key("${OLD_SUP}"), t.file_name("${OLD}"), t.label_of("${NEW}"), t.allowed("${NEW}"), t.is_other("${NEW}")]))`;
    const before = py(read, home(), {}, hooks, [d]);
    eq(before, [[S(1), OLD_SUP].sort(), [OLD], { [OLD]: 'Old form' }, { [OLD]: '/plans/ses_Managed07.json' }, { [OLD]: 5 }, LEAD, LEAD, 3, OLD_SUP,
      [`${OLD_SUP} ${OLD}`], `"Written before" (${OLD_SUP})`, OLD, OLD_SUP, 'opencode-plus__ses_Managed07', 'OpenCode Agent Plus', true, true],
    'before the switch the table reads every key with the earlier id; one written with the new id is the same conversation, and of two entries for one supervisor the one under the key in use is kept');
    const after = py(read, home(SWITCHED), {}, hooks, [d]);
    eq(after, [[S(1), NEW_SUP].sort(), [NEW], { [NEW]: 'Old form' }, { [NEW]: '/plans/ses_Managed07.json' }, { [NEW]: 5 }, LEAD, LEAD, 3, NEW_SUP,
      [`${NEW_SUP} ${NEW}`], `"Written after" (${NEW_SUP})`, NEW, NEW_SUP, 'opencode__ses_Managed07', 'OpenCode Agent Plus', true, true],
    'after it, the same table reads with the new id in every place a key can stand, and the entry written after the switch is kept');
  }

  /* ── Files kept for a key move to the name in use ── */
  {
    const d = tmp('ids-kept');
    fs.writeFileSync(path.join(d, 'opencode-plus__ses_Kept10.steward-seen'), '{"written": "before"}');
    const kept = `
import steward_table as t
p = t.kept_path(sys.argv[1], "opencode-plus:ses_Kept10", ".steward-seen")
print(json.dumps([os.path.basename(p), sorted(os.listdir(sys.argv[1])), open(p).read()]))`;
    eq(py(kept, home(), {}, hooks, [d]), ['opencode-plus__ses_Kept10.steward-seen', ['opencode-plus__ses_Kept10.steward-seen'], '{"written": "before"}'],
      'before the switch a kept file stays under the earlier name');
    eq(py(kept, home(SWITCHED), {}, hooks, [d]), ['opencode__ses_Kept10.steward-seen', ['opencode__ses_Kept10.steward-seen'], '{"written": "before"}'],
      'after it, the file is moved to the new name the first time it is looked for, its content kept');
    fs.writeFileSync(path.join(d, 'opencode-plus__ses_Kept10.steward-seen'), '{"written": "by an older build"}');
    eq(py(kept, home(SWITCHED), {}, hooks, [d]), ['opencode__ses_Kept10.steward-seen',
      ['opencode-plus__ses_Kept10.steward-seen', 'opencode__ses_Kept10.steward-seen'], '{"written": "before"}'],
    'a file an older build writes again under the earlier name does not replace the one under the new name');
  }

  /* ── A supervisor's told record that names its lead with the earlier id is no change of lead ── */
  {
    const data = tmp('ids-told-data');
    fs.writeFileSync(path.join(data, 'stewards.json'), JSON.stringify({ version: 5,
      stewards: { [OLD_SUP]: { manages: [S(6)], at: 1, title: 'OpenCode supervisor' } },
      leads: { [S(6)]: { lead: OLD_SUP, term: 1, at: 1, why: 'first' } } }));
    const own = tmp('ids-told-own');
    fs.mkdirSync(path.join(own, 'stewards-told'), { recursive: true });
    fs.writeFileSync(path.join(own, 'stewards-told', `${S(6)}.json`), JSON.stringify({ lead: OLD_SUP, term: 1, title: 'OpenCode supervisor', tell: '', compacted: '' }));
    const r = py(`
import steward, steward_table as t
table = t.read(sys.argv[1])
print(json.dumps(steward.managed_note(sys.argv[2], "${S(6)}", table, "")))`, home(SWITCHED), {}, hooks, [data, own]);
    eq(typeof r === 'string' && !/is now/.test(r) && r.length > 0, true,
      'after the switch a told record naming the lead with the earlier id is the same lead: the conversation is not told its lead changed');
  }

  /* ── The attention files list a conversation under either id ── */
  {
    const h = home(SWITCHED);
    fs.mkdirSync(path.join(h, 'attention'), { recursive: true });
    fs.writeFileSync(path.join(h, 'attention', 'w1.json'), JSON.stringify({ format: 1, at: Date.now(),
      items: [{ sourceId: 'opencode-plus', sessionId: 'ses_Managed07', lastUserAt: 1234 }] }));
    eq(py(`
import messaging as m
print(json.dumps(m.last_users_at(["${NEW}", "${OLD}"])))`, h), { [NEW]: 1234, [OLD]: 1234 },
    "a window that still lists an OpenCode conversation under the earlier id gives its last message's time for a key in either form");
  }
};
