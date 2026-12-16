// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex turn stopped for biology, for cybersecurity or for an agent Codex could not confirm was following your
 * instructions is told by the banner over the message box alone: Codex's page draws no error row for it in the log
 * (src/engines/codex/mapper.js errorOf `banner`, chat/src/ui/view-model.js). Other errors, a stop by Auto-review for
 * too many denied requests among them, keep their row.
 */
const path = require('path');

module.exports = async ({ eq, root }) => {
  const { errorOf } = require(path.join(root, 'src', 'engines', 'codex', 'mapper.js'));
  const vm = require(path.join(root, 'chat', 'src', 'ui', 'view-model.js'));
  const bannered = (err) => errorOf(err).banner === true;
  eq([
    bannered({ message: 'This content was flagged for possible cybersecurity risk.', codexErrorInfo: 'cyberPolicy' }),
    bannered({ message: 'This content was flagged for possible biological risk.', codexErrorInfo: 'other' }),
    bannered({ message: JSON.stringify({ error: { code: 'bio_policy', message: 'Limited.' } }), codexErrorInfo: null }),
    bannered({ message: 'Chat ended as a precaution.', codexErrorInfo: 'misalignmentPolicyViolation' }),
    bannered({ message: 'Too many denied requests.', codexErrorInfo: 'tooManyDenials' }),
    bannered({ message: 'The server is overloaded.', codexErrorInfo: 'serverOverloaded' }),
    bannered({ message: 'Something failed.', codexErrorInfo: { httpConnectionFailed: { httpStatusCode: 502 } } }),
  ], [true, true, true, true, false, false, false],
  'a stop for cybersecurity, for biology (by its message, or Codex\'s bio_policy JSON) or for a misaligned agent is told by its banner; Auto-review\'s stop, a busy server and a failed connection are not');

  const rows = (error) => vm.reduceAll([{ type: 'turnStart', turnId: 't1', at: 1 }, { type: 'turnEnd', turnId: 't1', reason: 'error', at: 2, error }], vm.initialState(), 3)
    .items.filter((it) => it.kind === 'notice').map((it) => [it.level, !!it.turnError]);
  eq([
    rows(errorOf({ message: 'This content was flagged for possible cybersecurity risk.', codexErrorInfo: 'cyberPolicy' })),
    rows(errorOf({ message: 'This content was flagged for possible biological risk.', codexErrorInfo: 'other' })),
    rows(errorOf({ message: 'Chat ended as a precaution.', codexErrorInfo: 'misalignmentPolicyViolation' })),
    rows(errorOf({ message: 'Too many denied requests.', codexErrorInfo: 'tooManyDenials' })),
    rows(errorOf({ message: 'Something failed.', codexErrorInfo: 'other' })),
  ], [[], [], [], [['error', true]], [['error', true]]],
  'the turn\'s end draws no error row in the log for a stop its banner tells, and keeps it for any other error');
};
