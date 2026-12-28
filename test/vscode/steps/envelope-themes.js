// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

module.exports = {
  order: 80,
  window: 'main',
  needs: ['conversation-dots'],
  run: (context) => { with (context) return (async () => { 'use strict';
    needs('conversation-dots');
    await showConversations();
    const inTheme = async (name, glyph) => {
      await theme(name);
      const wrong = await until(async () => { const x = await dotsWrong(glyph); return x.length ? null : x; }, 15000, 500) || await dotsWrong(glyph);
      check(!wrong.length, `in ${name} each row with a reply not read ends with the bell ${glyph}, and the dots take that theme's green and red`, wrong);
    };
    const said = (name, glyph) => ({ expect: `The Conversations view in the ${name} theme. The four rows with a reply not read end with a bell (Stopped with a reply not read has one again, as the script marked it unread after the step before), drawn as a golden bell where the machine has a colour emoji font, and otherwise as an outline (the text is the character the window test checks), easy to see on the ${name !== THEMES.dark ? 'light' : 'dark'} background, not a white or faint emoji; the dots are the theme's colours: green, filled for running a turn and hollow for only background work left, and a filled red one on At a permission prompt; the stopped rows have none.` });
    await inTheme(THEMES.light, TEXT);
    await look('envelope-light', said(THEMES.light, TEXT), pane('agentTower.conversations'));
    await inTheme(THEMES.hcLight, TEXT);
    await look('envelope-high-contrast-light', said(THEMES.hcLight, TEXT), pane('agentTower.conversations'));
    await inTheme(THEMES.dark, COLOUR);
    await look('envelope-dark', said(THEMES.dark, COLOUR), pane('agentTower.conversations'));
  })(); },
};
