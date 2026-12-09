import type { Subject } from "./classify";
import type { Blueprint } from "./blueprint";

/** Script and sound facts: Japanese starts with kana, Spanish starts with sounds. */
interface ScriptFacts {
  readonly script: string;
  readonly sounds: string;
  readonly grammar: string;
}

const FACTS: Readonly<Record<string, ScriptFacts>> = {
  latin: { script: "the spelling rules and accent marks", sounds: "the vowels and the sounds English does not have", grammar: "present-tense verbs, gender and articles" },
  kana: { script: "hiragana and katakana, all ninety-two characters", sounds: "pitch accent and long versus short vowels", grammar: "particles and the polite verb forms" },
  hanzi: { script: "pinyin and the first one hundred characters", sounds: "the four tones and tone changes in pairs", grammar: "measure words and sentence word order" },
  hangul: { script: "the Hangul alphabet and syllable blocks", sounds: "the plain, tense and aspirated consonants", grammar: "particles and the polite speech level" },
  abjad: { script: "the alphabet in its connected forms, read right to left", sounds: "the throat consonants and long vowels", grammar: "root patterns and pronoun suffixes" },
  cyrillic: { script: "the Cyrillic alphabet in print and cursive", sounds: "stress, soft signs and vowel reduction", grammar: "cases for nouns after common prepositions" },
  devanagari: { script: "the Devanagari script with vowel signs", sounds: "aspirated and retroflex consonants", grammar: "postpositions and verb agreement" },
  greek: { script: "the Greek alphabet and accent marks", sounds: "stress placement and the double consonants", grammar: "noun cases and present-tense verbs" },
  sign: { script: "the fingerspelling alphabet and numbers", sounds: "handshape, location and movement as the parts of a sign", grammar: "facial grammar and the use of space" },
};

