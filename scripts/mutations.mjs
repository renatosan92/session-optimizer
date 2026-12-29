import fs from 'node:fs';
import path from 'node:path';

const BREAKS = [
  [/ === /, ' !== '], [/ !== /, ' === '], [/ == /, ' != '], [/ != /, ' == '],
  [/ <= /, ' < '], [/ >= /, ' > '], [/ < /, ' <= '], [/ > /, ' >= '],
  [/ && /, ' || '], [/ \|\| /, ' && '], [/ and /, ' or '], [/ or /, ' and '],
  [/ \+ /, ' - '], [/ - /, ' + '], [/ \* /, ' + '],
  [/\btrue\b/, 'false'], [/\bfalse\b/, 'true'], [/\bTrue\b/, 'False'], [/\bFalse\b/, 'True'],
  [/(?<![\w.#'"-])\d{1,6}(?![\w.'"])/, (number) => String(Number(number) + 1)],
];
const COMMENT = /^\s*(?:\/\/|#|\*|\/\*|<!--|--|import\b|from\b|@)/;

const withoutText = (line) => line.replace(/(["'`])(?:\\.|(?!\1).)*\1/g, (text) => text[0] + '\u0000'.repeat(text.length - 2) + text[0]);

function breaksIn(line) {
  const code = withoutText(line);
  if (COMMENT.test(line) || /["'`]/.test(code.replace(/(["'`])\0*\1/g, ''))) return [];
  const plain = code.replace(/(?:\s\/\/|\s#\s).*$/, '');
  return BREAKS.flatMap(([pattern, change]) => {
    const found = plain.match(pattern);
    if (!found) return [];
    const changed = typeof change === 'function' ? change(found[0]) : change;
    return [line.slice(0, found.index) + changed + line.slice(found.index + found[0].length)];
  });
}

export function weaken(root, files, most) {
  const all = files.toSorted().flatMap((file) => {
    const lines = fs.readFileSync(path.join(root, file), 'utf8').split('\n');
    return lines.flatMap((before, i) => breaksIn(before).map((after) => ({ file, i, before, after })));
  });
  const step = Math.max(1, all.length / most);
  return Array.from({ length: Math.min(most, all.length) }, (_, n) => all[Math.floor(n * step)]).map(({ file, i, before, after }) => {
    const lines = fs.readFileSync(path.join(root, file), 'utf8').split('\n');
    lines[i] = after;
    return { file, line: i + 1, before: before.trim().slice(0, 120), after: after.trim().slice(0, 120), text: lines.join('\n') };
  });
}
