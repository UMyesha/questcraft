import type { Subject } from "./classify";
import type { Blueprint } from "./blueprint";

/** Per-discipline facts: a marathon and a strength block are not the same campaign. */
interface FitnessFacts {
  readonly baseline: string;
  readonly unit: string;
  readonly session: string;
  readonly progression: string;
  readonly support: string;
  readonly test: string;
  readonly peak: string;
}

const FACTS: Readonly<Record<string, FitnessFacts>> = {
  running: { baseline: "a one-mile time trial at an honest effort", unit: "runs", session: "easy conversational-pace runs", progression: "adding no more than ten percent to weekly distance", support: "calf raises, lunges and a plank routine", test: "a continuous thirty-minute run", peak: "the full distance at your target pace" },
  endurance: { baseline: "a five-kilometre run at a steady effort", unit: "runs", session: "easy runs plus one weekly long run", progression: "lengthening the long run by one or two kilometres each week", support: "hip and calf strength work twice a week", test: "a long run of at least two hours", peak: "the full race distance with a fuelling plan" },
  strength: { baseline: "working weights for squat, push-up and row with good form", unit: "sessions", session: "full-body strength sessions", progression: "adding small amounts of load when every set is clean", support: "mobility work for hips, ankles and shoulders", test: "a new five-rep best on two main lifts", peak: "a structured strength test day" },
  mobility: { baseline: "a touch-the-toes reach, a deep squat hold and a shoulder reach test", unit: "sessions", session: "twenty-minute mobility flows", progression: "holding each position a little longer and deeper", support: "breathing drills and light core work", test: "a full forty-minute flow without breaks", peak: "the same three range tests, measured again" },
  general: { baseline: "a resting heart rate, a brisk one-mile walk time and a push-up count", unit: "sessions", session: "mixed cardio and bodyweight sessions", progression: "adding one round or five minutes each week", support: "daily walking and stretching", test: "a forty-five minute mixed session", peak: "the baseline tests, measured again" },
};

