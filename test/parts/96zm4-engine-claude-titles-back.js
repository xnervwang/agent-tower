// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The titles a long Claude Code transcript gave before the tail the conversation list reads, which the engine keeps in
 * claude-titles-back.json in its folder (src/engines/claude/sessions.js setOlderFile): a file in this build's format is
 * read and written, and one in a newer format, as a later build would write it, is read and never written. From
 * transcripts of the check's own, with made-up ids.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root }) => {
  const sessions = require(path.join(root, 'src', 'engines', 'claude', 'sessions.js'));
  const ID = (n) => `${String(n).padStart(8, '0')}-7a7a-4b7b-8c7c-${String(n).padStart(12, '0')}`;
  /* The list reads a transcript's last 256 KB (sessions.js TAIL_BYTES); one that is longer, with no title in it. */
  const TAIL = 256 * 1024;
  let at = Date.parse('2026-12-14T10:00:00.000Z');
  const rec = (sid, o) => JSON.stringify({ isSidechain: false, cwd: '/w', sessionId: sid, timestamp: new Date(at += 1000).toISOString(), ...o });
  const filler = (sid, n) => Array.from({ length: n }, (_, i) => rec(sid, { type: 'assistant', uuid: ID(1000 + i),
    message: { role: 'assistant', content: [{ type: 'text', text: `Answer ${i}. ${'x'.repeat(1000)}` }] } })).join('\n') + '\n';
  const transcript = (dir, sid) => {
    const file = path.join(dir, 'projects', '-w', `${sid}.jsonl`);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, rec(sid, { type: 'user', uuid: ID(1), message: { role: 'user', content: [{ type: 'text', text: 'First prompt words' }] } }) + '\n' + filler(sid, 400));
    return file;
  };

  /* ---------- a file of a newer format ---------- */
  {
    const dir = tmp('titles-back-newer');
    const sid = ID(2);
    const file = transcript(dir, sid);
    const st = fs.statSync(file);
    const kept = path.join(dir, 'engines', 'claude', 'claude-titles-back.json');
    fs.mkdirSync(path.dirname(kept), { recursive: true });
    const body = JSON.stringify({ format: 2, files: { [file]: { ino: st.ino, dev: st.dev, end: st.size - TAIL, custom: 'Named before the tail', ai: '' } },
      more: 'what the later build keeps besides' });
    fs.writeFileSync(kept, body);
    sessions.setOlderFile(kept);
    const first = sessions.summarize(file);
    eq([first.title, first.titleFrom], ['Named before the tail', 'custom'], 'what a newer file keeps for a transcript is read, not taken as empty');
    fs.appendFileSync(file, filler(sid, 3));
    const again = sessions.summarize(file);
    sessions.flushOlder();
    eq([again.title, fs.readFileSync(kept, 'utf8')], ['Named before the tail', body], 'a transcript grown since is read on from there, and the newer file is left byte for byte');
  }

  /* ---------- a file of this build's format ---------- */
  {
    const dir = tmp('titles-back-own');
    const sid = ID(3);
    const file = transcript(dir, sid);
    const kept = path.join(dir, 'engines', 'claude', 'claude-titles-back.json');
    fs.mkdirSync(path.dirname(kept), { recursive: true });
    fs.writeFileSync(kept, JSON.stringify({ format: 1, files: {} }));
    sessions.setOlderFile(kept);
    eq(sessions.summarize(file).title, 'First prompt words', 'a transcript with no title is named by its first prompt');
    sessions.flushOlder();
    let saved = null;
    try { saved = JSON.parse(fs.readFileSync(kept, 'utf8')); } catch (_) { saved = null; }
    eq([saved && saved.format, !!(saved && saved.files && saved.files[file])], [1, true], 'a file of this build\'s format is written with what was read');
  }
  sessions.setOlderFile('');
};
