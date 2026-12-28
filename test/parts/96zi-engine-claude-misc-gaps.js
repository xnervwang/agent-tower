// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Two things a Claude Code conversation's files take part in, in a Claude Code folder of the check's own, with made-up
 * ids:
 *
 *   - the delete confirmation and the delete (src/engines/claude/deletion.js, index.js describeDeletion and
 *     deleteSession): its scratch session folders go with it and are counted, and the `claude --bg` sessions it started
 *     stay and are named;
 *   - the plans Claude Code Plus's uninstall copied out, taken into the work plan plugin's plans folder
 *     (chat/src/claude-workplan takeCopies(), from register()).
 */
const fs = require('fs');
const path = require('path');

const ID = (n) => `${String(n).padStart(8, '0')}-7777-4888-8999-${String(n).padStart(12, '0')}`;

module.exports = async ({ eq, note, tmp, root }) => {
  const write = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); };
  const line = (o) => JSON.stringify(o) + '\n';
  const sizeOf = (p) => { const st = fs.lstatSync(p); if (!st.isDirectory()) return st.size; return fs.readdirSync(p).reduce((n, x) => n + sizeOf(path.join(p, x)), 0); };

  /* ---------- deletion.js ---------- */
  {
    const D = require(path.join(root, 'src', 'engines', 'claude', 'deletion.js'));
    eq([0, 1023, 1024, 1536, 10240, 10 * 1048576 + 300000, 1.5 * 1048576, 3 * 1073741824].map(D.size), ['0 B', '1023 B', '1 KB', '1.5 KB', '10 KB', '10 MB', '1.5 MB', '3 GB'],
      'a size is written in B, KB, MB or GB, with one decimal at most');
    eq(D.notDeleted([{ id: '1a2b3c4d', name: 'echo reply', bytes: 179200 }]),
      'Not deleted: the background session it started, "echo reply" (175 KB), which Claude Code removes after its own retention period',
      'one background session it started is named with its size');
    eq(D.notDeleted([]), '', 'none is no sentence');
    eq([D.scratchOf('', ID(1)), D.scratchOf(tmp('misc-none'), ID(1)), D.scratchOf(tmp('misc-none2'), '../x')], [[], [], []],
      'no Claude Code folder, no scratch folder, or no session id finds no scratch folder');
  }

  /* ---------- the confirmation and the delete ---------- */
  {
    const { createEngine } = require(path.join(root, 'src', 'engines', 'claude', 'index.js'));
    const config = tmp('misc-del-config');
    const project = path.join(config, 'projects', '-w');
    const id = ID(1), other = ID(2), bgSession = ID(11), bgSession2 = ID(12);
    const rec = (o) => line({ cwd: '/w', sessionId: id, version: '2.1.346', entrypoint: 'cli', isSidechain: false, ...o });
    const launch = (toolId, prompt, job) => rec({ type: 'assistant', uuid: `a-${toolId}`, timestamp: '2026-12-05T10:00:01.000Z',
      message: { role: 'assistant', model: 'claude-fake-1', content: [{ type: 'tool_use', id: toolId, name: 'Bash', input: { command: `claude --bg '${prompt}'` } }], stop_reason: 'tool_use' } })
      + rec({ type: 'user', uuid: `r-${toolId}`, timestamp: '2026-12-05T10:00:02.000Z',
        message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: toolId, content: `Starting background service…\nbackgrounded · ${job}\n  claude attach ${job}    open in this terminal` }] } });
    write(path.join(project, `${id}.jsonl`), rec({ type: 'user', uuid: 'u-1', timestamp: '2026-12-05T10:00:00.000Z', message: { role: 'user', content: 'start them' }, origin: { kind: 'human' } })
      + launch('t1', 'sleep 1; reply BG-ONE', '1a2b3c4d') + launch('t2', 'reply BG-TWO', '2b3c4d5e') + launch('t3', 'reply GONE', '9f9f9f9f'));
    /* The sessions' job records and what Claude Code keeps for their own conversations; the third's record is gone. */
    write(path.join(config, 'jobs', '1a2b3c4d', 'state.json'), JSON.stringify({ state: 'done', name: 'bg-one echo reply', sessionId: bgSession }));
    write(path.join(config, 'jobs', '2b3c4d5e', 'state.json'), JSON.stringify({ state: 'done', sessionId: bgSession2 }));
    write(path.join(project, `${bgSession}.jsonl`), 'x'.repeat(3000));
    write(path.join(config, 'file-history', bgSession, 'a@v1'), 'y'.repeat(500));
    write(path.join(project, `${bgSession2}.jsonl`), 'z'.repeat(100));
    /* Its scratch session folders under two project names, and another conversation's. */
    write(path.join(config, 'scratch', '-w', id, 'TASKSPEC.md'), 'a'.repeat(700));
    write(path.join(config, 'scratch', '-w', id, 'sub', 'notes.md'), 'b'.repeat(300));
    write(path.join(config, 'scratch', '-v', id, 'REPORT.md'), 'c'.repeat(100));
    write(path.join(config, 'scratch', '-w', other, 'keep.md'), 'd');
    const outside = tmp('misc-del-outside');
    write(path.join(outside, 'kept.md'), 'kept');
    let linked = false;
    if (process.platform !== 'win32') { fs.mkdirSync(path.join(config, 'scratch', '-l'), { recursive: true }); fs.symlinkSync(outside, path.join(config, 'scratch', '-l', id)); linked = true; }
    else note('a scratch folder that is a link is not tried on Windows');

    const engine = createEngine({ env: { ...process.env, CLAUDE_CONFIG_DIR: config }, storageDir: tmp('misc-del-store'), channels: () => [{ name: 'Claude Code', program: '', args: [], env: {} }], log: () => {} });
    try {
      const said = await engine.describeDeletion([id]);
      const what = said[0] ? said[0].what : '';
      const sizes = [...what.matchAll(/\((\d+(?:\.\d)?) (B|KB)\)/g)].map((m) => `${m[1]} ${m[2]}`);
      const transcript = sizeOf(path.join(project, `${id}.jsonl`));
      const scratch = 700 + 300 + 100 + (linked ? fs.lstatSync(path.join(config, 'scratch', '-l', id)).size : 0);
      const D = require(path.join(root, 'src', 'engines', 'claude', 'deletion.js'));
      const one = sizeOf(path.join(config, 'jobs', '1a2b3c4d')) + 3000 + 500;
      const two = sizeOf(path.join(config, 'jobs', '2b3c4d5e')) + 100;
      eq(what.replace(/\(\d+(?:\.\d)? (?:B|KB)\)/g, '(n)'),
        '1 transcript (n). Not deleted: the 2 background sessions it started, "bg-one echo reply" (n), 2b3c4d5e (n), which Claude Code removes after its own retention period',
        'the confirmation names the background sessions it started, which are not deleted, and leaves the scratch folders to their own lines');
      eq([sizes, said[0].scratch.slice().sort()], [[D.size(transcript), D.size(one), D.size(two)],
        [path.join(config, 'scratch', '-v', id), path.join(config, 'scratch', '-w', id), ...(linked ? [path.join(config, 'scratch', '-l', id)] : [])].sort()],
      'the sizes are of what the engine deletes and of each background session\'s job record and its own conversation\'s files; `scratch` names each scratch folder, for Agent Tower to list');
      void scratch;
      eq([(await engine.describeDeletion([other]))[0].what, (await engine.describeDeletion([other]))[0].scratch], ['session data (0 B)', [path.join(config, 'scratch', '-w', other)]],
        'a conversation with no transcript left still names its scratch folder');

      await engine.deleteSession(other, { keepScratch: true });
      eq(fs.existsSync(path.join(config, 'scratch', '-w', other, 'keep.md')), true, 'deleteSession with keepScratch leaves the scratch folder, for Agent Tower to remove');
      write(path.join(config, 'scratch', '-w', other, 'keep.md'), 'd');

      await engine.deleteSession(id);
      eq([fs.existsSync(path.join(project, `${id}.jsonl`)), fs.existsSync(path.join(config, 'scratch', '-w', id)), fs.existsSync(path.join(config, 'scratch', '-v', id)),
        fs.existsSync(path.join(config, 'scratch', '-w', other, 'keep.md')), fs.existsSync(path.join(config, 'jobs', '1a2b3c4d', 'state.json')),
        fs.existsSync(path.join(project, `${bgSession}.jsonl`)), fs.existsSync(path.join(config, 'file-history', bgSession))],
      [false, false, false, true, true, true, true],
      'deleting it removes its scratch folders, and leaves another conversation\'s and the background sessions it started');
      if (linked) {
        eq([fs.existsSync(path.join(config, 'scratch', '-l', id)), fs.readFileSync(path.join(outside, 'kept.md'), 'utf8')], [false, 'kept'],
          'a scratch folder that is a link is unlinked, and what it pointed at stays');
      }
    } finally {
      await engine.dispose();
    }
  }

  /* ---------- the plans Claude Code Plus's uninstall copied out ---------- */
  {
    const cw = require(path.join(root, 'chat', 'src', 'claude-workplan'));
    const config = tmp('misc-copies-config');
    const plans = cw.planDir(config);
    const s1 = ID(21), s2 = ID(22), s3 = ID(23), s5 = ID(25);
    const plan = (title) => JSON.stringify({ nodes: [{ title, state: 'todo', children: [] }] });
    const copy = (stamp) => path.join(config, `${cw.COPY_PREFIX}${stamp}`);
    /* The first copy has the plans; the uninstall step ran twice more, and those copies have a title each, one of them a
       plan that does not parse. */
    const first = copy('20261214-124817');
    write(path.join(first, `${s1}.json`), plan('write notes'));
    write(path.join(first, `${s1}.title.json`), JSON.stringify({ title: 'A' }));
    write(path.join(first, `${s1}.reply.json`), JSON.stringify({ from: 'copy' }));
    write(path.join(first, `${s1}.effort`), 'high');
    write(path.join(first, `${s1}.background`), '{}');
    write(path.join(first, 'closed', `${s1}.json`), JSON.stringify({ nodes: [] }));
    write(path.join(first, 'stewards-told', `${s1}.json`), '{}');
    write(path.join(first, `${s2}.json`), plan('from the copy'));
    write(path.join(first, `${s3}.json`), plan('older'));
    write(path.join(first, 'config.json'), '{}');
    write(path.join(first, 'WHAT-THIS-IS.txt'), 'note');
    const old = new Date('2026-12-14T12:48:17Z');
    fs.utimesSync(path.join(first, `${s1}.json`), old, old);
    write(path.join(copy('20261214-125325'), `${s1}.title.json`), JSON.stringify({ title: 'B' }));
    write(path.join(copy('20261214-125325'), 'config.json'), '{}');
    write(path.join(copy('20261214-130205'), `${s1}.title.json`), JSON.stringify({ title: 'C' }));
    write(path.join(copy('20261214-130205'), `${s3}.json`), '{ not json');
    /* This plugin's own files for two of the conversations, written before. */
    write(path.join(plans, `${s2}.json`), plan('mine'));
    write(path.join(plans, `${s1}.reply.json`), JSON.stringify({ from: 'here' }));

    eq(cw.uninstallCopies(config).map((c) => path.basename(c.dir)), ['20261214-124817', '20261214-125325', '20261214-130205'].map((s) => cw.COPY_PREFIX + s),
      'the copies are found, oldest first');
    const at = Date.parse('2026-12-14T13:30:00Z');
    const got = cw.takeCopies({ config, now: () => at });
    const read = (rel) => { try { return JSON.parse(fs.readFileSync(path.join(plans, rel), 'utf8')); } catch (_) { return null; } };
    eq(got, { copies: ['20261214-124817', '20261214-125325', '20261214-130205'].map((s) => cw.COPY_PREFIX + s), files: 4 }, 'every copy is taken from at once');
    eq([read(`${s1}.json`).nodes[0].title, read(`${s1}.title.json`).title, !!read(path.join('closed', `${s1}.json`)), read(`${s3}.json`).nodes[0].title],
      ['write notes', 'C', true, 'older'],
      'a conversation\'s plan comes from the copy that has it even when later copies hold only its title; a file several copies hold comes from the newest, unless that one does not parse');
    eq([read(`${s2}.json`).nodes[0].title, read(`${s1}.reply.json`).from], ['mine', 'here'], 'a file the plans folder has already is not replaced');
    eq([`${s1}.effort`, `${s1}.background`, 'stewards-told', 'config.json', 'WHAT-THIS-IS.txt'].map((n) => fs.existsSync(path.join(plans, n))), [false, false, false, false, false],
      'what this plugin does not keep for a conversation, and the copy\'s own files, are not taken');
    eq(Math.round(fs.statSync(path.join(plans, `${s1}.json`)).mtimeMs), old.getTime(), 'a file taken keeps the time it was written');
    eq(JSON.parse(fs.readFileSync(path.join(plans, cw.TAKEN_FILE), 'utf8')).taken,
      [{ name: `${cw.COPY_PREFIX}20261214-124817`, at: '2026-12-14T13:30:00.000Z', files: 3 }, { name: `${cw.COPY_PREFIX}20261214-125325`, at: '2026-12-14T13:30:00.000Z', files: 0 },
        { name: `${cw.COPY_PREFIX}20261214-130205`, at: '2026-12-14T13:30:00.000Z', files: 1 }],
      'the plans folder records each copy taken from, when, and how many files it gave');
    eq(fs.readdirSync(first).sort().includes(`${s1}.json`), true, 'the copies are left as they are');

    fs.unlinkSync(path.join(plans, `${s1}.json`));
    eq([cw.takeCopies({ config }), fs.existsSync(path.join(plans, `${s1}.json`))], [{ copies: [], files: 0 }, false], 'a copy is taken from once: a plan deleted since does not come back');
    const later = copy('20261215-090000');
    write(path.join(later, `${s5}.json`), plan('new'));
    write(path.join(later, `${s1}.json`), plan('again'));
    eq(cw.takeCopies({ config }), { copies: [`${cw.COPY_PREFIX}20261215-090000`], files: 2 }, 'a copy made later is taken from in its turn');
    eq([read(`${s5}.json`).nodes[0].title, read(`${s1}.json`).nodes[0].title], ['new', 'again'], 'with the plans it holds');
    write(path.join(config, `${cw.COPY_PREFIX}by-hand`, `${ID(26)}.json`), plan('x'));
    eq(cw.uninstallCopies(config)[0].name, `${cw.COPY_PREFIX}by-hand`, 'a copy whose name has no time counts as the oldest');

    /* register() takes them once the plugin is registered. */
    const config2 = tmp('misc-copies-config2');
    write(path.join(config2, 'plugins', 'installed_plugins.json'), JSON.stringify({ version: 2, plugins: { [cw.REF]: [{ scope: 'user' }] } }));
    write(path.join(config2, `${cw.COPY_PREFIX}20261214-124817`, `${s1}.json`), plan('write notes'));
    const reg = await cw.register({ claude: '', env: { ...process.env, CLAUDE_CONFIG_DIR: config2 }, config: config2, home: tmp('misc-copies-home'),
      python: { executable: 'python3', launcher: ['python3'], version: '3' } });
    eq([reg.ok, reg.said, reg.took, fs.existsSync(path.join(cw.planDir(config2), `${s1}.json`))],
      [true, 'registered already', { copies: [`${cw.COPY_PREFIX}20261214-124817`], files: 1 }, true],
      'registering the plugin takes the plans of the copies in, and says so');
    const again = await cw.register({ claude: '', env: { ...process.env, CLAUDE_CONFIG_DIR: config2 }, config: config2, home: tmp('misc-copies-home'),
      python: { executable: 'python3', launcher: ['python3'], version: '3' } });
    eq([again.ok, 'took' in again], [true, false], 'the next pass has nothing to take');
  }
};
