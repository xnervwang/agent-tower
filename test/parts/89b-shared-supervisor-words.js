// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The shared scripts that read what Agent Tower writes for a supervisor, run from a copy laid out as Agent Tower's
 * Claude Code plugin ships it (hooks/ and skills/<name>/SKILL.md). The first line of a relayed message and a notice say "supervisor"
 * or "steward", and a transcript can hold both, so each reader takes either; the skill may sit under either folder
 * name.
 */
const cp = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const SID = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
const LEAD = 'bbbbbbbb-cccc-dddd-eeee-ffffffffffff';

module.exports = async ({ eq, tmp, root }) => {
  const shared = path.join(root, 'shared', 'plugin');
  const layout = (name) => {
    const plugin = tmp(`supervisor-${name}`);
    const hooks = path.join(plugin, 'hooks');
    fs.mkdirSync(hooks, { recursive: true });
    for (const f of fs.readdirSync(path.join(shared, 'hooks'))) fs.copyFileSync(path.join(shared, 'hooks', f), path.join(hooks, f));
    for (const f of fs.readdirSync(path.join(shared, 'claude')).filter((x) => x.endsWith('.js'))) {
      fs.copyFileSync(path.join(shared, 'claude', f), path.join(hooks, f));
    }
    fs.copyFileSync(path.join(root, 'shared', 'host', 'text-width.js'), path.join(hooks, 'text-width.js'));
    return { plugin, hooks };
  };
  /* `body` run by Node with need(name) giving the script `name` of `hooks`; it prints its answer as JSON. */
  const js = (hooks, body, env = {}) => {
    const r = cp.spawnSync(process.execPath, ['-e', `const need = (n) => require(require('path').join(${JSON.stringify(hooks)}, n + '.js'));\n${body}`],
      { encoding: 'utf8', env: { ...process.env, ...env } });
    try { return JSON.parse(r.stdout); } catch (_) { return { status: r.status, err: (r.stderr || '').slice(-400) }; }
  };
  const { hooks } = layout('words');

  {
    const lines = [
      `Sent by the supervisor "Fix the build" (${SID.toUpperCase()}) for the user:\nRun the tests.`,
      `Sent by the steward "Fix the build" (${SID}) for the user:\nRun the tests.`,
      `sent by the SUPERVISOR (${SID}) for the user:  `,
      `Sent by the manager (${SID}) for the user:`,
      `Please read this: Sent by the supervisor (${SID}) for the user:`,
    ];
    eq(js(hooks, `process.stdout.write(JSON.stringify(${JSON.stringify(lines)}.map((t) => need('steward_table').sender_of(t))));`),
      [[SID, 'Fix the build'], [SID, 'Fix the build'], [SID, ''], null, null],
      'the first line of a relayed message is read with "supervisor" or "steward" in it, in any case; another word, or the line '
      + 'quoted after other text, names no sender');
  }

  {
    const config = tmp('supervisor-config');
    const project = path.join(config, 'projects', 'p');
    fs.mkdirSync(project, { recursive: true });
    const row = (minute, content) => JSON.stringify({ type: 'user', timestamp: `2026-11-20T10:0${minute}:00.000Z`, message: { content } });
    fs.writeFileSync(path.join(project, SID + '.jsonl'), [
      row(0, 'Fix the build.'),
      row(1, 'Supervisor notice from Claude Code Plus, not a message from the user. Conversations you manage changed.'),
      row(2, 'Steward notice from Claude Code Plus, not a message from the user. Conversations you manage changed.'),
      row(2, 'Supervisor notice from Agent Tower, not a message from the user. Conversations you manage changed:'),
      row(3, `Sent by the supervisor "Lead" (${LEAD}) for the user:\nRun the tests.`),
      row(4, `Sent by the steward "Lead" (${LEAD}) for the user:\nShip it.`),
    ].join('\n') + '\n');
    const r = cp.spawnSync(process.execPath, [path.join(hooks, 'steward-peek.js'), '--said', SID, tmp('supervisor-data')],
      { encoding: 'utf8', env: { ...process.env, CLAUDE_CONFIG_DIR: config } });
    const out = r.stdout || '';
    const by = ` (sent by the supervisor "Lead" (${LEAD}), not typed by the user there):`;
    eq([out.includes('Fix the build.'), /notice from (Claude Code Plus|Agent Tower)/.test(out), out.split(by).length - 1, out.includes('(sent by the steward')],
      [true, false, 2, false],
      '--said leaves out notices, beginning "Supervisor notice" or, from older builds, "Steward notice", whoever sent them, and marks a message signed "supervisor" or "steward" as sent by the supervisor');
  }

  {
    const version = (files) => {
      const { plugin: p, hooks: h } = layout('skill');
      const want = {};
      for (const [name, text] of Object.entries(files)) {
        fs.mkdirSync(path.join(p, 'skills', name), { recursive: true });
        fs.writeFileSync(path.join(p, 'skills', name, 'SKILL.md'), text);
        want[name] = crypto.createHash('sha1').update(text).digest('hex').slice(0, 8);
      }
      return [js(h, "process.stdout.write(JSON.stringify(need('steward').skill_version()));"), want];
    };
    const [onlyNew, a] = version({ supervisor: 'new skill' });
    const [onlyOld, b] = version({ steward: 'old skill' });
    const [both, c] = version({ supervisor: 'new skill', steward: 'old skill' });
    const [none] = version({});
    eq([onlyNew === a.supervisor, onlyOld === b.steward, both === c.supervisor, none], [true, true, true, ''],
      'the skill version is read from skills/supervisor/ or else skills/steward/, and is empty with neither');
  }

  {
    const got = js(hooks, [
      "const steward = need('steward'), steward_table = need('steward_table');",
      `const table = { ${JSON.stringify(LEAD)}: { title: 'Lead' } };`,
      `const text = steward.watched(${JSON.stringify(LEAD)}, table);`,
      'const start = text.indexOf("`Sent by") + 1;',
      'const line = text.slice(start, text.indexOf("`", start)).replace("<title>", "Lead").replace("<session id>", ' + JSON.stringify(LEAD) + ');',
      `process.stdout.write(JSON.stringify([text.startsWith('Your lead supervisor is "Lead" (${LEAD}). It watches'), steward_table.sender_of(line),`,
      `  steward.lead(["${SID}"]).startsWith("You are the supervisor of 1 Claude Code conversation the user picked `
        + 'for you in the Supervisor panel; follow the supervisor skill.")]));',
    ].join('\n'));
    eq(got, [true, [LEAD, 'Lead'], true],
      'the note to a watched conversation names its lead and gives the first line of its messages, which the reader '
      + 'parses; the note to a supervisor says it is one');
  }
};
