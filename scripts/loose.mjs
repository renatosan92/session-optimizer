import { CLAVE } from './secrets.mjs';

const word = (names) => String.raw`(?<![\p{L}\p{N}])(?:${names})(?![\p{L}\p{N}])`;
const CLEAR = [
  String.raw`(?:passw(?:or)?ds?|passphrase|passcode|contrase(?:ñ|n\u0303|n)as?)(?!\p{L})`,
  word(String.raw`pw|(?<!&& )pwd(?!\))|credentials?|credencial(?:es)?|mnemonic`),
  word(String.raw`(?:api|access|secret|private|auth)[ _-]?keys?|(?:claves?|llaves?) (?:secretas?|privadas?|api|de api|de acceso)`),
  word(String.raw`(?:seed|recovery|backup|secret) (?:phrase|words?|codes?)|(?:frase|palabras?|c[oó]digos?) (?:semilla|de recuperaci[oó]n|secret[ao]s?)`),
].join('|');
const VAGUE = `${CLAVE}(?!\\p{L})|${word('claves|token|secret|secreto|auth|pin')}`;
const NAME = `(?:${CLEAR}|${VAGUE})`;

const MARKS = String.raw`[\s*_\x60"'()\[\]]*`;
const MORE_WORDS = String.raw`(?:[ \t]+[\p{L}\p{N}_.@/-]{1,30}){0,5}`;
const SIGN = String.raw`(?:[:=|>→]+|(?<=\s)[-–—]+>?(?=\s))`;
const NAMED = new RegExp(`${NAME}${MARKS}${MORE_WORDS}${MARKS}${SIGN}${MARKS}(?<value>[^\\s<|].*)`, 'giu');
const NAME_AT_END = new RegExp(`${NAME}(?:${MARKS}|${MARKS}${MORE_WORDS}${MARKS}[:=>→]+${MARKS})$`, 'iu');
const PASS = new RegExp(String.raw`(?<![\p{L}\p{N}])(?<!\btests? )pass${MARKS}[:=]+${MARKS}(?<value>[^\s<|].*)`, 'iu');
const IS = new RegExp(`(?:${CLEAR})${MORE_WORDS}[ \\t]+(?:is|was|es|era)[ \\t]+(?<value>\\S+)[ \\t]*$`, 'iu');
const ALONE = new RegExp(`(?:^[\\s*_#>-]*|\\b(?:user(?:name)?|usuario|login|e?-?mail|correo)\\b.*\\s)(?:${CLEAR})[ \\t]+(?<value>\\S+)[ \\t]*$`, 'iu');
const ORDINARY = /^(?:required|needed|wrong|incorrect|invalid|missing|hidden|optional|empty|weak|strong|safe|secret|expired|changed|correct|reset|resets|manager|managers|change|changes|check|checks|checker|field|fields|prompt|policy|protection|obligatoria|necesaria|incorrecta|inválida|oculta|opcional|segura|débil|vacía|correcta|nueva|olvidada)$/i;
const PLACEHOLDER = /^["'`]?(?:\$|\{\{|<|%\w+%|process\.env)/;
const UNSIGNED = new RegExp(`(?:${CLEAR})(?<rest>(?:[ \\t]+[^\\s|]{1,80}){1,6})`, 'giu');
const HAS_CLEAR_NAME = new RegExp(CLEAR, 'iu');
const HAS_NAME = new RegExp(NAME, 'iu');
const PHRASE = /\bphrase|\bwords|frase|palabras|mnemonic/i;
const IN_COMMAND = /\bcurl\b.*?\s(?:-u|--user)[\s=]+["']?[^\s:"']+:[^\s"']{3,}|\b(?:mysql|mysqldump|mysqladmin|mariadb|sshpass)\b.*?\s-p(?!ort\b)[^\s-]\S{2,}/i;

const MAX_LINE = 2000;

const PROSE = /(?:\.(?:md|mdx|markdown|txt|text|rst|adoc|org|tex|html?|xml|config|csv|tsv|srt|rtf|env(?:\.[^/]+)?|ini|cfg|conf|properties|toml|ya?ml|sh|bat|ps1)|(?:^|\/)[^./]+)$/i;
export const isProse = (file) => PROSE.test(file);

const wordsIn = (text) =>
  text.replace(/<[^<>]*>/g, ' ').split(/[\s|]+/).map((part) => part.replace(/^[*_`"'([]+|[*_`"')\].,;:]+$/g, '')).filter((part) => part && !/^[-+>#•→=]+$/.test(part));
const isMixed = (part) => part.length >= 5 && /\p{L}/u.test(part) && /[\p{N}#$%^&*!?@+=]/u.test(part.slice(1));

function looksLikeValue(text) {
  if (PLACEHOLDER.test(text)) return false;
  const words = wordsIn(text);
  return words.length === 1 ? words[0].length >= 3 && !/^-+$/.test(words[0]) : words.some(isMixed);
}

function isShort(line, count) {
  const words = wordsIn(line.slice(0, MAX_LINE));
  return words.length <= count || words.some(isMixed);
}

function nextText(lines, from) {
  for (let i = from + 1; i < lines.length; i++) if (lines[i].trim()) return i;
  return -1;
}

const cells = (line) => line.trim().replace(/^\||\|$/g, '').split('|');
const isRow = (line) => /^\s*\|.*\|/.test(line);

function passwordColumns(lines, i) {
  const hasHead = /^[\s|:-]+$/.test(lines[i + 1] ?? '') && isRow(lines[i + 1]);
  return cells(lines[i]).flatMap((cell, column) => (NAME_AT_END.test(cell.trim()) && (hasHead || column > 0) ? [column] : []));
}

export function linesWithValue(all) {
  const lines = all.map((line) => line.slice(0, MAX_LINE));
  const found = new Set();
  let columns = [];
  lines.forEach((line, i) => {
    if (IN_COMMAND.test(line)) found.add(i);
    for (const { 0: match, groups } of line.matchAll(NAMED)) {
      if (looksLikeValue(groups.value) || PHRASE.test(match.slice(0, match.length - groups.value.length))) found.add(i);
    }
    for (const { groups } of line.matchAll(UNSIGNED)) if (wordsIn(groups.rest).some(isMixed)) found.add(i);
    if (looksLikeValue(PASS.exec(line)?.groups.value ?? '')) found.add(i);
    for (const pattern of [IS, ALONE]) {
      const [value] = wordsIn(pattern.exec(line)?.groups.value ?? '');
      if (value && looksLikeValue(value) && !ORDINARY.test(value)) found.add(i);
    }
    if (isRow(line)) {
      if (!isRow(lines[i - 1] ?? '')) columns = passwordColumns(lines, i);
      else if (columns.some((column) => looksLikeValue(cells(line)[column] ?? ''))) found.add(i);
    } else if (!line.startsWith('-----') && HAS_NAME.test(line)) {
      const next = nextText(lines, i);
      if (next < 0 || next > i + 3) return;
      const isValue = NAME_AT_END.test(line) ? looksLikeValue(lines[next]) || PHRASE.test(line) : wordsIn(lines[next]).length === 1 && looksLikeValue(lines[next]);
      if (isValue) found.add(next);
    }
  });
  return found;
}

export function linesToHide(lines) {
  const hidden = linesWithValue(lines);
  let hasPasswords = false;
  lines.forEach((line, i) => {
    if (HAS_CLEAR_NAME.test(line)) hidden.add(i);
    if (isRow(line)) {
      if (!isRow(lines[i - 1] ?? '')) hasPasswords = passwordColumns(lines, i).length > 0;
      else if (hasPasswords) hidden.add(i);
      return;
    }
    if (!HAS_NAME.test(line)) return;
    const first = nextText(lines, i);
    if (first < 0) return;
    if (isShort(lines[first], 1)) hidden.add(first);
    if (!NAME_AT_END.test(line.slice(-MAX_LINE))) return;
    hidden.add(first);
    let isBlock = true;
    for (let next = first + 1; next < lines.length && !/^#/.test(lines[next]); next++) {
      if (!lines[next].trim()) isBlock = false;
      else if (isShort(lines[next], 3) || (isBlock && PHRASE.test(line))) hidden.add(next);
      else if (!isBlock) break;
    }
  });
  return hidden;
}
