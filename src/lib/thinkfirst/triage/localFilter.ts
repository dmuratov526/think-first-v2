/**
 * On-device triage rules (Section 7.1). Deterministic and fast. Returns a quiet result when the message
 * must go straight to the AI, or null when the AI triage should decide.
 */

export type LocalQuiet = {
  route: "quiet";
  reason: string;
  sensitive: boolean;
  time_sensitive: boolean;
  is_followup: boolean;
};

const CHATTER_WORD = "(?:thanks?(?: you)?(?: so much)?|thx|ty|ok(?:ay)?|k|cool|nice|great|perfect|awesome|got it|makes sense|sounds good|sure|yes|yeah|yep|no|nope|lol|haha+|wow|right|true|fair|good to know|i see|alright|bye|hi|hello|hey|hiya|yo|good (?:morning|afternoon|evening|night)|then|how are (?:you|u|things)|how r u|how(?:'s| is) (?:it going|your day|everything)|how(?:'ve| have) you been|what'?s up|sup|(?:and )?(?:you|u)|i'?m (?:good|fine|great|ok(?:ay)?|well)|im (?:good|fine|great|ok(?:ay)?|well)|doing (?:good|well|great|fine)|not bad|all good|fine|good)";
const CHATTER = new RegExp(`^${CHATTER_WORD}(?:[\\s,!.?]+${CHATTER_WORD})*[\\s!.?)]*$`, "i");
const EMOJI_ONLY = /^[\p{Extended_Pictographic}\p{Emoji_Component}\s]+$/u;

const FOLLOWUP = /^(?:(?:and |but |ok |okay |so )?(?:shorter|longer|again|another(?: one)?|one more|why\??|how so\??|more|continue|go on|keep going|explain more|tell me more|more detail|more details|simpler|in english|what else\??|really\??|are you sure\??|example\??|for example\??|elaborate)|make it\b.*|now make it\b.*|do it again.*|try again.*)[\s.!?]*$/i;

const TASK = /^(?:please\s+|can you\s+|could you\s+)?(?:rewrite|rephrase|re-?word|proofread|polish|summari[sz]e|translate|draft|write me|write a|write an|generate|fix this|fix my|debug|refactor|convert|format|brainstorm|edit this|shorten this|paraphrase)\b/i;

const SENSITIVE = /\b(?:self[-\s]?harm|suicid\w*|kill myself|overdos\w*|emergency|chest pain|can'?t breathe|cannot breathe|abuse\w*|abusive|lawyer|attorney|arrested|loan|loans|dosage|dose of|how much \w+ (?:can|should) i take)\b/i;

const TIME_SENSITIVE = /\b(?:today|tonight|last night|right now|latest|price|prices|score|scores|weather|news|stock|stocks)\b/i;

export function isChatter(text: string): boolean {
  const t = text.trim();
  return CHATTER.test(t) || EMOJI_ONLY.test(t);
}

/**
 * The question without a leading greeting: "im good. how to say hello in french" becomes "how to say hello in french".
 * Returns the text unchanged when there is no greeting in front, or nothing but a greeting.
 */
export function stripChatter(text: string): string {
  const whole = text.trim();
  let rest = whole;
  for (;;) {
    const m = rest.match(/^([^.!?,;:]+)[.!?,;:]+\s*([\s\S]+)$/);
    if (!m || !isChatter(m[1])) return isChatter(rest) ? whole : rest;
    rest = m[2].trim();
  }
}

export function localFilter(text: string, opts: { hasAttachment?: boolean } = {}): LocalQuiet | null {
  const t = text.trim();
  const quiet = (reason: string, extra: Partial<LocalQuiet> = {}): LocalQuiet => ({
    route: "quiet", reason, sensitive: false, time_sensitive: false, is_followup: false, ...extra,
  });
  // Crisis and sensitive text comes first so it is always marked, never intercepted.
  if (SENSITIVE.test(t)) return quiet("sensitive", { sensitive: true });
  if (t.length < 6) return quiet("too short");
  if (isChatter(t)) return quiet("greeting or thanks");
  if (FOLLOWUP.test(t)) return quiet("follow-up", { is_followup: true });
  if (TASK.test(t)) return quiet("task");
  if (opts.hasAttachment) return quiet("attachment");
  if (t.includes("```") || t.length > 400 || t.split("\n").length > 3) return quiet("pasted material");
  if (TIME_SENSITIVE.test(t)) return quiet("time-sensitive", { time_sensitive: true });
  return null;
}

/** Normalised text for caching and duplicate checks. */
export function normalizeText(text: string): string {
  return text.toLowerCase().replace(/['’]/g, "").replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();
}

/** A small stable hash of the normalised text, the prefetch cache key. */
export function textHash(text: string): string {
  const s = normalizeText(text);
  let h = 2166136261;
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}
