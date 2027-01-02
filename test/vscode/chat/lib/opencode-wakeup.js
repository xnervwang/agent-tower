// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * An OpenCode conversation's wake-up, a step of test/vscode/chat/run.js on the run's fake backend
 * (lib/opencode-turns.js), run on every system. The step writes the file the work plan plugin's set_wakeup writes,
 * <chat home>/plans/<session>.wakeup: set two minutes ago, due every minute, with a prompt that makes the fake backend
 * reply WOKE. A turn of the conversation ends, and once it has settled Agent Tower sends the prompt in a turn of its
 * own: a message marked Scheduled wake-up, which the conversation answers once, and <session>.woke records when it was
 * sent. The conversation's Agent map lists the wake-up in its Scheduled table, which its pill and Table switch show, its
 * row saying when it comes next, with Remove in the row; Remove deletes the file and takes it off the map, and nothing more is sent. The messages and replies are counted from what the fake backend recorded of
 * the session (<chat home>/fake-backend.json), because the page also shows the prompt's own words, and the reply's word
 * is among them.
 */
const MAP_DIALOG = require('./map-dialog');
const fs = require('fs');
const os = require('os');
const path = require('path');
const oc = require('./opencode-turns');

const WOKE = 'Woke up and looked at the build.';
const HEAD = '[Wake-up set in this conversation:';
const PROMPT = `Look at the build.\nPlay: ${JSON.stringify([{ type: 'text', delta: WOKE }])}`;

/* In the page: the wake-up's messages, the replies they got, and the rows of the map's Scheduled table with their Remove. */
function read(woke) {
  const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  /* The mark is a badge after the message's time, or the line a folded message shows (chat/media/line-msg.js). */
  const badges = [...document.querySelectorAll('#log .wake-badge, #log .line-msg')].filter((n) => n.offsetParent !== null).map(text).filter(Boolean);
  const rows = [...document.querySelectorAll('#mapView .mv-tables section[data-table="timers"] tr.mv-row')];
  const timers = rows.map(text).join('\n');
  const row = rows.find((r) => /Look at the build/.test(text(r)));
  const remove = row && row.querySelector('button.map-act[data-act="remove"]');
  return { status: document.body.dataset.status || '', badges, timers, remove: !!remove && !remove.disabled, removeKey: remove ? remove.dataset.key || '' : '',
    pill: !!document.querySelector('#background > summary') };
}

