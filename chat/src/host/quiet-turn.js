// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Whether a conversation's turn answered with quiet replies only, from its events, as a chat page's session manager and
 * the conversation host both read it: the reply after the turn's last tool call is a dash or [[quiet]], by the check the
 * page hides such a reply with (src/ui/view-model.js isQuietReply). A turn with no reply after its last call is not
 * quiet. Such a turn leaves nothing to read, so it does not move the conversation's last reply, and the session list
 * does not mark the conversation unread for it.
 */
const { isQuietReply } = require('../ui/view-model');

/* The longest reply text a turn's quiet check keeps; a longer one is not quiet. */
const QUIET_MAX = 64;

/* event(ev) takes each of the conversation's events; quiet() says whether the latest turn has answered with quiet
   replies only so far. */
function createQuietTurn() {
  let reply = '';
  let loud = false;
  return {
    event(ev) {
      if (!ev || typeof ev !== 'object') return;
      if (ev.type === 'turnStart') { reply = ''; loud = false; } else if (ev.type === 'text') {
        reply = `${reply}${typeof ev.delta === 'string' ? ev.delta : ''}`;
        if (reply.length > QUIET_MAX) { reply = ''; loud = true; }
      } else if (ev.type === 'toolCall') { reply = ''; loud = false; }
    },
    quiet: () => !!reply && !loud && isQuietReply(reply),
  };
}

module.exports = { createQuietTurn, QUIET_MAX };