export function fitnessBlueprint(subject: Subject): Blueprint {
  const s = subject.name;
  const t = subject.title;
  const f = (subject.variant && FACTS[subject.variant]) || (FACTS.general as FitnessFacts);
  return {
    title: `The ${t} Expedition`,
    premise: `The Guild's trainers will march you toward ${s}. First the Foothills, where you learn what your body can do today; then the Mountain Pass, where training becomes routine; and finally the Summit Citadel, where you prove it.`,
    goalRestatement: `Train safely and consistently until ${s} is something you have done, not something you plan.`,
    skills: [
      { key: "consistency", name: "Consistency", description: "Showing up for planned sessions week after week." },
      { key: "conditioning", name: "Conditioning", description: `The engine behind ${s}: capacity that grows with steady work.`, requires: ["consistency"] },
      { key: "recovery", name: "Recovery", description: "Sleep, rest days and support work that keep you training.", requires: ["consistency"] },
      { key: "peak-performance", name: "Peak Performance", description: "Pacing, preparation and nerve on the day it counts.", requires: ["conditioning", "recovery"] },
    ],
    regions: [
      {
        key: "foothills",
        title: "The Training Foothills",
        description: `Gentle slopes where you measure where you stand and build the habit ${s} needs.`,
        biome: "MEADOW",
        chains: [
          {
            key: "first-steps",
            title: "First Steps",
            premise: "Know your starting point before you choose a road.",
            quests: [
              { key: "baseline-test", title: "Marking the Trailhead", flavor: "The trailhead stone records where every climber began.", objective: `Record a baseline: ${f.baseline}.`, criteria: ["Every baseline number is written down with the date", "You note how the effort felt from one to ten"], difficulty: "TRIVIAL", minutes: 30, skills: ["consistency"] },
              { key: "training-calendar", title: "The Quartermaster's Ledger", flavor: "Supplies, routes and rest days, all planned.", objective: `Write a four-week calendar of ${f.session}, three per week, with rest days marked.`, criteria: ["Twelve sessions are scheduled on real dates", "Rest days sit between the hardest sessions"], difficulty: "EASY", minutes: 30, skills: ["consistency"] },
              { key: "first-week", title: "The First March", flavor: "The first week is the hardest to start and easiest to finish.", objective: `Complete the first week of ${f.session} exactly as planned, logging each one.`, criteria: ["Three logged sessions", "Each log notes duration and effort"], difficulty: "EASY", minutes: 120, skills: ["consistency", "conditioning"] },
            ],
          },
        ],
        trial: { key: "trial-of-the-foothills", title: "The Ridge Warden's Count", flavor: "The warden counts footprints, not promises.", objective: `Finish all four planned weeks of ${f.session} with no more than two missed sessions.`, criteria: ["At least ten of twelve sessions are logged", "Missed sessions have a written reason", "You record how the last week felt compared with the first"], minutes: 240, skills: ["consistency", "conditioning"] },
      },
      {
        key: "mountain-pass",
        title: "The Mountain Pass",
        description: "A steep pass where training load grows and recovery stops being optional.",
        biome: "MOUNTAIN",
        chains: [
          {
            key: "the-climb",
            title: "The Climb",
            premise: "Add load slowly enough that your body keeps up.",
            quests: [
              { key: "progressive-load", title: "Switchbacks", flavor: "The path climbs in small, steady turns.", objective: `Train three times weekly for three weeks while ${f.progression}.`, criteria: ["Each week's load is written down", "No week increases by more than planned"], difficulty: "STANDARD", minutes: 270, skills: ["conditioning"] },
              { key: "midpoint-test", title: "The Halfway Cairn", flavor: "Climbers stack a stone to mark how far they have come.", objective: `Repeat the baseline test and compare it with your first numbers: ${f.baseline}.`, criteria: ["New numbers are logged beside the old ones", "You adjust the plan based on the difference"], difficulty: "STANDARD", minutes: 45, skills: ["conditioning"] },
            ],
          },
          {
            key: "the-camp",
            title: "The High Camp",
            premise: "Strong climbers are rested climbers.",
            quests: [
              { key: "support-work", title: "Tending the Ropes", flavor: "The ropes hold because someone checked them.", objective: `Add ${f.support} to two sessions a week for three weeks.`, criteria: ["Six support sessions are logged", "You note any aches and how they changed"], difficulty: "STANDARD", minutes: 120, skills: ["recovery"] },
              { key: "sleep-audit", title: "Night at the Camp", flavor: "The mountain rewards those who sleep.", objective: "Track sleep and soreness for fourteen nights and set a fixed bedtime that protects training days.", criteria: ["Fourteen nights are logged", "A bedtime is chosen and kept on at least ten nights"], difficulty: "STANDARD", minutes: 60, skills: ["recovery", "consistency"] },
            ],
          },
        ],
        trial: { key: "trial-of-the-pass", title: "The Pass Guardian", flavor: "The guardian asks for one long, honest effort.", objective: `Complete ${f.test} at a controlled effort, then a full rest day.`, criteria: ["The effort is completed without stopping early", "Effort and recovery are both logged", "You feel ready to train again within two days"], minutes: 120, skills: ["conditioning", "recovery"] },
      },
      {
        key: "summit-citadel",
        title: "The Summit Citadel",
        description: `The peak itself: tapering, preparing and finally achieving ${s}.`,
        biome: "CITADEL",
        chains: [
          {
            key: "the-final-ascent",
            title: "The Final Ascent",
            premise: "Sharpen, rest and arrive ready.",
            quests: [
              { key: "pick-the-day", title: "Choosing the Summit Day", flavor: "A climb needs a date written on the map.", objective: `Pick a date for ${f.peak} and plan the two weeks before it.`, criteria: ["The date is written in your calendar", "The two-week plan reduces volume in the final week"], difficulty: "EASY", minutes: 30, skills: ["peak-performance"] },
              { key: "rehearsal-session", title: "The Dress Ascent", flavor: "Rehearse the day so the day holds no surprises.", objective: "Rehearse the summit day at a shorter length with the same gear, food, warm-up and pacing.", criteria: ["Gear and food are tested", "Pacing notes are written for the real day"], difficulty: "HARD", minutes: 90, skills: ["peak-performance", "conditioning"] },
              { key: "taper-week", title: "The Quiet Camp", flavor: "Rest is training too, the hardest kind for the eager.", objective: "Follow the reduced final week exactly, sleeping well and resisting the urge to add extra work.", criteria: ["Every session matches the reduced plan", "Sleep is logged for all seven nights"], difficulty: "HARD", minutes: 150, skills: ["recovery", "peak-performance"] },
            ],
          },
        ],
        trial: { key: "trial-of-the-summit", title: "The Summit Trial", flavor: "Every step behind you led here.", objective: `Achieve ${f.peak}, following your pacing plan.`, criteria: ["The result is logged with date and time", "You compare it with your very first baseline", "You write down what the next challenge will be"], minutes: 240, skills: ["peak-performance", "conditioning"] },
      },
    ],
  };
}
