import type { Subject } from "./classify";
import type { Blueprint } from "./blueprint";

/** Per-habit facts: meditation and quitting are built differently. */
interface HabitFacts {
  readonly tiny: string;
  readonly cue: string;
  readonly environment: string;
  readonly grown: string;
  readonly obstacle: string;
}

const FACTS: Readonly<Record<string, HabitFacts>> = {
  meditation: { tiny: "two minutes of breath-counting meditation", cue: "right after your morning drink", environment: "a fixed seat with a timer already set", grown: "fifteen minutes of seated meditation", obstacle: "a restless or busy mind" },
  journaling: { tiny: "three lines in a journal", cue: "right after you sit down in the evening", environment: "a notebook and pen left open on your pillow or desk", grown: "a full page of reflection", obstacle: "having nothing to write about" },
  reading: { tiny: "five pages of a book", cue: "right after you get into bed", environment: "a book on your pillow and your phone charging in another room", grown: "thirty minutes of reading", obstacle: "a book that stopped holding your interest" },
  sleep: { tiny: "lights out fifteen minutes earlier than usual", cue: "a fixed evening alarm that starts your wind-down", environment: "a dark, cool room with screens outside it", grown: "a consistent wake-up time seven days a week", obstacle: "late-night screens and weekends" },
  quit: { tiny: "a written note each time the urge appears", cue: "the moments the urge usually strikes", environment: "a home with the trigger removed or made inconvenient", grown: "thirty consecutive days without it", obstacle: "stress and social situations" },
  movement: { tiny: "a ten-minute walk", cue: "right after lunch", environment: "shoes and a jacket by the door", grown: "thirty minutes of movement every day", obstacle: "bad weather and busy days" },
  general: { tiny: "the smallest version of the practice you can do in two minutes", cue: "right after something you already do every day", environment: "everything you need prepared the night before", grown: "the full practice at the length you want", obstacle: "busy days and broken streaks" },
};

