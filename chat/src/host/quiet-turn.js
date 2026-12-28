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
/* The marker of a quiet reply, which a streamed reply spells out a few characters at a time. */
const QUIET_MARK = '[[quiet]]';

/* event(ev) takes each of the conversation's events; quiet() says whether the latest turn has answered with quiet
   replies only so far; mayBeQuiet() also returns true while the reply so far is a prefix of [[quiet]], as it is
   between the pieces of a streamed [[quiet]]. */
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
    mayBeQuiet: () => !!reply && !loud && (isQuietReply(reply) || (!!reply.trimStart() && QUIET_MARK.startsWith(reply.trimStart()))),
  };
}

module.exports = { createQuietTurn, QUIET_MAX, QUIET_MARK };
