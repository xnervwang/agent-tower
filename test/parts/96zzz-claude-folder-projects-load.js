// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Listing the conversations of a folder with thousands of Claude Code projects below it, as a home's .claude folder
 * has from every conversation started in a folder under it (src/engines/claude/sessions.js folderProjects): each
 * project is found once, under both forms of the folder's path, in well under a second.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root }) => {
  const sessions = require(path.join(root, 'src', 'engines', 'claude', 'sessions.js'));
  const config = tmp('claude-many-projects');
  const folder = path.join(tmp('home'), '.claude');
  const projects = path.join(config, 'projects');
  fs.mkdirSync(projects, { recursive: true });
  const N = 4000;
  fs.mkdirSync(path.join(projects, sessions.projectName(folder)));
  for (let i = 0; i < N; i++) fs.mkdirSync(path.join(projects, sessions.projectName(path.join(folder, 'scratch', `job-${i}`))));
  fs.mkdirSync(path.join(projects, sessions.projectName(`${folder}-other`)));
  fs.mkdirSync(path.join(projects, sessions.projectName('/elsewhere/x')));
  const env = { ...process.env, CLAUDE_CONFIG_DIR: config };
  const start = Date.now();
  const found = sessions.folderProjects(folder, { env, realpath: () => `/alias${folder}` });
  const took = Date.now() - start;
  eq(found.length, N + 2, 'the folder\'s own project, the 4000 below it and the one beside it whose name begins the same way');
  eq(new Set(found.map((f) => f.dir)).size, found.length, 'each once');
  eq(took < 1000, true, `in well under a second (${took} ms)`);
};
