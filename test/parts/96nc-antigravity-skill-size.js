// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Antigravity inlines only the first 24000 bytes of a skill's SKILL.md, and its agent reads at most 800 lines or 46080
 * bytes of a file at a time (https://antigravity.google/docs/skills/, "Size limits and token budgets"). So a skill of the
 * Antigravity plugin longer than that is split as the plugin is made (build/copies.js splitSkill, shared/copies.json
 * skillsMax and skillsMove): whole `## ` sections move into files of the skill's references/ folder, each leaving its
 * heading and a line naming its file, with the headings of its parts. The skills of the other plugins are not split.
 */
const fs = require('fs');
const path = require('path');

const ROOT = 'chat/antigravity-plugin/agent-work-plan';
const MAX = 24000;
const READ_BYTES = 46080;
const READ_LINES = 800;

module.exports = async ({ eq, root }) => {
  const copies = require(path.join(root, 'build', 'copies.js'));
  const { render } = require(path.join(root, 'shared', 'build', 'sync-shared.js'));
  const dir = path.join(root, ROOT, 'skills');
  const skills = fs.readdirSync(dir).filter((n) => fs.statSync(path.join(dir, n)).isDirectory()).sort();
  const bytes = (f) => fs.statSync(f).size;
  eq(skills.filter((n) => bytes(path.join(dir, n, 'SKILL.md')) > MAX).map((n) => `${n}: ${bytes(path.join(dir, n, 'SKILL.md'))}`), [],
    `each SKILL.md of the Antigravity plugin is at most ${MAX} bytes, all of which Antigravity inlines`);

  const refsOf = (n) => { const r = path.join(dir, n, 'references'); return fs.existsSync(r) ? fs.readdirSync(r).sort() : []; };
  const tooBig = [];
  const deep = [];
  for (const n of skills) {
    for (const f of refsOf(n)) {
      const p = path.join(dir, n, 'references', f);
      if (!fs.statSync(p).isFile() || !f.endsWith('.md')) { deep.push(`${n}/references/${f}`); continue; }
      const text = fs.readFileSync(p, 'utf8');
      if (Buffer.byteLength(text) > READ_BYTES || text.split('\n').length > READ_LINES) tooBig.push(`${n}/references/${f}`);
    }
  }
  eq([deep, tooBig], [[], []], `each file of a references/ folder is a Markdown file right in it, of at most ${READ_LINES} lines and ${READ_BYTES} bytes, what the agent reads at once`);

  /* Each reference put back in place of the line that names it gives the skill as its template and the plugin's fill
     make it: nothing is lost, nothing is cut inside a section, and the order is kept. */
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'shared', 'copies.json'), 'utf8')).plugins.antigravity;
  const SOURCE = /^<!-- Source: [^\n]*-->\n/;
  for (const n of skills) {
    const whole = render(fs.readFileSync(path.join(root, 'shared', 'plugin', 'skills', n, 'SKILL.md'), 'utf8'),
      fs.readFileSync(path.join(root, 'shared', 'plugin', 'antigravity', `${n}-skill.txt`), 'utf8'));
    let main = fs.readFileSync(path.join(dir, n, 'SKILL.md'), 'utf8');
    const named = [];
    main = main.replace(/^(## [^\n]*)\n\nSee \[references\/([^\]]+\.md)\]\(references\/\2\)[^\n]*\n/gm, (all, heading, file) => {
      named.push(file);
      const p = path.join(dir, n, 'references', file);
      const text = fs.existsSync(p) ? fs.readFileSync(p, 'utf8').replace(SOURCE, '') : `[missing ${file}]`;
      return text.startsWith(`${heading}\n`) ? text : `[${file} does not start with ${heading}]`;
    });
    eq([main === whole, named.sort()], [true, refsOf(n)], `${n}: SKILL.md names each of its references, and with each put back in its place it is the whole skill`);
  }
  eq([manifest.skillsMax, Object.keys(manifest.skillsMove || {}).every((n) => skills.includes(n))], [MAX, true],
    'shared/copies.json splits the Antigravity plugin\'s skills at that size, and names only skills it has');
  for (const other of ['claude', 'codex']) {
    const d = path.join(root, `chat/${other}-plugin/agent-work-plan/skills`);
    eq(fs.readdirSync(d).filter((n) => fs.existsSync(path.join(d, n, 'references'))), [], `the ${other} plugin's skills are not split`);
  }
  eq(fs.readdirSync(path.join(root, 'chat/opencode-plugin/skills')).filter((n) => fs.existsSync(path.join(root, 'chat/opencode-plugin/skills', n, 'references'))), [],
    'nor are the OpenCode plugin\'s');

  /* splitSkill() itself. */
  const { splitSkill } = copies;
  const sec = (h, words) => `## ${h}\n\n${words}\n\n`;
  const doc = `---\nname: x\n---\n# Title\n\nIntro.\n\n${sec('One', 'a'.repeat(200))}${sec('Two', '```\n## not a heading\n```\n' + 'b'.repeat(200))}`
    + `## Three\n\n${'c'.repeat(200)}\n\n### Part A\n\nd\n\n### Part B\n\ne\n`;
  const whole = splitSkill(doc, { max: 1e6 });
  eq([whole.main === doc, whole.refs], [true, []], 'a skill that fits is left whole');
  const cut = splitSkill(doc, { max: doc.length - 50 });
  eq([cut.refs.map((r) => r.name), /^## Three\n\nSee \[references\/three\.md\]\(references\/three\.md\): Part A; Part B\.\n$/m.test(cut.main), cut.refs[0].text.endsWith('### Part B\n\ne\n')],
    [['three.md'], true, true], 'the last section moves first, leaving its heading and a line with the file and the headings of its parts');
  const named = splitSkill(doc, { max: doc.length - 50, move: ['One'] });
  eq(named.refs.map((r) => r.name), ['one.md'], 'a section named in move goes before the last ones');
  const fenced = splitSkill(doc, { max: doc.length - 50, move: ['Two'] });
  eq([fenced.refs.map((r) => r.name), fenced.refs[0].text.includes('## not a heading')], [['two.md'], true], 'a ## line inside a code block is not a heading');
  let thrown = '';
  try { splitSkill(doc, { max: 40 }); } catch (e) { thrown = e.message; }
  eq(/does not fit in 40 bytes/.test(thrown), true, 'a skill whose start alone is over the size is refused rather than cut');
  try { splitSkill(doc, { max: doc.length - 50, move: ['Four'] }); thrown = ''; } catch (e) { thrown = e.message; }
  eq(/no section named Four/.test(thrown), true, 'a section to move that the skill does not have is refused');
};
