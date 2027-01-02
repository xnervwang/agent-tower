# Antigravity

After you [install and sign in to Antigravity CLI (`agy`)](antigravity-setup.md), start a conversation with Google's Antigravity agent on the same [chat page](chat.md) you use for Claude Code, Codex and OpenCode. Agent Tower runs `agy acp`, the CLI's built-in server that talks to editors over the Agent Client Protocol (ACP). See [Work plans and supervisors in Antigravity](antigravity-work-plan.md).

## Start an Antigravity conversation

The **New** bar at the top of the **Conversations** sidebar shows the agent for your next conversation. The agent's logo has the tooltip `Choose the agent of a new conversation`. Click the logo, pick **Antigravity**, then click **New in tab** or **New in sidebar**. See [Start a conversation](chat.md#start-a-conversation). In an Antigravity conversation, type `/new` to start another Antigravity conversation in an editor tab, whatever agent the **New** bar shows.

Until you pick an agent on the **New** bar, the bar follows the setting `agentTower.chat.engine`. With `auto`, the default, it shows the first agent whose program Agent Tower finds, in this order: Claude Code, Codex, Antigravity, OpenCode.

An Antigravity conversation in a window with several workspace folders can work in all of them.

## When Agent Tower starts and stops agy

By default, `agentTower.chat.runInBackground` is on, and Agent Tower runs one `agy acp` in its background process for all VS Code windows on the machine. A turn keeps running when you close its tab. See [Conversations in the background](background.md). If you turn the setting off, each window runs its own `agy acp`.

