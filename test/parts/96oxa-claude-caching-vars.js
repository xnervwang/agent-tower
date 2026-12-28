// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The warning that prompt caching is off, worded by the engine itself (src/engines/claude/program-notes.js
 * cachingOffFrom(), extras.js promptCachingOff): Claude Code 2.1.358 says it only to a process with the panel's entry
 * point, which the engine's programs do not have, so each program the engine starts gets the warning from the
 * variables it reads (the environment, its channel's, and the `env` of the user, project and local settings):
 * DISABLE_PROMPT_CACHING for every model, a model family's DISABLE_PROMPT_CACHING_<family> for some; none, no warning.
 * The program's own message, where it sends one, takes the warning's place. The stand-in program of the window tests
 * says nothing of it without that entry point either. Variable values and folders are made up.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, bad, tmp, root }) => {
  const block = async (name, fn) => {
    try { await fn(); } catch (e) { bad(`${name}: threw ${String((e && e.stack) || e).split('\n').slice(0, 2).join(' ')}`); }
  };
  const N = require(path.join(root, 'src', 'engines', 'claude', 'program-notes.js'));
  const ALL = 'Prompt caching is off, so requests can be slower and cost more. If that isn\'t intended, remove DISABLE_PROMPT_CACHING from your settings or environment, then restart your editor.';
  const SOME = (names) => `Prompt caching is off for some models, so requests can be slower and cost more. If that isn't intended, remove ${names} from your settings or environment, then restart your editor.`;

  /* ── the words, from the variables ── */
  await block('the words, from the variables', async () => {
    const of = (vars) => N.cachingOffFrom((n) => vars[n]);
    eq([of({ DISABLE_PROMPT_CACHING: '1' }), of({ DISABLE_PROMPT_CACHING_OPUS: 'true' }), of({ DISABLE_PROMPT_CACHING_SONNET: '1', DISABLE_PROMPT_CACHING_OPUS: 'yes' }),
      of({ DISABLE_PROMPT_CACHING: 'on', DISABLE_PROMPT_CACHING_HAIKU: '1' }), of({ DISABLE_PROMPT_CACHING: '0', DISABLE_PROMPT_CACHING_FABLE: 'false' }), of({ DISABLE_PROMPT_CACHING_MYTHOS: '' }), of({})],
    [{ tag: 'prompt_caching_off', text: ALL, names: ['DISABLE_PROMPT_CACHING'] },
      { tag: 'prompt_caching_partly_off', text: SOME('DISABLE_PROMPT_CACHING_OPUS'), names: ['DISABLE_PROMPT_CACHING_OPUS'] },
      { tag: 'prompt_caching_partly_off', text: SOME('DISABLE_PROMPT_CACHING_OPUS and DISABLE_PROMPT_CACHING_SONNET'), names: ['DISABLE_PROMPT_CACHING_OPUS', 'DISABLE_PROMPT_CACHING_SONNET'] },
      { tag: 'prompt_caching_off', text: ALL.replace('remove DISABLE_PROMPT_CACHING from', 'remove DISABLE_PROMPT_CACHING and DISABLE_PROMPT_CACHING_HAIKU from'),
        names: ['DISABLE_PROMPT_CACHING', 'DISABLE_PROMPT_CACHING_HAIKU'] },
      null, null, null],
    'engine: DISABLE_PROMPT_CACHING turns it off for every model, in the program\'s words; a model family\'s only, for some models; the variables on are named; 0, false or empty turn nothing off');
    eq(N.CACHING_VARS, ['DISABLE_PROMPT_CACHING', 'DISABLE_PROMPT_CACHING_OPUS', 'DISABLE_PROMPT_CACHING_SONNET', 'DISABLE_PROMPT_CACHING_HAIKU', 'DISABLE_PROMPT_CACHING_FABLE', 'DISABLE_PROMPT_CACHING_MYTHOS'],
      'engine: the variables are those Claude Code\'s extension lists');
  });

  /* ── each program the engine starts gets the warning from what it reads ── */
  await block('each program the engine starts gets the warning from what it reads', async () => {
    const X = require(path.join(root, 'src', 'engines', 'claude', 'extras.js'));
    const home = tmp('caching-vars-home');
    const saved = process.env.HOME;
    process.env.HOME = home;
    try {
      const run = ({ env = {}, channelEnv = {}, cwd = tmp('caching-vars-cwd') } = {}) => {
        const ex = X.createExtras({ env, channels: () => [{ name: 'Default', program: '', args: [], env: channelEnv }] });
        const evs = [];
        const c = { id: '00000000-0000-4000-8000-00000000ca01', cwd, status: 'idle', channel: () => 'Default', emitOwn: (ev) => evs.push(ev) };
        const wired = ex.wire(() => c);
        ex.attach(c);
        wired.onProtocol({ closed: false, handle() {}, request: async () => ({}) });
        return { c, wired, evs, said: () => evs.filter((e) => e.type === 'promptCachingOff').map(({ type, ...r }) => r) };
      };
      const project = tmp('caching-vars-project');
      fs.mkdirSync(path.join(project, '.claude'), { recursive: true });
      fs.writeFileSync(path.join(project, '.claude', 'settings.local.json'), JSON.stringify({ env: { DISABLE_PROMPT_CACHING_OPUS: '1' } }));
      const user = path.join(home, '.claude');
      fs.mkdirSync(user, { recursive: true });
      const fromEnv = run({ env: { DISABLE_PROMPT_CACHING: '1' } });
      const fromChannel = run({ channelEnv: { DISABLE_PROMPT_CACHING: '1' } });
      const fromLocal = run({ cwd: project });
      const none = run();
      eq([fromEnv.said(), fromEnv.c.promptCachingOff(), fromChannel.said(), fromLocal.said(), none.said(), none.c.promptCachingOff()],
        [[{ tag: 'prompt_caching_off', text: ALL }], { tag: 'prompt_caching_off', text: ALL }, [{ tag: 'prompt_caching_off', text: ALL }],
          [{ tag: 'prompt_caching_partly_off', text: SOME('DISABLE_PROMPT_CACHING_OPUS') }], [], null],
        'engine: a program started with the variable in the environment, its channel\'s or the local settings\' env gets the warning as it starts; one started with none gets none');
      fs.writeFileSync(path.join(user, 'settings.json'), JSON.stringify({ env: { DISABLE_PROMPT_CACHING: 'true' } }));
      const fromUser = run();
      fs.writeFileSync(path.join(project, '.claude', 'settings.json'), JSON.stringify({ env: { DISABLE_PROMPT_CACHING: '1' } }));
      fs.rmSync(path.join(user, 'settings.json'));
      const fromProject = run({ cwd: project });
      eq([fromUser.said().map((x) => x.tag), fromProject.said().map((x) => x.tag)], [['prompt_caching_off'], ['prompt_caching_off']],
        'engine: the user settings\' env and the project settings\' env count too');
      fromEnv.wired.onMessage({ type: 'system', subtype: 'informational', tag: 'prompt_caching_off', content: 'The program\'s own words.', level: 'warning' });
      fromEnv.wired.onMessage({ type: 'system', subtype: 'informational', tag: 'prompt_caching_off', content: 'The program\'s own words.', level: 'warning' });
      fromEnv.wired.onProtocol({ closed: false, handle() {}, request: async () => ({}) });
      eq(fromEnv.said(), [{ tag: 'prompt_caching_off', text: ALL }, { tag: 'prompt_caching_off', text: 'The program\'s own words.' }, { tag: 'prompt_caching_off', text: ALL }],
        'engine: the program\'s own message takes the place of the engine\'s words, once; the next program starts with the engine\'s again');
    } finally {
      if (saved === undefined) delete process.env.HOME; else process.env.HOME = saved;
    }
  });

  /* ── the stand-in program says nothing of it without the panel's entry point ── */
  await block('the stand-in program says nothing of it without the panel\'s entry point', async () => {
    const P = require(path.join(root, 'test', 'vscode', 'chat', 'helper', 'stand-in-profiles', 'claude-notices.js'));
    const standIn = path.join(root, 'test', 'vscode', 'chat', 'helper', 'claude-stand-in.js');
    const turn = (entry) => {
      const env = { ...process.env, CLAUDE_STAND_IN_PROFILE: 'claude-notices', DISABLE_PROMPT_CACHING: '1' };
      delete env.CLAUDE_CODE_ENTRYPOINT;
      if (entry) env.CLAUDE_CODE_ENTRYPOINT = entry;
      return new Promise((resolve) => {
        const child = cp.spawn(process.execPath, [standIn, '--input-format', 'stream-json', '--output-format', 'stream-json'], { env, cwd: tmp('caching-vars-stand-in'), stdio: ['pipe', 'pipe', 'ignore'] });
        let out = '';
        child.stdout.on('data', (d) => { out += d; });
        child.stdin.write(`${JSON.stringify({ type: 'control_request', request_id: '1', request: { subtype: 'initialize' } })}\n`);
        /* The input stays open a moment, as an engine keeps it, so that what the program says after its answer comes. */
        setTimeout(() => child.stdin.end(), 500);
        const kill = setTimeout(() => child.kill(), 15000);
        child.on('close', () => {
          clearTimeout(kill);
          resolve(out.split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch (_) { return null; } })
            .filter((m) => m && m.type === 'system' && m.subtype === 'informational').map((m) => m.tag));
        });
      });
    };
    eq([await turn(''), await turn('claude-vscode'), P.authStatus({}).loginExpiresAt, typeof P.authStatus({ CLAUDE_NOTICES_EXPIRES_HOURS: '40' }).loginExpiresAt],
      [[], ['prompt_caching_off'], null, 'string'],
      'stand-in: as the real program, no word of it without the panel\'s entry point; its auth status gives an expiry only when asked to');
  });
};
