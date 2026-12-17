// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code conversation that names no channel keeps the one it started on when the channels change around it, for
 * test/vscode/chat/run.js on the stand-in claude program. Two channels start the stand-in through a launcher named
 * claude (lib/t5-signin.js launcher), so that the engine reads how each signs in from its settings, each with a Claude
 * Code folder and a log of its own: Work signs in through Amazon Bedrock, as its variables say, and Bare has none. A
 * conversation opened while Work is the only channel answers a message; then Bare is put first in
 * agentTower.chat.claude.channels, as a channel added before it:
 *   the page      puts up no sign-in page, at once or while the window takes the change in
 *   the program   the next message goes to the program that answered before, on Work, which answers it; none goes to
 *                 Bare's
 * and a new conversation opened then starts on Bare, the first channel, whose missing sign-in puts up its sign-in page.
 * The launcher is a shell script, so the step runs on Linux and macOS. The channel setting and the tabs are put back as
 * they were.
 */
const fs = require('fs');
const path = require('path');
const { kit, sentIn, startsIn } = require('./t1-menu');
const { readSignIn, launcher, NO_SIGN_IN } = require('./t5-signin');

const EDITOR = '#workbench\\.parts\\.editor';
/* The words the stand-in answers alone (helper/claude-stand-in.js shortReply). */
const FIRST = 'PINNEDFIRST', SECOND = 'PINNEDSECOND';
const ask = (word) => `Answer with the single word ${word}`;
/* How many times the page's log has `word`: once for the message, once more for the answer. */
const countIn = (text, word) => String(text || '').split(word).length - 1;

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { call, check, shot, until, sleep, folder, root } = t;
  if (process.platform === 'win32') {
    console.log('  note  claude-channel-pin runs on Linux and macOS: its channels need a program named claude, which on Windows would be a .cmd launcher');
    return;
  }
  const k = kit(t);
  const was = await k.channels();
  const program = launcher(path.join(root, 'claude-channel-pin-bin'), path.join(root, 'claude-channel-pin-auth.log'));
  const dirs = { Work: path.join(root, 'claude-channel-pin-work'), Bare: path.join(root, 'claude-channel-pin-bare') };
  const logs = { Work: path.join(root, 'claude-channel-pin-work.jsonl'), Bare: path.join(root, 'claude-channel-pin-bare.jsonl') };
  for (const d of Object.values(dirs)) fs.mkdirSync(d, { recursive: true });
  const work = { name: 'Work', program, args: [],
    env: { CLAUDE_CODE_USE_BEDROCK: '1', AWS_REGION: 'us-west-2', CLAUDE_CONFIG_DIR: dirs.Work, CLAUDE_STAND_IN_LOG: logs.Work, CLAUDE_STAND_IN_TRANSCRIPT: '1' } };
  const bare = { name: 'Bare', program, args: [],
    env: { ...NO_SIGN_IN, CLAUDE_CONFIG_DIR: dirs.Bare, CLAUDE_STAND_IN_LOG: logs.Bare, CLAUDE_STAND_IN_TRANSCRIPT: '1' } };
  /* The workspace folder marked trusted as Claude Code records it, in the Claude Code folder `dir`. */
  const trustIn = (dir) => call(`const e = vscode.extensions.getExtension("xnervwang.agent-tower");
    const t = require(require("path").join(e.extensionPath, "src", "engines", "claude", "trust.js")).trustFolder(arg.folder, { env: { ...process.env, CLAUDE_CONFIG_DIR: arg.dir } });
    return { trusted: t.trusted, file: t.file };`, { folder, dir });
  /* Waits for page `f` to have the stand-in's answer `word` with its turn ended; what the page then shows, or null. */
  const answered = (f, word) => until(async () => { const r = await f.evaluate(readSignIn); return r.status === 'idle' && countIn(r.log, word) >= 2 ? r : null; }, 30000, 300);
  const ids = [];
  try {
    await k.setting('agentTower.chat.claude.channels', [work]);
    for (const [name, dir] of Object.entries(dirs)) {
      const r = await trustIn(dir);
      check(!!r && r.trusted, `the workspace folder is trusted for Claude Code in the Claude Code folder of the ${name} channel`, r);
    }

    // CP1. A conversation opened while Work is the only channel answers on it.
    const o = await k.open();
    if (o.id) ids.push(o.id);
    const f = o.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page in a tab of its own', o.id)) return;
    const went = await k.send(f, logs.Work, ask(FIRST));
    const first = await answered(f, FIRST);
    check(went && !!(await k.readIn(logs.Work, (w) => w === ask(FIRST))) && !sentIn(logs.Bare).length && !!first && !first.shown,
      'the message goes to the program of the Work channel, which answers it, with no sign-in page on the page',
      { work: sentIn(logs.Work), bare: sentIn(logs.Bare), page: first || await f.evaluate(readSignIn) });
    const startsBefore = startsIn(logs.Work).length;

    // CP2. Bare put first: no sign-in page over the conversation.
    await k.setting('agentTower.chat.claude.channels', [bare, work]);
    let up = null;
    for (const end = Date.now() + 4000; Date.now() < end && !up;) {
      const r = await f.evaluate(readSignIn);
      if (r.shown) up = r; else await sleep(250);
    }
    check(!up, 'with a channel that has no sign-in put first, the conversation\'s page puts up no sign-in page', up);
    await shot('claude-channel-pin-01-reordered', { features: ['claude-channel-pin'], part: EDITOR,
      expect: `A Claude Code chat tab showing a conversation, not a sign-in page: the message "${ask(FIRST)}" in its bubble and, after it, the reply "${FIRST}"; the message box at the bottom, empty. No "How do you want to sign in?" and no sign-in choices anywhere on the page.` });

    // CP3. The next message goes to the program that answered before, on Work.
    const went2 = await k.send(f, logs.Work, ask(SECOND));
    const second = await answered(f, SECOND);
    check(went2 && !!(await k.readIn(logs.Work, (w) => w === ask(SECOND))) && !sentIn(logs.Bare).length && startsIn(logs.Work).length === startsBefore,
      'the next message goes to the program that answered before, on the Work channel, and none to the Bare channel\'s',
      { work: sentIn(logs.Work), bare: sentIn(logs.Bare), startsBefore, starts: startsIn(logs.Work).length });
    check(!!second && !second.shown, 'it is answered, and no sign-in page is up', second || await f.evaluate(readSignIn));
    await shot('claude-channel-pin-02-answered', { features: ['claude-channel-pin'], part: EDITOR,
      expect: `The same conversation, no sign-in page over it: after the first exchange, the message "${ask(SECOND)}" in its bubble and the reply "${SECOND}" under it; the message box at the bottom, empty.` });

    // CP4. A new conversation now starts on Bare, the first channel, and its missing sign-in puts up the sign-in page.
    const n = await k.open();
    if (n.id) ids.push(n.id);
    const fresh = n.f ? await until(async () => { const r = await n.f.evaluate(readSignIn); return r.shown && r.ways.length ? r : null; }, 30000) : null;
    check(!!fresh && fresh.question === 'How do you want to sign in?', 'a new conversation opened now is on the first channel, Bare, whose missing sign-in puts up its sign-in page',
      fresh || (n.f ? await n.f.evaluate(readSignIn) : n.id));
    await shot('claude-channel-pin-03-new-on-first', { features: ['claude-channel-pin'], part: EDITOR,
      expect: 'A new Claude Code chat tab whose whole page is the sign-in page: the Claude Code panel\'s welcome art (a pixel-art night scene: an orange figure standing on a dotted ground line, grey clouds, a white crescent moon and small stars), under it the heading, Claude Code\'s official wordmark (its orange starburst and "Claude Code" in its own serif lettering), "How do you want to sign in?", the filled "Claude.ai subscription" card, the bordered box with "Anthropic Console" and "Bedrock, Foundry, or Vertex", and an outlined "Cancel" button under them.' });
  } finally {
    for (const id of ids) await k.close(id);
    await k.putBack(was).catch(() => {});
    await sleep(500);
  }
}

module.exports = { run };
