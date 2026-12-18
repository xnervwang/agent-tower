// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Where a model picked in a Claude Code conversation goes (src/engines/claude/index.js setModel, choices.js
 * userSetting): kept for the conversation by default, in the engine's folder for the machine (ctx.dataDir) and not the
 * window's storage folder, its settings left as they are; with picks not kept per conversation, saved as Claude Code's
 * own panel saves one, in the user settings' `model`, Default taking the key out and a pick the program refuses saving
 * nothing. The settings file is saved the way that panel saves it: a symlink stays a symlink and
 * its target is written, the file keeps its permission bits, a byte order mark is read past, and a file that is not a
 * JSON object is left alone. And the model the conversation's list checks (modelSelection): the one picked, else the one
 * the settings name, else Default: with neither, the list checks Default while the program picks the model it runs.
 * Against the stand-in program of 96b-engine-claude.js, in folders of the check's own.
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
  const source = fakeProgram.toString();
  eq(source.includes(SAID), true, 'the stand-in answers get_settings where the check gives it the settings\' model');
  fs.writeFileSync(fake, `'use strict';\n(${source.replace(SAID, 'ok({ effective: (() => { try { const d = JSON.parse(fs.readFileSync(require(\'path\').join(process.env.CLAUDE_CONFIG_DIR, \'settings.json\'), \'utf8\')); return typeof d.model === \'string\' ? { model: d.model } : {}; } catch (_) { return {}; } })(), sources: [], applied:')})();\n`);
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
  const chan = { name: 'Fake', program: process.execPath, args: [fake], env: { FAKE_CHANNEL: 'Fake' } };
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
    eq([c.getModel(), c.modelSelection(), kept(c.id), keptIn(storageDir, c.id), saved()], ['claude/claude-fake-2', 'claude/claude-fake-2', 'claude-fake-2', undefined, 'claude-fake-1'],
      'by default a pick is kept for its conversation and its list then checks it; it is kept in the engine\'s folder for the machine, not the window\'s storage folder, and the user settings keep the model they name');
    await engine.setRemember({ model: false });
    await withTimeout(c.setModel('claude/default'), 20000, 'Default');
    eq([saved(), linkKept()], ['(none)', true], 'with picks not kept per conversation, Default takes `model` out of the user settings, the link and its bits kept');
    await withTimeout(c.setModel('claude/claude-fake-2'), 20000, 'another pick');
    eq([c.getModel(), saved(), read(settingsFile).theme, linkKept()], ['claude/claude-fake-2', 'claude-fake-2', 'dark', true],
      'a model picked is saved as the user settings\' `model`, by the value the program lists it with, the other keys kept');
    let refused = '';
    try { await withTimeout(c.setModel('claude/restricted'), 20000, 'a refused pick'); } catch (e) { refused = e.message; }
    eq([/restricted/.test(refused), saved()], [true, 'claude-fake-2'], 'a model the program refuses is not saved');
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
};
