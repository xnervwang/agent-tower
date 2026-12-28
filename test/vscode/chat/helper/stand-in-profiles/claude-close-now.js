// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A profile of the stand-in claude program (../claude-stand-in.js) for test/vscode/chat/lib/claude-close-now.js: the
   program sends reports (feedback_mode post) and answers submit_feedback by the report's words: one whose words hold
   "refuse" it does not take, giving the words back in its reason (unavailable_reason), so that the error the page's
   host says shows they reached it; any other it takes, with FEEDBACK_ID. Every other request is left to the
   defaults. */
const FEEDBACK_ID = 'fb-close-now-1';

function control(request, defaults) {
  if (request.subtype === 'initialize') return { ...defaults(request), feedback_mode: { kind: 'post' } };
  if (request.subtype === 'submit_feedback') {
    const words = String(request.description || '');
    return /refuse/.test(words) ? { unavailable_reason: `Not taken: ${words}` } : { feedback_id: FEEDBACK_ID };
  }
  return undefined;
}

module.exports = { control, FEEDBACK_ID };
