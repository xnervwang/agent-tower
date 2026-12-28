// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The rules of the README screenshots (test/vscode/readme-shots.js) that need no window:
 *   - how t.unpin moves a chat page's log off the pinned copy of your message (unpinMove()): back from its end by less
 *     than the page's end line, which it reads from the page (endLine(), chat/media/chat.js atBottom), since a log that
 *     far back shows the page's Jump to bottom button; else ending it further down; else not at all;
 *   - what the screenshots say of the demo window's fonts (fontWarning()): the pages' font must be there in the two
 *     faces their text is drawn in, regular and bold, each at its own weight, or the pages are drawn thin and without
 *     bold;
 *   - the stand-in's models (chat/helper/stand-in-profiles/readme-shots.js) run auto mode, so that the mode menu of
 *     Claude Code's page lists Auto, and name no real model: its rows' lines give no model version, its Default
 *     resolves to the stand-in's own model, and the copied Claude Code records name that model in place of the one
 *     they ran on (standInModels()); and OpenCode's too: the seed data, the model list and the files OpenCode Agent Plus
 *     kept name stand-ins in place of the recording's models (shots/demo-opencode.js standIns());
 *   - which processes a run stops as it ends, and before it starts those an earlier run left (demoProcess()): the ones
 *     whose HOME is the demo HOME, as Agent Tower's background process (src/agent-host/main.js) that the demo window
 *     started in a session of its own, and the ones that carry the run's mark whatever their HOME, never one of another
 *     HOME, such as the user's own background process; how they are stopped (stopDemo()): asked, then killed, and one
 *     that turns up as the others end stopped in the next round, with what will not stop named by pid and command line
 *     (leftReport()); and the lock that keeps two runs off one demo folder (lockHolder(), statStart());
 *   - which shots a run takes and whose prepare() it runs (runPlan()): an `alone` module's, such as depgraph.js, whose
 *     supervisor of the demo conversations no other picture may show, only in a run of their own;
 *   - the hooks Codex Settings lists (shots/codex.js hooksOf()): the work plan plugin's, as Agent Tower installs them,
 *     each starting its script's Node form through Agent Tower's launcher.
 */
const path = require('path');

