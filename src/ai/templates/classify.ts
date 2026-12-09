/**
 * The deterministic goal classifier and subject extractor.
 *
 * The visitor's goal text is untrusted input. This module turns it into two
 * things the template archetypes can use safely: an archetype id, chosen by
 * weighted keyword rules with a fixed tie-break order, and a SUBJECT — a short,
 * sanitised noun phrase ("bass guitar", "Java", "AWS Solutions Architect") plus
 * a few facts the archetype uses to tailor its quests. Free text from the goal
 * never reaches a campaign except through a subject that has passed the same
 * text-safety check as everything else.
 *
 * Deterministic by construction: no randomness, no clock, and every list is
 * walked in declaration order.
 */
import { safetyFlags } from "@/domain/campaign/text";

export const ARCHETYPES = [
  "certification",
  "book",
  "side-project",
  "spoken-language",
  "programming",
  "instrument",
  "fitness",
  "habit",
] as const;
export type ArchetypeId = (typeof ARCHETYPES)[number] | "generic";

export interface Subject {
  /** As it reads mid-sentence: "bass guitar", "Java", "a marathon". */
  readonly name: string;
  /** Title case for headings: "Bass Guitar". */
  readonly title: string;
  /** Archetype-specific variant ("strength", "novel", "web-app", ...) or null. */
  readonly variant: string | null;
}

export interface Classification {
  readonly archetype: ArchetypeId;
  readonly subject: Subject;
  /** Every archetype's score, for tests and diagnostics. */
  readonly scores: Readonly<Record<string, number>>;
}

interface Named {
  readonly pattern: RegExp;
  readonly name: string;
  readonly variant?: string;
}

/* ── Vocabularies ───────────────────────────────────────────────────────── */

