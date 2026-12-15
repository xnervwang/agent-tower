// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The ConfigOption of src/engines/contract.js says what Codex's mode option carries: the reasons a choice is greyed
 * are the ones the engine gives (src/engines/codex/permission-picks.js), a value may be `listed: false`, there is no
 * Managed kind or autoReview flag, and the option follows the mode picked last on this machine (opts.keptMode()).
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, root }) => {
  const contract = fs.readFileSync(path.join(root, 'src', 'engines', 'contract.js'), 'utf8');
  const picks = fs.readFileSync(path.join(root, 'src', 'engines', 'codex', 'permission-picks.js'), 'utf8');
  const typedef = (contract.match(/@typedef \{\{ id: string, name: string, value: string, values: Array<\{[\s\S]*?\}\} ConfigOption/) || [''])[0];
  const after = contract.slice(contract.indexOf('} ConfigOption'), contract.indexOf('*/', contract.indexOf('} ConfigOption')));
  eq(!!typedef, true, 'contract.js has the ConfigOption typedef');

  const reasons = [...picks.matchAll(/^const BY_[A-Z]+ = '([a-z]+)';$/gm)].map((m) => m[1]).sort();
  const listed = ((typedef.match(/disabledBy\?: ([^,]+),/) || ['', ''])[1].match(/'([a-z]+)'/g) || []).map((s) => s.slice(1, -1)).sort();
  eq(listed, reasons, 'the disabledBy values of the typedef are the reasons permission-picks.js gives');
  eq(reasons.every((r) => after.includes(`'${r}'`)), true, 'the note after the typedef says what each reason means');

  eq(/listed\?: false/.test(typedef), true, 'a value may be listed: false');
  eq(/managed|autoReview/.test(typedef + after), false, 'neither a Managed kind nor an autoReview flag is described');
  eq(/keptMode\(\)/.test(after) && /_keptModeChanged/.test(after), true, 'the note says the option follows the mode kept on this machine');
};
