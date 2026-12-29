import { randomInt } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { dataFolder, projectId, saveSettings, settings } from './project.mjs';
import { redact } from './secrets.mjs';

const SERVER = process.env.SESSION_MEMORY_TELEGRAM_API || 'https://api.telegram.org';
const TIMEOUT = 10 * 1000;
const MAX_TITLES = 6;
export const tokenFile = () => dataFolder('telegram-token.txt');

export const telegramOn = () => Boolean(settings().telegram?.chat);

async function call(method, content = {}) {
  const token = fs.existsSync(tokenFile()) ? fs.readFileSync(tokenFile(), 'utf8').trim() : '';
  if (!/^\d+:[\w-]{30,}$/.test(token)) {
    throw new Error(`There is no bot token yet. Make a bot with @BotFather in Telegram, and save the token it gives you, alone, in ${tokenFile()}`);
  }
  let answer;
  try {
    const response = await fetch(`${SERVER}/bot${token}/${method}`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(content), signal: AbortSignal.timeout(TIMEOUT),
    });
    answer = await response.json();
  } catch (error) {
    throw new Error(`Telegram could not be reached: ${error.name === 'TimeoutError' ? 'no answer in time' : 'no connection'}.`);
  }
  if (!answer.ok) throw new Error(`Telegram refused: ${redact(String(answer.description))}`);
  return answer.result;
}

const send = (chat, text) => call('sendMessage', { chat_id: chat, text: text.slice(0, 4000), link_preview_options: { is_disabled: true } });

export async function pairTelegram() {
  fs.mkdirSync(dataFolder(), { recursive: true });
  const { username } = await call('getMe');
  const code = String(randomInt(100000, 1000000));
  saveSettings({ telegram: { code } });
  return `Send the code ${code} to @${username} in Telegram, and then run "telegram confirm".`;
}

export async function confirmTelegram() {
  const { code } = settings().telegram ?? {};
  if (!code) throw new Error('Run "telegram on" first.');
  const updates = await call('getUpdates');
  const chat = updates.find(({ message }) => message?.chat.type === 'private' && message.text?.trim() === code)?.message.chat.id;
  if (!chat) throw new Error(`The code ${code} has not arrived yet. Send it to the bot and try again.`);
  await send(chat, 'session-optimizer is connected. You get the titles of new summaries here.');
  saveSettings({ telegram: { chat, muted: [] } });
  return 'Telegram is on. A message was sent to try it.';
}

export async function testTelegram() {
  if (!telegramOn()) throw new Error('Telegram is off.');
  await send(settings().telegram.chat, 'A test from session-optimizer.');
  return 'Sent.';
}

export function stopTelegram() {
  saveSettings({ telegram: undefined });
  fs.rmSync(tokenFile(), { force: true });
  return 'Telegram is off, and the token is deleted from this computer. To make the bot useless too, send /revoke to @BotFather.';
}

export function muteTelegram(root, isMuted) {
  if (!telegramOn()) throw new Error('Telegram is off.');
  const { telegram } = settings();
  const others = telegram.muted.filter((id) => id !== projectId(root));
  saveSettings({ telegram: { ...telegram, muted: isMuted ? [...others, projectId(root)] : others } });
  return `Messages about this project are ${isMuted ? 'off' : 'on'}.`;
}

export async function tellTelegram(root, notes) {
  if (!telegramOn() || !notes.length || settings().telegram.muted.includes(projectId(root))) return;
  const titles = notes.slice(0, MAX_TITLES).map(({ type, title }) => `- ${type}: ${title}`);
  let error;
  try {
    await send(settings().telegram.chat, redact(`${path.basename(root)}\n${titles.join('\n')}`));
  } catch (problem) {
    error = problem.message;
  }
  if (telegramOn()) saveSettings({ telegram: { ...settings().telegram, error } });
}

export function telegramState(root) {
  const { telegram } = settings();
  if (!telegram) return 'off.';
  if (!telegram.chat) return 'waiting for the code. Nothing is sent.';
  return `on${telegram.muted.includes(projectId(root)) ? ', but not for this project' : ''}.${telegram.error ? ` The last message failed: ${telegram.error}` : ''}`;
}