module.exports = async ({ eq, ok, bad, root }) => {
  const is = (cond, what, detail) => (cond ? ok(what) : bad(detail === undefined ? what : `${what}: ${JSON.stringify(detail)}`));
  const S = require(path.join(root, 'test', 'vscode', 'readme-shots.js'));
  const has = (name) => { const there = typeof S[name] === 'function'; is(there, `readme-shots.js gives ${name}()`); return there; };

  /* ---------- endLine(): the page's own line for being at the end of its log ---------- */
  let line = 0;
  if (has('endLine')) {
    const page = require(path.join(root, 'chat', 'test', 'ui', 'page-text.js')).script();
    line = S.endLine(page);
    is(Number.isInteger(line) && line > 0, 'the end line is read from the chat page\'s atBottom', line);
    eq(S.endLine('const atBottom = () => log.scrollHeight - log.scrollTop - log.clientHeight < 55;'), 55, 'whatever number the page has there');
    let threw = '';
    try { S.endLine('const atBottom = () => near(log);'); } catch (e) { threw = e.message; }
    is(/atBottom/.test(threw) && /chat\.js/.test(threw), 'a page whose atBottom is written otherwise stops the run, naming what it looked for', threw);
  }

  /* ---------- unpinMove(): which way the log goes, and how far ---------- */
  if (has('unpinMove')) {
    const L = line || 40;
    const move = (c, o = {}) => S.unpinMove(c, { past: 20, into: 0, line: L, ...o });
    eq(move({ down: 31, up: 80, room: 50 }), { how: 'back', by: 31 }, 'a cut line with room under the last row: the log goes back by what it takes');
    eq(move({ down: L - 1, up: 80, room: 60 }), { how: 'back', by: L - 1 }, 'back by one px less than the end line');
    eq(move({ down: L, up: 80, room: 60 }), { how: '', by: 0 }, 'not back by the end line itself, where the page shows its Jump to bottom button');
    eq(move({ down: 55, up: 18, room: 60 }), { how: 'past', by: 18 }, 'too far back for the end line: the log ends further down instead, as far as `past` allows');
    eq(move({ down: 55, up: 400, room: 60 }, { past: 40, into: 30 }), { how: '', by: 0 },
      'a picture half under the copy that the log would have to go back 55 px for: no move, which the output reports');
    eq(move({ down: 45, up: 100, room: 20 }, { past: 40, into: 30 }), { how: '', by: 0 }, 'nor back into the fade over the message box by the end line or more');
    eq(move({ down: 35, up: 100, room: 20 }, { past: 40, into: 30 }), { how: 'back', by: 35 }, 'back into the fade by less than the end line');
    eq(move({ down: 10, up: 5, room: 50 }), { how: 'back', by: 10 }, 'back first while it may');
  }

  /* ---------- fontWarning(): the pages' font, in both its faces ---------- */
  if (has('fontWarning')) {
    const font = S.PAGE_FONT;
    const faces = S.PAGE_FACES || [];
    eq(faces.map((f) => [f.face, f.weight]), [['Regular', 80], ['Bold', 200]], 'the faces asked for are regular and bold, at fontconfig\'s weights for CSS 400 and 700');
    const at = (...a) => S.fontWarning(font, font, a);
    eq(at(`${font}\tRegular\t80`, `${font}\tBold\t200`), '', 'both faces there: nothing to say');
    eq(at(`${font}\tRegular\t[50 210]`, `${font}\tRegular\t[50 210]`), '', 'a variable font whose weights, on fontconfig\'s scale, take in both: nothing to say');
    const above = at(`${font}\tBold\t[100 210]`, `${font}\tBold\t[100 210]`);
    is(above.includes(`no ${font} Regular`) && !above.includes(`no ${font} Bold`), 'one whose weights start above regular: regular said missing, bold not', above);
    const thin = at(`${font},${font} Light\tLight,Regular\t50`, `${font},${font} Light\tLight,Regular\t50`);
    is(/Regular/.test(thin) && /Bold/.test(thin) && /Light/.test(thin) && /thin/.test(thin) && /bold/.test(thin.replace(/Bold/g, '')) && /--fonts/.test(thin),
      'the family there only as its Light face: both faces missing, the pages thin and without bold, and --fonts named', thin);
    const noBold = at(`${font}\tRegular\t80`, `${font}\tRegular\t80`);
    is(/Bold/.test(noBold) && !/thin/.test(noBold) && /--fonts/.test(noBold), 'regular there but not bold: only bold said missing', noBold);
    is(/no Roboto font|no .* font/.test(S.fontWarning(font, 'DejaVu Sans', [])), 'no such family at all: said as before', S.fontWarning(font, 'DejaVu Sans', []));
  }

  /* ---------- the stand-in's models run auto mode ---------- */
  {
    const { MODELS } = require(path.join(root, 'test', 'vscode', 'chat', 'helper', 'stand-in-profiles', 'readme-shots.js'));
    const D = require(path.join(root, 'src', 'engines', 'claude', 'program-dialogs.js'));
    const of = (model) => D.autoModeOf({ models: MODELS }, { model }).available;
    eq([of('default'), of('sonnet')], ['available', 'available'], 'Default and Sonnet run auto mode, so the mode menu lists Auto');
  }

  /* ---------- no picture names a real model: the stand-in's models, and the copied records' ---------- */
  if (has('standInModels')) {
    const { MODELS } = require(path.join(root, 'test', 'vscode', 'chat', 'helper', 'stand-in-profiles', 'readme-shots.js'));
    const own = S.STAND_IN_MODEL;
    eq([MODELS[0].value, MODELS[0].resolvedModel], ['default', own], 'Default resolves to the model the copied records are given');
    const versioned = /\b(?:opus|sonnet|haiku|fable)[\s-]*\d/i;
    eq(MODELS.filter((m) => versioned.test(`${m.displayName} ${m.description}`)).map((m) => m.value), [], 'no row\'s name or line names a model by its version');
    eq(MODELS.filter((m) => S.standInModels(m.resolvedModel, '?') !== m.resolvedModel).map((m) => m.value), [], 'no row resolves to a Claude model of a known family');
    const record = JSON.stringify({ message: { model: 'claude-opus-5-5' }, requestedModel: 'claude-opus-5-5' });
    eq(JSON.parse(S.standInModels(record, own)), { message: { model: own }, requestedModel: own }, 'a record\'s models are the stand-in\'s');
    eq(['global.anthropic.claude-sonnet-5-5[1m]', 'us.anthropic.claude-haiku-5-5', 'claude-3-5-haiku-20241022', 'claude-fable-5-2'].map((m) => S.standInModels(m, own)),
      [own, own, own, own], 'whatever form a record names a Claude model in');
    eq(['claude-stand-in-2', 'codex/openai.gpt-6.1-sol', 'the claude-code source'].map((m) => S.standInModels(m, own)),
      ['claude-stand-in-2', 'codex/openai.gpt-6.1-sol', 'the claude-code source'], 'not a stand-in\'s model, another agent\'s or a word that only begins as one');
  }

  /* ---------- OpenCode's seed data and model list name the stand-in models, not the recording's ---------- */
  {
    const OC = require(path.join(root, 'test', 'vscode', 'shots', 'demo-opencode.js'));
    const there = typeof OC.standIns === 'function';
    is(there, 'shots/demo-opencode.js gives standIns()');
    if (there) {
      const fs = require('fs');
      const os = require('os');
      const cp = require('child_process');
      /* A pack's model list and recording, with made-up models shaped as OpenCode names its own. */
      const REAL = ['sample-flash-2.4-free', 'Sample Flash 2.4 Free', 'other-pickle', 'Other Pickle'];
      const models = { current: 'opencode/other-pickle', major: 2, contextWindows: { 'opencode/sample-flash-2.4-free': 200000 },
        option: { id: 'model', options: [{ value: 'opencode/other-pickle', name: 'opencode/Other Pickle' }, { value: 'opencode/sample-flash-2.4-free', name: 'opencode/Sample Flash 2.4 Free' }] } };
      const stand = OC.standIns(models, 'opencode/sample-flash-2.4-free');
      eq(stand.model, 'opencode/stand-in-1', 'the conversations\' model is the first stand-in');
      const names = stand.models.option.options.map((o) => o.name);
      eq(names.filter((n) => /\d/.test(n)), [], 'no stand-in is named with a version', names);
      const named = (text) => REAL.filter((n) => text.includes(n));
      eq(named(JSON.stringify(stand.models)), [], 'the model list names no model of the recording');
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'readme-shots-46r-'));
      try {
        const db = path.join(dir, 'opencode.db');
        const made = cp.spawnSync('python3', ['-I', '-c', `
import json, sqlite3, sys
d = sqlite3.connect(sys.argv[1])
d.execute('create table session_v2 (id text, title text, model text, time_created int, time_updated int, cost real, tokens_input int, tokens_output int, parent_id text)')
d.execute('create table session_message (id text, session_id text, type text, seq int, time_created int, data text)')
d.execute('create table session_part (message_id text, session_id text, ordinal int, type text, time_created int, time_updated int, data text)')
model = {'providerID': 'opencode', 'id': 'sample-flash-2.4-free'}
d.execute('insert into session_v2 values (?, ?, ?, 1, 3, 0, 10, 5, null)', ('ses_a', 'Leave refunds out', json.dumps(model)))
d.execute('insert into session_message values (?, ?, ?, ?, ?, ?)', ('m1', 'ses_a', 'user', 1, 1, json.dumps({'text': 'Run the tests.'})))
d.execute('insert into session_message values (?, ?, ?, ?, ?, ?)', ('m2', 'ses_a', 'assistant', 2, 2, json.dumps({'modelID': 'sample-flash-2.4-free', 'providerID': 'opencode', 'cost': 0, 'tokens': {'input': 10, 'output': 5}})))
d.execute('insert into session_part values (?, ?, ?, ?, ?, ?, ?)', ('m2', 'ses_a', 0, 'text', 2, 2, json.dumps({'text': 'Sample Flash 2.4 Free ran them.'})))
d.commit()
`, db], { encoding: 'utf8' });
        is(made.status === 0, 'a recording\'s database to seed from', made.stderr);
        const home = path.join(dir, 'chat');
        OC.seed({ db, chatHome: home, folder: '/ws/demo', fix: (t) => t, shift: (t) => Number(t) || 0, models: stand.models, rewrite: stand.rewrite, version: '2.4.1', program: '/bin/opencode' });
        const backend = fs.readFileSync(path.join(home, 'fake-backend.json'), 'utf8');
        const list = fs.readFileSync(path.join(home, 'demo-opencode.json'), 'utf8');
        eq([named(backend), named(list)], [[], []], 'the seed data and the model list it writes name no model of the recording');
        eq(JSON.parse(backend).sessions.ses_a.model, 'opencode/stand-in-1', 'the session runs on the stand-in');
        is(/"name":\s*"Standard"/.test(list), 'the model list names the stand-in plainly', list);
        /* The files OpenCode Agent Plus kept, as shots/shared.js copies them. */
        const kept = path.join(dir, 'kept');
        fs.mkdirSync(kept, { recursive: true });
        fs.writeFileSync(path.join(kept, 'opencode-models.json'), JSON.stringify(models));
        const demoHome = path.join(dir, 'home');
        require(path.join(root, 'test', 'vscode', 'shots', 'shared.js')).prepare({ root: dir, home: demoHome, opencodeKept: kept, fix: (t) => t, opencodeShift: (t) => t, opencodeModels: stand.rewrite });
        eq(named(fs.readFileSync(path.join(demoHome, '.opencode-agent-plus', 'opencode-models.json'), 'utf8')), [], 'nor the model list it leaves where OpenCode Agent Plus kept it');
      } finally {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    }
  }

  /* ---------- Codex Settings' Hooks: the work plan plugin's hooks as Agent Tower installs them ---------- */
  {
    const C = require(path.join(root, 'test', 'vscode', 'shots', 'codex.js'));
    const there = typeof C.hooksOf === 'function';
    is(there, 'shots/codex.js gives hooksOf()');
    if (there) {
      const home = '/tmp/agent-tower-demo-shots/home';
      const hooks = C.hooksOf({ home, folder: '/tmp/agent-tower-demo-shots/ws/demo' });
      const launcher = require(path.join(root, 'src', 'engines', 'codex', 'plugin.js')).launcherFor({ agentTowerHome: `${home}/.agent-tower` });
      is(hooks.length > 0 && hooks.every((h) => h.command.startsWith(`${launcher} "\${PLUGIN_ROOT}/hooks/`) && /\.js"( "[^"]*")*$/.test(h.command)),
        'each hook starts its script\'s Node form through the launcher in the demo HOME', hooks.map((h) => h.command));
      eq(hooks.filter((h) => /python/.test(h.command)).length, 0, 'none starts python3, as the plugin ships it before staging');
    }
  }

  /* ---------- demoProcess(): the processes a run stops ---------- */
  const demoRoot = '/tmp/agent-tower-demo-shots';
  const home = `${demoRoot}/home`;
  const environ = (...vars) => `${vars.join('\0')}\0`;
  if (has('demoProcess')) {
    const mark = S.RUN_MARK;
    is(typeof mark === 'string' && /^[A-Z][A-Z0-9_]+$/.test(mark), 'the run marks its processes with a variable of its own', mark);
    const of = (text) => S.demoProcess(text, { home, root: demoRoot });
    /* Agent Tower's background process as a run left it, its parent process 1 and its session its own: it was started
       with the window's environment, which has the demo HOME. */
    const host = environ(`PATH=${demoRoot}/bin:/usr/bin`, `HOME=${home}`, `USERPROFILE=${home}`, `XDG_RUNTIME_DIR=${demoRoot}/run`, 'TZ=Etc/GMT-5');
    is(of(host), 'the background process the demo window started, by its HOME');
    is(of(environ('PATH=/usr/bin', `HOME=${home}/`)), 'a HOME written with a slash at its end');
    is(of(environ('PATH=/usr/bin', `${mark}=${demoRoot}`, 'HOME=/tmp/elsewhere')), 'a process of the run given another HOME, by the run\'s mark');
    is(!of(environ('PATH=/usr/bin', 'HOME=/home/someone', `XDG_RUNTIME_DIR=${demoRoot}/run`)), 'not one of another HOME, such as the user\'s own background process, whatever else names the demo folder');
    is(!of(environ(`HOME=${demoRoot}/home-2`)), 'not one whose HOME only begins as the demo HOME does');
    is(!of(environ(`${mark}=/tmp/other-demo`, 'HOME=/home/someone')), 'not one marked by a run of another demo folder');
    is(!of(environ('HOME=/home/someone', `NOTE=HOME=${home}`)), 'not one with the demo HOME only inside another variable');
    is(!of(environ('HOME=/home/someone', `HOME=${home}`)), 'the first HOME counts, as getenv() reads it');
    is(!of('') && !of(null), 'nothing to read (a process gone, or a zombie): not one');
  }

  /* ---------- stopDemo(): asked, then killed, and the ones that turn up meanwhile ---------- */
  if (has('stopDemo')) {
    /* Processes by pid as a list, each ending on the signals in its `ends`, and `later` ones that turn up once the first
       of `after` has gone. */
    const world = (procs, later = [], after = []) => {
      const alive = new Map(procs.map((p) => [p.pid, p]));
      const sent = [];
      let spawned = false;
      return {
        sent,
        list: () => [...alive.values()].map(({ pid, command }) => ({ pid, command })),
        kill: (pid, sig) => {
          sent.push([pid, sig]);
          const p = alive.get(pid);
          if (!p) throw Object.assign(new Error('no such process'), { code: 'ESRCH' });
          if (p.ends.includes(sig)) alive.delete(pid);
          if (!spawned && after.some((a) => !alive.has(a))) { spawned = true; for (const l of later) alive.set(l.pid, l); }
        },
      };
    };
    const opts = (w) => ({ list: w.list, kill: w.kill, wait: 30, settle: 20, every: 5 });
    const meek = (pid, command = `node main-${pid}.js`) => ({ pid, command, ends: ['SIGTERM', 'SIGKILL'] });
    const stubborn = (pid) => ({ pid, command: `node runner-${pid}.js`, ends: ['SIGKILL'] });
    const deaf = (pid) => ({ pid, command: `node stuck-${pid}.js`, ends: [] });

    let w = world([meek(11), meek(12)]);
    eq(await S.stopDemo({ home, root: demoRoot }, opts(w)), { stopped: 2, killed: 0, left: [] }, 'two that end when asked: stopped, none killed');
    eq(w.sent, [[11, 'SIGTERM'], [12, 'SIGTERM']], 'each asked once, by its pid');

    w = world([meek(11), stubborn(12)]);
    eq(await S.stopDemo({ home, root: demoRoot }, opts(w)), { stopped: 2, killed: 1, left: [] }, 'one that does not end when asked is killed');

    w = world([meek(11)], [meek(21, 'node main.js (started again)')], [11]);
    const again = await S.stopDemo({ home, root: demoRoot }, opts(w));
    eq(again, { stopped: 2, killed: 0, left: [] }, 'one started as another ended, under a new pid, is stopped in the next round');
    is(w.sent.some(([pid, sig]) => pid === 21 && sig === 'SIGTERM'), 'the new pid is asked to end as well', w.sent);

    w = world([meek(11), deaf(13)]);
    const left = await S.stopDemo({ home, root: demoRoot }, opts(w));
    eq(left.left, [{ pid: 13, command: 'node stuck-13.js' }], 'one that will not end, even killed, is given back with its command line');
    is(w.sent.every(([pid]) => pid === 11 || pid === 13), 'no pid the list did not name is sent a signal', w.sent);

    w = world([]);
    eq(await S.stopDemo({ home, root: demoRoot }, opts(w)), { stopped: 0, killed: 0, left: [] }, 'none to stop: nothing sent');
    eq(w.sent, [], 'not a signal sent');
  }

  /* ---------- leftReport(): what will not stop, by pid and command line ---------- */
  if (has('leftReport')) {
    const text = S.leftReport('still running with the demo HOME', [{ pid: 13, command: '/tmp/agent-tower-demo-shots/bin/node main.js --home x' }, { pid: 14, command: '' }]);
    is(/still running with the demo HOME/.test(text) && /\b13\b.*main\.js --home x/.test(text) && /\b14\b/.test(text), 'each process named by its pid and command line', text);
    eq(text.split('\n').length, 3, 'a line for what is said and one for each process');
  }

  /* ---------- the lock on the demo folder ---------- */
  if (has('statStart') && has('lockHolder')) {
    eq(S.statStart('4242 (node) S 1 4242 4242 0 -1 4194560 100 0 0 0 1 2 0 0 20 0 11 0 8295 1234 56 18446744073709551615'), '8295', 'the start of a process, field 22 of its stat');
    eq(S.statStart('4242 (a) (b) c) S 1 4242 4242 0 -1 4194560 100 0 0 0 1 2 0 0 20 0 11 0 8295 1234'), '8295', 'a program name with brackets and spaces in it');
    eq(S.statStart(''), '', 'no stat: no start');
    const alive = (pid, start) => pid === 7 && (!start || start === '100');
    eq(S.lockHolder(JSON.stringify({ pid: 7, start: '100' }), alive), { pid: 7, start: '100' }, 'a run that is still going holds the lock');
    eq(S.lockHolder(JSON.stringify({ pid: 7, start: '99' }), alive), null, 'not a process that took the pid of a run that ended');
    eq(S.lockHolder(JSON.stringify({ pid: 8, start: '100' }), alive), null, 'not a run that ended');
    eq(S.lockHolder('{"pid":', alive), null, 'nor a lock half written');
    eq(S.lockHolder('', alive), null, 'nor an empty one');
  }

  /* ---------- runPlan(): an alone module's prepare() and shots stay out of the other pictures' runs ---------- */
  if (has('runPlan')) {
    const prep = () => {};
    const modules = [{ name: 'shared', mod: { prepare: prep } }, { name: 'claude', mod: { prepare: prep } }, { name: 'depgraph', mod: { prepare: prep, alone: true } }];
    const shots = [['overview', 'shared'], ['panel', 'shared'], ['claude-chat-page', 'claude'], ['conversations-dependencies', 'depgraph'], ['depgraph-card', 'depgraph']]
      .map(([name, module]) => ({ name, module }));
    const plan = (only) => {
      const p = S.runPlan(modules, shots, only);
      return { todo: p.todo.map((s) => s.name), left: p.left.map((s) => s.name), refused: !!p.refused, prepared: p.prepared.map((m) => m.name) };
    };
    eq(plan([]), { todo: ['overview', 'panel', 'claude-chat-page'], left: ['conversations-dependencies', 'depgraph-card'], refused: false, prepared: ['shared', 'claude'] },
      'no names: every shot but the alone module\'s, which it names, and its prepare() not run');
    eq(plan(['overview', 'claude-*']), { todo: ['overview', 'claude-chat-page'], left: [], refused: false, prepared: ['shared', 'claude'] },
      'names of the other modules\' shots: the alone module\'s prepare() not run');
    eq(plan(['conversations-dependencies', 'depgraph-*']), { todo: ['conversations-dependencies', 'depgraph-card'], left: [], refused: false, prepared: ['shared', 'claude', 'depgraph'] },
      'the alone module\'s shots by themselves: its prepare() runs, after the others\', which its pictures use');
    const mixed = S.runPlan(modules, shots, ['overview', 'depgraph-card']);
    is(!!mixed.refused && /depgraph/.test(mixed.refused) && /depgraph-card/.test(mixed.refused), 'names that take the alone module\'s shots with another module\'s: refused, naming them', mixed.refused);
    const real = S.loadShots();
    const realPlan = S.runPlan(real.modules, real.shots, []);
    is(realPlan.left.some((s) => s.name === 'conversations-dependencies') && !realPlan.todo.some((s) => s.module === 'depgraph'),
      'depgraph.js is alone: a run without names leaves its shots out', realPlan.left.map((s) => s.name));
    is(realPlan.todo.some((s) => s.name === 'overview') && !realPlan.prepared.some((m) => m.name === 'depgraph'),
      'and takes the README\'s first picture without depgraph.js\'s supervisor', realPlan.prepared.map((m) => m.name));
  }
};
