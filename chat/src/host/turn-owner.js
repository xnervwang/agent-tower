// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Whose turn a conversation's events show, as a chat page's session manager and the conversation host both keep it
 * (lastTurnByUser). Messages from another conversation, the notices and hand-offs a supervisor gets (src/notices.js),
 * and the messages Agent Tower's timers send (a wake-up's, a scheduled task's: chat/src/timer-line.js) are not the user's, nor is a synthetic message a scheduled prompt or another
 * session sent; a turn that had such a message and none from the user is not the user's. Claude Code's word to the
 * model that a background task ended, and a subagent's report, leave the turn the user's: both carry on work the user
 * asked for (docs/protocol.md, lastTurnByUser). A message that comes before its turnStart, as Codex sends it, counts in
 * the turn that starts next.
 *
 * A message a supervisor sends for the user is the user's, but a turn whose only messages of the user's are such
 * messages is also the supervisor's (lastTurnBySupervisor): the notifications do not tell the user of its reply.
 */
const { supervisorOf, senderOf, taskNoticeOf } = require('../ui/view-model');
const { isNotice } = require('../notices');
/* The messages a wake-up or a scheduled task sends: their timer's, not the user's. */
const { WAKEUP_HEAD, startsAsTimer } = require('../timer-line');

/* The origins of a synthetic message that starts a turn not the user's: a scheduled prompt, an event from outside the
   conversation, another conversation's message, and what a subagent sent while it ran. A subagent's report is not one
   of them. */
const OTHER_ORIGINS = Object.freeze(['scheduled', 'peer', 'event', 'subagent-message']);

/* Whose userMessage event `ev` is: 'user'; 'other' for a message that is not the user's; 'task' for Claude Code's word
   that a background task ended; '' for another synthetic message. */
function messageOwner(ev) {
  if (ev.synthetic === true) return OTHER_ORIGINS.includes(ev.origin) ? 'other' : '';
  if (taskNoticeOf(ev.text)) return 'task';
  if (senderOf(ev.text)) return 'other';
  const woke = startsAsTimer(ev.text);
  return woke || (!supervisorOf(ev.text) && isNotice(ev.text)) ? 'other' : 'user';
}

/* event(ev, { stopped }) takes each event and returns messageOwner's answer for a userMessage ('' for the rest);
   `stopped`, when given, says whether no turn runs, which it otherwise tells from turnStart and turnEnd. byUser() says
   whether the latest turn is the user's; answered() makes it the user's, as a question card the user answered does.
   bySupervisor() says whether a supervisor's message for the user is in the latest turn and nothing the user typed or
   answered is. */
function createTurnOwner() {
  let user = false;
  let other = false;
  let relayed = false;
  let typed = false;
  let early = false;
  let running = false;
  const fresh = () => { user = false; other = false; relayed = false; typed = false; };
  return {
    event(ev, { stopped } = {}) {
      if (!ev || typeof ev !== 'object') return '';
      if (ev.type === 'turnStart') {
        running = true;
        if (early) early = false; else fresh();
        return '';
      }
      if (ev.type === 'turnEnd') { running = false; early = false; return ''; }
      /* A message held behind the running turn is in no turn yet: the one that takes it up says so. */
      if (ev.type !== 'userMessage' || ev.held === true) return '';
      const owner = messageOwner(ev);
      if (ev.synthetic !== true && (stopped === undefined ? !running : stopped) && !early) { early = true; fresh(); }
      if (owner === 'other') other = true;
      else if (owner === 'user') {
        user = true;
        if (supervisorOf(ev.text)) relayed = true; else typed = true;
      }
      return owner;
    },
    answered: () => { user = true; typed = true; },
    byUser: () => !(other && !user),
    bySupervisor: () => relayed && !typed,
  };
}

module.exports = { messageOwner, createTurnOwner, WAKEUP_HEAD };