/* t: { page, call, check, shot, until, sleep } */
async function run(t) {
  const { call, check, shot, until, sleep } = t;
  const c = await oc.open(t);
  if (!c) return;
  const home = (await call('return process.env.AGENT_TOWER_CHAT_HOME || "";').catch(() => '')) || path.join(os.homedir(), '.agent-tower-chat');
  const file = path.join(home, 'plans', `${c.id}.wakeup`);
  const woke = path.join(home, 'plans', `${c.id}.woke`);
  /* What the fake backend recorded of the session: the wake-up's messages and the replies to them. */
  const recorded = () => {
    let events = [];
    try { events = (JSON.parse(fs.readFileSync(path.join(home, 'fake-backend.json'), 'utf8')).sessions[c.id] || {}).events || []; } catch (_) { events = []; }
    return { sent: events.filter((e) => e && e.type === 'userMessage' && String(e.text || '').startsWith(HEAD)).length,
      replies: events.filter((e) => e && e.type === 'text' && String(e.delta || '').includes(WOKE)).length };
  };
  const now = async () => ({ ...await c.f.evaluate(read, WOKE), ...recorded() });
  const when = (ok, ms = 30000) => until(async () => { const r = await now().catch(() => null); return r && ok(r) ? r : null; }, ms, 250);
  try {
    // W1. The conversation has a turn of its own, so that OpenCode keeps it; with no wake-up yet, nothing more comes.
    await c.play([], 'Ready.', 'Get ready for a wake-up.');
    check(!!await c.ended('Ready.'), 'the first turn ends', await c.state().catch(() => null));

    // W2. The plugin's file, due a minute ago; a turn ends, the conversation settles, and the prompt is sent once.
    const at = Date.now() / 1000 - 120;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify({ session: c.id, everyMinutes: 1, prompt: PROMPT, setAt: at, expiresAt: at + 7 * 86400 }));
    await c.play([], 'Second.', 'One more turn.');
    check(!!await c.ended('Second.'), 'a turn ends after the wake-up was set', await c.state().catch(() => null));
    const sent = await when((r) => r.sent >= 1 && r.replies >= 1 && r.status === 'idle', 60000);
    check(!!sent && sent.badges.some((b) => /Scheduled wake-up|定时唤醒/.test(b)),
      'once the conversation has settled, Agent Tower sends the prompt in a message marked Scheduled wake-up, and the conversation answers it', sent || await now());
    let fired = 0;
    try { fired = Number(JSON.parse(fs.readFileSync(woke, 'utf8')).firedAt) || 0; } catch (_) { fired = 0; }
    check(fired > 0 && fired <= Date.now(), 'and records when it was sent, in a file beside the plan', { woke: fs.existsSync(woke) ? fs.readFileSync(woke, 'utf8') : null });
    await shot('opencode-wakeup-00-sent', { features: ['opencode-wakeups'], part: oc.EDITOR,
      expect: 'An OpenCode chat tab: after the reply "Second.", one folded grey line "Scheduled wake-up: Look at the build. ..." with a chevron, then the reply "Woke up and looked at the build."; a "1 scheduled" pill under the message box. No error is shown.' });

    // W3. The map's picture says when it comes next on its card, whole; its Scheduled table lists it, with Remove in its
    //     row; Remove takes it away, and no other message is sent.
    await MAP_DIALOG.graph(c.f);
    const drawn = await until(() => c.f.evaluate(() => {
      const card = [...document.querySelectorAll('#mapView .mv-canvas .gc-card')].find((g) => /Look at the build/.test((g.querySelector('.gc-title') || {}).textContent || ''));
      const meta = card && card.querySelector('.gc-meta');
      return meta ? meta.textContent : null;
    }).catch(() => null), 15000, 250);
    check(!!drawn && /next \d{1,2}:\d{2}$/.test(drawn) && !drawn.includes('\u2026'), "the wake-up's card in the map's picture says when it comes next, not cut off", { drawn });
    await MAP_DIALOG.table(c.f);
    const listed = await when((r) => /Look at the build/.test(r.timers) && r.remove);
    check(!!listed, "the conversation's Agent map lists its wake-up in the Scheduled table, with Remove in its row", listed || await now());
    check(!!listed && /wake-up · every 1m · next \d{1,2}:\d{2}/.test(listed.timers), 'and its row says how often it comes and when it comes next', listed || await now());
    await shot('opencode-wakeup-01-map', { features: ['opencode-wakeups'], part: oc.EDITOR,
      expect: "An OpenCode chat tab with the agent map's tables in the conversation's place: a Scheduled table with the wake-up's row, Look at the build., its details saying wake-up · every 1m · next and a time, and a framed Remove button at the row's right end. No error is shown." });
    if (listed) await c.f.click(`#mapView .mv-tables .map-act[data-act="remove"][data-key="${listed.removeKey}"]`);
    const removed = await until(() => (!fs.existsSync(file) ? true : null), 15000, 200);
    const gone = await when((r) => !/Look at the build/.test(r.timers), 15000);
    check(!!removed && !!gone, 'Remove deletes the wake-up and takes it off the map', gone || await now());
    await MAP_DIALOG.leave(c.f).catch(() => {});
    await sleep(15000);
    const after = await now();
    check(after.sent === 1 && after.replies === 1, 'and the prompt was sent only once', after);
  } finally {
    try { fs.unlinkSync(file); } catch (_) { /* removed */ }
    await c.close();
  }
}

module.exports = { run, read };
