# Chat pages

Agent Plus opens conversations of three agents in its own chat page, each run by its own program:

- **OpenCode**, through OpenCode's server, with the models of the providers OpenCode has connected.
- **Claude Code**, through the `claude` program, which loads its own settings, instructions files, hooks, skills and plugins as it does in Claude Code's panel.
- **Codex**, through `codex app-server`, with Codex's own configuration.

Start one with **New OpenCode Conversation**, **New Claude Code Conversation** or **New Codex Conversation** in the Command Palette. **New Conversation** starts one with the agent `agentPlus.chat.engine` names.

A conversation that Claude Code's or Codex's own panel has open is not opened here as well, so that one conversation is never run by two programs at once.

## Channels

`agentPlus.chat.claude.channels` and `agentPlus.chat.codex.channels` list the ways to start each program. A channel has a name, the program to start (empty for the one on PATH or in the program's own VS Code extension), arguments put before Agent Plus's own, and environment variables. New conversations use the first; the message box shows the channel of a conversation when there is more than one.

For example, a Claude Code channel on Amazon Bedrock:

```json
{ "name": "Bedrock", "env": { "CLAUDE_CODE_USE_BEDROCK": "1", "AWS_PROFILE": "my-profile", "AWS_REGION": "us-east-1" } }
```

## Sign in

**Sign In to Claude Code or Codex** runs the program's own sign-in (`claude auth login`, `codex login`) in a terminal, with the channel's program, arguments and environment. The program keeps the account where it always does; Agent Plus never sees its tokens.

## Settings

The settings that start with `agentPlus.chat.` are listed in [Settings and commands](settings.md#settings).

## Commands

The commands of the chat pages are listed in [Settings and commands](settings.md#commands).
