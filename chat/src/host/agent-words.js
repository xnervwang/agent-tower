// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The words the window says about a conversation's agent, by engine id (src/engines/registry.js): its name where one
 * goes in a sentence, and neutral words for an engine the registry does not know, which is no agent's in particular.
 *
 *   agentName(engine)              the display name; '' for an engine not known
 *   agentOrThis(engine)            the display name; 'This agent' for one not known, as a refusal or a failure begins
 *   exportAgent(engine)            whose replies an exported transcript shows: the display name; 'Agent' for one not known
 *   newConversation(engine)        the page menu's Start a new ... conversation; no name for one not known
 *   startingConversation(engine)   the status bar's Starting a new ... conversation; no name for one not known
 *   instructionsName(engine)       the instructions file its menu entry names; 'instructions file' for one not known
 *
 * No editor API here.
 */
const engineRegistry = require('../../../src/engines/registry');

const agentName = (engine) => engineRegistry.labelOf(engine);
const agentOrThis = (engine) => agentName(engine) || 'This agent';
const exportAgent = (engine) => agentName(engine) || 'Agent';
const named = (engine) => (agentName(engine) ? `${agentName(engine)} ` : '');
const newConversation = (engine) => `Start a new ${named(engine)}conversation`;
const startingConversation = (engine) => `Starting a new ${named(engine)}conversation`;
const instructionsName = (engine) => (engineRegistry.byId(engine) || {}).instructions || 'instructions file';

module.exports = { agentName, agentOrThis, exportAgent, newConversation, startingConversation, instructionsName };
