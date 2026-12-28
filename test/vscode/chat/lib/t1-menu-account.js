// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Account section of a Claude Code conversation's command menu, for test/vscode/chat/run.js, by how the program says
 * it signs in, on the stand-in claude program (helper/claude-stand-in.js) of a channel of agentTower.chat.claude.channels.
 * With a program that answers initialize with an Anthropic API key (helper/stand-in-profiles/t1-menu-key.js), Account
 * has Switch account and Sign out after Account and usage, nothing at their right, and "/log" finds both. With one on
 * Amazon Bedrock (t1-menu-bedrock.js) neither is listed, and /logout typed in full with Enter says "/logout isn't
 * available in this environment." in the note under the box, the box left empty and nothing sent to the program, as
 * Claude Code's panel says it. The channel setting and the tabs are put back as they were.
 */
const path = require('path');
const { kit, readMenu, rowOf, sectionOf, startsIn, sentIn, EDITOR } = require('./t1-menu');

const ROWS = ['Switch account', 'Sign out'];
const UNAVAILABLE = "/logout isn't available in this environment.";

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { check, shot, until, sleep, folder, root } = t;
  const k = kit(t);
  const was = await k.channels();
  let id = '';
  const opened = async (what, log) => {
    const c = await k.open();
    id = c.id;
    if (!check(!!c.f, `${what}: New Claude Code Conversation opens a chat page in a tab of its own`, c.id)) return null;
    check(!!await until(() => (startsIn(log).length ? true : null), 30000), `${what}: its stand-in program starts once the page is up`, startsIn(log));
    return c.f;
  };
  try {
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code', trust);

    // TA1. An Anthropic API key: Switch account and Sign out.
    const keyLog = path.join(root, 't1-menu-key.jsonl');
    await k.standIn('Stand-in key', 't1-menu-key', keyLog);
    const f = await opened('with an API key', keyLog);
    if (f) {
      const m = await k.menuFor(f, '/', (x) => x.open && ROWS.every((n) => rowOf(x, 'Account', n)), 20000);
      const seen = m || await f.evaluate(readMenu);
      check(!!m && sectionOf(m, 'Account').map((r) => r.name).join() === 'Account and usage,Switch account,Sign out'
        && ROWS.every((n) => { const r = rowOf(m, 'Account', n); return !!r && !r.note && !r.trail; }),
      'signed in with an Anthropic API key, Account has Switch account and Sign out after Account and usage, nothing at their right', sectionOf(seen, 'Account'));
      if (m) {
        await k.scrollTo(f, 'Account');
        await shot('t1-menu-account-01-offered', { features: ['claude-menu-account'], part: EDITOR,
          expect: 'A Claude Code chat tab with the command menu open over the message box, which holds "/", scrolled so that the grey heading "Account" is at its top: under it "Account and usage", then "Switch account" and "Sign out", with no words at the right of any of the three. Under them the heading "Slash commands" over rows of a slash and a name, each with its grey description, "/init" and "/pr-comments" among them.' });
      }
      const log = await k.menuFor(f, '/log', (x) => x.open && ROWS.every((n) => rowOf(x, '', n)), 5000);
      check(!!log, '"/log" finds Switch account and Sign out (/login and /logout)', log || await f.evaluate(readMenu));
      await f.fill('#input', '');
      await k.close(id);
      id = '';
    }

    // TA2. Amazon Bedrock: neither; /logout says it is not available here and goes nowhere.
    const bedrockLog = path.join(root, 't1-menu-bedrock.jsonl');
    await k.standIn('Stand-in Bedrock', 't1-menu-bedrock', bedrockLog);
    const g = await opened('on Amazon Bedrock', bedrockLog);
    if (g) {
      const m = await k.menuFor(g, '/', (x) => x.open && !!rowOf(x, 'Account', 'Account and usage') && !ROWS.some((n) => rowOf(x, '', n)), 20000);
      check(!!m && sectionOf(m, 'Account').map((r) => r.name).join() === 'Account and usage',
        'on Amazon Bedrock, Account has Account and usage alone: no Switch account, no Sign out', sectionOf(m || await g.evaluate(readMenu), 'Account'));
      const log = await k.menuFor(g, '/log', (x) => x.open || !!x.empty, 5000);
      check(!!log && !ROWS.some((n) => rowOf(log, '', n)), '"/log" lists neither of them there', log || await g.evaluate(readMenu));
      const before = sentIn(bedrockLog).length;
      await g.fill('#input', '');
      await g.fill('#input', '/logout');
      await g.press('#input', 'Enter');
      const said = await until(async () => { const x = await g.evaluate(readMenu); return x.note === UNAVAILABLE ? x : null; }, 5000);
      const now = said || await g.evaluate(readMenu);
      check(!!said && said.input === '' && said.status === 'idle', `/logout with Enter says "${UNAVAILABLE}" under the box and leaves the box empty`, { note: now.note, box: now.input, status: now.status });
      check(sentIn(bedrockLog).length === before && !now.log.includes('/logout'), 'and nothing goes to the program: no message, no turn', { sent: sentIn(bedrockLog).slice(before), log: now.log.slice(0, 500) });
      if (said) {
        await shot('t1-menu-account-02-unavailable', { features: ['claude-menu-account'], part: EDITOR,
          expect: 'A Claude Code chat tab with no messages and no menu open: the empty page\'s Claude Code mark in its middle and under it the hint, on one line or on two of about the same length, or, when the folder has other conversations with a title, "Recent sessions" listing them (each with the OpenCode mark, a title and how long ago); no row reads "(untitled)" or "New conversation": the window\'s first conversation, an OpenCode one never sent a message, is not listed there; the message box empty with its "Ask Claude" hint, and just above the box, at its left, a line in yellow reading "/logout isn\'t available in this environment." No "/logout" message and no turn in the conversation, no error card.' });
      }
    }
  } finally {
    if (id) await k.close(id);
    await k.putBack(was).catch(() => {});
    await sleep(500);
  }
}

module.exports = { run };