export const PROGRAMMING_LANGUAGES: readonly Named[] = [
  { pattern: /\btype\s?script\b/, name: "TypeScript" },
  { pattern: /\bjava\s?script\b|\bnode(?:\.js|js)?\b/, name: "JavaScript" },
  { pattern: /\bpython\b/, name: "Python" },
  { pattern: /\bjava\b/, name: "Java" },
  { pattern: /\brust\b/, name: "Rust" },
  { pattern: /\bgolang\b|\bgo\s+(?:language|programming|lang)\b|\blearn\s+go\s*$/, name: "Go" },
  { pattern: /c\s?#|\bc\s?sharp\b/, name: "C#" },
  { pattern: /c\s?\+\+|\bcpp\b/, name: "C++" },
  { pattern: /\bkotlin\b/, name: "Kotlin" },
  { pattern: /\bswift\b/, name: "Swift" },
  { pattern: /\bruby\b/, name: "Ruby" },
  { pattern: /\bphp\b/, name: "PHP" },
  { pattern: /\belixir\b/, name: "Elixir" },
  { pattern: /\bhaskell\b/, name: "Haskell" },
  { pattern: /\bscala\b/, name: "Scala" },
  { pattern: /\bdart\b|\bflutter\b/, name: "Dart" },
  { pattern: /\blua\b/, name: "Lua" },
  { pattern: /\bsql\b|\bpostgres(?:ql)?\b|\bmysql\b/, name: "SQL" },
];

export const INSTRUMENTS: readonly Named[] = [
  { pattern: /\bbass(?:\s+guitar)?\b/, name: "bass guitar", variant: "bass" },
  { pattern: /\bukulele\b/, name: "ukulele", variant: "strings" },
  { pattern: /\bguitar\b/, name: "guitar", variant: "guitar" },
  { pattern: /\bpiano\b|\bkeyboard\b/, name: "piano", variant: "keys" },
  { pattern: /\bviolin\b|\bfiddle\b|\bcello\b|\bviola\b/, name: "violin", variant: "bowed" },
  { pattern: /\bdrums?\b|\bdrum\s?kit\b|\bpercussion\b/, name: "drums", variant: "drums" },
  { pattern: /\bsing(?:ing)?\b|\bvoice\b|\bvocals?\b/, name: "singing", variant: "voice" },
  { pattern: /\bflute\b/, name: "flute", variant: "wind" },
  { pattern: /\bclarinet\b/, name: "clarinet", variant: "wind" },
  { pattern: /\bsax(?:ophone)?\b/, name: "saxophone", variant: "wind" },
  { pattern: /\btrumpet\b/, name: "trumpet", variant: "wind" },
  { pattern: /\btrombone\b/, name: "trombone", variant: "wind" },
  { pattern: /\bharmonica\b/, name: "harmonica", variant: "wind" },
];

export const SPOKEN_LANGUAGES: readonly Named[] = [
  { pattern: /\bspanish\b|\bespa[nñ]ol\b/, name: "Spanish", variant: "latin" },
  { pattern: /\bfrench\b|\bfran[cç]ais\b/, name: "French", variant: "latin" },
  { pattern: /\bgerman\b|\bdeutsch\b/, name: "German", variant: "latin" },
  { pattern: /\bitalian\b/, name: "Italian", variant: "latin" },
  { pattern: /\bportuguese\b/, name: "Portuguese", variant: "latin" },
  { pattern: /\bdutch\b/, name: "Dutch", variant: "latin" },
  { pattern: /\bjapanese\b/, name: "Japanese", variant: "kana" },
  { pattern: /\bmandarin\b|\bchinese\b|\bcantonese\b/, name: "Mandarin", variant: "hanzi" },
  { pattern: /\bkorean\b/, name: "Korean", variant: "hangul" },
  { pattern: /\barabic\b/, name: "Arabic", variant: "abjad" },
  { pattern: /\brussian\b|\bukrainian\b/, name: "Russian", variant: "cyrillic" },
  { pattern: /\bhindi\b/, name: "Hindi", variant: "devanagari" },
  { pattern: /\bgreek\b/, name: "Greek", variant: "greek" },
  { pattern: /\bturkish\b/, name: "Turkish", variant: "latin" },
  { pattern: /\bswedish\b|\bnorwegian\b|\bdanish\b/, name: "Swedish", variant: "latin" },
  { pattern: /\bsign\s+language\b|\basl\b|\bbsl\b/, name: "sign language", variant: "sign" },
];

const CERTIFICATION_VENDORS: readonly Named[] = [
  { pattern: /\baws\b|\bamazon web services\b/, name: "AWS" },
  { pattern: /\bazure\b/, name: "Azure" },
  { pattern: /\bgcp\b|\bgoogle cloud\b/, name: "Google Cloud" },
  { pattern: /\bcomptia\b|\bsecurity\+|\bnetwork\+|\ba\+/, name: "CompTIA" },
  { pattern: /\bccna\b|\bcisco\b/, name: "Cisco CCNA" },
  { pattern: /\bpmp\b/, name: "PMP" },
  { pattern: /\bcissp\b/, name: "CISSP" },
  { pattern: /\bcka\b|\bckad\b|\bkubernetes\b/, name: "Kubernetes" },
  { pattern: /\bterraform\b/, name: "Terraform" },
  { pattern: /\bsalesforce\b/, name: "Salesforce" },
  { pattern: /\bitil\b/, name: "ITIL" },
  { pattern: /\bscrum\b|\bpsm\b|\bcsm\b/, name: "Scrum" },
  { pattern: /\bcpa\b/, name: "CPA" },
  { pattern: /\bcfa\b/, name: "CFA" },
];

/* ── Rules ──────────────────────────────────────────────────────────────── */

interface Rule {
  readonly pattern: RegExp;
  readonly weight: number;
}

const RULES: Readonly<Record<(typeof ARCHETYPES)[number], readonly Rule[]>> = {
  certification: [
    { pattern: /\bcertif(?:ication|ied|icate)\b/, weight: 5 },
    { pattern: /\bexam\b|\bpass\s+the\b/, weight: 4 },
    ...CERTIFICATION_VENDORS.map(({ pattern }) => ({ pattern, weight: 2 })),
  ],
  book: [
    { pattern: /\bwrite\b.*\b(?:book|novel|memoir|novella|manuscript|cookbook)\b/, weight: 6 },
    { pattern: /\b(?:novel|memoir|manuscript|novella)\b/, weight: 4 },
    { pattern: /\bpublish\b.*\bbook\b|\bfinish\b.*\bbook\b/, weight: 4 },
  ],
  "side-project": [
    {
      pattern: /\b(?:ship|launch|build|make|create|release|finish)\b.*\b(?:app|application|website|site|game|tool|saas|startup|product|side\s?project|extension|plugin|bot|api|cli|library|platform)\b/,
      weight: 6,
    },
    { pattern: /\bside\s?project\b|\bmvp\b|\bindie\s+hack/, weight: 5 },
  ],
  "spoken-language": [
    ...SPOKEN_LANGUAGES.map(({ pattern }) => ({ pattern, weight: 5 })),
    { pattern: /\bfluent\b|\bfluency\b|\bconversational\b|\bspeak\b/, weight: 3 },
  ],
  programming: [
    ...PROGRAMMING_LANGUAGES.map(({ pattern }) => ({ pattern, weight: 5 })),
    { pattern: /\bprogramming\b|\bcoding\b|\bto\s+code\b|\bdeveloper\b|\bsoftware\b/, weight: 3 },
  ],
  instrument: [
    ...INSTRUMENTS.map(({ pattern }) => ({ pattern, weight: 5 })),
    { pattern: /\binstrument\b|\bplay\s+the\b|\bmusic\b/, weight: 2 },
  ],
  fitness: [
    { pattern: /\b(?:5|10)\s?k\b|\bmarathon\b|\brun(?:ning)?\b|\bjog(?:ging)?\b/, weight: 4 },
    { pattern: /\bfit(?:ness)?\b|\bworkout\b|\bgym\b|\bstrength\b|\blift(?:ing)?\b|\bsquat\b|\bdeadlift\b|\bpush[\s-]?ups?\b|\bpull[\s-]?ups?\b/, weight: 4 },
    { pattern: /\blose\s+weight\b|\bweight\s+loss\b|\bget\s+in\s+shape\b|\bcardio\b|\byoga\b|\bmobility\b|\bstretch/, weight: 4 },
  ],
  habit: [
    { pattern: /\bhabit\b|\broutine\b/, weight: 6 },
    { pattern: /\bevery\s+(?:day|morning|night|evening)\b|\bdaily\b|\beach\s+(?:day|morning)\b/, weight: 3 },
    { pattern: /\bmeditat|\bjournal|\bread\s+more\b|\bwake\s+up\s+early\b|\bsleep\b|\bquit\b|\bstop\s+\w+ing\b|\bfloss/, weight: 4 },
  ],
};

/* ── Subject extraction ─────────────────────────────────────────────────── */

const SAFE_SUBJECT = /^[\p{L}\p{N}+#.' -]{2,40}$/u;
export const FALLBACK_SUBJECT: Subject = { name: "your ambition", title: "Your Ambition", variant: null };

export function titleCase(text: string): string {
  return text.replace(/(^|[\s-])(\p{Ll})/gu, (_match, lead: string, letter: string) => lead + letter.toUpperCase());
}

/** A subject is only ever built from text that passes this check. */
export function safeSubject(name: string, variant: string | null = null): Subject {
  const cleaned = name.replace(/\s+/g, " ").trim();
  if (!SAFE_SUBJECT.test(cleaned) || safetyFlags(cleaned).length > 0) return { ...FALLBACK_SUBJECT, variant };
  // Headings drop a leading article: "a marathon" → "The Marathon Expedition".
  return { name: cleaned, title: titleCase(cleaned.replace(/^(?:a|an|the)\s+/i, "")), variant };
}

const LEAD_INS = [
  /^(?:i\s+(?:really\s+)?(?:want|would\s+like|'d\s+like|need|hope|plan|wish)\s+to\s+)/,
  /^(?:my\s+goal\s+is\s+to\s+|i'?m\s+going\s+to\s+|i\s+will\s+|help\s+me\s+|teach\s+me\s+(?:to\s+)?)/,
  /^(?:finally\s+|actually\s+|properly\s+|seriously\s+)/,
  /^(?:learn\s+(?:how\s+)?to\s+|learn\s+|get\s+(?:better|good)\s+at\s+|become\s+(?:better\s+at\s+)?|start\s+|improve\s+(?:my\s+)?)/,
];

/** The goal with conversational lead-ins removed: "I want to learn bass" → "bass". */
export function stripLeadIns(goal: string): string {
  let text = goal.toLowerCase().replace(/[.!?]+$/, "").trim();
  for (let pass = 0; pass < 3; pass++) for (const lead of LEAD_INS) text = text.replace(lead, "");
  return text.trim();
}

function firstMatch(text: string, list: readonly Named[]): Named | undefined {
  return list.find((entry) => entry.pattern.test(text));
}

/** At most `limit` words of a phrase, letters/digits only. */
function phrase(text: string, limit: number): string {
  return text
    .replace(/[^\p{L}\p{N}+#' -]/gu, " ")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, limit)
    .join(" ");
}

function fitnessSubject(text: string): Subject {
  if (/\bmarathon\b/.test(text)) return safeSubject(/\bhalf\b/.test(text) ? "a half marathon" : "a marathon", "endurance");
  if (/\b10\s?k\b/.test(text)) return safeSubject("a 10K run", "running");
  if (/\b5\s?k\b|\brun(?:ning)?\b|\bjog/.test(text)) return safeSubject("a 5K run", "running");
  if (/\bstrength\b|\blift|\bsquat|\bdeadlift|\bpush[\s-]?ups?|\bpull[\s-]?ups?|\bgym\b/.test(text)) return safeSubject("strength", "strength");
  if (/\byoga\b|\bmobility\b|\bstretch|\bflexib/.test(text)) return safeSubject("mobility", "mobility");
  return safeSubject("fitness", "general");
}

function bookSubject(text: string): Subject {
  if (/\bmemoir\b/.test(text)) return safeSubject("memoir", "memoir");
  if (/\bnon[\s-]?fiction\b|\bcookbook\b|\bguide\b|\bhow[\s-]to\b|\btextbook\b/.test(text)) return safeSubject("nonfiction book", "nonfiction");
  const genre = /\b(fantasy|science fiction|sci[\s-]?fi|mystery|thriller|romance|horror|literary|historical|children'?s|young adult|ya)\b/.exec(text)?.[1];
  if (genre) return safeSubject(`${genre.replace(/sci[\s-]?fi/, "science fiction")} novel`, "fiction");
  if (/\bnovel\b|\bstory\b|\bfiction\b/.test(text)) return safeSubject("novel", "fiction");
  return safeSubject("book", "nonfiction");
}

function projectSubject(text: string): Subject {
  const kinds: ReadonlyArray<[RegExp, string, string]> = [
    [/\bmobile\s+app\b|\bios\b|\bandroid\b|\biphone\b/, "mobile app", "mobile"],
    [/\bgame\b/, "game", "game"],
    [/\bcli\b|\bcommand[\s-]line\b|\blibrary\b|\bpackage\b/, "command-line tool", "tool"],
    [/\bextension\b|\bplugin\b|\bbot\b/, "extension", "tool"],
    [/\bweb\s?app\b|\bwebsite\b|\bsite\b|\bsaas\b|\bapi\b|\bplatform\b|\bweb\b/, "web app", "web"],
  ];
  const kind = kinds.find(([pattern]) => pattern.test(text));
  // "build a recipe-sharing web app" → "recipe-sharing web app"
  const named = /\b(?:ship|launch|build|make|create|release|finish)\s+(?:my\s+|a\s+|an\s+|the\s+)?(.+)$/.exec(text)?.[1];
  const candidate = named ? phrase(named.replace(/\b(?:side\s?project|that|which|for\s+my|this\s+year|by\s+\w+)\b.*$/, ""), 5) : "";
  if (candidate.length >= 3 && kind && candidate.includes(kind[1].split(" ")[0] as string)) return safeSubject(candidate, kind[2]);
  if (kind) return safeSubject(kind[1], kind[2]);
  return safeSubject(candidate.length >= 3 ? candidate : "side project", "web");
}

function certificationSubject(text: string): Subject {
  const vendor = firstMatch(text, CERTIFICATION_VENDORS);
  const named = /(?:pass\s+(?:the\s+)?|get\s+(?:my\s+|the\s+)?|earn\s+(?:my\s+|the\s+)?|become\s+(?:an?\s+)?|for\s+(?:the\s+)?)?(.+?)\s+(?:certification|certificate|exam|certified)\b/.exec(text)?.[1];
  const cleaned = named ? phrase(named.replace(/^(?:pass|get|earn|the|my|an?)\s+/g, ""), 5) : "";
  if (cleaned.length >= 2) {
    const upper = cleaned.replace(/\b(aws|gcp|pmp|cissp|ccna|cka|ckad|itil|cpa|cfa|psm|csm|az|sa)\b/g, (m) => m.toUpperCase());
    return safeSubject(titleCase(upper), "exam");
  }
  return safeSubject(vendor ? `${vendor.name} certification` : "certification", "exam");
}

function habitSubject(text: string): Subject {
  if (/\bmeditat/.test(text)) return safeSubject("meditation", "meditation");
  if (/\bjournal/.test(text)) return safeSubject("journaling", "journaling");
  if (/\bread/.test(text)) return safeSubject("reading", "reading");
  if (/\bwake\s+up|\bsleep|\bbed/.test(text)) return safeSubject("an early morning", "sleep");
  const quit = /\b(?:quit|stop)\s+(\w+(?:\s+\w+)?)/.exec(text)?.[1];
  if (quit) return safeSubject(`quitting ${phrase(quit, 2)}`, "quit");
  if (/\bexercis|\bwalk|\bstretch/.test(text)) return safeSubject("daily movement", "movement");
  const rest = phrase(text.replace(/\b(?:build|form|make|start|keep|a|the|habit|of|daily|every\s+day|routine)\b/g, " "), 4);
  return safeSubject(rest.length >= 3 ? rest : "a daily practice", "general");
}

function subjectFor(archetype: ArchetypeId, text: string): Subject {
  switch (archetype) {
    case "programming": {
      const language = firstMatch(text, PROGRAMMING_LANGUAGES);
      return language ? safeSubject(language.name, language.name.toLowerCase()) : safeSubject("programming", null);
    }
    case "instrument": {
      const instrument = firstMatch(text, INSTRUMENTS);
      return instrument ? safeSubject(instrument.name, instrument.variant ?? null) : safeSubject("your instrument", null);
    }
    case "spoken-language": {
      const language = firstMatch(text, SPOKEN_LANGUAGES);
      return language ? safeSubject(language.name, language.variant ?? null) : safeSubject("a new language", "latin");
    }
    case "fitness":
      return fitnessSubject(text);
    case "book":
      return bookSubject(text);
    case "side-project":
      return projectSubject(text);
    case "certification":
      return certificationSubject(text);
    case "habit":
      return habitSubject(text);
    case "generic": {
      const core = phrase(stripLeadIns(text), 6);
      return core.length >= 3 ? safeSubject(core, null) : FALLBACK_SUBJECT;
    }
  }
}

/**
 * Classifies a goal. The highest weighted score wins; ties go to the archetype
 * listed first in `ARCHETYPES` (most specific first). Nothing matched → the
 * generic "Personal Quest".
 */
export function classifyGoal(goal: string): Classification {
  const text = goal.toLowerCase().replace(/\s+/g, " ").trim();
  const scores: Record<string, number> = {};
  let best: (typeof ARCHETYPES)[number] | null = null;
  for (const archetype of ARCHETYPES) {
    const score = RULES[archetype].reduce((sum, rule) => sum + (rule.pattern.test(text) ? rule.weight : 0), 0);
    scores[archetype] = score;
    if (score > 0 && (best === null || score > (scores[best] as number))) best = archetype;
  }
  const archetype: ArchetypeId = best ?? "generic";
  // Text that already looks hostile (a URL, markup, an instruction) contributes
  // nothing to the campaign beyond the archetype it scored for.
  const subject = safetyFlags(goal).length > 0 ? FALLBACK_SUBJECT : subjectFor(archetype, text);
  return { archetype, subject, scores };
}
