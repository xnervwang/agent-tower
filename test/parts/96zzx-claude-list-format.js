// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The shape of what the Claude Code engine's list keeps of each transcript (src/engines/claude/sessions.js FACTS,
 * list-store.js FORMAT): the fields of a kept entry and of a summary are those KNOWN says for the format in use, so
 * that a change to either comes with a new format, which a build of the old one takes as empty; and a summary made
 * from a kept entry, without opening the transcript, is the summary made by reading it, for transcripts of every kind
 * the list names differently. From transcripts of the check's own, with made-up ids.
 */
const fs = require('fs');
const path = require('path');

/* The fields of each format: raise list-store.js FORMAT and add its line here when the fields change. */
const KNOWN = {
  1: {
    facts: ['ai', 'branch', 'createdAt', 'custom', 'cwd', 'first', 'lastActiveAt', 'lastReplyAt', 'lastUserAt', 'olderAi', 'olderCustom', 'olderFrom', 'olderRead', 'saidAt', 'startCwd'],
    summary: ['background', 'branch', 'createdAt', 'cwd', 'id', 'kind', 'lastActiveAt', 'lastReplyAt', 'lastUserAt', 'prompt', 'saidAt', 'startCwd', 'title', 'titleFrom'],
  },
};

module.exports = async ({ eq, bad, tmp, root }) => {
  const S = require(path.join(root, 'src', 'engines', 'claude', 'sessions.js'));
  const storeFile = path.join(root, 'src', 'engines', 'claude', 'list-store.js');
  if (!fs.existsSync(storeFile) || !S.FACTS) { bad('the engine keeps no record of what its list read (src/engines/claude/list-store.js, sessions.js FACTS)'); return; }
  const { FORMAT } = require(storeFile);
  const ID = (n) => `${String(n).padStart(8, '0')}-6d6d-4e4e-8f8f-${String(n).padStart(12, '0')}`;
  const U = (id, n) => `${id.slice(0, 8)}-0000-4000-8000-${String(n).padStart(12, '0')}`;
  let at = Date.parse('2026-12-01T09:00:00.000Z');
  const iso = () => new Date(at += 1000).toISOString();
  const line = (o) => JSON.stringify(o) + '\n';
  const config = tmp('list-format-config');
  const dir = path.join(config, 'projects', '-w');
  fs.mkdirSync(dir, { recursive: true });
  const user = (id, text, o = {}) => line({ parentUuid: o.parent || null, isSidechain: false, cwd: o.cwd || '/w', sessionId: id, version: '2.1.346', entrypoint: o.entrypoint || 'cli', type: 'user',
    message: { role: 'user', content: text }, uuid: U(id, o.n || 1), timestamp: iso(), ...(o.entrypoint ? { turnOrigin: 'sdk' } : { origin: { kind: 'human' } }), gitBranch: o.branch || 'main' });
  const reply = (id, text, n = 2, o = {}) => line({ parentUuid: U(id, n - 1), isSidechain: false, cwd: o.cwd || '/w', sessionId: id, version: '2.1.346', entrypoint: 'cli', type: 'assistant',
    message: { role: 'assistant', model: 'claude-fake-1', content: [{ type: 'text', text }], stop_reason: 'end_turn' }, uuid: U(id, n), timestamp: iso(), gitBranch: o.branch || 'main' });
  const filler = (id, count, from = 10) => Array.from({ length: count }, (_, i) => reply(id, `Answer ${i}. ${'x'.repeat(1000)}`, from + i)).join('');
  const files = [];
  const write = (n, body) => { const f = path.join(dir, `${ID(n)}.jsonl`); fs.writeFileSync(f, body); const s = (at - 3600e3) / 1000; fs.utimesSync(f, s, s); files.push(f); return f; };
  write(1, user(ID(1), 'Plain prompt') + reply(ID(1), 'Done.'));
  write(2, user(ID(2), 'Renamed') + reply(ID(2), 'Done.') + line({ type: 'ai-title', aiTitle: 'Generated', sessionId: ID(2) }) + line({ type: 'custom-title', customTitle: 'Renamed in the tail', sessionId: ID(2) }));
  write(3, user(ID(3), 'Titled by Claude Code') + reply(ID(3), 'Done.') + line({ type: 'ai-title', aiTitle: 'Generated only', sessionId: ID(3) }));
  write(4, user(ID(4), 'Renamed long ago') + line({ type: 'custom-title', customTitle: 'Before the tail', sessionId: ID(4) }) + filler(ID(4), 320));
  write(5, user(ID(5), 'Ends quietly') + reply(ID(5), 'A reply to read.') + user(ID(5), 'And then', { parent: U(ID(5), 2), n: 3 }) + reply(ID(5), '[[quiet]]', 4));
  write(6, user(ID(6), 'Run by a script', { entrypoint: 'sdk-cli' }) + reply(ID(6), 'Done.'));
  write(7, line({ type: 'summary', summary: 'Nothing said', leafUuid: U(ID(7), 1) }));
  write(8, user(ID(8), 'Moved on', { cwd: '/w' }) + reply(ID(8), 'Done.', 2, { cwd: '/w/sub', branch: 'feature/x' }));
  write(9, user(ID(9), 'Renamed beside') + reply(ID(9), 'Done.'));
  fs.mkdirSync(path.join(dir, ID(9)), { recursive: true });
  fs.writeFileSync(path.join(dir, ID(9), 'custom-title.json'), JSON.stringify({ customTitle: 'Named beside it' }));
  write(10, user(ID(10), `A long first prompt ${'word '.repeat(80)}`) + filler(ID(10), 40) + user(ID(10), 'Later', { parent: U(ID(10), 49), n: 60 }) + reply(ID(10), 'Done.', 61));

  const known = KNOWN[FORMAT];
  const facts = Object.keys(S.FACTS).sort();
  S.setListFolder('');
  const summary = Object.keys(S.summarize(files[0]) || {}).sort();
  if (!known) bad(`list-store.js FORMAT is ${FORMAT}, which KNOWN in this check does not have: add the fields of format ${FORMAT} to KNOWN`);
  else {
    eq(facts, known.facts, `what a kept entry holds is format ${FORMAT}'s: a change to its fields raises list-store.js FORMAT and adds a line to KNOWN`);
    eq(summary, known.summary, `a summary has format ${FORMAT}'s fields: one added has to come through the kept entry, and raises list-store.js FORMAT`);
  }
  for (const [f, k] of Object.entries(KNOWN)) {
    if (Number(f) === FORMAT) continue;
    eq(JSON.stringify(k.facts) === JSON.stringify(facts) && JSON.stringify(k.summary) === JSON.stringify(summary), false, `format ${f} had other fields than the format in use`);
  }

  /* Read with nothing kept, then kept in a record that is written and taken up again. */
  const read = files.map((f) => S.summarize(f));
  const data = tmp('list-format-data');
  S.setListFolder(data);
  for (const f of files) S.summarize(f);
  S.flushList();
  S.setListFolder('');
  S.setListFolder(data);
  const opened = [];
  const { openSync } = fs;
  fs.openSync = function (p, ...rest) { if (String(p).endsWith('.jsonl')) opened.push(path.basename(String(p)).slice(0, 8)); return openSync.call(fs, p, ...rest); };
  let kept;
  try { kept = files.map((f) => { const st = fs.statSync(f); return S.summarize(f, { size: st.size, mtimeMs: st.mtimeMs }); }); } finally { fs.openSync = openSync; }
  eq(opened, [], 'a summary made from a kept entry opens no transcript');
  for (let i = 0; i < files.length; i++) eq(kept[i], read[i], `a summary made from a kept entry is the one made by reading transcript ${i + 1}`);
  eq([read[3] && read[3].title, read[4] && read[4].lastReplyAt > 0, read[5] && read[5].kind, read[6], read[7] && read[7].branch, read[8] && read[8].title],
    ['Before the tail', true, 'background', null, 'feature/x', 'Named beside it'], 'the transcripts are of the kinds meant');
  S.setListFolder('');
};
