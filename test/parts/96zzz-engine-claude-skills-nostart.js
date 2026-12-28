// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The skills the Claude Code engine gives the command menu's Slash commands dialog (src/engines/claude/extras.js
 * skillsInfo): with { start: false }, as the dialog asks for them when /help opens it, a conversation whose program does
 * not run starts none and gives no skills, so that the dialog lists the commands alone, as Claude Code's panel's does;
 * one whose program runs gives that program's; and without it, as the Skills dialog asks, the program is started first.
 * A stand-in conversation and control channel in this process; names are made up.
 */
const path = require('path');

module.exports = async ({ eq, root }) => {
  const X = require(path.join(root, 'src', 'engines', 'claude', 'extras.js'));
  const ex = X.createExtras({});
  const asked = [];
  const proto = () => ({ closed: false, handle() {}, request: async (subtype) => { asked.push(subtype); return subtype === 'get_skills_dialog'
    ? { skills: [{ name: 'release-notes', display_name: 'release-notes', description: 'Write release notes', source: 'project', tokens: 95, state: 'on', advertised: true }] } : {}; } });
  const c = { id: '00000000-0000-4000-8000-0000000005a1', cwd: '/w', status: 'idle', starts: 0, channel: () => 'Default' };
  const wired = ex.wire(() => c);
  c.start = async () => { c.starts++; wired.onProtocol(proto()); };
  ex.attach(c);

  eq(await c.skillsInfo({ start: false }), { skills: [] }, 'no program runs: none is started for the Slash commands dialog, and it gets no skills');
  eq([c.starts, asked], [0, []], 'nothing was started or asked');

  const started = await c.skillsInfo();
  eq([c.starts, started.skills.map((s) => [s.name, s.source, s.state])], [1, [['release-notes', 'project', 'on']]], 'the Skills dialog starts the program and reads them');

  const running = await c.skillsInfo({ start: false });
  eq([c.starts, running.skills.map((s) => s.name), asked], [1, ['release-notes'], ['get_skills_dialog', 'get_skills_dialog']], 'with the program running they are its, read without starting another');

  const closed = { id: '00000000-0000-4000-8000-0000000005a2', cwd: '/w', status: 'idle', starts: 0, channel: () => 'Default' };
  const w2 = ex.wire(() => closed);
  closed.start = async () => { closed.starts++; };
  ex.attach(closed);
  w2.onProtocol({ closed: true, handle() {}, request: async () => { throw new Error('closed'); } });
  eq([await closed.skillsInfo({ start: false }), closed.starts], [{ skills: [] }, 0], 'a program that has ended counts as none running');
  eq(await closed.skillsInfo('not an object'), { error: 'Claude Code is not running.' }, 'any other argument reads them as the Skills dialog does');

  /* A program that does not know get_skills_dialog: no skills and no error, as the panel draws the dialog then; any
     other failure is said. */
  const refusing = (err) => {
    const r = { id: '00000000-0000-4000-8000-0000000005a3', cwd: '/w', status: 'idle', starts: 0, channel: () => 'Default' };
    const w = ex.wire(() => r);
    r.start = async () => { r.starts++; };
    ex.attach(r);
    w.onProtocol({ closed: false, handle() {}, request: async () => { throw err; } });
    return r;
  };
  const coded = Object.assign(new Error('Unsupported control request subtype: get_skills_dialog'), { code: 'unsupported_request' });
  eq([await refusing(coded).skillsInfo({ start: false }), await refusing(new Error('Unsupported: get_skills_dialog')).skillsInfo(),
    await refusing(new Error('the skills could not be read')).skillsInfo()],
  [{ skills: [] }, { skills: [] }, { error: 'the skills could not be read' }],
  'a program that does not know the request gives no skills and no error, by its code or its words; another failure is said');
};
