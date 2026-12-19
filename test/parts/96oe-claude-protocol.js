// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The lists of src/engines/claude/protocol-known.js: what Claude Code's stream-json protocol has that the Claude engine
 * handles or leaves alone, and the check test/claude-against-latest.js runs with them against the newest Claude Code.
 * Nothing here goes to the network: test/claude-sdk-sample.d.ts holds the declarations of one Agent SDK's sdk.d.ts the
 * lists are read from, cut down to their type and subtype; its first line names the release. When the lists follow a
 * newer release, the check writes that release's sample with --sample.
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');
const { spawnSync } = require('child_process');

module.exports = async ({ eq, tmp, root }) => {
  const engineDir = path.join(root, 'src', 'engines', 'claude');
  const knownFile = path.join(engineDir, 'protocol-known.js');
  const known = require(knownFile);
  const script = path.join(root, 'test', 'claude-against-latest.js');
  const latest = require(script);
  const sampleFile = path.join(root, 'test', 'claude-sdk-sample.d.ts');
  const sample = fs.readFileSync(sampleFile, 'utf8');
  const title = sample.split('\n')[0].replace(/^\/\/ /, '');
  const release = (/ for Claude Code (\d+\.\d+\.\d+):/.exec(title) || [])[1] || '';
  const fails = (r) => r.lines.filter((l) => l.level === 'FAIL').map((l) => l.text);
  const notes = (r) => r.lines.filter((l) => l.level === 'note').map((l) => l.text);
  /* The sample with `from` replaced by `to`, the first time only, and `extra` declarations after it. */
  const edited = (from, to, extra = '') => {
    if (!sample.includes(from)) throw new Error(`the sample has no ${from}`);
    return sample.replace(from, to) + extra;
  };

  /* ── the lists against the release they were taken from ── */
  {
    const found = known.readSdk(sample);
    eq(found.problems, [], `the ${release} sample is read whole: each message and request has a literal type or subtype`);
    eq([found.messages.length > 10, found.system.length > 10, found.control.length > 10], [true, true, true], 'it names message types, system subtypes and control requests');
    eq(known.sampleOf(sample, title), sample, 'the sample in the repository is written as the check writes one, so the next release\'s differs line by line');
    eq(new RegExp(`Agent SDK of Claude Code ${release.replace(/\./g, '\\.')}\\.`).test(fs.readFileSync(knownFile, 'utf8')), true,
      'protocol-known.js names the release its lists were taken from, the one the sample is of');
    const r = known.report(found);
    eq([fails(r), r.failed], [[], false], 'each of them has an entry in its list');
    for (const [key, label, list] of known.SECTIONS) {
      eq(Object.keys(list).filter((x) => !found[key].includes(x)), [], `the ${label} list has nothing that ${release} lacks`);
    }
    const todo = known.SECTIONS.some(([key, , list]) => Object.keys(list).some((x) => list[x].todo && found[key].includes(x)));
    eq(notes(r).filter((t) => /not handled yet/.test(t)).length > 0, todo, 'what the engine does not handle yet is named in a note on every run, and nothing is when it handles all of it');
  }

  /* ── each entry says what it is, and where the engine handles it ── */
  {
    const sources = fs.readdirSync(engineDir).filter((f) => f.endsWith('.js') && f !== 'protocol-known.js')
      .map((f) => [f, fs.readFileSync(path.join(engineDir, f), 'utf8')]);
    const esc = (s) => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
    const quoted = (name) => new RegExp(`(['"\`])${esc(name)}\\1`);
    const shape = [];
    const where = [];
    const unnamed = [];
    for (const [key, label, list] of known.SECTIONS) {
      for (const [name, e] of Object.entries(list)) {
        const kinds = ['handled', 'ignored', 'todo'].filter((k) => k in e);
        if (kinds.length !== 1 || typeof e[kinds[0]] !== 'string' || !e[kinds[0]].trim()) shape.push(`${label}: ${name}`);
        if ((key === 'control') !== ['client', 'cli', 'both'].includes(e.from)) shape.push(`${label}: ${name} from ${e.from}`);
        if (e.in) {
          const src = sources.find(([f]) => f === e.in);
          if (!src || !quoted(name).test(src[1])) where.push(`${label}: ${name} in ${e.in}`);
        } else if (!/^[a-z]+$/.test(name)) {
          /* A lone lowercase word, such as status, is in the engine's code for other reasons too. */
          for (const [f, text] of sources) if (quoted(name).test(text)) unnamed.push(`${label}: ${name} is in ${f}`);
        }
      }
    }
    eq(shape, [], 'every entry is handled, ignored or todo, each with what it means, and a control request says which side sends it');
    eq(where, [], 'an entry that names the engine file handling it is in that file');
    eq(unnamed, [], 'nothing left alone, or still to do, is in the engine\'s code: once a part of the engine handles it, its entry says where');

    /* A request the program sends is answered by a handler the engine registers; one the engine sends is sent there. */
    const served = (name, text) => new RegExp(`(?:\\bhandle|handlers\\.set)\\(\\s*'${esc(name)}'`).test(text);
    const sent = (name, text) => new RegExp(`\\b(?:request|ask|mcpCall)\\((?:[\\w.]+, )?'${esc(name)}'`).test(text);
    const wired = Object.entries(known.CONTROL_REQUESTS).filter(([, e]) => e.handled).filter(([name, e]) => {
      const text = (sources.find(([f]) => f === e.in) || [])[1] || '';
      return !((e.from !== 'client' && served(name, text)) || (e.from !== 'cli' && sent(name, text)));
    }).map(([n]) => n);
    eq(wired, [], 'a handled request from the program has a handler in its file, and one from the engine is sent there');

    /* Every request the engine sends or serves is in a list, so that a new one is looked at against the next release. */
    const used = new Set();
    for (const [, text] of sources) {
      for (const m of text.matchAll(/\b(?:request|ask|mcpCall|handle)\((?:[\w.]+, )?'([a-z_]+)'/g)) used.add(m[1]);
      for (const m of text.matchAll(/handlers\.set\('([a-z_]+)'/g)) used.add(m[1]);
    }
    const unlisted = [...used].filter((n) => !(known.CONTROL_REQUESTS[n] && known.CONTROL_REQUESTS[n].handled) && !known.NOT_IN_SDK.control[n]).sort();
    eq(unlisted, [], 'each control request the engine sends or answers is a handled entry, or one the Agent SDK does not declare (NOT_IN_SDK)');
    const found = known.readSdk(sample);
    const beyond = [];
    for (const [key, list] of Object.entries(known.NOT_IN_SDK)) {
      for (const [name, file] of Object.entries(list)) {
        const text = (sources.find(([f]) => f === file) || [])[1] || '';
        if (!quoted(name).test(text)) beyond.push(`${name} is not in ${file}`);
        if (found[key].includes(name)) beyond.push(`${name} is in the sample`);
      }
    }
    eq(beyond, [], 'what the engine uses beyond the Agent SDK is in the file named, and not in the sample: once the SDK declares it, it gets an entry of the lists');
  }

  /* ── a release that differs ── */
  {
    const r = known.report(known.readSdk(edited('declare type SDKMessage = ', 'declare type SDKMessage = SDKCanvasMessage | ',
      'declare type SDKCanvasMessage = {\n    type: \'canvas\';\n};\n')));
    eq([r.failed, fails(r).some((t) => /^message types: .*canvas.*no entry/.test(t))], [true, true], 'a message type in no entry fails the check and is named');
  }
  {
    const f = fails(known.report(known.readSdk(edited('type: \'stream_event\';', 'type: \'stream_delta\';'))));
    eq([f.some((t) => /stream_delta/.test(t) && /no entry/.test(t)), f.some((t) => /stream_event\b/.test(t) && /no longer/.test(t))], [true, true],
      'a handled message type under a new name fails twice: the new name has no entry, and the engine handles one this release no longer has');
  }
  {
    const r = known.report(known.readSdk(edited('SDKToolUseSummaryMessage | ', '')));
    eq([r.failed, notes(r).some((t) => /tool_use_summary/.test(t) && /not in this release/.test(t))], [false, true], 'one left alone that is gone is a note, not a failure');
  }
  {
    const f = fails(known.report(known.readSdk(edited('declare type SDKMessage = ', 'declare type SDKMessage = SDKDraftMessage | ',
      'declare type SDKDraftMessage = {\n    type: \'system\';\n    subtype: \'draft_saved\';\n};\n'))));
    eq(f.some((t) => /^system subtypes: .*draft_saved/.test(t)), true, 'a new system subtype fails the check');
  }
  {
    const f = fails(known.report(known.readSdk(edited('declare type SDKControlRequestInner = ', 'declare type SDKControlRequestInner = SDKControlPinRequest | ',
      'declare type SDKControlPinRequest = {\n    subtype: \'pin_message\';\n};\n'))));
    eq(f.some((t) => /^control requests: .*pin_message/.test(t)), true, 'a new control request fails the check');
  }
  {
    const f = fails(known.report(known.readSdk(edited('declare type StdoutMessage = ', 'declare type StdoutLine = '))));
    eq([f.some((t) => /declares no StdoutMessage/.test(t)), f.some((t) => /^message types: .*none/.test(t))], [true, true],
      'a declaration file without StdoutMessage fails rather than passing on nothing, and says which type is missing');
  }
  {
    const f = fails(known.report(known.readSdk(edited('declare type SDKMessage = ', 'declare type SDKMessage = SDKLostMessage | SDKOpenMessage | ',
      'declare type SDKOpenMessage = {\n    type: string;\n};\n'))));
    eq([f.some((t) => /SDKLostMessage .*could not be read/.test(t)), f.some((t) => /SDKOpenMessage has no type that is a string literal/.test(t))], [true, true],
      'a member it cannot read, or whose type is no literal, fails the check rather than being passed over');
  }

  /* ── reading a declaration file ── */
  {
    const text = [
      '/** A comment with ; { \' " and declare type StdoutMessage = \'not this\'; */',
      'export declare type StdoutMessage = coreTypes.A | (B | C) | D & { subtype: \'d2\' } | E;',
      '// declare type SDKControlRequestInner = \'nor this\';',
      'declare namespace coreTypes {',
      '    export { A }',
      '}',
      'export declare type A = {',
      '    /** type: \'not-this-either\'; */',
      '    type: \'a\'; nested: { type: \'deep\'; }; text: "x;y{";',
      '};',
      'declare type B = { readonly \'type\': "b" };',
      'declare type C = { type?: Lit, other: Record<string, number> };',
      'declare type Lit = \'c1\' | \'c2\';',
      'declare type D = { type: \'system\' };',
      'declare interface E extends Base<string> { subtype: \'e\' }',
      'declare type Base<T = unknown> = { type: \'system\'; list: Array<T>; run: (a: string, b: number) => void; };',
      'declare type SDKControlRequestInner =',
      '    | { subtype: \'r1\'; }',
      '    | Omit<R2, \'x\'>;',
      'declare type R2 = { subtype: \'r2\'; x: string };',
    ].join('\n');
    const found = known.readSdk(text);
    eq(found, { messages: ['a', 'b', 'c1', 'c2', 'system'], system: ['d2', 'e'], control: ['r1', 'r2'], problems: [] },
      'names are read through namespaces, brackets, intersections, interfaces, Omit and aliases of literals, quoted or not, and not from comments or nested objects');
    eq(known.readSdk(known.sampleOf(text, 'cut')), found, 'its sample reads the same');
  }

  /* ── the npm package and the file in it ── */
  {
    const doc = {
      time: { '0.3.1': '2026-01-01', '0.3.2': '2026-01-02', '0.3.3': '2026-01-03', '0.3.4': '2026-01-04', '0.4.0': '2026-01-05' },
      versions: {
        '0.3.1': { claudeCodeVersion: '2.1.9', dist: { tarball: 'one' } },
        '0.3.2': { claudeCodeVersion: '2.1.10', dist: { tarball: 'two' } },
        '0.3.3': { claudeCodeVersion: '2.1.11', deprecated: 'broken', dist: {} },
        '0.3.4': { dist: {} },
        '0.4.0': { claudeCodeVersion: '2.1.10', dist: { tarball: 'three' } },
      },
    };
    eq(latest.pickVersion(doc).version, '0.4.0', 'the version taken is the one for the newest Claude Code, by number, not deprecated, and of two the one published last');
    eq(latest.pickVersion(doc, '2.1.9').version, '0.3.1', 'and with a Claude Code release asked for, the one for that release');
    let err = null;
    try { latest.pickVersion(doc, '2.1.11'); } catch (e) { err = e; }
    eq(!!err, true, 'a release npm has no usable version for is an error');

    const header = (name, size, type = '0', prefix = '') => {
      const h = Buffer.alloc(512);
      h.write(name, 0, 100);
      h.write('0000644\0', 100);
      h.write(size.toString(8).padStart(11, '0') + '\0', 124);
      h.write(type, 156);
      h.write('ustar\0', 257);
      h.write('00', 263);
      h.write(prefix, 345, 155);
      return h;
    };
    const pad = (b) => Buffer.concat([b, Buffer.alloc((512 - (b.length % 512)) % 512)]);
    const entry = (name, data, type, prefix) => Buffer.concat([header(name, data.length, type, prefix), pad(data)]);
    const paxBody = (p) => {
      const rec = ` path=${p}\n`;
      let len = rec.length + 1;
      while (String(len).length + rec.length !== len) len = String(len).length + rec.length;
      return Buffer.from(`${len}${rec}`);
    };
    const want = Buffer.from(crypto.randomBytes(3000).toString('base64'));
    const tar = Buffer.concat([
      entry('package/package.json', Buffer.from('{}')),
      entry('../package/sdk.d.ts', Buffer.from('outside')),
      /* Named by its pax header, not by the name in its own header. */
      entry('PaxHeader', paxBody(`package/${'x'.repeat(120)}/sdk.d.ts`), 'x'),
      entry('package/sdk.d.ts', Buffer.from('a long path\'s')),
      entry('sdk.d.ts', want, '0', 'package'),
      Buffer.alloc(1024),
    ]);
    eq(latest.pickEntry(tar, 'package/sdk.d.ts').equals(want), true, 'only package/sdk.d.ts is taken from the archive, with its bytes, whatever else it holds');
    eq(latest.pickEntry(tar.subarray(0, tar.length - 1024 - 1024), 'package/sdk.d.ts'), null, 'an archive that ends inside the file gives none of it');
    const tgz = zlib.gzipSync(tar);
    const sri = `sha512-${crypto.createHash('sha512').update(tgz).digest('base64')}`;
    eq([latest.integrityOk(tgz, sri), latest.integrityOk(tgz, sri.replace(/.$/, sri.endsWith('A') ? 'B' : 'A')), latest.integrityOk(tgz, '')], [true, false, false],
      'the archive is used only when its sha512 is the one npm records for it');
  }

  /* ── the check itself, without the network ── */
  {
    const run = (args) => spawnSync(process.execPath, [script, '--no-settings', ...args], { encoding: 'utf8', timeout: 60000 });
    const good = run(['--sdk', sampleFile]);
    eq([good.status, good.stdout.split('\n')[0], /^ok {4}control requests: /m.test(good.stdout)], [0, `sdk.d.ts in ${sampleFile}`, true],
      `run on an sdk.d.ts, it passes on ${release}'s and says it names no release`);
    const pkg = tmp('sdk-package');
    fs.writeFileSync(path.join(pkg, 'package.json'), JSON.stringify({ name: '@anthropic-ai/claude-agent-sdk', version: '0.3.999', claudeCodeVersion: '2.1.999' }));
    fs.writeFileSync(path.join(pkg, 'sdk.d.ts'), sample);
    const written = path.join(tmp('sample-written'), 'sample.d.ts');
    const fromPkg = run(['--sdk', pkg, '--sample', written]);
    eq([fromPkg.status, fromPkg.stdout.startsWith(`Claude Code 2.1.999 from ${pkg}\n`)], [0, true], 'run on a package folder, it names the release its package.json gives');
    eq(fs.existsSync(written) && known.readSdk(fs.readFileSync(written, 'utf8')), known.readSdk(sample), 'and with --sample it writes the sample of what it checked');
    eq(/0\.3\.999 for Claude Code 2\.1\.999:/.test(fs.existsSync(written) ? fs.readFileSync(written, 'utf8').split('\n')[0] : ''), true, 'whose first line names the package version and the release');
    eq(run(['--sdk', sampleFile, '--sample', path.join(tmp('no-release'), 's.d.ts')]).status, 2, 'it writes no sample of a file that names no release');
    const off = path.join(tmp('sdk-differs'), 'sdk.d.ts');
    fs.writeFileSync(off, edited('declare type SDKControlRequestInner = ', 'declare type SDKControlRequestInner = SDKControlPinRequest | ',
      'declare type SDKControlPinRequest = {\n    subtype: \'pin_message\';\n};\n'));
    const differs = run(['--sdk', off]);
    eq([differs.status, /^FAIL {2}control requests: .*pin_message/m.test(differs.stdout)], [1, true], 'with a request in no entry it exits 1 and prints the line that failed');
    eq(run(['--sdk', path.join(tmp('none'), 'missing.d.ts')]).status, 2, 'a check that could not read sdk.d.ts exits 2');
    eq(run(['--sdk']).status, 2, 'and so does one given an option without its path');
  }

  /* ── the package and the workflow ── */
  {
    const pack = require(path.join(root, 'shared', 'build', 'pack-vsix.js'));
    eq(pack.ignored(pack.ignoreRules(root), 'src/engines/claude/protocol-known.js'), true, 'the Claude engine\'s protocol lists stay out of the package: only the check reads them');
    const wf = fs.readFileSync(path.join(root, '.github', 'workflows', 'claude-against-latest.yml'), 'utf8');
    const sed = /sed -n 's\/(.*)\/\\1\/p' report\.txt/.exec(wf);
    const firstLine = (sed ? sed[1] : '').replace(/\\\(/g, '(').replace(/\\\)/g, ')');
    eq(new RegExp(firstLine).exec(`Claude Code 2.1.999 from npm (@anthropic-ai/claude-agent-sdk 0.3.999)`)?.[1] || '', '2.1.999',
      'the workflow reads the release from the check\'s first line');
    eq(/Claude Code \$\{version[^}]*\} differs from the stream-json protocol the Claude engine knows/.test(wf), true,
      'its issue is titled with the release, so that one release has one issue, and the release can be read out of the title');
    const step = wf.slice(wf.indexOf('- name: Open, or close, the issue'));
    eq(/if: .*github\.event_name == 'schedule' \|\| github\.event_name == 'workflow_dispatch'/.test(step.split('\n')[1] || ''), true,
      'it opens, closes or comments on an issue only in a scheduled run or one started by hand');
  }
};
