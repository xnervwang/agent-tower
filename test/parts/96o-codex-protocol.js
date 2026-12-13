// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The lists of src/engines/codex/protocol-known.js: what Codex's app-server can send that the Codex engine handles or
 * leaves alone, and the check test/codex-against-latest.js runs with them against the newest Codex. Nothing here goes to
 * the network: test/codex-protocol-0.177.4.json holds the parts of the 0.177.4 schema the lists are read from, cut down
 * to those paths, and the tool handlers its codex program has.
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');
const { spawnSync } = require('child_process');

module.exports = async ({ eq, ok, bad, note, tmp, root }) => {
  const engineDir = path.join(root, 'src', 'engines', 'codex');
  const known = require(path.join(engineDir, 'protocol-known.js'));
  const script = path.join(root, 'test', 'codex-against-latest.js');
  const latest = require(script);
  const fixture = JSON.parse(fs.readFileSync(path.join(root, 'test', 'codex-protocol-0.177.4.json'), 'utf8'));
  const clone = (o) => JSON.parse(JSON.stringify(o));
  /* A folder as `codex app-server generate-json-schema` writes it, with the two files the lists are read from. */
  const schemaDir = (fx) => {
    const d = tmp('schema');
    for (const f of ['ServerRequest.json', 'ServerNotification.json']) fs.writeFileSync(path.join(d, f), JSON.stringify(fx[f]));
    return d;
  };
  const foundOf = (fx, tools = fx.toolHandlers) => ({ ...known.readSchema(schemaDir(fx)), tools: tools ? known.questionTools(tools) : null });
  const fails = (r) => r.lines.filter((l) => l.level === 'FAIL').map((l) => l.text);
  const notes = (r) => r.lines.filter((l) => l.level === 'note').map((l) => l.text);

  /* ── the lists against the Codex they were taken from ── */
  {
    const found = foundOf(fixture);
    eq([found.requests.length, found.notifications.length, found.items.length, found.threadStatus.length, found.activeFlags.length, found.turnStatus.length, found.tools.length],
      [10, 88, 19, 4, 2, 4, 5], 'the 0.177.4 schema has 10 server requests, 88 notifications, 19 item types and 4, 2 and 4 statuses, and its program 5 tools that can ask');
    const r = known.report(found);
    eq([fails(r), r.failed], [[], false], 'each of them has an entry in its list');
    for (const [key, label, list] of known.SECTIONS) {
      eq(Object.keys(list).filter((n) => !found[key].includes(n)), [], `the ${label} list has nothing that 0.177.4 lacks`);
    }
    eq(notes(r).filter((t) => /not handled yet/.test(t)).length > 0, true, 'what the engine does not handle yet is named in a note on every run');
  }

  /* ── each entry says what it is, and where the engine handles it ── */
  {
    const sources = fs.readdirSync(engineDir).filter((f) => f.endsWith('.js') && f !== 'protocol-known.js')
      .map((f) => [f, fs.readFileSync(path.join(engineDir, f), 'utf8')]);
    const quoted = (name) => new RegExp(`(['"\`])${name.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}\\1`);
    const shape = [];
    const where = [];
    const unnamed = [];
    for (const [, label, list] of known.SECTIONS) {
      for (const [name, e] of Object.entries(list)) {
        const kinds = ['handled', 'ignored', 'todo'].filter((k) => k in e);
        if (kinds.length !== 1 || typeof e[kinds[0]] !== 'string' || !e[kinds[0]].trim()) shape.push(`${label}: ${name}`);
        if (e.in) {
          const src = sources.find(([f]) => f === e.in);
          if (!src || !quoted(name).test(src[1])) where.push(`${label}: ${name} in ${e.in}`);
        } else if (!/^[a-z]+$/.test(name)) {
          /* A lone lowercase word, such as error, is in the engine's code for other reasons too. */
          for (const [f, text] of sources) if (quoted(name).test(text)) unnamed.push(`${label}: ${name} is in ${f}`);
        }
      }
    }
    eq(shape, [], 'every entry is handled, ignored or todo, each with what it means');
    eq(where, [], 'an entry that names the engine file handling it is in that file');
    eq(unnamed, [], 'nothing left alone, or still to do, is in the engine\'s code: once a part of the engine handles it, its entry says where');
    const via = Object.entries(known.QUESTION_TOOLS).filter(([, e]) => e.via && !(known.SERVER_REQUESTS[e.via] && known.SERVER_REQUESTS[e.via].handled)).map(([n]) => n);
    eq(via, [], 'a question tool that arrives as a server request names one the engine handles');
  }

  /* ── a build that differs ── */
  {
    const fx = clone(fixture);
    fx['ServerRequest.json'].oneOf.push({ properties: { method: { const: 'item/tool/requestChoice' } } });
    const r = known.report(foundOf(fx));
    eq([r.failed, fails(r).some((t) => /server requests: .*item\/tool\/requestChoice/.test(t))], [true, true], 'a server request in no entry fails the check and is named');
  }
  {
    const fx = clone(fixture);
    const n = fx['ServerNotification.json'].oneOf;
    const at = n.findIndex((v) => v.properties.method.enum[0] === 'item/agentMessage/delta');
    n[at] = { properties: { method: { enum: ['item/agentMessage/textDelta'] } } };
    const f = fails(known.report(foundOf(fx)));
    eq([f.some((t) => /item\/agentMessage\/textDelta/.test(t) && /no entry/.test(t)), f.some((t) => /item\/agentMessage\/delta\b/.test(t) && /no longer/.test(t))], [true, true],
      'a handled notification under a new name fails twice: the new name has no entry, and the engine handles one this build no longer has');
  }
  {
    const fx = clone(fixture);
    fx['ServerNotification.json'].oneOf = fx['ServerNotification.json'].oneOf.filter((v) => v.properties.method.enum[0] !== 'thread/realtime/sdp');
    const r = known.report(foundOf(fx));
    eq([r.failed, notes(r).some((t) => /thread\/realtime\/sdp/.test(t))], [false, true], 'one left alone that is gone is a note, not a failure');
  }
  {
    const fx = clone(fixture);
    const d = fx['ServerNotification.json'].definitions;
    d.ThreadItem.oneOf.push({ properties: { type: { enum: ['canvas'] } } });
    d.ThreadActiveFlag.enum.push('waitingOnPayment');
    d.TurnStatus.enum.push('paused');
    d.ThreadStatus.oneOf.push({ properties: { type: { const: 'suspended' } } });
    const f = fails(known.report(foundOf(fx)));
    eq(['item types: .*canvas', 'active flags: .*waitingOnPayment', 'turn statuses: .*paused', 'thread statuses: .*suspended'].map((p) => f.some((t) => new RegExp(p).test(t))),
      [true, true, true, true], 'a new item type, active flag, turn status or thread status fails the check');
  }
  {
    const f = fails(known.report(foundOf(fixture, fixture.toolHandlers.concat(['request_user_choice', 'multi_agents_v3/spawn']))));
    eq([f.length, /question tools: .*request_user_choice/.test(f[0] || '')], [1, true], 'a new tool that can ask the user fails the check, and one that cannot is not looked at');
    const r = known.report(foundOf(fixture, null));
    eq([r.failed, notes(r).some((t) => /question tools/.test(t))], [false, true], 'without a codex program the tools are not checked, and the report says so');
    eq(known.questionTools(['request_permissions', 'send_message_to_user_async', 'mcp', 'unified_exec/write_stdin', 'a/request_x']),
      ['a/request_x', 'request_permissions', 'send_message_to_user_async'], 'a tool can ask when its handler is named request_… or names the user');
  }
  {
    const fx = clone(fixture);
    fx['ServerRequest.json'].oneOf = [];
    const f = fails(known.report(foundOf(fx)));
    eq(f.some((t) => /server requests: .*none/.test(t)), true, 'a schema that lists no server requests fails rather than passing on nothing');
  }

  /* ── reading the schema and the program ── */
  {
    const fx = clone(fixture);
    fx['ServerRequest.json'] = { anyOf: [{ properties: { method: { const: 'a/b' } } }, { properties: { method: { enum: ['c/d', 'a/b'] } } }, { properties: {} }] };
    eq(known.readSchema(schemaDir(fx)).requests, ['a/b', 'c/d'], 'a method is read from enum or const, under oneOf or anyOf, once each');
    let err = null;
    try { known.readSchema(tmp('empty')); } catch (e) { err = e; }
    eq(!!err, true, 'a folder without the schema files is an error, not an empty list');
    const d = tmp('program');
    const file = path.join(d, 'codex');
    /* The chunk ends 10 bytes into the second path, far past the start of the first one. */
    const parts = [Buffer.from('\x00\x01junk'), Buffer.from('core/src/tools/handlers/request_user_input.rs'), Buffer.alloc(1000, 7),
      Buffer.from('xcore\\src\\tools\\handlers\\multi_agents\\spawn.rsfollowed'), Buffer.from('\x00core/src/tools/handlers/request_user_input.rs:72')];
    fs.writeFileSync(file, Buffer.concat(parts));
    const at = parts[0].length + parts[1].length + parts[2].length + 10;
    eq(known.toolHandlersOfFile(file, at), ['multi_agents/spawn', 'request_user_input'],
      'tool handlers are read from their source paths in the program, / or \\, once each, also when a path crosses two chunks');
  }

  /* ── the npm package and the program in it ── */
  {
    eq(latest.npmPlatform('linux', 'x64'), 'linux-x64', 'the npm package of this machine is named by its platform and architecture');
    /* A tar archive as npm packs one: 512-byte ustar headers, a long path in a pax header, data padded to 512 bytes. */
    const header = (name, size, type = '0', prefix = '') => {
      const h = Buffer.alloc(512);
      h.write(name, 0, 100);
      h.write('0000644\0', 100);
      h.write(size.toString(8).padStart(11, '0') + '\0', 124);
      h.write(type, 156);
      h.write('ustar\0', 257);
      h.write('00', 263);
      h.write(prefix, 345, 155);
      h.fill(' ', 148, 156);
      let sum = 0;
      for (const b of h) sum += b;
      h.write(sum.toString(8).padStart(6, '0') + '\0 ', 148);
      return h;
    };
    const pad = (b) => Buffer.concat([b, Buffer.alloc((512 - (b.length % 512)) % 512)]);
    const entry = (name, data, type, prefix) => Buffer.concat([header(name, data.length, type, prefix), pad(data)]);
    const program = crypto.randomBytes(70000);
    const longDir = `package/vendor/${'x'.repeat(120)}/bin/codex.txt`;
    /* A pax record is "<length> path=<path>\n", its length counting its own digits. */
    const paxBody = (p) => {
      const rec = ` path=${p}\n`;
      let len = rec.length + 1;
      while (String(len).length + rec.length !== len) len = String(len).length + rec.length;
      return Buffer.from(`${len}${rec}`);
    };
    const tar = Buffer.concat([
      entry('package/package.json', Buffer.from('{}')),
      entry('../package/vendor/evil/bin/codex', Buffer.from('no')),
      /* Named by its pax header, not by the short name that would be taken if the header were not read. */
      entry('PaxHeader', paxBody(longDir), 'x'),
      entry('package/vendor/fake/bin/codex', Buffer.from('not the program')),
      entry('codex', program, '0', 'package/vendor/x86_64-unknown-linux-musl/bin'),
      Buffer.alloc(1024),
    ]);
    const tgz = path.join(tmp('pkg'), 'codex.tgz');
    fs.writeFileSync(tgz, zlib.gzipSync(tar));
    const out = path.join(tmp('picked'), 'codex');
    const got = await latest.pickProgram(tgz, out);
    eq([got, fs.readFileSync(out).equals(program)], ['package/vendor/x86_64-unknown-linux-musl/bin/codex', true],
      'only package/vendor/<target>/bin/codex is taken from the package, with its bytes, whatever else the archive holds');
    const sri = `sha512-${crypto.createHash('sha512').update(fs.readFileSync(tgz)).digest('base64')}`;
    eq([latest.integrityOk(tgz, sri), latest.integrityOk(tgz, sri.replace(/.$/, sri.endsWith('A') ? 'B' : 'A')), latest.integrityOk(tgz, '')], [true, false, false],
      'the package is used only when its sha512 is the one npm records for it');
  }

  /* ── the check itself, without the network ── */
  {
    const run = (args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', timeout: 60000 });
    const good = run(['--schema', schemaDir(fixture)]);
    eq([good.status, /^schema in /.test(good.stdout), / question tools: /.test(good.stdout)], [0, true, true], 'run on a schema folder, it passes on 0.177.4\'s and says the tools were not read');
    const fx = clone(fixture);
    fx['ServerRequest.json'].oneOf.push({ properties: { method: { enum: ['item/tool/requestChoice'] } } });
    const off = run(['--schema', schemaDir(fx)]);
    eq([off.status, /FAIL {2}server requests: .*item\/tool\/requestChoice/.test(off.stdout)], [1, true], 'with a request in no entry it exits 1 and prints the line that failed');
    eq(run(['--schema', path.join(tmp('none'), 'missing')]).status, 2, 'a check that could not read a schema exits 2');
    if (process.platform === 'win32') note('a codex program stand-in is a script with a #! line, which Windows does not run');
    else {
      /* A stand-in codex program: it names its version, writes the fixture's schema, and holds the tool handlers' paths
         as the real one does. */
      const d = tmp('fake-codex');
      const prog = path.join(d, 'codex');
      const schema = path.join(d, 'schema.json');
      fs.writeFileSync(schema, JSON.stringify(fixture));
      fs.writeFileSync(prog, [`#!${process.execPath}`,
        `// ${fixture.toolHandlers.map((h) => `core/src/tools/handlers/${h}.rs`).join(' ')}`,
        'const fs = require("fs"), path = require("path"), a = process.argv.slice(2);',
        'if (a[0] === "--version") { console.log("codex-cli 0.177.4"); process.exit(0); }',
        `const fx = JSON.parse(fs.readFileSync(${JSON.stringify(schema)}, "utf8"));`,
        'if (!process.env.CODEX_HOME || !a.includes("--experimental")) process.exit(3);',
        'const out = a[a.indexOf("--out") + 1]; fs.mkdirSync(out, { recursive: true });',
        'for (const f of ["ServerRequest.json", "ServerNotification.json"]) fs.writeFileSync(path.join(out, f), JSON.stringify(fx[f]));',
      ].join('\n'), { mode: 0o755 });
      const res = run(['--codex', prog]);
      eq([res.status, /^codex 0\.177\.4 from /.test(res.stdout), /ok {4}question tools: /.test(res.stdout)], [0, true, true],
        'run on a codex program, it reads its version, its experimental schema with a CODEX_HOME of its own, and its tools');
    }
  }
};
