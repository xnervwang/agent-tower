// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * config.json of Claude Code's work plan plugin says `unloaded` while the token mode is Interface features, as the
 * Codex and OpenCode plugins' settings do: a claude program that loaded the plugin before the switch goes on running its
 * hooks, and the notes with no setting of their own read `unloaded` to add nothing.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const fake = require('./fake-vscode');
const cw = require('../../src/claude-workplan');
const { createClaudeWorkPlan } = require('../../src/host/claude-work-plan');

const tmp = () => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'na-host-claude-unloaded-')));
const PY = async () => ({ launcher: ['python3'], executable: '/usr/bin/python3', version: '3.7' });
const json = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (_) { return null; } };
const until = async (fn) => { const end = Date.now() + 10000; while (!fn() && Date.now() < end) await new Promise((r) => setTimeout(r, 50)); return fn(); };

/* A stand-in claude program that records its arguments and keeps the records the real one keeps for install, enable
   and disable; on Windows a claude.cmd that starts Node. */
function fakeClaude(dir, config) {
  const body = `const fs = require('fs'), path = require('path');
const a = process.argv.slice(2), c = ${JSON.stringify(config)};
const rd = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (_) { return d; } };
const wr = (f, v) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(v)); };
fs.appendFileSync(${JSON.stringify(path.join(dir, 'calls'))}, a.join(' ') + '\\n');
if (a[1] === 'install') { const r = rd(path.join(c, 'plugins', 'installed_plugins.json'), { plugins: {} }); r.plugins[a[2]] = []; wr(path.join(c, 'plugins', 'installed_plugins.json'), r); }
if (a[1] === 'disable' || a[1] === 'enable') { const s = rd(path.join(c, 'settings.json'), {}); s.enabledPlugins = Object.assign({}, s.enabledPlugins, { [a[2]]: a[1] === 'enable' }); wr(path.join(c, 'settings.json'), s); }
`;
  if (process.platform !== 'win32') {
    const file = path.join(dir, 'claude');
    fs.writeFileSync(file, `#!${process.execPath}\n${body}`, { mode: 0o755 });
    return file;
  }
  fs.writeFileSync(path.join(dir, 'claude.js'), body);
  const file = path.join(dir, 'claude.cmd');
  fs.writeFileSync(file, `@"${process.execPath}" "%~dp0claude.js" %*\r\n`);
  return file;
}

test('config.json says unloaded only while the token mode is Interface features', async () => {
  const home = tmp(), config = tmp(), bin = tmp(), storage = tmp();
  const { vscode, control } = fake.create();
  control.state.config['agentTower.tokenMode'] = 'essential';
  const plan = createClaudeWorkPlan({ vscode, storage, find: PY, claude: fakeClaude(bin, config), env: { ...process.env, CLAUDE_CONFIG_DIR: config }, home });
  const calls = () => (fs.existsSync(path.join(bin, 'calls')) ? fs.readFileSync(path.join(bin, 'calls'), 'utf8').trim().split('\n') : []);
  try {
    await plan.start();
    const file = path.join(cw.planDir(config), 'config.json');
    assert.equal(json(file).unloaded, false, 'in Essential features');
    assert.equal(plan.values().unloaded, false);

    control.setConfig('agentTower.tokenMode', 'interface');
    assert.deepEqual([json(file).unloaded, json(file).enabled, plan.values().unloaded], [true, false, true],
      'switching to Interface features writes unloaded at once, with the plan off');
    /* Waits for the stand-in to record the plugin as disabled: a mode changed before that would find it still enabled. */
    assert.ok(await until(() => calls().includes(`plugin disable ${cw.REF}`) && !cw.enabledIn(config, cw.REF)),
      'and Claude Code is told to stop loading the plugin');

    control.setConfig('agentTower.tokenMode', 'custom');
    assert.equal(json(file).unloaded, false, 'any other mode writes unloaded false again');
    assert.ok(await until(() => calls().includes(`plugin enable ${cw.REF}`) && cw.enabledIn(config, cw.REF)), 'and Claude Code loads the plugin again');
  } finally {
    plan.dispose();
  }
});
