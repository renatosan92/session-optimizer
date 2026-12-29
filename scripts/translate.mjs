import { translateText } from './connect.mjs';

const SAME_TOOL = {
  run_shell_command: 'Bash', shell: 'Bash', Shell: 'Bash', local_shell: 'Bash', exec_command: 'Bash',
  bash: 'Bash', powershell: 'PowerShell',
  write_file: 'Write', write: 'Write', replace: 'Edit', edit: 'Edit', read_file: 'Read', read: 'Read',
};

const patchedFiles = (patch) => [...String(patch).matchAll(/^\*\*\* (?:Add|Update|Delete) File: (.+)$/gm)].map(([, file]) => file.trim());

export function outputOf(event) {
  const answer = event.tool_response ?? event.tool_output ?? event.tool_result ?? '';
  if (typeof answer === 'string') return answer;
  if (typeof answer.stdout === 'string') return [answer.stdout, answer.stderr].filter(Boolean).join('\n');
  return [answer.llmContent, answer.output, answer.text_result_for_llm].find((part) => typeof part === 'string') ?? JSON.stringify(answer);
}

function failure(event) {
  if (event.error_message) return event.error_message;
  if (event.error) return typeof event.error === 'string' ? event.error : event.error.message ?? JSON.stringify(event.error);
  const answer = event.tool_response ?? event.tool_output ?? event.tool_result ?? '';
  if (answer?.error) return typeof answer.error === 'string' ? answer.error : answer.error.message ?? JSON.stringify(answer.error);
  const text = outputOf(event);
  const code = text.match(/(?:exit code|exited with code|exit_code|exitCode)"?:? *([1-9]\d*)/i)?.[1];
  if (code) return `Exit code ${code}\n${text}`;
  return /^.*(?:command not found|is not recognized as)/.test(text) ? text : null;
}

export function translateEvent(event) {
  const root = event.workspace_roots?.[0]?.replace(/^\/([a-z]:)/i, '$1');
  const common = {
    ...event,
    session_id: event.session_id ?? event.conversation_id,
    cwd: event.cwd || root || process.cwd(),
    last_assistant_message: event.last_assistant_message ?? event.prompt_response ?? event.response_text ?? event.text,
    prompt: (Array.isArray(event.prompt) ? event.prompt.map(({ text }) => text ?? '').join('\n') : event.prompt)
      ?.replace(/^\s*<hook_context>[\s\S]*?<\/hook_context>\s*/, ''),
    stop_hook_active: event.stop_hook_active ?? event.loop_count > 0,
  };
  if (!event.tool_name) return [common];
  const input = event.tool_input ?? {};
  common.error = failure(event);
  if (event.tool_name === 'apply_patch') {
    return patchedFiles(input.command ?? input.input ?? input.patch).map((file) => ({ ...common, tool_name: 'Write', tool_input: { file_path: file } }));
  }
  const file = input.file_path ?? input.absolute_path ?? input.filePath ?? input.path;
  return [{
    ...common,
    tool_name: SAME_TOOL[event.tool_name] ?? event.tool_name,
    tool_input: { ...input, ...(file ? { file_path: file } : {}), ...(Array.isArray(input.command) ? { command: input.command.at(-1) } : {}) },
  }];
}

const GEMINI_EVENTS = { UserPromptSubmit: 'BeforeAgent', PostToolUseFailure: 'AfterTool' };

export function translateAnswer(name, answer) {
  const { hookSpecificOutput: context, decision, reason } = JSON.parse(translateText(JSON.stringify(answer)));
  if (name === 'cursor') return context ? { additional_context: context.additionalContext } : { followup_message: reason };
  if (!context && name === 'kimi') return { hookSpecificOutput: { hookEventName: 'Stop', permissionDecision: 'deny', permissionDecisionReason: reason } };
  if (!context) return { decision, reason };
  if (name === 'kimi') return context.additionalContext;
  if (name === 'copilot') return { additionalContext: context.additionalContext };
  const event = context.hookEventName;
  const hookEventName = name === 'gemini' ? GEMINI_EVENTS[event] ?? event : event.replace('Failure', '');
  return { hookSpecificOutput: { ...context, hookEventName } };
}
