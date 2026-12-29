// SPDX-License-Identifier: Apache-2.0
//
// The patterns are adapted from claude-mem (src/utils/redaction.ts),
// Copyright 2026 Alex Newman, Apache License 2.0. See THIRD_PARTY_NOTICES.md.
// Changed from the original: ported from TypeScript to plain JavaScript, reports
// line numbers instead of redacting, always runs the generic patterns, matches a
// private key by its opening line, and ignores placeholders such as process.env.X,
// code such as req.body.password, and plain words such as "password: incorrect".
// Also added: more key formats, Spanish names, and secrets in sentences and commands.

const VALUE_CLASS = String.raw`[A-Za-z0-9_.\-+/=~@#$%^*!?&]`;
const VALUE = `(?=${VALUE_CLASS}{8})${VALUE_CLASS}*[A-Za-z]${VALUE_CLASS}*`;
const MIXED = `(?=${VALUE_CLASS}{8})(?=${VALUE_CLASS}*[A-Za-z])(?=${VALUE_CLASS}*[0-9])${VALUE_CLASS}+`;
const QUOTE = String.raw`(?:\\{0,3}["'])?`;
const SPACE = String.raw`\s{0,8}`;

const keyed = (key, value = VALUE) =>
  new RegExp(`(?<=${key}${QUOTE}${SPACE}[=:]${SPACE}${QUOTE})${value}`, 'gi');

const PASSWORD = String.raw`(?:password|passwd|passphrase|passcode|contrase(?:ñ|n\u0303|n)a)`;
export const CLAVE = String.raw`(?<!\b(?:nivel|zona|punto|precio|soporte|resistencia|palabra|dato|factor|idea|momento|parte|tema)(?:e?s)?[\s_-]{0,3})clave(?:_(?:api|secreta|privada|acceso))?`;
const PASS = String.raw`(?<![a-z])(?<!\b(?:regression|tests?|smoke|review|first|second|third|last|next|final|each|every|single|one|\d+(?:st|nd|rd|th)?)[\s_-]{1,3})pass`;
const KEY = String.raw`(?:token|secret|(?:api|access|secret|private|auth)[ _-]?key|${CLAVE}|pwd|${PASS})`;

