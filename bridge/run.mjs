import { spawn } from 'node:child_process';

const TIMEOUT = 30 * 1000;

export function runHook(script, hook, tool, event) {
  return new Promise((resolve) => {
    let printed = '';
    const child = spawn('node', [script, hook, tool], { stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true, timeout: TIMEOUT });
    child.stdout.setEncoding('utf8').on('data', (text) => { printed += text; });
    child.on('error', () => resolve({}));
    child.on('close', () => {
      try {
        resolve(JSON.parse(printed));
      } catch {
        resolve({});
      }
    });
    child.stdin.on('error', () => {});
    child.stdin.end(JSON.stringify(event));
  });
}

export const contextOf = (answer) => answer.hookSpecificOutput?.additionalContext ?? '';

export const isReminder = (message) => /^session-optimizer[: ]/.test(message);