export function spokenLanguageBlueprint(subject: Subject): Blueprint {
  const s = subject.name;
  const t = subject.title;
  const f = (subject.variant && FACTS[subject.variant]) || (FACTS.latin as ScriptFacts);
  const signed = subject.variant === "sign";
  const conversation = signed ? "a signed conversation" : "a spoken conversation";
  return {
    title: `The ${t} Voyage`,
    premise: `The Guild's interpreters will guide you into ${s}. Sail from the Harbour of First Words, through the Market Forest where you learn to ask and answer, to the Citadel of Tongues where you will hold ${conversation} with a native user.`,
    goalRestatement: `Reach comfortable conversational ability in ${s}.`,
    skills: [
      { key: "foundations", name: `${t} Foundations`, description: `The writing system and sound of ${s}: ${f.script}.` },
      { key: "vocabulary", name: "Vocabulary", description: "A growing store of words reviewed until they stick.", requires: ["foundations"] },
      { key: "grammar", name: "Grammar", description: `How ${s} builds sentences, starting with ${f.grammar}.`, requires: ["foundations"] },
      { key: "conversation", name: "Conversation", description: `Understanding and answering in real time.`, requires: ["vocabulary", "grammar"] },
    ],
    regions: [
      {
        key: "harbour-of-first-words",
        title: "The Harbour of First Words",
        description: `A busy harbour where the letters and sounds of ${s} first make sense.`,
        biome: "COAST",
        chains: [
          {
            key: "the-mooring",
            title: "The Mooring",
            premise: "Tie up at the dock and learn the local signs.",
            quests: [
              { key: "learn-the-script", title: "Reading the Harbour Signs", flavor: "Every port posts its signs in its own hand.", objective: `Learn ${f.script} and read twenty everyday words without help.`, criteria: ["You read twenty words aloud or sign them correctly", "Weak characters or forms are listed"], difficulty: "EASY", minutes: 180, skills: ["foundations"] },
              { key: "master-the-sounds", title: "Echoes on the Pier", flavor: "Listen to the pier before you call out.", objective: `Practise ${f.sounds} with recordings, shadowing native examples for ten minutes daily for a week.`, criteria: ["Seven daily sessions are logged", "A recording of you compares well with the model"], difficulty: "EASY", minutes: 90, skills: ["foundations"] },
              { key: "first-hundred-words", title: "The Hundred Lanterns", flavor: "A hundred lanterns light the dock at dusk.", objective: `Learn the hundred most common words of ${s} with a spaced-repetition deck.`, criteria: ["The deck has one hundred cards", "You recall at least eighty on a review day"], difficulty: "STANDARD", minutes: 240, skills: ["vocabulary"] },
            ],
          },
        ],
        trial: { key: "trial-of-the-harbour", title: "The Harbourmaster's Greeting", flavor: "The harbourmaster greets you in the local tongue.", objective: `Record a one-minute self-introduction in ${s}: name, origin, work and one hobby, without reading it.`, criteria: ["The recording is at least one minute", "It is delivered without reading a script", "A native user or tutor confirms it is understandable"], minutes: 60, skills: ["foundations", "vocabulary"] },
      },
      {
        key: "market-forest",
        title: "The Market Forest",
        description: `Stalls hidden among the trees, where you learn to ask, bargain and answer in ${s}.`,
        biome: "FOREST",
        chains: [
          {
            key: "the-market-stalls",
            title: "The Market Stalls",
            premise: "Grow the words you need for daily life.",
            quests: [
              { key: "daily-life-words", title: "The Spice Merchant's Words", flavor: "Every stall sells words as well as wares.", objective: "Add three hundred words for food, travel, time, family and work to your deck, reviewing daily for two weeks.", criteria: ["The deck reaches four hundred cards", "Fourteen review days are logged"], difficulty: "STANDARD", minutes: 420, skills: ["vocabulary"] },
              { key: "comprehensible-input", title: "Listening at the Stalls", flavor: "The market speaks all day; listen.", objective: `Watch or listen to five hours of beginner material in ${s}, noting new phrases you hear.`, criteria: ["Five hours are logged", "At least twenty new phrases are noted"], difficulty: "STANDARD", minutes: 300, skills: ["vocabulary", "conversation"] },
            ],
          },
          {
            key: "the-scribes-alley",
            title: "The Scribes' Alley",
            premise: "Learn how sentences are built here.",
            quests: [
              { key: "core-grammar", title: "The Scribe's Primer", flavor: "The scribes keep the rules in a small worn book.", objective: `Study ${f.grammar}, writing ten example sentences of your own for each rule.`, criteria: ["Each rule has ten sentences", "A tutor or checker has corrected them"], difficulty: "STANDARD", minutes: 240, skills: ["grammar"] },
              { key: "past-and-future", title: "Yesterday and Tomorrow", flavor: "Stories need a past; plans need a future.", objective: `Learn to talk about the past and the future in ${s}, then write a short diary entry using both.`, criteria: ["The diary entry uses both past and future forms", "Corrections are noted and learned"], difficulty: "STANDARD", minutes: 180, skills: ["grammar"] },
            ],
          },
        ],
        trial: { key: "trial-of-the-market", title: "The Market Haggle", flavor: "The merchant only deals with those who speak the tongue.", objective: `Hold a ten-minute practice exchange in ${s} with a tutor or partner about daily life, without switching to English.`, criteria: ["Ten minutes without switching languages", "You both asked and answered questions", "You list the words you were missing"], minutes: 60, skills: ["grammar", "conversation"] },
      },
      {
        key: "citadel-of-tongues",
        title: "The Citadel of Tongues",
        description: `The great hall of interpreters, where ${s} becomes a language you live in.`,
        biome: "CITADEL",
        chains: [
          {
            key: "the-interpreters-hall",
            title: "The Interpreters' Hall",
            premise: "Use the language for real things.",
            quests: [
              { key: "weekly-conversations", title: "Evenings with the Interpreters", flavor: "Fluency is built one evening at a time.", objective: `Hold four weekly thirty-minute conversations in ${s} with a tutor or exchange partner.`, criteria: ["Four sessions are logged", "Each log lists new words and one mistake corrected"], difficulty: "HARD", minutes: 180, skills: ["conversation"] },
              { key: "native-media", title: "Tales from Distant Shores", flavor: "The citadel library holds stories meant for natives.", objective: `Read or watch something made for native users of ${s}, a short story or an episode, and summarise it in ${s}.`, criteria: ["The summary is written in the language", "You understood the main events without subtitles in English"], difficulty: "HARD", minutes: 180, skills: ["vocabulary", "grammar"] },
              { key: "real-errand", title: "The Ambassador's Errand", flavor: "Use the language to get something done.", objective: `Complete one real errand entirely in ${s}: ordering, booking, asking directions or a phone call.`, criteria: ["The errand succeeded", "You note what you would say differently"], difficulty: "STANDARD", minutes: 60, skills: ["conversation"] },
            ],
          },
        ],
        trial: { key: "trial-of-the-citadel", title: "The Council of Tongues", flavor: "The council speaks only the language of the citadel.", objective: `${signed ? "Sign" : "Speak"} with a native user of ${s} for twenty minutes on topics of their choosing, then ask for honest feedback.`, criteria: ["Twenty minutes without switching languages", "You understood and answered unplanned questions", "Their feedback is written down"], minutes: 60, skills: ["conversation", "grammar"] },
      },
    ],
  };
}
