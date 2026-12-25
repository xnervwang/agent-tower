// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The model and effort new Claude Code conversations start with, as Claude Code's panel leaves them (src/engines/claude
 * index.js setOption and keepModelForNew, conversation.js saveEffortDefault), against the stand-in program of
 * 96b-engine-claude.js, which here also takes update_settings when FAKE_UPDATE_SETTINGS is set:
 *
 *   an effort picked in a conversation   kept for it, and saved as the default for new conversations through the
 *                                        program (update_settings to the user settings, which keep it for the model
 *                                        the program runs on); Max is not saved, nor a supervisor's change
 *   a program that refuses the request   the level is written to the user settings.json, as the panel writes it then
 *   no program running                   the level is saved once the next one starts
 *   Choose Model for New Conversations   its model is the `model` user setting; Default takes the key out
 *   the conversation host                passes a change for one conversation alone (`forNew` false) on from a window
 *                                        to the engine, and makes the changes of its own supervisors such changes
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root }) => {
  const { createEngine } = require(path.join(root, 'src', 'engines', 'claude', 'index.js'));
  const { fakeProgram } = require('./96b-engine-claude.js');
  const until = async (fn, ms = 10000) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v || Date.now() > end) return v || null; await new Promise((r) => setTimeout(r, 25)); } };
  const withTimeout = (p, ms, what) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`${what} timed out`)), ms))]);

  const read = (f) => fs.readFileSync(path.join(root, 'src', 'agent-host', f), 'utf8');
  eq([/p\.ask\('setOption', .*o\.forNew === false \? \{ forNew: false \}/.test(read('remote.js')),
    /p\.forNew === false \? \{ forNew: false \} : \{\}/.test(read('host.js')),
    (read('module-api.js').match(/setOption\([^;]*\{ forNew: false \}/g) || []).length], [true, true, 2],
  'a window\'s change for one conversation alone reaches the engine through the conversation host, whose own supervisors\' changes are such changes');

  const dir = tmp('claude-effort-new');
  const fake = path.join(dir, 'fake-claude.js');
  const marker = "else if (req.subtype === 'rename_session') {";
  const source = fakeProgram.toString().replace(marker, `else if (req.subtype === 'update_settings' && process.env.FAKE_UPDATE_SETTINGS) {
      if (process.env.FAKE_CLAUDE_LOG) fs.appendFileSync(process.env.FAKE_CLAUDE_LOG, JSON.stringify({ pid: process.pid, updated: { source: req.source, settings: req.settings } }) + '\\n');
      ok({});
    }
    ${marker}`);
  eq(source.includes("req.subtype === 'update_settings'"), true, 'the stand-in takes update_settings');
  fs.writeFileSync(fake, `'use strict';\n(${source})();\n`);

  /* An engine whose one channel runs the stand-in; `takes` whether it takes update_settings. */
  const make = (name, takes) => {
    const config = path.join(dir, `${name}-config`);
    fs.mkdirSync(path.join(config, 'sessions'), { recursive: true });
    const log = path.join(dir, `${name}.jsonl`);
    fs.writeFileSync(log, '');
    const env = { ...process.env, CLAUDE_CONFIG_DIR: config };
    for (const k of ['CLAUDECODE', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_ENTRYPOINT', 'CLAUDE_CODE_EFFORT_LEVEL']) delete env[k];
    const chan = { name: 'Fake', program: process.execPath, args: [fake], env: { FAKE_CHANNEL: 'Fake', FAKE_CLAUDE_LOG: log, ...(takes ? { FAKE_UPDATE_SETTINGS: '1' } : {}) } };
    const engine = createEngine({ env, storageDir: path.join(dir, `${name}-storage`), channels: () => [chan], log: () => {} });
    const updates = () => fs.readFileSync(log, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((r) => r.updated).map((r) => r.updated);
    const settings = () => { try { return JSON.parse(fs.readFileSync(path.join(config, 'settings.json'), 'utf8')); } catch (_) { return {}; } };
    const choices = () => { try { return JSON.parse(fs.readFileSync(path.join(dir, `${name}-storage`, 'claude-choices.json'), 'utf8')); } catch (_) { return {}; } };
    return { engine, updates, settings, choices, cwd: tmp(`claude-effort-new-${name}-cwd`) };
  };
  const engines = [];
  try {
    /* ---------- the program saves the level ---------- */
    {
      const h = make('takes', true);
      engines.push(h.engine);
      const c = await h.engine.createSession(h.cwd, {});
      await withTimeout(c.send('hi'), 20000, 'the first message');
      await withTimeout(c.setOption('effort', 'high'), 10000, 'picking High');
      eq(h.updates(), [{ source: 'userSettings', settings: { effortLevel: 'high' } }],
        'an effort picked is saved for new conversations through the program, in the user settings, as Claude Code\'s panel saves it');
      eq([(h.choices()[c.id] || {}).effort, h.settings().effortLevel], ['high', undefined], 'it is kept for the conversation too, and nothing is written beside the program');
      await withTimeout(c.setOption('effort', 'max'), 10000, 'picking Max');
      await withTimeout(c.setOption('effort', 'low', { forNew: false }), 10000, 'a supervisor\'s Low');
      await withTimeout(c.setOption('effort', ''), 10000, 'the program\'s own');
      eq(h.updates().length, 1, 'Max is not saved, nor a change for this conversation alone, nor the program\'s own level');

      /* No program running: saved once the next one starts. */
      c.stop('the check stops it');
      await withTimeout(c.stopped(), 10000, 'the program\'s exit');
      await withTimeout(c.setOption('effort', 'medium'), 10000, 'picking Medium with no program');
      eq(h.updates().length, 1, 'nothing is sent while no program runs');
      await withTimeout(c.send('again'), 20000, 'the next message');
      eq(!!(await until(() => h.updates().length === 2)), true, 'the next program is told');
      eq(h.updates()[1], { source: 'userSettings', settings: { effortLevel: 'medium' } }, 'the level picked while none ran');

      await h.engine.keepModelForNew('claude/claude-fake-2');
      eq(h.settings().model, 'claude-fake-2', 'Choose Model for New Conversations saves its model as the model user setting');
      await h.engine.keepModelForNew('claude/default');
      eq('model' in h.settings(), false, 'and Default takes the key out');
      c.dispose();
    }

    /* ---------- a program that refuses update_settings ---------- */
    {
      const h = make('refuses', false);
      engines.push(h.engine);
      const c = await h.engine.createSession(h.cwd, {});
      await withTimeout(c.send('hi'), 20000, 'the first message');
      await withTimeout(c.setOption('effort', 'low'), 10000, 'picking Low');
      eq([h.updates(), h.settings().effortLevel], [[], 'low'], 'refused, the level is written to the user settings.json, as the panel writes it then');
      c.dispose();
    }
  } finally {
    for (const e of engines) { try { await e.dispose(); } catch (_) { /* gone */ } }
  }
};
