// Redaction ("veiling") and re-identification ("unveiling").
// Everything in this file runs locally. The vault never leaves the browser tab.

import { guardModel } from './firebase.js';

/** Deterministic detectors: always run, no model needed. */
const PATTERNS = [
  ['EMAIL', /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi],
  ['CARD', /\b(?:\d[ -]?){13,19}\b/g],
  ['IBAN', /\b[A-Z]{2}\d{2}[A-Z0-9]{11,30}\b/g],
  ['PHONE', /(?:\+\d{1,3}[\s.-]?)?(?:\(\d{2,4}\)[\s.-]?)?\d{2,4}[\s.-]\d{3,4}[\s.-]?\d{3,4}\b/g],
  ['ID', /\b\d{9,12}\b/g],
  ['URL', /\bhttps?:\/\/[^\s)]+/gi],
];

const ENTITY_TYPES = ['PERSON', 'ADDRESS', 'ORG', 'DATE_OF_BIRTH', 'ACCOUNT', 'OTHER_ID'];

export class Vault {
  constructor() {
    this.byToken = new Map(); // [PERSON_1] -> "Jane Doe"
    this.byValue = new Map(); // "Jane Doe" -> [PERSON_1]
    this.counts = {};
  }
  tokenFor(type, value) {
    const key = value.trim();
    if (this.byValue.has(key)) return this.byValue.get(key);
    this.counts[type] = (this.counts[type] || 0) + 1;
    const token = `[${type}_${this.counts[type]}]`;
    this.byToken.set(token, key);
    this.byValue.set(key, token);
    return token;
  }
  entries() {
    return [...this.byToken.entries()];
  }
}

function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function regexPass(text, vault) {
  let out = text;
  for (const [type, re] of PATTERNS) {
    out = out.replace(re, (m) => {
      if (/^\[[A-Z_]+_\d+\]$/.test(m)) return m;
      if (type === 'PHONE' && m.replace(/\D/g, '').length < 8) return m;
      return vault.tokenFor(type, m);
    });
  }
  return out;
}

const STOPWORDS = new Set(
  'january february march april may june july august september october november december monday tuesday wednesday thursday friday saturday sunday today tomorrow yesterday hi hello thanks team support manager customer'.split(' ')
);
const TOKEN_RE = /\[[A-Z_]+_\d+\]/;

/** Gemini Nano is real only when Chrome reports it available (some embedded browsers ship an echo stub). */
export async function nanoReady() {
  try {
    return (
      'LanguageModel' in self &&
      (await self.LanguageModel.availability({
        expectedInputs: [{ type: 'text', languages: ['en'] }],
        expectedOutputs: [{ type: 'text', languages: ['en'] }],
      })) === 'available'
    );
  } catch {
    return false;
  }
}

function parseEntities(raw) {
  if (/echoing back the input/i.test(raw)) throw new Error('On-device model is a stub');
  const match = raw.match(/\[[\s\S]*\]/);
  if (!match) return [];
  try {
    const arr = JSON.parse(match[0]);
    return arr
      .filter((e) => e && typeof e.text === 'string' && e.text.trim().length > 1)
      .filter((e) => !TOKEN_RE.test(e.text) && !STOPWORDS.has(e.text.trim().toLowerCase()))
      .map((e) => ({
        text: e.text.trim(),
        type: ENTITY_TYPES.includes(String(e.type).toUpperCase()) ? String(e.type).toUpperCase() : 'OTHER_ID',
      }));
  } catch {
    return [];
  }
}

/** On-device Gemini Nano finds contextual PII (names, addresses, orgs) that regex can't. */
async function nanoPass(text, vault) {
  const prompt = `List the people's names, street addresses and organization names in the text below.
Skip anything in square brackets like [CARD_1].
Answer with ONLY a JSON array like [{"text":"Jane Doe","type":"PERSON"},{"text":"12 Main St, Springfield","type":"ADDRESS"},{"text":"Acme Corp","type":"ORG"}]. Use exact substrings. If none, answer [].

TEXT:
"""
${text}
"""`;
  const result = await Promise.race([
    guardModel.generateContent(prompt),
    new Promise((_, reject) => setTimeout(() => reject(new Error('On-device guard timed out')), 90000)),
  ]);
  const entities = parseEntities(result.response.text());
  // Longest first, so "Jane Doe" is replaced before "Jane".
  entities.sort((a, b) => b.text.length - a.text.length);
  let out = text;
  for (const e of entities) {
    if (!out.includes(e.text)) continue;
    const token = vault.tokenFor(e.type, e.text);
    out = out.replace(new RegExp(escapeRegExp(e.text), 'g'), token);
  }
  // A full name was found ("Linh Tran"): also veil its parts used alone ("Thanks, Linh").
  for (const [token, value] of vault.entries()) {
    if (!token.startsWith('[PERSON_')) continue;
    for (const part of value.split(/\s+/)) {
      if (part.length < 3 || STOPWORDS.has(part.toLowerCase()) || vault.byValue.has(part)) continue;
      const re = new RegExp(`(?<![\\p{L}\\[_])${escapeRegExp(part)}(?![\\p{L}\\]_])`, 'gu');
      if (re.test(out)) {
        vault.byValue.set(part, token);
        out = out.replace(re, token);
      }
    }
  }
  return { text: out, found: entities.length };
}

/**
 * Veil the text. Returns the redacted text plus which guard ran.
 * If Gemini Nano is unavailable, we NEVER fall back to the cloud for this step:
 * we keep the local regex result and tell the user to review it manually.
 */
export async function veil(text, vault) {
  const afterRegex = regexPass(text, vault);
  if (!(await nanoReady())) {
    return { text: afterRegex, guard: 'rules', error: 'Gemini Nano not available' };
  }
  try {
    const { text: afterNano } = await nanoPass(afterRegex, vault);
    return { text: afterNano, guard: 'nano' };
  } catch (err) {
    console.warn('[VeilPass] On-device guard unavailable, using local rules only.', err);
    return { text: afterRegex, guard: 'rules', error: String(err?.message || err) };
  }
}

/** Manually veil a user-selected span (for anything the guard missed). */
export function veilSpan(text, span, vault, type = 'OTHER_ID') {
  if (!span.trim()) return text;
  const token = vault.tokenFor(type, span);
  return text.split(span).join(token);
}

/** Put the real values back, locally, after the AI answers. */
export function unveil(text, vault) {
  let out = text;
  for (let i = 0; i < 3 && /\[[A-Z_]+_\d+\]/.test(out); i++) {
    out = out.replace(/\[([A-Z_]+_\d+)\]/g, (m) => vault.byToken.get(m) ?? m);
  }
  return out;
}