export function habitBlueprint(subject: Subject): Blueprint {
  const s = subject.name;
  const t = subject.title;
  const f = (subject.variant && FACTS[subject.variant]) || (FACTS.general as HabitFacts);
  return {
    title: `The Rite of ${t}`,
    premise: `The Guild's monks teach that a rite is built, not willed. You will walk from the Meadow of Small Beginnings, through the Forest of Persistence where streaks are tested, to the Citadel of Ritual where ${s} has become part of who you are.`,
    goalRestatement: `Make ${s} an automatic part of every day.`,
    skills: [
      { key: "self-awareness", name: "Self-Awareness", description: "Noticing your cues, routines and rewards honestly." },
      { key: "environment-design", name: "Environment Design", description: `Arranging your surroundings so ${s} is the easy choice.`, requires: ["self-awareness"] },
      { key: "persistence", name: "Persistence", description: "Keeping a streak alive and restarting quickly after a miss.", requires: ["self-awareness"] },
      { key: "identity", name: "Identity", description: `Being someone who does ${s}, not someone trying to.`, requires: ["environment-design", "persistence"] },
    ],
    regions: [
      {
        key: "meadow-of-small-beginnings",
        title: "The Meadow of Small Beginnings",
        description: `A quiet meadow where ${s} starts so small it cannot fail.`,
        biome: "MEADOW",
        chains: [
          {
            key: "the-first-seed",
            title: "The First Seed",
            premise: "Plant something too small to skip.",
            quests: [
              { key: "observe-the-day", title: "Watching the Sun Cross", flavor: "Before changing a day, watch one closely.", objective: "Log your day for three days and mark the moments that help or block the new routine.", criteria: ["Three days are logged hour by hour", "At least two helpful and two blocking moments are named"], difficulty: "TRIVIAL", minutes: 30, skills: ["self-awareness"] },
              { key: "choose-the-cue", title: "The Bell at Dawn", flavor: "A bell that rings at the same time each day.", objective: `Anchor the routine to a cue: ${f.cue}, and write it as a plan of when and where.`, criteria: ["The plan names an exact time or trigger", "It names an exact place"], difficulty: "TRIVIAL", minutes: 15, skills: ["self-awareness"] },
              { key: "tiny-version", title: "The Smallest Seed", flavor: "The smallest seed still breaks the soil.", objective: `Do ${f.tiny} at your cue for seven days in a row, ticking a calendar each time.`, criteria: ["Seven ticks in a row", "You never did more than the tiny version"], difficulty: "EASY", minutes: 30, skills: ["persistence"] },
            ],
          },
        ],
        trial: { key: "trial-of-the-meadow", title: "The Gardener's Fortnight", flavor: "The gardener checks the seedling after two weeks.", objective: `Keep ${f.tiny} going for fourteen consecutive days at the same cue.`, criteria: ["Fourteen calendar ticks", "Any missed day was followed by doing it the next day", "You note how automatic it now feels from one to ten"], minutes: 60, skills: ["persistence", "self-awareness"] },
      },
      {
        key: "forest-of-persistence",
        title: "The Forest of Persistence",
        description: "Shadowed woods where streaks are tested by bad days and old routines.",
        biome: "FOREST",
        chains: [
          {
            key: "the-clearing",
            title: "The Clearing",
            premise: "Make the right choice the easy one.",
            quests: [
              { key: "shape-the-room", title: "Clearing the Undergrowth", flavor: "A clear path is easy to walk.", objective: `Redesign your space: ${f.environment}.`, criteria: ["A photo or note records the change", "One source of friction is removed"], difficulty: "EASY", minutes: 45, skills: ["environment-design"] },
              { key: "remove-temptation", title: "Barring the Wolf's Den", flavor: "The wolf cannot bite what it cannot reach.", objective: "Find the strongest competing urge at your cue and add friction to it: hide it, delay it or remove it.", criteria: ["The competing urge is named", "The added friction is in place for two weeks"], difficulty: "STANDARD", minutes: 45, skills: ["environment-design"] },
            ],
          },
          {
            key: "the-long-path",
            title: "The Long Path",
            premise: "Grow the habit without breaking it.",
            quests: [
              { key: "grow-gradually", title: "Lengthening the Stride", flavor: "Each week, a slightly longer stride.", objective: `Increase from the tiny version toward ${f.grown} in small weekly steps for three weeks.`, criteria: ["Each weekly step is logged", "No week increases by more than half"], difficulty: "STANDARD", minutes: 150, skills: ["persistence"] },
              { key: "plan-for-obstacles", title: "Maps of the Bad Weather", flavor: "Storms come; travellers with a plan keep walking.", objective: `Write if-then plans for ${f.obstacle}, travel days and sick days.`, criteria: ["At least three if-then plans exist", "One of them has already been used"], difficulty: "STANDARD", minutes: 30, skills: ["persistence", "self-awareness"] },
            ],
          },
        ],
        trial: { key: "trial-of-the-forest", title: "The Thirty-Day Watch", flavor: "The forest watchers count thirty sunrises.", objective: `Practise ${s} on at least twenty-seven of thirty consecutive days, never missing twice in a row.`, criteria: ["Twenty-seven of thirty days are ticked", "No two missed days in a row", "Your if-then plans were used when needed"], minutes: 240, skills: ["persistence", "environment-design"] },
      },
      {
        key: "citadel-of-ritual",
        title: "The Citadel of Ritual",
        description: `The quiet citadel where ${s} needs no more willpower, only practice.`,
        biome: "CITADEL",
        chains: [
          {
            key: "the-inner-sanctum",
            title: "The Inner Sanctum",
            premise: "Make the rite part of who you are.",
            quests: [
              { key: "reflect-on-change", title: "The Mirror Pool", flavor: "The still water shows how far you have come.", objective: `Write one page on what ${s} has changed in your days, mood and energy since the start.`, criteria: ["The page compares now with day one", "At least one unexpected benefit is named"], difficulty: "EASY", minutes: 30, skills: ["identity", "self-awareness"] },
              { key: "share-the-rite", title: "Teaching the Novice", flavor: "A rite taught to another becomes doubly yours.", objective: "Explain your method to a friend or write it up publicly, including the cue, the tiny start and the obstacles.", criteria: ["Someone else has heard or read it", "Their questions are answered"], difficulty: "STANDARD", minutes: 45, skills: ["identity"] },
              { key: "full-practice", title: "The Full Ceremony", flavor: "The ceremony performed whole, without hesitation.", objective: `Practise ${f.grown} for fourteen consecutive days without any reminders or tracking prompts.`, criteria: ["Fourteen days completed from memory alone", "It took no deliberate willpower on most days"], difficulty: "HARD", minutes: 180, skills: ["identity", "persistence"] },
            ],
          },
        ],
        trial: { key: "trial-of-the-citadel", title: "The Hundred Sunrises", flavor: "The monks ring the bell for the hundredth time.", objective: `Reach sixty-six days of ${s} counted from the very first tick, then choose how you will keep it for the next year.`, criteria: ["Sixty-six days are recorded in total", "A plan for keeping it is written", "You choose whether to stack a new rite onto it"], minutes: 120, skills: ["identity", "persistence"] },
      },
    ],
  };
}
