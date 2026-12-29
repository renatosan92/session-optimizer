import { contextOf, isReminder, runHook } from './run.mjs';

const textOf = (content) => (typeof content === 'string' ? content : (content ?? []).map((part) => part.text ?? '').join('\n'));

export default (tool, script) => (pi) => {
  let notes = '';
  let isAnsweringReminder = false;
  const run = (hook, ctx, event = {}) =>
    runHook(script, hook, tool, { session_id: ctx.sessionManager.getSessionId(), cwd: ctx.cwd, ...event });

  pi.on('session_start', async (event, ctx) => {
    notes = contextOf(await run('start', ctx, { source: event.reason === 'resume' ? 'resume' : 'startup' }));
  });

  pi.on('before_agent_start', async (event, ctx) => {
    isAnsweringReminder = isReminder(event.prompt);
    const found = contextOf(await run('prompt', ctx, { prompt: event.prompt }));
    const content = [notes, found].filter(Boolean).join('\n\n');
    notes = '';
    if (content) return { message: { customType: 'session-optimizer', content, display: false } };
  });

  pi.on('tool_result', async (event, ctx) => {
    const output = textOf(event.content);
    const warning = contextOf(await run('after', ctx, {
      tool_name: event.toolName, tool_input: event.input, tool_output: output, error_message: event.isError ? output || 'failed' : undefined,
    }));
    if (warning) return { content: [...event.content, { type: 'text', text: warning }] };
  });

  pi.on('agent_end', async (event, ctx) => {
    const last = event.messages.findLast(({ role }) => role === 'assistant');
    const { reason } = await run('stop', ctx, { last_assistant_message: textOf(last?.content), stop_hook_active: isAnsweringReminder });
    if (reason) pi.sendUserMessage(reason, { deliverAs: 'followUp' });
  });

  pi.on('session_shutdown', async (event, ctx) => { await run('end', ctx); });
};
