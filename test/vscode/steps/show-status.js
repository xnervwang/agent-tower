// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

module.exports = {
  order: 840,
  window: 'main',
  needs: [],
  run: (context) => { with (context) return (async () => { 'use strict';
    await exec('agentTower.showStatus');
    const said = await until(() => {
      const f = walk(path.join(profile.user, 'logs')).filter((x) => /Agent Tower\.log$/.test(x)).sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)[0];
      const text = f ? fs.readFileSync(f, 'utf8') : '';
      return /Agent Tower \d+\.\d+\.\d+: protocol 1, accepts 1/.test(text) && /Source codex: Codex, from standin\.window-test-source/.test(text) && text;
    }, 10000, 300);
    check(!!said && /Workspace trusted: yes/.test(said) && /Extensions using it: standin\.window-test-source 0\.0\.1 \(protocol 1\)/.test(said)
      && /Token mode: All features \(agentTower\.tokenMode\)/.test(said) && said.includes(`plans in ${profile.plans}`),
    'Show Status writes the version, trust, the extensions using it, the token mode and each agent with its plans folder to the Agent Tower output', said && said.split('\n').filter((l) => /^(Agent Tower|Workspace|Extensions|Token|Source|In front|Answers)/.test(l)));
    const shown = await until(() => page.evaluate(() => { const o = document.querySelector('.part.panel .output-view, .part.panel [id="workbench.panel.output"]'); return !!o && !!o.offsetParent; }), 10000, 300);
    check(!!shown, 'and opens the Output panel');
    /* The Output view keeps its last line in view, and in a short window that is all that shows under the editor. */
    const roomy = await page.evaluate(() => { const e = document.getElementById('workbench.parts.editor'); return !e || e.offsetHeight < 40; });
    if (!roomy) { await exec('workbench.action.toggleMaximizedPanel'); await sleep(500); }
    await look('show-status', { expect: 'The Output panel, maximized, with Agent Tower chosen. What it shows is what Show Status wrote: first the Agent Tower version and protocol, Workspace trusted: yes, the extension using it, the token mode, the answers folder, the messages folder, the conversation in front, the source codex with its plans folder and the session list, then lines starting Claude Code: and Codex: from the chat pages\' engines, among them the Codex work plan\'s and its plans folder; the first lines may be scrolled above the picture, so that only the later ones show.' },
      page.locator('#workbench\\.parts\\.panel'));
    if (!roomy) { await exec('workbench.action.toggleMaximizedPanel'); await sleep(300); }
  })(); },
};
