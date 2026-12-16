// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The schema VS Code validates Claude Code's settings files against: package.json's jsonValidation names the copy of
 * JSON Schema Store's schema the package carries (schemas/claude-code-settings.json), so the check works offline and
 * with json.schemaDownload.enable off; the copy is the file schemas/claude-code-settings.source.json records, packed with
 * its license and notice; and test/claude-settings-schema-against-latest.js, which says when SchemaStore or a newer
 * Claude Code has moved past it. Nothing here goes to the network.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawnSync } = require('child_process');

module.exports = async ({ eq, bad, tmp, root }) => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const scriptFile = path.join(root, 'test', 'claude-settings-schema-against-latest.js');
  const check = require(scriptFile);
  const copyFile = path.join(root, check.COPY);
  const copyBuf = fs.readFileSync(copyFile);
  const copy = JSON.parse(copyBuf.toString('utf8'));
  const source = JSON.parse(fs.readFileSync(path.join(root, check.SOURCE), 'utf8'));
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const run = async (argv, opts = {}) => {
    const lines = [];
    const code = await check.main(argv, { print: (s) => lines.push(s), ...opts });
    return { code, lines };
  };

  /* ── what package.json gives VS Code ── */
  {
    const entries = (pkg.contributes.jsonValidation || []).filter((v) => (v.fileMatch || []).some((m) => /claude/i.test(m)));
    eq(entries.map((v) => v.fileMatch), [['**/.claude/settings.json', '**/.claude/settings.local.json', '**/ClaudeCode/managed-settings.json', '**/claude-code/managed-settings.json']],
      'one jsonValidation entry covers the four settings files Claude Code\'s own extension validates');
    const url = entries[0] && entries[0].url;
    eq(url, './schemas/claude-code-settings.json',
      'it names the schema the package carries, a path VS Code resolves in the extension folder, so validation needs no download');
    eq(path.resolve(root, url || ''), copyFile, 'that path is the copy the check reads');
  }

  /* ── the copy ── */
  {
    eq([copy.$id, copy.type, typeof copy.properties], ['https://json.schemastore.org/claude-code-settings.json', 'object', 'object'],
      'the copy is SchemaStore\'s object schema for Claude Code settings');
    const permissions = check.resolve(copy, copy.properties.permissions);
    const mode = check.resolve(copy, permissions && permissions.properties && permissions.properties.defaultMode) || {};
    eq(['acceptEdits', 'bypassPermissions', 'default', 'dontAsk', 'plan'].filter((m) => !(mode.enum || []).includes(m)), [],
      'permissions.defaultMode lists the permission modes, so a wrong one is marked in the file');
    eq(check.resolve(copy, copy.properties.cleanupPeriodDays).type, 'integer', 'cleanupPeriodDays takes an integer, so a string is marked');
    eq(crypto.createHash('sha256').update(copyBuf).digest('hex'), source.sha256, 'the copy is byte for byte the file its source record names');
    eq([source.file, source.repository, source.path, /^[0-9a-f]{40}$/.test(source.commit), source.changes, source.license],
      ['claude-code-settings.json', 'https://github.com/SchemaStore/schemastore', 'src/schemas/json/claude-code-settings.json', true, 'none', 'Apache-2.0'],
      'the source record names SchemaStore\'s file, the full commit it was taken at, no changes and its license');
    const license = fs.readFileSync(path.join(root, 'schemas', source.licenseFile), 'utf8');
    const notice = fs.readFileSync(path.join(root, 'schemas', source.noticeFile), 'utf8');
    eq([license.trim().split('\n')[0].trim(), /Version 2\.0, January 2004/.test(license), /JSON Schema Store/.test(notice)], ['Apache License', true, true],
      'the Apache License 2.0 and SchemaStore\'s NOTICE are beside it, as that license asks of whoever passes the file on');
    const notices = fs.readFileSync(path.join(root, 'ThirdPartyNotices.txt'), 'utf8');
    eq(['schemas/claude-code-settings.json', 'schemas/claude-code-settings.source.json', 'schemas/LICENSE.txt', 'schemas/NOTICE.txt', 'https://github.com/SchemaStore/schemastore', 'Apache License 2.0']
      .filter((s) => !notices.includes(s)), [], 'ThirdPartyNotices.txt says where the copy comes from and where its license and notice are');
  }

  /* ── packing ── */
  {
    const packSh = fs.readFileSync(path.join(root, 'build', 'pack.sh'), 'utf8');
    const execLine = packSh.split('\n').find((l) => /pack-vsix\.js/.test(l)) || '';
    eq(execLine.split(/\s+/).includes('schemas'), true, 'build/pack.sh packs schemas/');
    const pack = require(path.join(root, 'shared', 'build', 'pack-vsix.js'));
    const rules = pack.ignoreRules(root);
    eq(['schemas/claude-code-settings.json', 'schemas/claude-code-settings.source.json', 'schemas/LICENSE.txt', 'schemas/NOTICE.txt'].filter((f) => pack.ignored(rules, f)), [],
      '.vscodeignore leaves the copy, its record, license and notice in the package, for vsce as for build/pack.sh');
    eq(pack.ignored(rules, 'test/claude-settings-schema-against-latest.js'), true, 'the check itself stays out of the package');
  }

  /* ── the comparison ── */
  {
    eq(check.compare(copy, clone(copy), 'Same'), [], 'a schema compared with itself lacks nothing');
    const mine = {
      type: 'object',
      $defs: { item: { type: 'object', properties: { m: { enum: [1] } } } },
      properties: {
        a: { type: 'string', enum: ['x', 'y'] },
        closed: { type: 'object', additionalProperties: false, patternProperties: { '^x-': {} }, properties: { k: { type: 'integer' } } },
        list: { type: 'array', items: { $ref: '#/$defs/item' } },
        map: { type: 'object', additionalProperties: { type: 'object', properties: { p: { type: 'integer' } } } },
        old: { type: 'boolean' },
        only: { type: 'string', enum: ['one'] },
      },
    };
    const theirs = {
      type: 'object',
      properties: {
        a: { type: 'string', enum: ['x', 'z'] },
        closed: { type: 'object', properties: { k: { type: ['integer', 'string'] }, n: {}, 'x-ok': {} } },
        list: { type: 'array', items: { type: 'object', properties: { m: { enum: [1, 2] } } } },
        map: { type: 'object', additionalProperties: { type: 'object', properties: { p: { type: 'number' } } } },
        added: { type: 'string' },
        only: { type: 'string' },
      },
    };
    eq(check.compare(mine, theirs, 'Other').map((l) => [l.level, l.text]), [
      ['note', '(top level): the copy does not suggest 1 key(s) Other has: added'],
      ['note', '(top level): the copy has 1 key(s) Other does not list: old'],
      ['warn', 'a: the copy rejects "z", which Other takes'],
      ['note', 'a: the copy also takes "y", which Other does not list'],
      ['warn', 'closed: the copy rejects 1 key(s) Other has, as it closes the object: n'],
      ['note', 'closed: the copy does not suggest 1 key(s) Other has: x-ok'],
      ['warn', 'closed.k: the copy takes integer, and rejects string, which Other takes'],
      ['warn', 'list[].m: the copy rejects 2, which Other takes'],
      ['note', 'map.*.p: the copy takes only integers, Other any number'],
      ['warn', 'only: the copy takes only "one"; Other lists no values'],
    ], 'the comparison follows properties, $refs, array items and map values, and warns of what the copy rejects that the other takes');
    eq([check.rejectsKey({ additionalProperties: false, patternProperties: { '^x-': {} } }, 'x-a'), check.rejectsKey({ additionalProperties: false }, 'b'), check.rejectsKey({}, 'b')],
      [false, true, false], 'an object rejects a key only when it is closed and none of its patterns takes the key');
    const many = { type: 'object', properties: Object.fromEntries(Array.from({ length: 35 }, (_, i) => [`k${String(i).padStart(2, '0')}`, {}])) };
    const text = (check.compare({ type: 'object', properties: {} }, many, 'Many')[0] || {}).text || '';
    eq([/35 key\(s\)/.test(text), / k29 and 5 more$/.test(text), text.includes('k30')], [true, true, false], 'a long list of keys shows the first 30 and how many more');
  }

  /* ── the check, as a maintainer runs it ── */
  {
    const same = await run(['--schemastore', copyFile]);
    eq([same.code, same.lines], [0, [
      `ok    the copy is SchemaStore's schema at ${source.commit.slice(0, 7)} (${source.committed}), as schemas/claude-code-settings.source.json records`,
      `ok    the copy is the newest schema: ${copyFile}`,
    ]], 'against SchemaStore\'s own file the copy is current, exit 0');

    const changedFile = path.join(tmp('schemastore'), 'claude-code-settings.json');
    const changed = clone(copy);
    const perm = check.resolve(changed, changed.properties.permissions);
    const modeNode = check.resolve(changed, perm.properties.defaultMode);
    modeNode.enum = modeNode.enum.filter((m) => m !== 'plan');
    fs.writeFileSync(changedFile, JSON.stringify(changed, null, 2));
    const newer = await run(['--schemastore', changedFile]);
    eq([newer.code, newer.lines.slice(1)], [1, [
      `note  permissions.defaultMode: the copy also takes "plan", which ${changedFile} does not list`,
      `FAIL  the copy differs from ${changedFile}`,
    ]], 'a SchemaStore schema that changed fails the check and says what changed');

    let refused = '';
    try { await run(['--update', '--schemastore', changedFile]); } catch (e) { refused = String(e.message); }
    eq(/--update/.test(refused), true, '--update refuses a local file, which names no commit to record');

    const edited = tmp('edited');
    fs.mkdirSync(path.join(edited, 'schemas'));
    fs.writeFileSync(path.join(edited, check.COPY), Buffer.concat([copyBuf, Buffer.from('\n')]));
    fs.copyFileSync(path.join(root, check.SOURCE), path.join(edited, check.SOURCE));
    const handEdited = await run(['--schemastore', path.join(edited, check.COPY)], { root: edited });
    eq([handEdited.code, handEdited.lines[0]], [1, 'FAIL  the copy is not the file schemas/claude-code-settings.source.json records (SHA-256 ' + source.sha256 + ')'],
      'a copy changed by hand fails the check, whatever SchemaStore has');

    const ext = tmp('extension');
    fs.writeFileSync(path.join(ext, 'package.json'), JSON.stringify({ name: 'claude-code', version: '9.9.9' }));
    const program = clone(copy);
    const pPerm = check.resolve(program, program.properties.permissions);
    const pMode = check.resolve(program, pPerm.properties.defaultMode);
    pMode.enum = [...pMode.enum, 'newMode'];
    fs.writeFileSync(path.join(ext, 'claude-code-settings.schema.json'), JSON.stringify(program));
    const against = await run(['--schemastore', copyFile, '--claude-code', ext]);
    eq([against.code, against.lines.slice(2)], [0, [
      `ok    compared with Claude Code 9.9.9 (${path.join(ext, 'claude-code-settings.schema.json')})`,
      'warn  permissions.defaultMode: the copy rejects "newMode", which Claude Code 9.9.9 takes',
    ]], 'against an extension\'s schema it warns of a value the program takes that the copy rejects, and still exits 0');
    fs.writeFileSync(path.join(ext, 'claude-code-settings.schema.json'), copyBuf);
    const even = await run(['--schemastore', copyFile, '--claude-code', path.join(ext, 'claude-code-settings.schema.json')]);
    eq(even.lines.slice(-1), ['ok    the copy takes everything Claude Code 9.9.9 takes'], 'a schema file is read with its folder\'s version');

    const home = tmp('home');
    const extDir = (v, withSchema) => {
      const d = path.join(home, '.vscode', 'extensions', `anthropic.claude-code-${v}-linux-x64`);
      fs.mkdirSync(d, { recursive: true });
      fs.writeFileSync(path.join(d, 'package.json'), JSON.stringify({ version: v }));
      if (withSchema) fs.writeFileSync(path.join(d, 'claude-code-settings.schema.json'), '{}');
      return d;
    };
    extDir('9.9.8', true);
    const picked = extDir('9.10.0', true);
    extDir('9.11.0', false);
    eq(check.officialSchema('', { home }), { file: path.join(picked, 'claude-code-settings.schema.json'), version: '9.10.0' },
      'with no folder given it takes the newest installed extension that carries the schema');

    eq(check.recorded(source, { sha: 'b'.repeat(40), date: '2030-01-02T03:04:05Z' }, Buffer.from('x')),
      { ...source, commit: 'b'.repeat(40), committed: '2030-01-02T03:04:05Z', sha256: crypto.createHash('sha256').update('x').digest('hex') },
      '--update records the new commit, its date and the file\'s SHA-256, and keeps the rest of the record');

    const spawned = spawnSync(process.execPath, [scriptFile, '--schemastore', copyFile], { encoding: 'utf8', timeout: 60000 });
    const unknown = spawnSync(process.execPath, [scriptFile, '--no-such-option'], { encoding: 'utf8', timeout: 60000 });
    if (spawned.error || unknown.error) bad(`the check could not be started: ${(spawned.error || unknown.error).message}`);
    else eq([spawned.status, unknown.status, /unknown argument --no-such-option/.test(unknown.stderr)], [0, 2, true],
      'run as a program it exits 0 when the copy is current and 2 when it could not check');
  }
};
