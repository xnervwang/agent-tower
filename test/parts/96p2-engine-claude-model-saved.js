// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Where a model picked in a Claude Code conversation goes (src/engines/claude/index.js setModel, choices.js
 * userSetting): saved as Claude Code's own panel saves one picked in its model menu, in the user settings' `model` of
 * the Claude Code folder of the conversation's channel and of no other, Default taking the key out, so that a
 * conversation started after it, whose program gets no --model, runs on it; a pick the program refuses is taken back
 * from them, as is one it undoes afterwards (its model-pick-undone notice), and with a settings file that is not a JSON
 * object the pick fails before the program is asked. By default
 * it is kept for the conversation too, in the engine's folder for the machine (ctx.dataDir) and not the window's
 * storage folder. A change for the conversation alone (`forNew` false, a supervisor's) leaves the settings as they are.
 * The settings file is saved the way that panel saves it: a symlink stays a symlink and its target is written, the file
 * keeps its permission bits, a byte order mark is read past, and a file that is not a JSON object is left alone. And the
 * model the conversation's list checks (modelSelection): the one picked, else the one the settings name, else Default:
 * with neither, the list checks Default while the program picks the model it runs. Against the stand-in program of
 * 96b-engine-claude.js, which here runs on the model of the user settings as Claude Code does, in folders of the
 * check's own.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, note, tmp, wait, root }) => {
  const C = require(path.join(root, 'src', 'engines', 'claude', 'choices.js'));
  const { createEngine } = require(path.join(root, 'src', 'engines', 'claude', 'index.js'));
  const { fakeProgram } = require('./96b-engine-claude.js');
  const withTimeout = (p, ms, what) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`${what} timed out`)), ms))]);
  const read = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
  const modeOf = (f) => (fs.statSync(f).mode & 0o777).toString(8);
  const links = process.platform !== 'win32';

  /* ---------- the file userSetting() writes ---------- */
  {
    const config = tmp('saved-plain');
    const file = path.join(config, 'settings.json');
    fs.writeFileSync(file, JSON.stringify({ theme: 'dark', model: 'claude-fake-1' }, null, 4));
    if (links) fs.chmodSync(file, 0o600);
    const wrote = C.userSetting(config, 'model', 'claude-fake-2');
    eq([wrote, read(file), fs.readFileSync(file, 'utf8').endsWith('}\n')], [true, { theme: 'dark', model: 'claude-fake-2' }, true],
      'a key is set in the user settings, the file\'s other keys kept, written as JSON two spaces in with a line end');
    if (links) eq(modeOf(file), '600', 'a settings file only its owner reads stays so once a key is written');
    eq([C.userSetting(config, 'model', 'claude-fake-2'), C.userSetting(config, 'model', undefined), read(file), C.userSetting(config, 'model', undefined)],
      [false, true, { theme: 'dark' }, false], 'the same value writes nothing; undefined takes the key out, and once it is out writes nothing');
  }
  {
    const config = tmp('saved-bom');
    const file = path.join(config, 'settings.json');
    fs.writeFileSync(file, '\ufeff' + JSON.stringify({ theme: 'light' }));
    eq([C.userSetting(config, 'model', 'claude-fake-2'), fs.readFileSync(file, 'utf8').charCodeAt(0) === 0xfeff, read(file)], [true, false, { theme: 'light', model: 'claude-fake-2' }],
      'a byte order mark before the JSON is read past, and the file is written without it');
  }
  {
    const config = tmp('saved-unread');
    const file = path.join(config, 'settings.json');
    for (const text of ['{ "theme": "dark", ', '[1, 2]', 'null']) {
      fs.writeFileSync(file, text);
      eq([C.userSetting(config, 'model', 'claude-fake-2'), fs.readFileSync(file, 'utf8')], [false, text], `a settings file that is not a JSON object (${text}) is left as it is`);
    }
    const none = tmp('saved-none');
    eq([C.userSetting(none, 'model', undefined), fs.existsSync(path.join(none, 'settings.json')), C.userSetting(none, 'model', 'claude-fake-2'), read(path.join(none, 'settings.json'))],
      [false, false, true, { model: 'claude-fake-2' }], 'with no settings file, taking a key out writes none, and setting one makes it');
  }
  if (!links) note('settings files that are links: not on Windows, where making a link needs more than a user has');
  else {
    const dots = tmp('saved-dotfiles');
    const target = path.join(dots, 'claude-settings.json');
    fs.writeFileSync(target, JSON.stringify({ theme: 'dark', model: 'claude-fake-1' }, null, 2));
    fs.chmodSync(target, 0o640);
    const config = tmp('saved-linked');
    const file = path.join(config, 'settings.json');
    fs.symlinkSync(target, file);
    C.userSetting(config, 'model', 'claude-fake-2');
    eq([fs.lstatSync(file).isSymbolicLink(), fs.readlinkSync(file), read(target), modeOf(target)], [true, target, { theme: 'dark', model: 'claude-fake-2' }, '640'],
      'a settings file that is a link stays that link: its target is written and keeps its permission bits');
    C.userSetting(config, 'model', undefined);
    eq([fs.lstatSync(file).isSymbolicLink(), read(target)], [true, { theme: 'dark' }], 'taking the key out writes the target too');

    /* A link to a link, named from the folder it is in, and a link whose target is not there yet. */
    const chain = tmp('saved-chain');
    fs.writeFileSync(path.join(chain, 'real.json'), '{}');
    fs.symlinkSync('real.json', path.join(chain, 'middle.json'));
    const cfg2 = path.join(chain, 'config');
    fs.mkdirSync(cfg2);
    fs.symlinkSync(path.join('..', 'middle.json'), path.join(cfg2, 'settings.json'));
    C.userSetting(cfg2, 'model', 'claude-fake-2');
    eq([fs.lstatSync(path.join(cfg2, 'settings.json')).isSymbolicLink(), fs.lstatSync(path.join(chain, 'middle.json')).isSymbolicLink(), read(path.join(chain, 'real.json'))],
      [true, true, { model: 'claude-fake-2' }], 'a link to a link is followed to the file at its end, each link kept, relative ones from their own folder');
    const cfg3 = tmp('saved-dangling');
    const later = path.join(tmp('saved-dangling-target'), 'settings.json');
    fs.symlinkSync(later, path.join(cfg3, 'settings.json'));
    C.userSetting(cfg3, 'model', 'claude-fake-2');
    eq([fs.lstatSync(path.join(cfg3, 'settings.json')).isSymbolicLink(), read(later)], [true, { model: 'claude-fake-2' }], 'a link whose target is not there yet gets its target written');
  }

  /* ---------- a pick from a conversation's model list ---------- */
  const fakeDir = tmp('saved-fake');
  const fake = path.join(fakeDir, 'fake-claude.js');
  /* The stand-in's get_settings names the model of the user settings as the program's `effective` does. */
  const SAID = 'ok({ effective: {}, sources: [], applied:';
  /* It starts on the settings' model where no --model names one; a message "undo" has it say that it undid the last
     model picked, as Claude Code's model-pick-undone notification does. */
  const STARTS = 'process.env.FAKE_SETTINGS_MODEL ||';
  const TURN = "    if (text === 'step') {";
  const source = fakeProgram.toString();
  eq([source.includes(SAID), source.includes(STARTS), source.includes(TURN)], [true, true, true], 'the stand-in answers get_settings, picks the model it starts on and takes a message where the check gives it the settings\' model and the notice');
  const settingsModelOf = '(() => { try { const d = JSON.parse(fs.readFileSync(require(\'path\').join(process.env.CLAUDE_CONFIG_DIR, \'settings.json\'), \'utf8\')); return typeof d.model === \'string\' ? d.model : \'\'; } catch (_) { return \'\'; } })()';
  fs.writeFileSync(fake, `'use strict';\n(${source.replace(SAID, `ok({ effective: ((m) => (m ? { model: m } : {}))(${settingsModelOf}), sources: [], applied:`).replace(STARTS, `${STARTS} ${settingsModelOf} ||`).replace(TURN, `    if (text === 'undo') out({ type: 'system', subtype: 'notification', key: 'model-pick-undone', text: 'The model switch was undone.', uuid: id('note'), ...base() });\n${TURN}`)})();\n`);
  const config = tmp('saved-config');
  fs.mkdirSync(path.join(config, 'sessions'), { recursive: true });
  const target = links ? path.join(tmp('saved-config-dotfiles'), 'claude-settings.json') : path.join(config, 'settings.json');
  fs.writeFileSync(target, JSON.stringify({ theme: 'dark', model: 'claude-fake-1' }, null, 2) + '\n');
  if (links) { fs.chmodSync(target, 0o600); fs.symlinkSync(target, path.join(config, 'settings.json')); }
  const settingsFile = path.join(config, 'settings.json');
  const cwd = tmp('saved-cwd');
  /* The window's storage folder and the engine's folder for the machine apart, as a window passes them to the engine
     (chat/index.js). */
  const storageDir = tmp('saved-storage');
  const dataDir = path.join(tmp('saved-data'), 'engines', 'claude');
  const runs = path.join(tmp('saved-runs'), 'starts.jsonl');
  const starts = () => (fs.existsSync(runs) ? fs.readFileSync(runs, 'utf8').trim().split('\n').map((x) => JSON.parse(x)).filter((r) => r.args) : []);
  const chan = { name: 'Fake', program: process.execPath, args: [fake], env: { FAKE_CHANNEL: 'Fake', FAKE_CLAUDE_LOG: runs } };
  const env = { ...process.env, CLAUDE_CONFIG_DIR: config };
  for (const k of ['CLAUDECODE', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_ENTRYPOINT']) delete env[k];
  const engine = createEngine({ env, storageDir, dataDir, channels: () => [chan], log: () => {} });
  const keptIn = (dir, id) => { try { return (read(path.join(dir, 'claude-choices.json'))[id] || {}).model; } catch (_) { return undefined; } };
  const kept = (id) => keptIn(dataDir, id);
  const saved = () => { const d = read(settingsFile); return 'model' in d ? d.model : '(none)'; };
  const linkKept = () => !links || (fs.lstatSync(settingsFile).isSymbolicLink() && modeOf(target) === '600');
  try {
    const c = await engine.createSession(cwd, {});
    eq([c.remoteFields.includes('modelSelection'), c.modelSelection()], [true, 'claude/claude-fake-1'],
      'before its program starts, the model a conversation\'s list checks is the one the user settings name, a field the conversation host passes on');
    await withTimeout(c.send('hi'), 20000, 'the first message');
    await withTimeout(c.setModel('claude/claude-fake-2'), 20000, 'the pick');
    eq([c.getModel(), c.modelSelection(), kept(c.id), keptIn(storageDir, c.id), saved(), read(settingsFile).theme, linkKept()],
      ['claude/claude-fake-2', 'claude/claude-fake-2', 'claude-fake-2', undefined, 'claude-fake-2', 'dark', true],
      'a pick is saved as the user settings\' `model`, by the value the program lists it with, as Claude Code\'s panel saves one picked in its model menu, the other keys, the link and its bits kept; by default it is kept for its conversation too, in the engine\'s folder for the machine and not the window\'s storage folder, and its list then checks it');
    const n = starts().length;
    const after = await engine.createSession(cwd, {});
    eq(after.modelSelection(), 'claude/claude-fake-2', 'the list of a conversation started after the pick checks it before its program starts');
    await withTimeout(after.send('hi'), 20000, 'the first message after the pick');
    const started = (starts()[n] || { args: [] }).args;
    eq([started.includes('--session-id'), started.includes('--model'), after.getModel(), after.modelSelection()], [true, false, 'claude/claude-fake-2', 'claude/claude-fake-2'],
      'and its program, started with no --model, runs on it from the user settings, as a session Claude Code\'s panel starts after a pick does');
    after.dispose();
    await withTimeout(c.setModel('claude/default', { forNew: false }), 20000, 'a change for the conversation alone');
    eq([c.getModel(), kept(c.id), saved()], ['claude/default', '', 'claude-fake-2'], 'a change for the conversation alone, as a supervisor\'s is, is kept for it and leaves the user settings as they are');
    const words = fs.readFileSync(target, 'utf8');
    fs.writeFileSync(target, '{ "theme": "dark", ');
    const unread = await withTimeout(c.setModel('claude/claude-fake-2'), 20000, 'a pick with settings that are not JSON').then(() => '', (e) => e.message);
    eq([unread.includes(`${settingsFile} is not a JSON object`), c.getModel(), fs.readFileSync(target, 'utf8')], [true, 'claude/default', '{ "theme": "dark", '],
      'with a settings file that is not a JSON object, a pick fails before the program is asked, as in Claude Code\'s panel, and the file is left as it is');
    fs.writeFileSync(target, words);
    let refused = '';
    try { await withTimeout(c.setModel('claude/restricted'), 20000, 'a refused pick'); } catch (e) { refused = e.message; }
    eq([/restricted/.test(refused), saved(), c.getModel()], [true, 'claude-fake-2', 'claude/default'], 'a model the program refuses is taken back from the user settings, as Claude Code\'s panel takes back a pick its program refuses');
    await engine.setRemember({ model: false });
    await withTimeout(c.setModel('claude/default'), 20000, 'Default');
    eq([saved(), linkKept(), kept(c.id)], ['(none)', true, ''], 'with picks not kept per conversation, Default takes `model` out of the user settings, the link and its bits kept');
    await withTimeout(c.setModel('claude/claude-fake-2'), 20000, 'another pick');
    eq([c.getModel(), saved(), read(settingsFile).theme, linkKept(), kept(c.id)], ['claude/claude-fake-2', 'claude-fake-2', 'dark', true, ''],
      'and a model picked is saved as the user settings\' `model` while nothing is kept for the conversation');
    await withTimeout(c.setModel('claude/default'), 20000, 'Default again');
    const next = await engine.createSession(cwd, {});
    await withTimeout(next.send('hi'), 20000, 'the next conversation\'s first message');
    eq([saved(), next.getModel(), next.modelSelection()], ['(none)', 'claude/claude-fake-1', 'claude/default'],
      'a conversation started after Default was picked runs on what the program picks with no model in its settings, and its list checks Default');
    await engine.setRemember({ model: true });
    c.dispose();
    next.dispose();
    await wait(0);
  } finally {
    await engine.dispose();
  }

  /* ---------- a pick the program undoes afterwards ---------- */
  {
    const cfg = tmp('saved-undo-config');
    fs.mkdirSync(path.join(cfg, 'sessions'), { recursive: true });
    const file = path.join(cfg, 'settings.json');
    fs.writeFileSync(file, JSON.stringify({ theme: 'dark', model: 'claude-fake-1' }) + '\n');
    const e3 = createEngine({ env: { ...env, CLAUDE_CONFIG_DIR: cfg }, storageDir: tmp('saved-undo-storage'), dataDir: tmp('saved-undo-data'), channels: () => [chan], log: () => {} });
    try {
      const c = await e3.createSession(cwd, {});
      await withTimeout(c.send('hi'), 20000, 'the first message');
      await withTimeout(c.setModel('claude/claude-fake-2'), 20000, 'the pick');
      await withTimeout(c.setModel('claude/claude-fake-2'), 20000, 'the same pick again');
      const picked = read(file).model;
      await withTimeout(c.send('undo'), 20000, 'the turn that undoes it');
      let back = read(file);
      for (let i = 0; i < 50 && back.model !== 'claude-fake-1'; i++) { await wait(100); back = read(file); }
      eq([picked, back], ['claude-fake-2', { theme: 'dark', model: 'claude-fake-1' }],
        'a pick its program undoes afterwards is taken back from the user settings, to the model they named before it, also when it was picked twice');
      c.dispose();
    } finally { await e3.dispose(); }
  }

  /* ---------- the Claude Code folder written: the one of the conversation's channel ---------- */
  {
    const other = tmp('saved-other-config');
    fs.mkdirSync(path.join(other, 'sessions'), { recursive: true });
    const base = tmp('saved-base-config');
    fs.mkdirSync(path.join(base, 'sessions'), { recursive: true });
    fs.writeFileSync(path.join(base, 'settings.json'), JSON.stringify({ model: 'claude-fake-1' }) + '\n');
    const two = [{ name: 'Base', program: process.execPath, args: [fake], env: { FAKE_CHANNEL: 'Base' } },
      { name: 'Other', program: process.execPath, args: [fake], env: { FAKE_CHANNEL: 'Other', CLAUDE_CONFIG_DIR: other } }];
    const e2 = createEngine({ env: { ...env, CLAUDE_CONFIG_DIR: base }, storageDir: tmp('saved-two-storage'), dataDir: tmp('saved-two-data'), channels: () => two, log: () => {} });
    try {
      const c = await e2.createSession(cwd, { channel: 'Other' });
      await withTimeout(c.send('hi'), 20000, 'the first message on the other channel');
      await withTimeout(c.setModel('claude/claude-fake-2'), 20000, 'a pick on the other channel');
      eq([c.channel(), read(path.join(other, 'settings.json')).model, read(path.join(base, 'settings.json')).model], ['Other', 'claude-fake-2', 'claude-fake-1'],
        'a pick is saved in the Claude Code folder of the conversation\'s channel, which its program reads, and not in the other channels\' folders');
      c.dispose();
    } finally { await e2.dispose(); }
  }
};
