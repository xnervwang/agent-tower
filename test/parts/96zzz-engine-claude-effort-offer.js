// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Which models a Claude Code conversation offers an effort for (conversation.js options()), as Claude Code's own panel
 * shows one: a listed model whose entry says supportsEffort true has its levels; one whose entry says false, or leaves
 * the field out as the program lists some models, has no effort option, and its pill no level. Before the program has
 * listed its models all the levels are offered. While the program has not said the level it applies and none is chosen
 * here, the option holds '' named Auto before the levels, which the page draws as no level of its own
 * (chat/media/effort-slider.js). With a stand-in program of the check's own and made-up model ids.
 */
const path = require('path');
const fs = require('fs');

/* The stand-in: lists a model that takes an effort, one that says it does not and one that leaves the field out; it
   moves between them on set_model, takes apply_flag_settings, and says on get_settings the model it applies, at Medium,
   or with FAKE_NO_EFFORT set no effort at all. */
function effortProgram() {
  const models = [
    { value: 'default', resolvedModel: 'claude-fake-1', displayName: 'Default', supportsEffort: true, supportedEffortLevels: ['low', 'medium', 'high'] },
    { value: 'claude-fake-2', resolvedModel: 'claude-fake-2', displayName: 'Fake Two', supportsEffort: false },
    { value: 'claude-fake-3', resolvedModel: 'claude-fake-3', displayName: 'Fake Three' },
  ];
  let model = 'claude-fake-1';
  const out = (m) => process.stdout.write(JSON.stringify(m) + '\n');
  const onControl = (m) => {
    const req = m.request || {};
    const ok = (response) => out({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id, response } });
    if (req.subtype === 'initialize') ok({ commands: [], models, current_permission_mode: 'default', account: {}, claude_code_version: '2.1.347', pid: process.pid });
    else if (req.subtype === 'get_settings') ok({ effective: {}, sources: [], applied: { model, ...(process.env.FAKE_NO_EFFORT ? {} : { effort: 'medium' }) } });
    else if (req.subtype === 'set_model') { const to = models.find((x) => x.value === req.model); model = to ? to.resolvedModel : model; ok({}); }
    else if (req.subtype === 'apply_flag_settings') ok({});
    else out({ type: 'control_response', response: { subtype: 'error', request_id: m.request_id, error: `Unsupported: ${req.subtype}` } });
  };
  let buf = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i); buf = buf.slice(i + 1);
      if (!line.trim()) continue;
      const m = JSON.parse(line);
      if (m.type === 'control_request') onControl(m);
    }
  });
  process.stdin.on('end', () => process.exit(0));
}

module.exports = async ({ eq, tmp, root }) => {
  const { createEngine } = require(path.join(root, 'src', 'engines', 'claude', 'index.js'));
  const withTimeout = (p, ms, what) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`${what} timed out`)), ms))]);
  const dir = tmp('effort-offer');
  const fake = path.join(dir, 'fake-claude.js');
  fs.writeFileSync(fake, `'use strict';\n(${effortProgram.toString()})();\n`);
  const make = (name, env = {}) => createEngine({ env: { ...process.env, CLAUDE_CONFIG_DIR: tmp(`effort-offer-config-${name}`) }, storageDir: tmp(`effort-offer-storage-${name}`), log: () => {},
    channels: () => [{ name: 'Fake', program: process.execPath, args: [fake], env }] });
  /* The effort option as [value, the values' names], or null for none. */
  const offer = (c) => { const o = c.options().find((x) => x && x.id === 'effort'); return o ? [o.value, o.values.map((v) => (v.value ? v.name : `${v.name}('')`))] : null; };

  {
    const engine = make('listed');
    try {
      const c = await engine.createSession(tmp('effort-offer-cwd'), {});
      const before = offer(c);
      await withTimeout(c.start(), 20000, 'the start');
      const listed = offer(c);
      await withTimeout(c.setModel('claude/claude-fake-3'), 20000, 'the pick of the model with no supportsEffort');
      const unsaid = offer(c);
      await withTimeout(c.setModel('claude/claude-fake-2'), 20000, 'the pick of the model that says it takes no effort');
      const refused = offer(c);
      await withTimeout(c.setModel('claude/default'), 20000, 'the pick of Default again');
      const back = offer(c);
      eq([before, listed, unsaid, refused, back],
        [['', ["Auto('')", 'Low', 'Medium', 'High', 'Extra high', 'Max']], ['medium', ['Low', 'Medium', 'High']], null, null, ['medium', ['Low', 'Medium', 'High']]],
        'before the program lists its models every level is offered, with Auto while none is known; a listed model has an effort only when its entry says supportsEffort true, none when it says false or leaves the field out, as Claude Code\'s panel shows one');
    } finally {
      await engine.dispose();
    }
  }

  {
    const engine = make('auto', { FAKE_NO_EFFORT: '1' });
    try {
      const c = await engine.createSession(tmp('effort-offer-cwd-auto'), {});
      await withTimeout(c.start(), 20000, 'the start');
      const auto = offer(c);
      await withTimeout(c.setOption('effort', 'high'), 20000, 'the pick of High');
      const high = offer(c);
      await withTimeout(c.setModel('claude/claude-fake-3'), 20000, 'the pick of the model with no supportsEffort');
      eq([auto, high, offer(c)], [['', ["Auto('')", 'Low', 'Medium', 'High']], ['high', ['Low', 'Medium', 'High']], null],
        'while the program says no level it applies and none is chosen, the option holds Auto (\'\') before the levels; a level chosen takes its place; a model with no supportsEffort has none even with a level chosen');
    } finally {
      await engine.dispose();
    }
  }
};
