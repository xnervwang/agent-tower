// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How the switchover gathers into the engines' machine-wide folders (src/switchover/gather.js mergeMachine,
 * gatherChoices): what Agent Plus kept for the Claude and Codex engines in the VS Code profiles' storage folders, the
 * model and effort Claude Code Plus kept for each conversation, and the conversation host's engine folders of Agent
 * Plus go straight into <home>/.agent-tower/engines/<engine>, which the engines read and write as they run. The engine
 * has already started here and brought in its own storage folders, as when Agent Tower's window starts before the
 * gather runs; nothing the folder holds is replaced, and Agent Tower's storage folders get no engine files.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root }) => {
  const G = require(path.join(root, 'src', 'switchover', 'gather.js'));
  const R = require(path.join(root, 'src', 'switchover', 'run.js'));
  const { createChoices } = require(path.join(root, 'src', 'engines', 'claude', 'choices.js'));
  const write = (f, d) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, typeof d === 'string' ? d : JSON.stringify(d)); };
  const json = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (_) { return undefined; } };
  const A = '11111111-1111-4111-8111-111111111111', B = '22222222-2222-4222-8222-222222222222', C = '33333333-3333-4333-8333-333333333333';
  const D = '44444444-4444-4444-8444-444444444444', E = '55555555-5555-4555-8555-555555555555';

  const home = fs.realpathSync(tmp('engine-folders'));
  const user = path.join(home, '.config', 'Code', 'User');
  const ap = path.join(user, 'globalStorage', 'xnervwang.agent-plus');
  const ap1 = path.join(user, 'profiles', 'p1', 'globalStorage', 'xnervwang.agent-plus');
  const towerStorage = path.join(user, 'globalStorage', 'xnervwang.agent-tower');
  const claude = path.join(home, '.agent-tower', 'engines', 'claude');
  const codex = path.join(home, '.agent-tower', 'engines', 'codex');

  /* The Claude engine started in a window first: its machine-wide folder already has its own files, and it has merged
     the profiles' storage folders. */
  write(path.join(claude, 'claude-choices.json'), { [A]: { model: 'opus', at: 100 } });
  write(path.join(claude, 'claude-sent.json'), { [A]: 5 });
  write(path.join(claude, 'claude-processes.json'), [{ pid: 1, start: 'a' }]);
  write(path.join(claude, 'note.json'), { mine: true });
  write(path.join(claude, '.merged-from.json'), { format: 1, merged: [path.join(towerStorage, 'claude')] });
  write(path.join(codex, 'codex-mode.json'), { mode: 'auto' });

  /* Agent Plus's storage folders in the default profile and in profile p1. */
  write(path.join(ap, 'claude', 'claude-choices.json'), { [A]: { model: 'haiku', at: 999 }, [B]: { model: 'sonnet', at: 50 } });
  write(path.join(ap, 'claude', 'claude-sent.json'), { [A]: 1, [B]: 2 });
  write(path.join(ap, 'claude', 'claude-processes.json'), [{ pid: 2, start: 'b' }]);
  write(path.join(ap, 'claude', 'reply-figures', `${B}.json`), { turns: [] });
  write(path.join(ap, 'claude', '.merged-from.json'), { format: 1, merged: ['elsewhere'] });
  write(path.join(ap, 'codex', 'codex-mode.json'), { mode: 'read-only' });
  write(path.join(ap, 'codex', 'unsent.json'), { t1: { at: 7 } });
  write(path.join(ap, 'session-pins.json'), { pins: [] });
  write(path.join(ap1, 'claude', 'claude-choices.json'), { [B]: { model: 'sonnet-new', at: 60 }, [C]: { effort: 'high', at: 10 } });
  /* Claude Code Plus's picks beside them. */
  write(path.join(user, 'globalStorage', 'xnervwang.claude-code-plus', 'models', `${D}.json`), { v: 1, model: 'opus', at: 20 });
  write(path.join(user, 'globalStorage', 'xnervwang.claude-code-plus', 'effort-levels', `${A}.json`), { v: 1, effort: 'max', at: 30 });
  /* The engine folders of Agent Plus's conversation host: entries for a conversation Agent Tower also has an entry for
     and for one it has not, and an older copy of a file Agent Tower already has. */
  write(path.join(home, '.agent-plus', 'engines', 'claude', 'claude-choices.json'), { [A]: { model: 'x', at: 5000 }, [E]: { model: 'e', at: 1 } });
  write(path.join(home, '.agent-plus', 'engines', 'claude', 'note.json'), { mine: false });
  fs.utimesSync(path.join(claude, 'note.json'), new Date(1000), new Date(1000));

  const r = await R.gatherHere({ userDir: user, extensionsDir: '', installed: [], local: true }, { home, env: {} });
  eq([r.outcome, r.problems], ['gathered', 0], 'the gather finishes with no problems');
  const ch = json(path.join(claude, 'claude-choices.json')) || {};
  eq([ch[A], ch[B] && ch[B].model, ch[C] && ch[C].effort, ch[D] && ch[D].model, ch[E] && ch[E].model],
    [{ model: 'opus', at: 100, effort: 'max' }, 'sonnet-new', 'high', 'opus', 'e'],
    'each conversation\'s model and effort land in the Claude engine\'s machine-wide folder: Agent Tower\'s own entry stays as it was except for the effort Claude Code Plus kept, and for the other conversations the newest entry wins');
  eq([json(path.join(claude, 'claude-sent.json')), json(path.join(claude, 'claude-processes.json')), fs.existsSync(path.join(claude, 'reply-figures', `${B}.json`)),
    json(path.join(claude, 'note.json')), json(path.join(claude, '.merged-from.json')).merged],
  [{ [A]: 5, [B]: 2 }, [{ pid: 1, start: 'a' }, { pid: 2, start: 'b' }], true, { mine: true }, [path.join(towerStorage, 'claude')]],
  'the engine\'s other files gain only missing entries, and missing files are copied in; a file the engine already has stays even when a copy elsewhere is newer');
  eq([json(path.join(codex, 'codex-mode.json')), json(path.join(codex, 'unsent.json'))], [{ mode: 'auto' }, { t1: { at: 7 } }],
    'the Codex engine\'s folder keeps its own mode and gains the missing conversations');
  eq([fs.existsSync(path.join(towerStorage, 'claude')), fs.existsSync(path.join(towerStorage, 'codex')), !!json(path.join(towerStorage, 'session-pins.json'))], [false, false, true],
    'Agent Tower\'s storage folder gets the rest of Agent Plus\'s, and no engine files');
  const read = createChoices({ dir: claude, plus: '' });
  eq([read.get(A).model, read.get(A).effort, read.get(D).model], ['opus', 'max', 'opus'], 'the Claude engine reads them from its folder');

  /* A second gather changes nothing; finish runs one after the uninstalls, when Claude Code Plus's storage is gone. */
  fs.rmSync(path.join(user, 'globalStorage', 'xnervwang.claude-code-plus'), { recursive: true, force: true });
  const before = fs.readFileSync(path.join(claude, 'claude-choices.json'), 'utf8');
  const c = G.discover({ vscodeUser: [user] }, { home, env: {} });
  const run = G.makeRun(c, 'gather', true);
  G.gatherEngines(run);
  G.gatherStorage(run);
  eq([fs.readFileSync(path.join(claude, 'claude-choices.json'), 'utf8') === before, run.counts.choices || 0, run.problems], [true, 0, []],
    'and gathering again leaves the file as it is');

  /* A file in the machine folder that does not hold what it should is left alone and reported. */
  const bad = fs.realpathSync(tmp('engine-folders-bad'));
  write(path.join(bad, '.agent-tower', 'engines', 'claude', 'claude-sent.json'), '[1, 2]');
  write(path.join(bad, '.agent-plus', 'engines', 'claude', 'claude-sent.json'), { [A]: 1 });
  const cb = G.discover({}, { home: bad, env: {} });
  const rb = G.makeRun(cb, 'gather', true);
  G.gatherEngines(rb);
  eq([fs.readFileSync(path.join(bad, '.agent-tower', 'engines', 'claude', 'claude-sent.json'), 'utf8'), rb.problems.length], ['[1, 2]', 1],
    'a file whose content is not a JSON object is not overwritten');
};
