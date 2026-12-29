import { contextOf, isReminder, runHook } from './run.mjs';

const textOf = (parts) => parts.filter(({ type, synthetic }) => type === 'text' && !synthetic).map(({ text }) => text).join('\n');

export default (tool, script) => async ({ client, directory }) => {
  const sessions = new Map();
  const helpers = new Set();
  const run = (hook, id, event = {}) => runHook(script, hook, tool, { session_id: id, cwd: directory, ...event });

  async function open(id) {
    if (!sessions.has(id)) {
      sessions.set(id, { notes: '', reply: '' });
      sessions.get(id).notes = contextOf(await run('start', id));
    }
    return sessions.get(id);
  }

  return {
    async event({ event: { type, properties } }) {
      if (type === 'session.created' && properties.info.parentID) helpers.add(properties.info.id);
      if (type === 'session.deleted' && sessions.delete(properties.info.id)) await run('end', properties.info.id);
      const session = sessions.get(properties.sessionID);
      if (type !== 'session.idle' || !session) return;
      const { reason } = await run('stop', properties.sessionID, { last_assistant_message: session.reply, stop_hook_active: session.isAnsweringReminder });
      if (reason) await client.session.promptAsync({ path: { id: properties.sessionID }, body: { parts: [{ type: 'text', text: reason }] } });
    },

    async 'chat.message'({ sessionID }, { parts }) {
      if (helpers.has(sessionID)) return;
      const session = await open(sessionID);
      const prompt = textOf(parts);
      session.isAnsweringReminder = isReminder(prompt);
      const found = contextOf(await run('prompt', sessionID, { prompt }));
      if (found) session.notes += `\n\n${found}`;
    },

    async 'experimental.chat.system.transform'({ sessionID }, { system }) {
      const notes = sessions.get(sessionID)?.notes;
      if (notes) system.push(notes);
    },

    async 'experimental.text.complete'({ sessionID }, { text }) {
      const session = sessions.get(sessionID);
      if (session) session.reply = text;
    },

    async 'tool.execute.after'({ tool: name, sessionID, args }, result) {
      if (!sessions.has(sessionID)) return;
      const failed = result.metadata?.exit > 0;
      const warning = contextOf(await run('after', sessionID, {
        tool_name: name, tool_input: args, tool_output: result.output, error_message: failed ? `Exit code ${result.metadata.exit}\n${result.output}` : undefined,
      }));
      if (warning) result.output += `\n\n${warning}`;
    },
  };
};