const PATTERNS = [
  ['AWS access key', /\b(?:AKIA|ASIA)[0-9A-Z]{16}/g],
  ['AWS secret key', /(?<=AWS_SECRET_ACCESS_KEY\s{0,8}[=:]\s{0,8}['"]?)[A-Za-z0-9/+=]{40}/g],
  ['GitHub token', /\bgh[oprsu]_[A-Za-z0-9]{36,}\b|\bgithub_pat_[A-Za-z0-9_]{82}\b/g],
  ['GitLab token', /\bglpat-[A-Za-z0-9_-]{20,}/g],
  ['npm token', /\bnpm_[A-Za-z0-9]{36}\b/g],
  ['Hugging Face token', /\bhf_[A-Za-z0-9]{30,}\b/g],
  ['Groq key', /\bgsk_[A-Za-z0-9]{40,}\b/g],
  ['xAI key', /\bxai-[A-Za-z0-9]{40,}\b/g],
  ['OpenAI key', /\bsk-(?!ant-)[A-Za-z0-9_-]{20,}\b/g],
  ['Anthropic key', /\bsk-ant-[A-Za-z0-9_-]{20,}\b/g],
  ['ElevenLabs key', /\bsk_[0-9a-f]{40,}\b/g],
  ['Telegram bot token', /(?<!\d)\d{8,10}:[A-Za-z0-9_-]{35}(?![A-Za-z0-9_-])/g],
  ['Slack token', /\bxox[baprs]-[A-Za-z0-9-]{10,}\b|\bxapp-[A-Za-z0-9-]{20,}\b/g],
  ['webhook address', /(?<=\/\/hooks\.slack\.com\/services\/|\/\/(?:\w+\.)?discord(?:app)?\.com\/api\/webhooks\/)[\w/-]{20,}/g],
  ['JWT', /\beyJ[A-Za-z0-9_-]+\.eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g],
  ['private key', /-----BEGIN (?:RSA |DSA |EC |OPENSSH |PGP )?PRIVATE KEY-----/g],
  ['Stripe key', /\b(?:sk|pk|rk)_(?:live|test)_[A-Za-z0-9]{24,}\b|\bwhsec_[A-Za-z0-9]{24,}/g],
  ['Google API key', /\bAIza[0-9A-Za-z_-]{35}(?![0-9A-Za-z_-])|\bGOCSPX-[0-9A-Za-z_-]{20,}/g],
  ['password in an address', /(?<=\b[a-z][a-z0-9+.-]{1,20}:\/\/[^\s:@/"']{0,80}:)[^\s/"'`<>]+(?=@)/gi],
  ['password', keyed(String.raw`\b(?:\w*_?${PASSWORD}|\w+_pwd)`)],
  ['token or secret', keyed(String.raw`\b\w*_(?:token|secret|api_key)`)],
  ['key or token', keyed(String.raw`\b[\w-]*${KEY}`, MIXED)],
  ['bearer token', new RegExp(`(?<=\\bAuthorization${QUOTE}${SPACE}:${SPACE}${QUOTE}(?:Bearer|Basic)${SPACE})${VALUE}`, 'gi')],
];

const PLACEHOLDER = /^(?:process\.env|import\.meta|os\.|env\.|\$|your|xxx|\*{3}|\.{3}|example|changeme|placeholder|redacted)/i;

const CODE = /^[a-z_$][\w$]*(?:\.[a-z_$][\w$]*)+$/i;
const GENERIC = new Set(['password', 'token or secret', 'key or token']);

function isHarmless(kind, match) {
  const value = match[0].replace(/[.!?]+$/, '');
  if (PLACEHOLDER.test(value)) return true;
  if (kind === 'password in an address') return /^(?:pass|password|passwd|pwd|secret|\*+)$/i.test(value);
  if (!GENERIC.has(kind)) return false;
  if (kind === 'token or secret' && /^\.[a-z]+(?:-[a-z]+)*$/.test(value)) return true;
  if (CODE.test(value) || match.input[match.index + match[0].length] === '(') return true;
  const separator = match.input.slice(0, match.index).match(/[=:](?=[^=:]*$)/)?.[0];
  return separator === ':' && /^[a-z-]+$/i.test(value);
}

const HIDDEN = String.raw`(?=[^\s"'\x60<>]*[0-9@#$%^*!&+=])[^\s"'\x60<>\[\]]{6,}`;
const NAME = `(?:${PASSWORD}|${KEY})`;
const SENTENCES = [
  new RegExp(String.raw`(\b[\w-]*${NAME}(?:\s+[\p{L}\d_@.-]{1,30}){0,4}?\s+(?:is|was|es|era|será|=|:)\s*["'\x60]?)(${HIDDEN})`, 'giu'),
  new RegExp(String.raw`(\b[\w-]*${NAME}["'\x60]?\s*[:=]\s*["'\x60]?)(${HIDDEN})`, 'giu'),
  new RegExp(String.raw`((?:--?[\w-]*|\b)${PASSWORD}\s+["'\x60]?)(${HIDDEN})`, 'giu'),
  new RegExp(String.raw`(--[\w-]*(?:${NAME})[\s=]+["'\x60]?)(${HIDDEN})`, 'giu'),
  new RegExp(String.raw`(\bBearer\s+)(${HIDDEN})`, 'giu'),
  /(\bcurl\b[^\n]*?\s(?:-u|--user)\s+["']?[^\s:"']+:)([^\s"']+)/gi,
];

function isNumber(before, value) {
  if (!/clave|pass(?!word|wd|phrase|code)/i.test(before) || new RegExp(PASSWORD, 'i').test(before)) return false;
  return !/[a-z@#$!&*?]/i.test(value) && !/^\d{6,}$/.test(value);
}

export function redact(text) {
  let cleaned = text.replace(/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g, '[private key]');
  for (const [kind, pattern] of PATTERNS) {
    cleaned = cleaned.replace(pattern, (value, ...rest) => {
      const [index, input] = rest.filter((part) => part !== undefined).slice(-2);
      const keep = kind === 'password in an address' ? PLACEHOLDER.test(value) : isHarmless(kind, Object.assign([value], { index, input }));
      return keep ? value : `[${kind}]`;
    });
  }
  for (const pattern of SENTENCES) {
    cleaned = cleaned.replace(pattern, (all, before, value) => {
      const plain = value.replace(/[.,;:!?)]+$/, '');
      const harmless = isNumber(before, plain) || PLACEHOLDER.test(plain) || (CODE.test(plain) && /[:=]\s*$/.test(before)) || /\(/.test(plain) || !/[0-9@#$%^*!&+=]/.test(plain);
      return harmless ? all : `${before}[password or key]${value.slice(plain.length)}`;
    });
  }
  return cleaned;
}

export function findSecrets(text) {
  const found = [];
  text.split('\n').forEach((content, index) => {
    for (const [kind, pattern] of PATTERNS) {
      const hit = [...content.matchAll(pattern)].some((match) => !isHarmless(kind, match));
      if (hit) {
        found.push({ line: index + 1, kind });
        break;
      }
    }
  });
  return found;
}