| When | What Agent Tower does |
| --- | --- |
| It first needs `agy`, such as when you open or start an Antigravity conversation | Starts `agy acp --disable-telemetry` with the program, arguments and environment variables of the first [channel](antigravity-setup.md#choose-how-agy-starts) |
| 10 minutes pass with no Antigravity conversation open (see below) | Stops `agy` |
| `agy` exits while Antigravity conversations are open | Starts it again after 1 second. Each time a restarted `agy` exits within a minute, the next wait doubles, up to 5 minutes |
| You change `agentTower.chat.antigravity.channels` | Stops `agy` once all running Antigravity turns finish; the next use starts it with the new settings. While it waits, Antigravity chat tabs show a notice with a **Restart now** button above the message box: `Agent Tower restarts agy once no Antigravity conversation is running a turn, so that agy uses the channels that changed. Restart now stops those turns in every Antigravity conversation, not only this one.` That button interrupts the running turns so `agy` restarts at once. Changing the channels back clears the notice, and `agy` keeps running |

The Conversations view refreshes about once a minute, but a refresh does not count as an open conversation or keep `agy` running. The background process releases a conversation once no tab has shown it for 30 minutes and no turn is running in it. `agy` stops 10 minutes later, about 40 minutes after you close the last Antigravity tab.

While `agy` is stopped, the Conversations view still shows the Antigravity conversations from its last refresh. Opening a new or existing Antigravity conversation in Agent Tower restarts `agy`. The view then includes any conversation you started in `agy` itself in a terminal.

For an existing Antigravity conversation, the chat page shows the earlier messages that `agy` sends back.

## Models, effort and mode

The models you can choose on the chat page depend on the Google account or API key you use to sign in to `agy`. For each model, `agy` offers effort levels that control how much the model reasons before it answers (over ACP, `agy` calls them thinking levels). Under the message box, the model button shows the model name and current effort side by side. Click it to open the model list and choose a different level. The `/effort` command opens the same list with keyboard focus on the effort levels.

The mode picker next to the send button lists the modes `agy` offers: Default, Accept edits, Auto and Plan. When you open the mode picker, each mode's description appears under its name. Press Shift+Tab in the message box to switch to the next mode. What you choose in either picker during a turn applies from your next message.

Agent Tower names an Antigravity model `antigravity/<model>`, where `<model>` is the ID from `agy`. New Antigravity conversations start with the model and the effort you used last, or with `agentTower.chat.antigravityNewConversationModel` (an ID from `agy`, without `antigravity/`) and `agentTower.chat.antigravityNewConversationEffort` where you set them: [Model and effort of new conversations](chat.md#model-and-effort-of-new-conversations). **Agent Tower: Choose Model for New Conversations** lists the models of every agent and sets the first of the two to the Antigravity model you pick.

## Messages sent while a turn runs

In Claude Code and OpenCode conversations, a message you send during a turn is [held as `Queued`](chat.md#messages-sent-while-a-turn-runs) until the turn ends. In an Antigravity conversation, `agy` has 10 seconds to end the turn once Agent Tower sends it your stop request.

| When you send it | What happens to the message |
| --- | --- |
| Before you stop the turn | Your message goes to `agy`, joins the running turn and appears on the chat page at once. `agy` ends the turn when it has answered every message it took in. |
| During those 10 seconds, while the turn is still running | Starts the next turn |
| After those 10 seconds, if `agy` has not ended the turn | Waits until Agent Tower restarts `agy` (see below) |

If `agy` hasn't ended the turn by then, Agent Tower ends it. The conversation shows `agy did not stop the turn within 10 seconds, so it was ended here.` Agent Tower restarts `agy` as soon as no other Antigravity conversation using that `agy` is running a turn. By default, all VS Code windows share the same `agy` in Agent Tower's background process. With `agentTower.chat.runInBackground` off, each window runs its own `agy`.

## Skills

agy loads a skill by reading its `SKILL.md`, so that read's row is `Skill` and the skill's name, as on a Claude Code page ([Which skills a turn used](chat.md#which-skills-a-turn-used)).

## Delete an Antigravity conversation

With `agy` 1.5.19 or later, choose **Delete...** on a row in the **Conversations** sidebar and confirm. Agent Tower [deletes archived conversations on its own](archive-and-delete.md) after `agentTower.sessions.deleteAfterDays` days. You need `agy` 1.5.19 or later for [temporary](temporary-conversations.md) conversations. Agent Tower deletes them a few minutes after you close them. Start one with **Agent Tower: New Temporary Conversation**, ask a [supervisor](supervisor.md) for one, or turn on the hourglass beside **New** and choose **New in tab** or **New in sidebar**. If the conversation is already open, use **Make Temporary...** in its row menu.

Agent Tower runs `agy conversations clean --yes <id>` with the program, arguments and environment variables from the first channel in `agentTower.chat.antigravity.channels`. It deletes only conversations saved in `~/.gemini/antigravity-cli/conversations`, not the app's conversations in `~/.gemini/antigravity`. `agy` deletes the conversation and its subagents, and Agent Tower removes the conversation's work plan files. You keep artifact files such as implementation plans and walkthroughs. If another Antigravity CLI or app process has the conversation open, you see `Couldn’t delete “<title>”: Antigravity CLI left it in place, as it leaves a conversation another Antigravity CLI or app process has open:` followed by what `agy` printed.

You see that message as soon as `agy conversations clean` finishes. You can delete a conversation as soon as you close its tab. For each deletion attempt, Agent Tower closes the conversation in its own `agy acp` process if that process still has it open, then runs the command once. Starting with `agy` 1.6.7, the command also skips conversations marked `active` in the summary database. That release uses the mark only while another `agy` process has the conversation open. In that case, the message ends with the output from `agy`: `No conversations matched. Skipped 1 conversation(s) locked or marked active in summaries.` If the command fails, you see `Couldn’t delete “<title>”: Antigravity CLI could not delete it: it exited with code <n>:` followed by what `agy` printed.

With an older `agy`, **Delete...** stays in the row menu but deletes nothing. With 1.5.18, for example, choosing it shows `Couldn’t delete “<title>”: <reason>` instead of asking you to confirm. The reason is `Antigravity CLI 1.5.18 cannot delete conversations; update it to 1.5.19 or later`. The notification's **How to Update** button opens the manual's instructions for updating Antigravity CLI. Archived rows stay. Point to one to see `Not deleted automatically: <reason>` instead of a countdown. The hourglass is disabled and its tooltip says `Antigravity cannot start temporary conversations: <reason>`, and **Make Temporary...** isn't in the row menu. A supervisor that asks for a temporary Antigravity conversation gets `Not done:` followed by the reason. If Agent Tower can't read the version, the same limits apply and the reason is `Antigravity CLI deletes conversations only from 1.5.19 on, and the version of the one here could not be read`. Run `agy update` in a terminal (see [Update Antigravity CLI](antigravity-setup.md#update-antigravity-cli)). The **Conversations** sidebar checks the version when it lists conversations, at most once every 30 seconds.

## Account and usage

With `agy` 1.5.22 or later, the **Conversations** sidebar shows an Antigravity block in [`Account & usage`](conversations.md#account--usage). The blocks appear in the order Claude Code, Codex, Antigravity, OpenCode. Each group of models in `agy` has its own limits. A limit gets its own bar when `agy` reports both how much is left and when it resets. The bar uses the name `agy` gives the limit, such as `Weekly Limit Remaining`. When `agy` reports limits for more than one group, the name starts with the group name and a middle dot, as in `Gemini Models · Weekly Limit Remaining`. The fill and percentage show how much is left, with the reset time below the bar. A bar is full when nothing has been used, turns amber when 20% or less is left and turns red when none is left. Point to a bar to see what `agy` reports: the group name, the models in that group and the limit window, such as `weekly`.

Google added `agy usage` in Antigravity CLI 1.5.22. Agent Tower runs `agy usage --json` with the program, arguments and environment variables from the first channel in `agentTower.chat.antigravity.channels`, as it does for `agy conversations clean`. The command reports 0 turns and 0 tokens because it does not start a model turn. Agent Tower reads the limits the first time you show the **Conversations** sidebar. After each Antigravity turn ends, it checks again once at least 10 seconds have passed since the last reading. A change to `agentTower.chat.antigravity.channels` triggers an immediate check. With `agentTower.chat.runInBackground` off, a sidebar refresh also fetches the limits if the current values are at least a minute old.

With an older `agy`, or if Agent Tower can't read its version, you won't see the Antigravity block. The same applies if the command fails, reports no limits or times out. Agent Tower stops the command if it's still running after 30 seconds. If you sign in with a Gemini API key, [`agy usage` isn't available](https://antigravity.google/docs/cli/commands/usage/). Agent Tower writes the reason to its log once without showing a message.

## Settings

| Setting | Default | What it does |
| --- | --- | --- |
| `agentTower.chat.antigravity.channels` | `[{"name": "Antigravity"}]` | Ways to start `agy`, each with a program, arguments and environment variables: [Choose how agy starts](antigravity-setup.md#choose-how-agy-starts) |
| `agentTower.chat.engine` | `auto` | Until you pick an agent on the **New** bar, `antigravity` selects Antigravity there, and `auto` the first agent whose program Agent Tower finds: [Start an Antigravity conversation](#start-an-antigravity-conversation) |
| `agentTower.chat.antigravityNewConversationModel` | empty | The model new Antigravity conversations start with, an ID from `agy`; empty for the one you used last: [Model and effort of new conversations](chat.md#model-and-effort-of-new-conversations) |
| `agentTower.chat.antigravityNewConversationEffort` | empty | The effort new Antigravity conversations start with; empty for the one you used last with the model: [Model and effort of new conversations](chat.md#model-and-effort-of-new-conversations) |
| `agentTower.chat.runInBackground` | `true` | Runs `agy` in Agent Tower's background process, which the windows on the machine share; off, each window runs its own `agy`: [When Agent Tower starts and stops agy](#when-agent-tower-starts-and-stops-agy) |
| `agentTower.chat.tellAntigravityYourTimeZone` | `true` | Tells Antigravity's model your time zone when it differs from that of the machine `agy` runs on. Applies only in the Custom [token mode](token-costs.md) |

## Commands

In the **Command Palette**, each command title starts with `Agent Tower: `. [Commands](settings.md#commands) lists which commands are in the **Command Palette** and where else you can use each one.

| Command | What it does |
| --- | --- |
| **New Antigravity Conversation** | Starts an Antigravity conversation in an editor tab, whatever agent the **New** bar shows: [Start an Antigravity conversation](#start-an-antigravity-conversation) |
| **Sign In to an Agent** | Choose Antigravity to run `agy acp --login` in a terminal for the channel you pick. If `agy` is already signed in on that channel, a notification tells you so and offers **Sign In Again**: [Sign in](antigravity-setup.md#sign-in) |
| **Show Status** | Shows the `agy` Agent Tower found, whether `agy acp` runs in this window and whether `agy` asks for a sign-in: [Check that it works](antigravity-setup.md#check-that-it-works) |
| **Show MCP Servers** (also `/mcp`) | A Model Context Protocol (MCP) server gives the agent tools. Type `/mcp` in an Antigravity conversation, or run the command while that conversation is in front: Agent Tower runs `agy mcp list` in that conversation's working folder with the first channel's program, arguments and environment variables, and shows its output, which covers only `~/.gemini/config/mcp_config.json`. Below that output, Agent Tower names the MCP servers of plugins that `agy plugin list --json` reports as enabled, and those in the folder's `.agents/mcp_config.json`. If Agent Tower finds no `agy`, or a command fails or runs for more than a minute, it says why. To add a server, run `agy mcp add` in a terminal |

## Limits

- Over ACP, `agy` doesn't let you rename an Antigravity conversation or rewind it to an earlier message. No rename item appears in the chat tab's right-click menu, the page menu or the row menu in the **Conversations** sidebar; the row has no pencil button, and pressing F2 on it does nothing. You need `agy` 1.5.19 or later to [delete an Antigravity conversation](#delete-an-antigravity-conversation).
- An Antigravity conversation's [scheduled tasks](scheduled-tasks.md) run only while VS Code is open. Its model can't request a task.
- With `--sandbox` in a channel's `args`, or in Auto mode, `agy` runs the model's commands in its [terminal sandbox](https://antigravity.google/docs/sandbox), including the work plan plugin's commands to message another conversation, pass on a supervisor's request, or change the work plan (`plan-row.js`). On Windows, these commands fail because the sandbox blocks writes to `~/.agent-work-plan` or `~/.gemini`; in one Windows test in Default mode with `--sandbox`, `agy` did not ask to rerun them outside the sandbox. On macOS, the commands can't start because `~/.agent-tower/bin/run-node` fails with `operation not permitted`; in Auto mode, `agy` retries the same command outside the sandbox and asks for permission before messaging another conversation or passing on a supervisor's request. `agy`'s sandbox documentation says `--sandbox` turns on the sandbox for the session: in Auto mode, `agy` evaluates requests to run commands outside the sandbox; in other modes, it asks for your permission first. If you add `--sandbox` to a channel's `args` and use Auto mode for the conversation, `agy` should still evaluate those requests, but the documentation doesn't cover this combination and it hasn't been tested with Agent Tower.
- The **Conversations** sidebar lists only the conversations Antigravity CLI keeps in `~/.gemini/antigravity-cli`. The Antigravity app and Antigravity IDE store theirs elsewhere.
- Versions of `agy` before 1.5.15 delete all but your 500 most recent saved conversations each time they start, regardless of what you pin or archive in Agent Tower. With versions before 1.5.20, you also see conversations saved by other apps, such as the Antigravity desktop app, but you can't continue them. Agent Tower warns you once for each `agy` version before 1.5.20 that you use. See [Update Antigravity CLI](antigravity-setup.md#update-antigravity-cli).
- `agy` doesn't remember **Allow in this project** for an MCP tool, such as `set_status` from the work plan plugin's MCP server: it asks again in the next turn.
- An Antigravity [supervisor](antigravity-work-plan.md#supervisors-and-skills) starts an Antigravity conversation unless the supervisor names Claude Code, Codex or OpenCode. If you ask a supervisor of any agent for a [temporary](temporary-conversations.md) Antigravity conversation, it starts one with `agy` 1.5.19 or later but otherwise opens nothing and tells you why.

## See also

- [Set up Antigravity](antigravity-setup.md)
- [Work plans and supervisors in Antigravity](antigravity-work-plan.md)
- [Chat pages](chat.md)
- [Conversations in the background](background.md)
- [Work plan](work-plan.md)
- [Supervisor panel](supervisor.md)
- [Known limits](known-limits.md)
- [Settings and commands](settings.md)
