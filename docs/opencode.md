# OpenCode

You can chat with models from any provider you connect to OpenCode. Agent Tower runs `opencode acp`, OpenCode's mode for editors, and shows your conversations on the same [chat page](chat.md) that Claude Code and Codex use.

![An OpenCode conversation in an editor tab, with the plan bar above the message box](../images/shots/chat-tab.png)

## Start an OpenCode conversation

On the **New** bar at the top of the [**Conversations** sidebar](conversations.md#start-a-conversation), click the button with the current agent's logo (tooltip: `Choose the agent of a new conversation`), pick **OpenCode**, then click **New in tab**. In an OpenCode conversation, type `/new` to start another.

Set `agentTower.chat.openCodeNewConversationModel` to an OpenCode model ID in the form `provider/model`, such as `amazon-bedrock/<model>`. When the setting is empty, a new OpenCode conversation starts with the model you used last. You can pick a model from the model list or the **Recent models** group in a chat page's model menu. Your choice counts as the model you used last only if the setting is empty at the time. Either way, it goes to the top of **Recent models**.

At your first message, the chat page asks you to choose a model only if OpenCode lists neither the model in `agentTower.chat.openCodeNewConversationModel` nor the model you used last. The model you choose at that prompt goes to the top of **Recent models**. Agent Tower also remembers it as the model you used last unless the model setting has a value. The prompt doesn't write a setting, whatever `agentTower.chat.engine` is.

Set `agentTower.chat.openCodeNewConversationEffort` to an effort the model menu shows for your model. Leave it empty to start with the effort you used last with that model. While the model or effort setting is fixed, choosing a different value from the chat page's model menu changes only that conversation. Choosing a model on the chat page doesn't change which agent [**New Conversation**](chat.md#start-a-conversation) starts.

Choose **Set as default for new conversations** in the chat page's model menu to save the current model and effort in the OpenCode settings. To set just the model, run **Choose Model for New Conversations**. If the **New** bar shows another agent, choosing an OpenCode model with that command selects OpenCode on the bar. See [Model and effort of new conversations](chat.md#model-and-effort-of-new-conversations).

On an OpenCode chat page, use the model button under the message box to open the list. After **Connect a provider…** and **Reload the model list**, you'll see **Recent models** followed by the model list. The group shows up to three model and effort combinations you've picked across OpenCode conversations, most recent first. It disappears when you type in the filter box. Each row shows the model name, the effort if it differs from the default, and the provider. The same model from two providers has a row for each.

Pick a row to use its model and effort in this conversation. If you're already using that model, only the effort changes. When you choose a model from the list below **Recent models**, you keep the conversation's current effort unless the model offers the effort you last chose for it. In that case, the conversation uses that last choice. If a model disappears from the page's model list, for example after you disconnect a provider, its row stays hidden until the model is listed again.

In the model list, the effort slider shows only the levels OpenCode offers for that model. Click the **Effort** label or press Enter on that row to select the next level, or return to **Default** if you're on the highest level. The model's default effort appears as **Effort (Default)** on the slider's label and as a blank effort value on a **Recent models** row.

## Install OpenCode

Install OpenCode 2, as [Install OpenCode](install-agents.md#install-opencode) describes: OpenCode 1 conversations lack the work plan, supervising and the other features listed under [OpenCode versions](#opencode-versions). If Agent Tower can't find OpenCode when you start a conversation, its dialog offers **Download OpenCode** if there's a download for your machine. To chat with OpenCode 1, install it with `curl -fsSL https://opencode.ai/install | bash` or `npm install -g opencode-ai`.

When `agentTower.chat.opencode.path` is empty, Agent Tower looks for `opencode` in this order:

1. Each folder on `PATH`.
2. `~/.opencode/bin`, `~/.local/bin`, `~/.bun/bin`, `~/.npm-global/bin`, `~/.volta/bin` and `~/.local/share/pnpm`.
3. On Windows, `%APPDATA%\npm` and `%LOCALAPPDATA%\opencode\bin`. On Linux and macOS, `/opt/homebrew/bin`, `/usr/local/bin` and `/usr/bin`.
4. The copy from **Download OpenCode**, in `~/.agent-tower-chat/opencode/2.4.1/`, or `$AGENT_TOWER_CHAT_HOME/opencode/2.4.1/`.
5. A copy downloaded by an extension that Agent Tower replaces ([where](migrate.md#a-copy-downloaded-with-opencode-agent-plus)).

Agent Tower skips copies older than 1.19.6 and uses an older copy only if it finds nothing else ([why](migrate.md#opencode-next-to-opencode-agent-plus)).

If you install OpenCode somewhere else, set `agentTower.chat.opencode.path` to the program's path in your User settings. In a Remote-SSH window, use the remote machine's settings. Agent Tower uses the copy you name even if it is older than 1.19.6.

The first time a conversation fails because Agent Tower cannot find OpenCode, a notification offers to download OpenCode 2.4.1 from GitHub. It shows the download size and a **Download OpenCode** button. The offer appears once per window and only on macOS, Linux and Windows on x64 or arm64, where a download is available. You won't see the offer if `agentTower.chat.opencode.path` names a file that is not a program.

If Agent Tower finds a copy older than 1.19.6, the **Conversations** sidebar shows this message above the list: `OpenCode <version> is too old: Agent Tower needs 1.19.6 or later. Update it with npm install -g opencode-ai@latest.` If `agentTower.chat.opencode.path` is empty and a download is available for your machine, the message adds `Or download it with the button here.` and a **Download OpenCode** button.

## Connect OpenCode to a model provider

Choose **Connect a provider…** from a chat tab's model list. Agent Tower runs `opencode auth login` in a VS Code terminal. Choose a provider and enter its credentials there. In a Remote-SSH window, the terminal runs on the remote machine, and OpenCode saves the credentials on it.

When you close the terminal, OpenCode restarts and each chat tab reloads its model list. If any OpenCode turns are running, you see `OpenCode will restart for the new provider when the OpenCode turns running in this window have ended.` A notification then says whether you connected a new provider, saved new credentials for one you already had, or saved nothing.


### Amazon Bedrock

OpenCode connects to Amazon Bedrock through the AWS credential chain. Its Bedrock models appear under the `amazon-bedrock` provider.

To set up Bedrock through Agent Tower, set your profile and Region in your User settings, or in Remote settings in a Remote-SSH window. Agent Tower passes only the values you set to OpenCode.

![The settings Agent Tower passes to OpenCode for Amazon Bedrock, with a made-up AWS profile name and an AWS Region](../images/shots/opencode-provider.png)

| Setting or command | What OpenCode gets |
| --- | --- |
| `agentTower.chat.bedrock.profile` | `AWS_PROFILE` |
| `agentTower.chat.bedrock.region` | `AWS_REGION` |
| **Set Amazon Bedrock API Key** | `AWS_BEARER_TOKEN_BEDROCK` |

Agent Tower stores your Bedrock API key in VS Code's secret storage on your computer. Over Remote-SSH, Agent Tower reads the key from your computer and passes it to OpenCode on the remote machine. To remove the key, run **Clear Amazon Bedrock API Key**. When you change the profile, Region or key, Agent Tower restarts OpenCode after any running OpenCode turns, background commands and subagents end.

You can also configure Bedrock in `~/.config/opencode/opencode.json`. Use the example for your OpenCode version and replace `<profile>` with your profile and `us-east-1` with your Region.

OpenCode 2:


```json
{
  "providers": {
    "amazon-bedrock": {
      "settings": {
        "profile": "<profile>",
        "region": "us-east-1"
      }
    }
  }
}
```

OpenCode 1:

```json
{
  "provider": {
    "amazon-bedrock": {
      "options": {
        "profile": "<profile>",
        "region": "us-east-1"
      }
    }
  }
}
```

You can also set `AWS_PROFILE` and `AWS_REGION` in the environment you start VS Code with. For a Bedrock API key, set `AWS_BEARER_TOKEN_BEDROCK`. For access keys, set `AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY`.

OpenCode reads its environment only when it starts. With `agentTower.chat.runInBackground` off, OpenCode runs in the VS Code window, so reloading the window restarts it. With the setting on (the default), OpenCode runs in Agent Tower's background process, which the windows on the machine share. Reloading a window does not restart that process or OpenCode.

Each time a window opens or reloads and connects to the background process, Agent Tower compares the window's environment with the environment OpenCode started with. It checks variables whose names start with `AWS_` or end in `_API_KEY`, plus `OPENCODE_CONFIG`, `OPENCODE_CONFIG_DIR` and `OPENCODE_CONFIG_CONTENT`. Values you set with `agentTower.chat.bedrock.profile`, `agentTower.chat.bedrock.region` or the Bedrock API key command take precedence over the matching variables.

If a value differs, for example because you restarted VS Code with another `AWS_PROFILE`, Agent Tower waits for running OpenCode turns, background commands and subagents to finish and then stops OpenCode. Your next message in an OpenCode conversation starts it again with that window's environment. While Agent Tower waits to stop OpenCode, you can select **Restart now** in the notice above the message box in any OpenCode chat tab. To stop the background process and all its conversations at once, run **Stop Background Conversations**. Reopen the conversation to start OpenCode with the new environment.

### Other providers

In a chat tab's model list, choose **Connect a provider…** to run `opencode auth login` in a VS Code terminal. You can also run `opencode auth login` on the machine where OpenCode runs. Agent Tower's profile, Region and key settings apply only to Amazon Bedrock.

To pass environment variables to OpenCode, set `agentTower.chat.opencode.environment` in User or Remote settings, for example `{ "OPENAI_BASE_URL": "https://…" }`. You cannot set it in Workspace settings. The Bedrock profile, Region and stored key take precedence over `AWS_PROFILE`, `AWS_REGION` and `AWS_BEARER_TOKEN_BEDROCK` set in `agentTower.chat.opencode.environment`. If you set `OPENCODE_CONFIG_CONTENT` in `agentTower.chat.opencode.environment`, its permission rules replace Agent Tower's.

### Check the connection

Run **Test OpenCode Connection** to count the models OpenCode lists. For example, you might see `OpenCode 2.4.1 is connected: 120 models, 40 of them on Amazon Bedrock.` Before you open a conversation, you see `OpenCode <version> is installed. Its models show up once you open a conversation.`

If OpenCode lists no models on Amazon Bedrock, you see the information message `OpenCode <version> is connected: N models, none of them on Amazon Bedrock.` You can still use OpenCode with its other providers. Select **Set Up Amazon Bedrock** in the message to see the ways to set up Bedrock credentials. If Amazon Bedrock refuses the credentials, you see the error message `Amazon Bedrock refused the credentials: <error>.` Its **How to fix** button lists the same setup options.

### Restarting OpenCode

Agent Tower restarts OpenCode when you change `agentTower.chat.opencode.path`, `agentTower.chat.opencode.environment`, `agentTower.chat.todoList`, `agentTower.chat.bedrock.profile`, `agentTower.chat.bedrock.region` or the stored Bedrock API key. It waits until no OpenCode conversation is running a turn, a command in the background or a subagent; messages you send meanwhile go to the old OpenCode process.

#### The Restart now notice

While Agent Tower waits, every OpenCode chat tab shows a notice with a **Restart now** button above the message box: `Agent Tower restarts OpenCode once no OpenCode conversation is running a turn, a background command or a subagent, so that OpenCode uses the settings or environment that changed. Restart now stops that work in every OpenCode conversation, not only this one.` You see it in all VS Code windows, including those you open, reload or reconnect to the background process during the wait. The notice goes away when OpenCode restarts, or when you restore the settings OpenCode started with, which leaves OpenCode running. You don't see this notice for restarts after a terminal sign-in or a lost connection to OpenCode's own server.

**Restart now** stops each running OpenCode turn as **Stop** would and starts OpenCode again without waiting. Commands and subagents running in the OpenCode process stop with it. Messages waiting behind a turn stay in the queue and are sent after the restart.

Each time OpenCode starts, it uses the settings you last chose, even if you ended the previous process yourself. With `agentTower.chat.runInBackground` on, your VS Code window sends these settings to the background process when you change one, and again when it reconnects if they didn't get through. Agent Tower waits for running turns, background commands and subagents to finish before restarting OpenCode with the new settings.

On its first connection, the window leaves the background process's settings unchanged, so two VS Code installations with different settings can share the process without OpenCode restarting each time one of them connects. The same holds when a newer version of Agent Tower set them last.

#### Other restarts

Agent Tower also restarts OpenCode when a turn fails because OpenCode lost the connection to its own server, for example because one of the server's events was larger than the 10 MB OpenCode reads. That turn's error says so, without the Model unavailable label. Send your message again once OpenCode has restarted.

## Modes

Choose a mode under the message box: **Build** or **Plan**. In **Build**, OpenCode asks before using a tool when the permission rules in your configuration say to. When `agentTower.chat.opencode.askPermissions` is on (see [Settings](#settings)), **Ask before edits** and **Edit automatically** replace **Build**. In **Plan**, OpenCode reads the code and plans the work without changing files.

When a **Plan** turn ends with a reply, `Implement this plan?` appears above the message box with **Yes** and **No**. You won't see it after a turn you stopped or one that ended in an error.

Choose **Yes** to leave **Plan**. Agent Tower returns to the mode the conversation was in before **Plan**. It then sends a single message on your behalf: `Please implement the plan.` **No** dismisses the question.

## Questions

With OpenCode 2.4.1 or later, the model can ask you questions. They appear in a card above the message box, under a **Question** row in the conversation. For each question, the card shows a heading such as `Colour`, the question text, its options, and a box with the placeholder `Type your own answer`, or `Add your own answer` where you can choose several options.

Choose an option or type your own answer for each question, then select **Submit**. The row shows `Answered:` followed by your answers, for example `Answered: Colour: Blue`.

If you select **Cancel**, OpenCode ends the turn without an answer and the row shows `Dismissed`. While the card waits for your answer, the line under it shows the keyboard shortcut to stop the turn: `Esc stops the turn`.

## Changed files

After the first turn, **Review changes** appears as the first button at the top right of the chat tab's header. Before you click it, the button shows only an icon.

Click **Review changes** to open a multi-file diff named `Changes: <title>`. The diff compares each file as it is now with the version just before the conversation first changed it. The button then shows `+N −M`, the lines added and removed. Agent Tower asks OpenCode for the changes only when you click the button, and each click starts a separate OpenCode process that runs for about a second.

For each call that changes a file, the row and the card that asks you to allow it show `+N −M`, the lines that call added and removed. **Review changes** compares each file with its contents before the conversation first changed it, so the row counts can add up to a different total from the one on the button. When there are too many lines to compare one by one, the call's count starts with `Up to`. For example, `Up to +700 −700` means the call added at most 700 lines and removed at most 700.

OpenCode takes snapshots of the conversation's folder at the start and end of each step in a reply. The diff also covers files changed by shell commands, but not files outside the conversation's folder. If you click while a turn is running, the count includes only the finished steps of that turn along with changes from earlier turns.

When another turn ends, the button's icon reappears before the figures, which turn paler. The tooltip says they were counted before the latest turn. Click **Review changes** to count the changes again.

For OpenCode to take snapshots, the conversation's folder must be in a Git repository and OpenCode's `snapshot` setting must not be `false`. Otherwise, clicking **Review changes** opens a notification that says why the changes can't be shown.

## Fork and rewind

Hover over one of your messages and click **Fork or rewind**. The menu lists these actions in order:

| Action | What it does | While a turn runs |
| --- | --- | --- |
| **Fork session from here** | Starts a copy of the conversation as it was before this message | Offered |
| **Rewind to here** | Asks what goes back, **Code and conversation** or **Conversation only**, and lists the files the first one puts back. The files stay as they are until you click **Rewind**; **Cancel** changes nothing | Waits for the turn to end |
| **Rewind session to here** | Takes the conversation back to before this message without asking; the message goes back into the message box and the files stay as they are | Waits for the turn, and for the work it left running in the background, to end |

Typing `/rewind` opens **Rewind to before…**, a list of your messages; picking one does what **Rewind to here** does on that message (see [Slash commands](chat.md#slash-commands)). **Rewind session to here** isn't offered on your first message. Putting files back needs the same snapshots as [Changed files](#changed-files); without them, **Rewind to here** offers only **Conversation only** and says why.

## Settings

| Setting | Default | What it does |
| --- | --- | --- |
| `agentTower.chat.openCodeModels` | `auto` | Whether model lists include OpenCode's own free models, which run on opencode.ai: `auto` while no other provider is connected, `show` always, `hide` never, which also turns off OpenCode's own provider |
| `agentTower.chat.opencode.path` | empty | The `opencode` program. Empty, Agent Tower looks on PATH and in the folders OpenCode's installers use |
| `agentTower.chat.opencode.askPermissions` | `false` | Asks before OpenCode edits files, runs commands, fetches web pages, reads or writes files outside the project, or calls its own API, in place of your OpenCode configuration's permission rules for those actions. Off, those rules apply; without any, OpenCode runs these actions without asking and asks only before reading `.env` files |
| `agentTower.chat.opencode.environment` | `{}` | Environment variables for OpenCode. A change restarts it once no conversation is running a turn or background work |
| `agentTower.chat.bedrock.profile` | empty | The AWS profile OpenCode uses for Amazon Bedrock, as `AWS_PROFILE` |
| `agentTower.chat.bedrock.region` | empty | The AWS Region OpenCode uses for Amazon Bedrock, as `AWS_REGION` |
| `agentTower.chat.todoList` | `true` | Turns on OpenCode 2's todo list tool; the model's todo list then shows in the conversation. A change restarts OpenCode once no conversation is running a turn or background work |
| `agentTower.chat.tellOpenCodeYourTimeZone` | `true` | Tells OpenCode's model your time zone when it differs from that of the machine OpenCode runs on. Applies only in the Custom [token mode](token-costs.md) |
| `agentTower.chat.opencode.wakeUps` | `true` | When a [wake-up](#wake-ups) is due, sends the prompt the model set for it. Applies only in the Custom [token mode](token-costs.md) |
| `agentTower.chat.opencode.detachedEndNotices` | `true` | On Linux, tells a conversation when a command it left running detached [has ended](#when-a-detached-command-ends). Applies only in the Custom [token mode](token-costs.md) |

Set `agentTower.chat.openCodeModels` and `agentTower.chat.todoList` in your user settings. While conversations run in the background, one OpenCode process serves every VS Code window on the machine, and it reads these two settings when it starts. A workspace can't have values of its own.

## Wake-ups

In an OpenCode conversation, the model can use the work plan's `set_wakeup` tool to set a prompt and a repeat interval of 1 to 1440 minutes. The interval defaults to 5 minutes if the model omits it; setting a new wake-up replaces the existing one. The model can remove it with `clear_wakeup`.

Each time the prompt is due, Agent Tower sends it as a message marked `Scheduled wake-up` once the conversation is idle and a VS Code window shows it in a chat tab or the chat sidebar. Agent Tower waits 10 seconds after a turn ends before sending a wake-up, including one that fell due during the turn.

Agent Tower waits while no window shows the conversation, then sends one wake-up message for all missed intervals when a window shows the conversation again. If you stop a turn, the wake-up pauses until another turn starts in that conversation. A wake-up expires seven days after the model sets it.

The conversation's [Agent map](chat.md#agent-map) shows when the wake-up is next due. Click **Remove** to cancel it. Agent Tower stores the wake-up beside the conversation's work plan as `<session>.wakeup`, where `<session>` is the conversation's ID. Deleting the conversation also deletes its wake-up.

Both tools come with the work plan plugin, which requires OpenCode 2. Agent Tower offers them in the **All features** [token mode](token-costs.md#choose-a-token-mode), or in **Custom** with `agentTower.chat.opencode.wakeUps` on.

## When a detached command ends

On Linux, an OpenCode conversation can leave a command running with `nohup` or `setsid`. When Agent Tower finds that the command has ended, it sends the conversation a notice in a separate turn. The notice names the command and the time Agent Tower noticed it had ended. Agent Tower cannot read the detached command's exit code, so the model checks the command's output for the result.

Agent Tower checks for detached commands that have ended when a turn starts or ends, when you open the Agent map, and every 30 seconds while the conversation has any detached commands. Commands that end within 15 seconds of each other share one notice. Agent Tower waits up to a minute after the first command ends to group command endings into one notice, which it sends once the conversation is idle.

A command qualifies for a notice only if one of the conversation's own shell commands named the program. A helper program that a tool starts on its own gets no notice. Agent Tower reports commands that end while the conversation is running: while a VS Code window shows it, or while it runs in the [background process](background.md), as after you close its tab. If you close the tab while a notice is still waiting to be sent, the background process sends it. A command that ends while the conversation isn't running gets no notice. With `agentTower.chat.runInBackground` off, a conversation that runs in a window without a page, as one a supervisor opened without a tab, gets no notice either. Each command's end gets one notice, whichever window or process finds it first. Opening the conversation does not start a turn.

Notices are available in the **All features** [token mode](token-costs.md#choose-a-token-mode), or in **Custom** with `agentTower.chat.opencode.detachedEndNotices` on. Agent Tower cannot list detached commands on macOS or Windows, so the setting has no effect there.

## Permission rules, MCP servers, skills and instructions

On an OpenCode chat page, you can find permission rules, MCP servers, skills and instructions in the same places as on a Claude Code page. Type `/` to find **MCP servers**, **Instructions** and **Permissions** under **Customize** and `/skills` with the other commands. Each one opens in VS Code's quick pick at the top of the window and reads what OpenCode keeps for the conversation's folder at that moment. **Permissions**, **MCP servers** and `/skills` need OpenCode 2.0.29 or later; with an earlier OpenCode 2 they say so.

- **Permissions** (`/permissions`) lists the rules you saved with **Allow in this project** for the folder's project. The title shows the project's folder. Folders outside a Git repository share one set of rules. Select a rule's trash button and confirm to remove it. OpenCode then asks again before doing that, in conversations that are already open too.
- **MCP servers** (`/mcp`) lists the servers configured for the folder in OpenCode. For each server, you can see its command or URL and the configuration file that defines it. Select a server to open that file. The list doesn't show whether a server is connected, because each conversation connects its servers itself. **Add server…** asks for a name, whether to keep the server in the folder's configuration file or in OpenCode's global one, and a command or a URL, then runs `opencode mcp add`.
- `/skills` lists the skills OpenCode finds for the folder, grouped by where they come from. Select one to open its `SKILL.md`.
- **Instructions** (`/instructions`) lists the instruction files OpenCode reads for the folder: the folder's `AGENTS.md`, the ones in the folders above it, and the global one in OpenCode's configuration folder. In a folder without an `AGENTS.md`, OpenCode 2.3.1 or later and OpenCode 1 read its `CLAUDE.md`, so that is the file listed; without a global `AGENTS.md`, they read `~/.claude/CLAUDE.md`. Select a file to open it. A file that doesn't exist yet opens in a new editor tab, and isn't created until you save it.

With OpenCode 1, only **Instructions** is available, and `/mcp` shows the output of `opencode mcp list`.

## Commands

In the **Command Palette**, each command title starts with `Agent Tower: `. [Commands](settings.md#commands) lists which commands are in the **Command Palette** and where else you can use each one.

| Command | What it does |
| --- | --- |
| **New OpenCode Conversation** | Starts an OpenCode conversation in a chat tab |
| **Connect a Model Provider** | Runs OpenCode's sign-in, `opencode auth login`, in a terminal |
| **Test OpenCode Connection** | Reports how many models OpenCode lists, and how many of them are on Amazon Bedrock |
| **Download OpenCode 2.4.1** | Downloads OpenCode 2.4.1 from OpenCode's GitHub releases |
| **Set Amazon Bedrock API Key**, **Clear Amazon Bedrock API Key** | Stores a Bedrock API key for OpenCode in VS Code's secret storage, or removes it |
| **Open a New opencode Session in Terminal** (also **Open new opencode session in Terminal** in a conversation's `/` menu, and `/terminal`) | Starts a new `opencode` session in a terminal named `opencode` beside the editor, as OpenCode's own extension does. From a conversation it starts in that conversation's folder, as a session of its own. It runs the OpenCode program set in `agentTower.chat.opencode.path`, with the variables from `agentTower.chat.opencode.environment` and the Bedrock settings. OpenCode 2 gets `--standalone`, so the session gets its own server with those variables, and the server stops when the session does. The terminal closes when `opencode` exits with code 0 |

## Limits

### OpenCode versions

- With OpenCode 2, **Stop agent** in a subagent's details in the [Agent map](chat.md#agent-map) stops that subagent, also while it waits for you to answer a request, which then ends unanswered. Stopping the turn leaves its subagents running. With OpenCode 1, a subagent stops only when you stop its turn.
- OpenCode 1 conversations have no work plan or plan bar, [conversation brief](conversations-panel.md#see-where-a-conversation-stands), time-zone note, todo list, notices while OpenCode retries a request, messages to and from other conversations, [supervising](supervisor.md), [skill search](skill-search.md) or the [`resources` tool](resources.md). You cannot rename a conversation, fork it from a message or rewind it and the files it changed to before one of your messages, and the chat page has no **Permissions**, **MCP servers** or `/skills` list. The **Work plan** view shows a `Work plans need OpenCode 2` row, and a notice says the same once per workspace and OpenCode version.
- **Review changes** appears only with OpenCode 2.0.10 or later.
- Agent Tower can list conversations with OpenCode 1.19.6 or later. With OpenCode 2.4.1 or later, the model can ask you questions that appear as forms.
- **Download OpenCode 2.4.1** is available only for macOS, Linux and Windows on x64 or arm64.
- OpenCode marks its rewind interface as experimental, so rewinding may stop working after an OpenCode update.
- If the window closes or reloads while a rewind waits for your confirmation, the rewind stays pending in OpenCode. When the window opens again, the confirmation is gone and the chat page still shows every message, and you can go on chatting. A conversation you fork later leaves out the message you were rewinding to and the ones after it.

### Windows

- Start OpenCode's terminal interface with the project's full folder path on the command line. Without it, a chat tab opens the conversation even while the terminal interface has it open.
- On Windows, conversations you start with `opencode run` appear in the **Conversations** sidebar even with `agentTower.sessions.hideBackground` on. On Linux and macOS, that setting hides them with the other [background runs](organize-conversations.md#show-background-runs-sub-agents-and-empty-conversations).

### Amazon Bedrock and Remote-SSH

- With OpenCode 2, connecting Amazon Bedrock adds OpenCode's whole Bedrock catalog to the model list, including models your account or Region cannot call. Choose a model you can access in your Region. In a Remote-SSH window, OpenCode runs on the remote machine, so keep its configuration, AWS profiles and provider credentials there. The Bedrock API key you store with **Set Amazon Bedrock API Key** is the exception: it stays on your computer.

### Reopening an OpenCode conversation

When you reopen a conversation after **Stop Background Conversations**, or after the background process closed it because no window had shown it for 30 minutes, Agent Tower reads it back from OpenCode. With `agentTower.chat.runInBackground` off, this happens each time you reopen the conversation or reload the window ([Conversations in the background](background.md)). In these cases, the chat page shows fewer details:

- Permission requests you already answered no longer appear.
- Each subagent call shows its prompt and result. The subagent's status line and steps no longer appear.
- A turn OpenCode started on its own appears as part of the preceding turn, with no notice. The two turns share one figures line.
- A turn's figures show its effort only when OpenCode's export includes it.

If OpenCode's conversation export fails or does not return within 5 seconds, each message shows the time you reopened the conversation. Reply figures then omit context and cost. While the background process still has the conversation open, you can close and reopen its tab and see all the details, including the separate turns.

## See also

- [Chat pages](chat.md)
- [Conversations in the background](background.md)
- [Coming from another extension](migrate.md)
- [Settings and commands](settings.md)
