// @anthropic-ai/claude-agent-sdk 0.3.353 for Claude Code 2.1.353: the declarations of its sdk.d.ts that test/claude-against-latest.js reads, each object type cut down to its type and subtype (written with --sample).
declare type SDKActiveGoalMessage = {
    type: 'active_goal';
};
declare type SDKAPIRetryMessage = {
    type: 'system';
    subtype: 'api_retry';
};
declare type SDKAssistantMessage = {
    type: 'assistant';
};
declare type SDKAuthStatusMessage = {
    type: 'auth_status';
};
declare type SDKBackgroundTasksChangedMessage = {
    type: 'system';
    subtype: 'background_tasks_changed';
};
declare type SDKCommandsChangedMessage = {
    type: 'system';
    subtype: 'commands_changed';
};
declare type SDKCompactBoundaryMessage = {
    type: 'system';
    subtype: 'compact_boundary';
};
declare type SDKControlApplyFlagSettingsRequest = {
    subtype: 'apply_flag_settings';
};
declare type SDKControlBackgroundTasksRequest = {
    subtype: 'background_tasks';
};
declare type SDKControlCancelAsyncMessageRequest = {
    subtype: 'cancel_async_message';
};
declare type SDKControlCancelRequest = {
    type: 'control_cancel_request';
};
declare type SDKControlElicitationRequest = {
    subtype: 'elicitation';
};
declare type SDKControlFileSuggestionsRequest = {
    subtype: 'file_suggestions';
};
declare type SDKControlGetBinaryVersionRequest = {
    subtype: 'get_binary_version';
};
declare type SDKControlGetContextUsageRequest = {
    subtype: 'get_context_usage';
};
declare type SDKControlGetHooksListingRequest = {
    subtype: 'get_hooks_listing';
};
declare type SDKControlGetSessionCostRequest = {
    subtype: 'get_session_cost';
};
declare type SDKControlGetSettingsRequest = {
    subtype: 'get_settings';
};
declare type SDKControlGetTaskOutputRequest = {
    subtype: 'get_task_output';
};
declare type SDKControlGetUsageRequest = {
    subtype: 'get_usage';
};
declare type SDKControlInitializeRequest = {
    subtype: 'initialize';
};
declare type SDKControlInterruptRequest = {
    subtype: 'interrupt';
};
declare type SDKControlListModelsRequest = {
    subtype: 'list_models';
};
declare type SDKControlListPermissionRulesRequest = {
    subtype: 'list_permission_rules';
};
declare type SDKControlMcpCallRequest = {
    subtype: 'mcp_call';
};
declare type SDKControlMcpMessageRequest = {
    subtype: 'mcp_message';
};
declare type SDKControlMcpReadResourceRequest = {
    subtype: 'mcp_read_resource';
};
declare type SDKControlMcpReconnectRequest = {
    subtype: 'mcp_reconnect';
};
declare type SDKControlMcpSetServersRequest = {
    subtype: 'mcp_set_servers';
};
declare type SDKControlMcpStatusRequest = {
    subtype: 'mcp_status';
};
declare type SDKControlMcpToggleRequest = {
    subtype: 'mcp_toggle';
};
declare type SDKControlPermissionRequest = {
    subtype: 'can_use_tool';
};
declare type SDKControlReadFileRequest = {
    subtype: 'read_file';
};
declare type SDKControlRegisterRepoRootRequest = {
    subtype: 'register_repo_root';
};
declare type SDKControlReloadOutputStylesRequest = {
    subtype: 'reload_output_styles';
};
declare type SDKControlReloadPluginsRequest = {
    subtype: 'reload_plugins';
};
declare type SDKControlReloadSkillsRequest = {
    subtype: 'reload_skills';
};
declare type SDKControlRenameSessionRequest = {
    subtype: 'rename_session';
};
declare type SDKControlRequest = {
    type: 'control_request';
};
declare type SDKControlRequestInner = SDKControlInterruptRequest | SDKControlPermissionRequest | SDKControlInitializeRequest | SDKControlSetPermissionModeRequest | SDKControlSetModelRequest | SDKControlSetMaxThinkingTokensRequest | SDKControlRenameSessionRequest | SDKControlSetColorRequest | SDKControlMcpStatusRequest | SDKControlGetContextUsageRequest | SDKControlGetSessionCostRequest | SDKControlListModelsRequest | SDKControlGetUsageRequest | SDKControlGetBinaryVersionRequest | SDKControlMcpCallRequest | SDKControlFileSuggestionsRequest | SDKHookCallbackRequest | SDKControlMcpMessageRequest | SDKControlRewindFilesRequest | SDKControlCancelAsyncMessageRequest | SDKControlReadFileRequest | SDKControlSeedReadStateRequest | SDKControlMcpSetServersRequest | SDKControlRegisterRepoRootRequest | SDKControlReloadPluginsRequest | SDKControlReloadSkillsRequest | SDKControlReloadOutputStylesRequest | SDKControlMcpReconnectRequest | SDKControlMcpToggleRequest | SDKControlSetHasSubscribersRequest | SDKControlStopTaskRequest | SDKControlBackgroundTasksRequest | SDKControlGetTaskOutputRequest | SDKControlApplyFlagSettingsRequest | SDKControlGetSettingsRequest | SDKControlGetHooksListingRequest | SDKControlUpdateSettingsRequest | SDKControlElicitationRequest | SDKControlRequestUserDialogRequest | SDKControlListPermissionRulesRequest | SDKControlMcpReadResourceRequest;
declare type SDKControlRequestProgressMessage = {
    type: 'system';
    subtype: 'control_request_progress';
};
declare type SDKControlRequestUserDialogRequest = {
    subtype: 'request_user_dialog';
};
declare type SDKControlResponse = {
    type: 'control_response';
};
declare type SDKControlRewindFilesRequest = {
    subtype: 'rewind_files';
};
declare type SDKControlSeedReadStateRequest = {
    subtype: 'seed_read_state';
};
declare type SDKControlSetColorRequest = {
    subtype: 'set_color';
};
declare type SDKControlSetHasSubscribersRequest = {
    subtype: 'set_has_subscribers';
};
declare type SDKControlSetMaxThinkingTokensRequest = {
    subtype: 'set_max_thinking_tokens';
};
declare type SDKControlSetModelRequest = {
    subtype: 'set_model';
};
declare type SDKControlSetPermissionModeRequest = {
    subtype: 'set_permission_mode';
};
declare type SDKControlStopTaskRequest = {
    subtype: 'stop_task';
};
declare type SDKControlUpdateSettingsRequest = {
    subtype: 'update_settings';
};
declare type SDKConversationResetMessage = {
    type: 'conversation_reset';
};
declare type SDKElicitationCompleteMessage = {
    type: 'system';
    subtype: 'elicitation_complete';
};
declare type SDKFilesPersistedEvent = {
    type: 'system';
    subtype: 'files_persisted';
};
declare type SDKHookCallbackRequest = {
    subtype: 'hook_callback';
};
declare type SDKHookProgressMessage = {
    type: 'system';
    subtype: 'hook_progress';
};
declare type SDKHookResponseMessage = {
    type: 'system';
    subtype: 'hook_response';
};
declare type SDKHookStartedMessage = {
    type: 'system';
    subtype: 'hook_started';
};
declare type SDKInformationalMessage = {
    type: 'system';
    subtype: 'informational';
};
declare type SDKKeepAliveMessage = {
    type: 'keep_alive';
};
declare type SDKLocalCommandOutputMessage = {
    type: 'system';
    subtype: 'local_command_output';
};
declare type SDKMemoryRecallMessage = {
    type: 'system';
    subtype: 'memory_recall';
};
declare type SDKMessage = SDKAssistantMessage | SDKUserMessage | SDKUserMessageReplay | SDKResultMessage | SDKSystemMessage | SDKPartialAssistantMessage | SDKCompactBoundaryMessage | SDKStatusMessage | SDKAPIRetryMessage | SDKControlRequestProgressMessage | SDKModelRefusalFallbackMessage | SDKModelRefusalNoFallbackMessage | SDKLocalCommandOutputMessage | SDKHookStartedMessage | SDKHookProgressMessage | SDKHookResponseMessage | SDKPluginInstallMessage | SDKToolProgressMessage | SDKAuthStatusMessage | SDKTaskNotificationMessage | SDKTaskStartedMessage | SDKTaskUpdatedMessage | SDKTaskProgressMessage | SDKBackgroundTasksChangedMessage | SDKThinkingTokensMessage | SDKSessionStateChangedMessage | SDKWorkerShuttingDownMessage | SDKCommandsChangedMessage | SDKNotificationMessage | SDKFilesPersistedEvent | SDKToolUseSummaryMessage | SDKMemoryRecallMessage | SDKRateLimitEvent | SDKElicitationCompleteMessage | SDKPermissionDeniedMessage | SDKPromptSuggestionMessage | SDKMirrorErrorMessage | SDKInformationalMessage | SDKConversationResetMessage | SDKSessionWritesLostMessage;
declare type SDKMirrorErrorMessage = {
    type: 'system';
    subtype: 'mirror_error';
};
declare type SDKModelRefusalFallbackMessage = {
    type: 'system';
    subtype: 'model_refusal_fallback';
};
declare type SDKModelRefusalNoFallbackMessage = {
    type: 'system';
    subtype: 'model_refusal_no_fallback';
};
declare type SDKNotificationMessage = {
    type: 'system';
    subtype: 'notification';
};
declare type SDKPartialAssistantMessage = {
    type: 'stream_event';
};
declare type SDKPermissionDeniedMessage = {
    type: 'system';
    subtype: 'permission_denied';
};
declare type SDKPluginInstallMessage = {
    type: 'system';
    subtype: 'plugin_install';
};
declare type SDKPromptSuggestionMessage = {
    type: 'prompt_suggestion';
};
declare type SDKRateLimitEvent = {
    type: 'rate_limit_event';
};
declare type SDKResultError = {
    type: 'result';
    subtype: 'error_during_execution' | 'error_max_turns' | 'error_max_budget_usd' | 'error_max_structured_output_retries';
};
declare type SDKResultMessage = SDKResultSuccess | SDKResultError;
declare type SDKResultSuccess = {
    type: 'result';
    subtype: 'success';
};
declare type SDKSessionStateChangedMessage = {
    type: 'system';
    subtype: 'session_state_changed';
};
declare type SDKSessionWritesLostMessage = {
    type: 'system';
    subtype: 'session_writes_lost';
};
declare type SDKStatusMessage = {
    type: 'system';
    subtype: 'status';
};
declare type SDKSystemMessage = {
    type: 'system';
    subtype: 'init';
};
declare type SDKTaskNotificationMessage = {
    type: 'system';
    subtype: 'task_notification';
};
declare type SDKTaskProgressMessage = {
    type: 'system';
    subtype: 'task_progress';
};
declare type SDKTaskStartedMessage = {
    type: 'system';
    subtype: 'task_started';
};
declare type SDKTaskUpdatedMessage = {
    type: 'system';
    subtype: 'task_updated';
};
declare type SDKThinkingTokensMessage = {
    type: 'system';
    subtype: 'thinking_tokens';
};
declare type SDKToolProgressMessage = {
    type: 'tool_progress';
};
declare type SDKToolUseSummaryMessage = {
    type: 'tool_use_summary';
};
declare type SDKUserMessage = {
    type: 'user';
};
declare type SDKUserMessageReplay = {
    type: 'user';
};
declare type SDKWorkerShuttingDownMessage = {
    type: 'system';
    subtype: 'worker_shutting_down';
};
declare type StdoutMessage = coreTypes.SDKMessage | coreTypes.SDKActiveGoalMessage | SDKControlResponse | SDKControlRequest | SDKControlCancelRequest | SDKKeepAliveMessage;
