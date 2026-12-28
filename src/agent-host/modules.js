// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The modules the conversation host runs beside the engines (host.js deps.modules): the supervisors
 * (host-supervisors.js) and the messages between conversations (host-messages.js). They carry out what the VS Code
 * windows carry out otherwise, so that a supervisor goes on and a message gets there with every window closed; the
 * windows then keep only the Supervisor panel and what only a window can do.
 *
 * The host does this only while a window asks it to, with the module request 'modules.run' { on: true }: a window
 * asks when agentTower.chat.runInBackground is on and every agent with conversations on this machine runs in the host
 * (src/supervisors/window.js), and asks { on: false } otherwise. Taking over, the host writes the record of owner.js,
 * which the windows read before each pass; handing back, it stops taking requests, waits for those it carries out, and
 * removes the record. The host keeps the last answer once the windows close, and hands back when it closes.
 *
 * Windows of two builds, or two windows of one build, may judge this differently, and each asks again every step it
 * disagrees with the host. The host keeps each connected window's latest ask, with its build (host.js windowOf), and
 * listens only to the windows of the newest build that has asked (handoff.js newer(); a window whose build is not
 * known counts as older than any that is): an older build's ask is refused while one of those is connected, whichever
 * way it asks, as released builds keep asking. Among the windows it listens to, one that asks it to hand back wins: such
 * a window knows of a conversation the host cannot reach, while one that asks it to take over only knows of none. So
 * two windows that disagree leave it handed back, and it takes over again once the last of them asks so or is gone.
 *
 * The checks of whether a conversation made a request (checks.js) follow the conversations from the start, so a call
 * made before a window asked is still seen; so does the latest reply file beside each plan (host-replies.js).
 *
 * Requests: 'modules.run' { on } -> { running, reason? }, `reason` saying why it is not as asked; 'modules.state' ->
 * { running, engines }.
 *
 * No editor API here.
 */
const crypto = require('crypto');
const owner = require('./owner');
const { createChecks } = require('./checks');
const { createHostSupervisors } = require('./host-supervisors');
const { createHostMessages } = require('./host-messages');
const { createHostReplies } = require('./host-replies');
const { newer } = require('./handoff');
const { sharedHome } = require('../files');

/* Whether build `a` ({ build, installed, version }) ranks above build `b` for the switch: newer by handoff.js, or known
   where `b` is not. */
const above = (a, b) => (a && a.build ? !(b && b.build) || newer(a, b) : false);

/*
 * opts: engines (the engines that run in the host), shared (the shared folder, by default src/files.js sharedHome()),
 * log(line), now(); test seams: confirmMs, pollMs, passMs, claimLaterMs, verifyMs, messagePollMs, pid.
 */
function create(opts = {}) {
  return (api) => {
    const say = (l) => { try { (opts.log || api.log)(l); } catch (_) { /* not logged */ } };
    const shared = opts.shared || sharedHome();
    const file = owner.fileOf(shared);
    const self = { pid: opts.pid || process.pid, instanceId: crypto.randomBytes(8).toString('hex') };
    const engines = (opts.engines || ['opencode']).slice();
    const checks = createChecks(api, { engines, confirmMs: opts.confirmMs, pollMs: opts.pollMs, log: say });
    /* Every conversation's latest reply beside its plan, whether or not a window shows it. */
    const replies = createHostReplies(api, { log: say });
    const supervisors = createHostSupervisors(api, { checks, engines, shared, log: say, now: opts.now, passMs: opts.passMs });
    const mail = createHostMessages(api, { checks, home: shared, log: say, now: opts.now, claimLaterMs: opts.claimLaterMs, verifyMs: opts.verifyMs, pollMs: opts.messagePollMs });
    let running = false;
    let turn = Promise.resolve();

    /* One change at a time, in the order asked. */
    const queue = (fn) => { const p = turn.then(fn); turn = p.catch(() => {}); return p; };

    const run = () => queue(async () => {
      if (running) return { running: true };
      let mine = false;
      try { mine = owner.take(file, self); } catch (e) { return { running: false, reason: String((e && e.message) || e).slice(0, 200) }; }
      if (!mine) return { running: false, reason: 'another conversation host holds the record' };
      running = true;
      say('host modules: the conversation host carries out the supervisors\' requests and the messages between conversations');
      mail.start();
      await supervisors.start();
      return { running: true };
    });
    const handBack = () => queue(async () => {
      if (!running) { try { owner.give(file, self); } catch (_) { /* gone */ } return { running: false }; }
      running = false;
      await Promise.all([supervisors.stop(), mail.stop()]);
      try { owner.give(file, self); } catch (e) { say(`host modules: the record could not be removed: ${(e && e.message) || e}`); }
      say('host modules: handed back to the windows');
      return { running: false };
    });

    /* Each connected window's latest ask, by its connection: { on, build, live }. */
    const asks = new Map();
    const steer = (args, who) => {
      const on = !!(args && args.on === true);
      const w = who && who.window;
      if (!w) return on ? run() : handBack();
      asks.set(w.id, { on, build: w.build, live: w.live });
      for (const [k, a] of asks) { let up = false; try { up = a.live() === true; } catch (_) { up = false; } if (!up) asks.delete(k); }
      const all = [...asks.values()];
      const heard = all.filter((a) => !all.some((b) => above(b.build, a.build)));
      const mine = asks.get(w.id);
      if (!heard.includes(mine)) {
        return queue(() => ({ running, ...(on !== running ? { reason: 'a window of a newer build of Agent Tower decides this' } : {}) }));
      }
      if (on && heard.some((a) => !a.on)) {
        return handBack().then((r) => ({ ...r, reason: 'another window asks the conversation host to hand back' }));
      }
      return on ? run() : handBack();
    };

    const subs = [
      api.handle('modules.run', steer),
      api.handle('modules.state', () => ({ running, engines })),
    ];

    return {
      running: () => running,
      /* While the supervisors' keeper has a temporary conversation to count down or delete (host-supervisors.js). */
      holdsHost: () => supervisors.holdsHost(),
      onHoldsHost: (fn) => supervisors.onHoldsHost(fn),
      supervisors,
      messages: mail,
      checks,
      dispose() {
        for (const s of subs) s.dispose();
        running = false;
        try { supervisors.dispose(); } catch (_) { /* gone */ }
        try { mail.dispose(); } catch (_) { /* gone */ }
        checks.dispose();
        replies.dispose();
        try { owner.give(file, self); } catch (_) { /* left for the windows to find dead */ }
      },
    };
  };
}

module.exports = { create };
