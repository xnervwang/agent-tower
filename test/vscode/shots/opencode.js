// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The pictures of what only an OpenCode conversation has, named opencode-<what>. Each is a shot of
 * test/vscode/readme-shots.js, whose header says what a shot is and what the context `t` gives. The demo conversations
 * run on the chat window test's fake backend with shots/demo-opencode.js, which holds what the pack's OpenCode
 * recorded; no picture should send a message.
 */

/* A made-up profile and its Region, as the handbook's example names them. */
const BEDROCK = { profile: 'my-profile', region: 'us-east-1' };
const setBedrock = (t, v) => t.call(`const c = vscode.workspace.getConfiguration('agentTower.chat');
  await c.update('bedrock.profile', arg.profile, vscode.ConfigurationTarget.Global);
  await c.update('bedrock.region', arg.region, vscode.ConfigurationTarget.Global);
  return true;`, v);

const shots = [
  {
    /* The two settings that connect OpenCode to Amazon Bedrock, in the Settings editor. */
    name: 'opencode-provider',
    async arrange(t) {
      await setBedrock(t, BEDROCK);
      await t.exec('workbench.action.openSettings', '@id:agentTower.chat.bedrock.profile,agentTower.chat.bedrock.region');
      await t.sleep(3000);
      await t.away();
    },
    /* The Settings editor, which recent VS Code opens over the window. */
    async area(t) {
      const box = await t.page.evaluate(() => {
        const e = [...document.querySelectorAll('.settings-editor')].find((x) => x.offsetWidth);
        if (!e) return null;
        const b = e.getBoundingClientRect();
        return { x: b.left, y: b.top, width: b.width, height: b.height };
      });
      return box || t.editor();
    },
    async restore(t) {
      await t.exec('workbench.action.closeActiveEditor').catch(() => {});
      await setBedrock(t, { profile: undefined, region: undefined }).catch(() => {});
    },
  },
];

module.exports = { shots };
