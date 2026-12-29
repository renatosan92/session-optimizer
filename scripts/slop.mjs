import fs from 'node:fs';
import path from 'node:path';

const GROUPS = [
  ['stock phrase, cut it or say it plainly', [
    'delv(?:e|es|ing) (?:deep(?:er)? )?into', '(?:dive|dives|diving) deep(?:er)? into', "let'?s unpack", 'navigat(?:e|ing) the complexit(?:y|ies)',
    '(?:in )?the ever-(?:evolving|changing) (?:landscape|world)', "in today'?s (?:fast-paced|digital|modern) (?:world|age|era)",
    'at the end of the day', "it(?:'s| is) (?:important|worth|crucial) (?:to note|noting)(?: that)?", 'a testament to', 'look no further',
    'sumerg(?:ir(?:se|nos|te)|ámonos|ete) en', 'adentr(?:ar(?:se|nos|te)|émonos) en', 'en (?:el|un) mundo (?:actual|de hoy|cada vez más)',
    'en la era digital', 'en constante (?:evolución|cambio)', 'al final del día', '(?:es importante|cabe) (?:destacar|señalar|mencionar|resaltar)(?: que)?',
    'vale la pena (?:destacar|señalar|mencionar)', 'no busques más', 'un sinfín de', 'juega un papel (?:clave|crucial|fundamental)',
  ]],
  ['empty praise, give the fact or the number', [
    'game-?chang(?:er|ing)', 'revolutionary', 'cutting-edge', 'next-generation', 'world-class', 'best-in-class', 'synerg(?:y|ies|istic)',
    'holistic approach', 'paradigm shift', 'seamless(?:ly)?', 'unlock (?:your|the|its) (?:full )?(?:potential|power)', 'drive innovation', 'elevat(?:e|es|ing) your', 'take .{1,30} to the next level',
    'revolucionari[oa]s?', 'de vanguardia', 'de última generación', 'de clase mundial', 'de primer nivel', 'sinergias?', 'enfoque (?:holístico|integral)',
    'cambio de paradigma', '(?:sin esfuerzo|sin complicaciones)', '(?:libera|desbloquea|desata|potencia)r? (?:tu|todo tu|el|su) (?:potencial|poder)',
    '(?:llev|elev)(?:a|an|ar|ará|arán|e|en) (?:.{1,30} )?(?:al siguiente|a otro) nivel', '(?:descubre|vive|siente) la magia', '(?:una )?experiencias? únicas?', 'soluciones? (?:integral(?:es)?|innovadoras?)', 'el más elegido', 'transforma tu vida',
  ]],
  ['contrast for effect, say only what it is', [
    "(?:not|isn't|aren't) (?:just|only|merely) [^.!?]{1,80}?(?:, | — |; ?)(?:but|it's|they're)", 'not (?:just|only) [^.!?,]{1,60} but(?: also)?',
    'no (?:(?:es|son|se trata de) )?(?:solo|sólo|solamente|simplemente) [^.!?]{1,80}?(?:, | — |; ?| )(?:sino|es|son)',
  ]],
  ['longer word than needed', [
    'leverag(?:e|es|ing)', 'utiliz(?:e|es|ing)', 'in order to', 'due to the fact that', 'at this point in time', 'has the ability to', 'in the event that',
    'con el (?:fin|objetivo) de', 'debido al hecho de que', 'en este momento en el tiempo', 'tiene la capacidad de', 'en el caso de que', 'llevar a cabo', 'a nivel de',
  ]],
  ['talks about the text itself, start with the point', [
    'in this (?:article|post|guide|section),? (?:we|I|you)', "let'?s take a (?:closer )?look", "now that we'?ve covered", 'before we proceed', 'in conclusion',
    'en est[ea] (?:artículo|publicación|guía|sección|apartado),? (?:vamos|te|veremos|exploraremos|hablaremos|aprenderás)', 'ahora que hemos visto',
    'antes de continuar', 'en (?:conclusión|resumen|definitiva)', 'a continuación,? (?:veremos|exploraremos|te)',
  ]],
  ['hedge, say what is known and what is not', [
    'may or may not', 'could potentially', 'might possibly', 'it (?:appears|seems) that', 'one could argue', 'some might say', 'to a certain extent', 'generally speaking',
    'podría (?:potencialmente|posiblemente)', 'puede o no', 'se podría (?:decir|argumentar)', 'hasta cierto punto', 'en términos generales', 'en cierta medida',
  ]],
];
const PHRASES = GROUPS.map(([hint, phrases]) => [hint, new RegExp(`(?<![\\p{L}\\p{N}])(?:${phrases.join('|')})(?![\\p{L}\\p{N}])`, 'giu')]);
const HABITS = /(?<![\p{L}])(?:furthermore|moreover|additionally|essentially|fundamentally|ultimately|además|asimismo|por otro lado|sin embargo|esencialmente|fundamentalmente)(?![\p{L}])|—/giu;
const WORDS_FOR_EACH_HABIT = 100;

function proseLines(file) {
  const lines = fs.readFileSync(file, 'utf8').normalize('NFC').replaceAll('’', "'").split(/\r?\n/);
  if (!/\.(?:md|mdx|markdown)$/i.test(file)) return lines;
  let inCode = false;
  return lines.map((line) => {
    const isFence = /^\s*(?:```|~~~)/.test(line);
    if (isFence) inCode = !inCode;
    return inCode || isFence ? '' : line.replace(/`[^`]*`/g, ' ');
  });
}

function findPhrases(file) {
  const lines = proseLines(file);
  const found = lines.flatMap((line, i) => PHRASES.flatMap(([hint, phrases]) =>
    [...line.matchAll(phrases)].map(([phrase]) => `${file}:${i + 1}: "${phrase}": ${hint}`)));
  const text = lines.join('\n');
  const habits = text.match(HABITS) ?? [];
  const words = text.match(/[\p{L}\p{N}]+/gu)?.length ?? 0;
  if (habits.length > 2 && habits.length > words / WORDS_FOR_EACH_HABIT) {
    const kinds = [...new Set(habits.map((habit) => `"${habit.toLowerCase()}"`))];
    found.push(`${file}: ${habits.length} times ${kinds.join(', ')} in ${words} words: a habit, keep only the ones that are needed`);
  }
  return found;
}

export function slopReport(root, files) {
  const found = files.flatMap((file) => {
    if (!fs.statSync(path.resolve(root, file), { throwIfNoEntry: false })?.isFile()) throw new Error(`There is no file ${file}.`);
    return findPhrases(path.resolve(root, file)).map((line) => line.replace(path.resolve(root, file), file));
  });
  return found.length ? found.join('\n') : 'No stock phrases found. The rest of the review is up to the reader: this knows only fixed phrases, in English and Spanish.';
}
