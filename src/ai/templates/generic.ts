import type { Subject } from "./classify";
import type { Blueprint } from "./blueprint";

/**
 * The "Personal Quest" fallback, for ambitions no archetype recognises. It
 * cannot know the domain, so it teaches a method that works for any of them —
 * research, a first attempt, feedback, deliberate practice, a public result —
 * and names the visitor's own words throughout.
 */
export function genericBlueprint(subject: Subject): Blueprint {
  const s = subject.name;
  const t = subject.title;
  return {
    title: `The Personal Quest of ${t}`,
    premise: `No guild scroll yet describes ${s}, so the Guild Master will help you write one. You will cross the Meadow of Questions to learn the terrain, the Mountain of Practice where skill is earned, and the Citadel of Proof where you show what you have become.`,
    goalRestatement: `Make real, visible progress on ${s}, from first research to a result you can show.`,
    skills: [
      { key: "research", name: "Research", description: `Finding the people, resources and paths others used for ${s}.` },
      { key: "deliberate-practice", name: "Deliberate Practice", description: "Focused repetition on the hardest part, with feedback.", requires: ["research"] },
      { key: "reflection", name: "Reflection", description: "Reviewing what worked and adjusting the plan honestly.", requires: ["research"] },
      { key: "mastery", name: "Demonstration", description: "Producing a result other people can see and judge.", requires: ["deliberate-practice", "reflection"] },
    ],
    regions: [
      {
        key: "meadow-of-questions",
        title: "The Meadow of Questions",
        description: `Open ground where you learn what ${s} really involves before committing to a path.`,
        biome: "MEADOW",
        chains: [
          {
            key: "the-scouting-party",
            title: "The Scouting Party",
            premise: "Learn the terrain before you march.",
            quests: [
              { key: "define-success", title: "Planting the Banner", flavor: "A banner shows everyone where you are headed.", objective: `Describe what success at ${s} would look like in six months, in terms someone else could check.`, criteria: ["The description is concrete and checkable", "A date is attached to it"], difficulty: "TRIVIAL", minutes: 20, skills: ["research", "reflection"] },
              { key: "find-the-guides", title: "Seeking the Old Guides", flavor: "Others have walked this way and left notes.", objective: `Find three people, books or courses that have helped others with ${s} and note one lesson from each.`, criteria: ["Three sources are listed", "Each has one written lesson"], difficulty: "EASY", minutes: 90, skills: ["research"] },
              { key: "break-it-down", title: "The Scout's Map", flavor: "A long road is just many short ones.", objective: "Break the six-month picture into four milestones, each with a rough date and a check that shows it is done.", criteria: ["Four milestones exist with dates", "Each milestone has a clear check"], difficulty: "EASY", minutes: 45, skills: ["research", "reflection"] },
            ],
          },
        ],
        trial: { key: "trial-of-the-meadow", title: "The First Attempt", flavor: "The meadow ends where the first real attempt begins.", objective: `Make one honest first attempt at the smallest real piece of ${s} and record what happened.`, criteria: ["The attempt is recorded with notes or evidence", "You list what was harder than expected", "You choose the first skill to practise"], minutes: 90, skills: ["research", "deliberate-practice"] },
      },
      {
        key: "mountain-of-practice",
        title: "The Mountain of Practice",
        description: "Steep switchbacks where steady practice and feedback turn effort into skill.",
        biome: "MOUNTAIN",
        chains: [
          {
            key: "the-switchbacks",
            title: "The Switchbacks",
            premise: "Climb by repetition, not by luck.",
            quests: [
              { key: "practice-schedule", title: "Cutting the Steps", flavor: "Steps cut into rock make every climb easier.", objective: "Schedule three focused practice sessions a week for four weeks, each aimed at one named weakness.", criteria: ["Twelve sessions are scheduled", "Each session names the weakness it targets"], difficulty: "STANDARD", minutes: 30, skills: ["deliberate-practice"] },
              { key: "first-milestone", title: "The First Ledge", flavor: "Rest a moment on the ledge and look down.", objective: "Reach the first milestone from your map and check it against the test you wrote for it.", criteria: ["The milestone check passes", "Your practice log supports the result"], difficulty: "STANDARD", minutes: 360, skills: ["deliberate-practice"] },
            ],
          },
          {
            key: "the-mountain-hut",
            title: "The Mountain Hut",
            premise: "Pause, take advice and adjust the route.",
            quests: [
              { key: "seek-feedback", title: "The Hermit's Counsel", flavor: "The hermit sees what the climber cannot.", objective: `Show your work on ${s} to someone more experienced and ask for the one change that would help most.`, criteria: ["The feedback is written down", "You try the suggested change at least once"], difficulty: "STANDARD", minutes: 60, skills: ["reflection"] },
              { key: "adjust-the-route", title: "Redrawing the Route", flavor: "A good map changes as the land is known.", objective: "Review four weeks of practice logs and rewrite the remaining milestones based on what you learned.", criteria: ["Remaining milestones are updated", "One thing you will stop doing is named"], difficulty: "STANDARD", minutes: 45, skills: ["reflection"] },
            ],
          },
        ],
        trial: { key: "trial-of-the-mountain", title: "The Second Ledge", flavor: "The mountain guardian asks for proof of the climb.", objective: "Reach your second milestone and compare the result with your very first attempt.", criteria: ["The second milestone check passes", "The comparison with the first attempt is written", "The next month is planned"], minutes: 360, skills: ["deliberate-practice", "reflection"] },
      },
      {
        key: "citadel-of-proof",
        title: "The Citadel of Proof",
        description: `The citadel where progress on ${s} is shown in public, not just felt in private.`,
        biome: "CITADEL",
        chains: [
          {
            key: "the-proving-grounds",
            title: "The Proving Grounds",
            premise: "Turn practice into something others can see.",
            quests: [
              { key: "third-milestone", title: "The High Ramparts", flavor: "From the ramparts the whole road is visible.", objective: "Reach the third milestone from your updated map, with evidence of the result.", criteria: ["The milestone check passes", "Evidence is saved"], difficulty: "HARD", minutes: 360, skills: ["deliberate-practice"] },
              { key: "prepare-showcase", title: "Polishing the Shield", flavor: "A shield is polished before the tournament.", objective: `Choose how you will demonstrate ${s} publicly and prepare it until you would be proud to share it.`, criteria: ["The format of the demonstration is chosen", "A rehearsal or draft exists"], difficulty: "HARD", minutes: 240, skills: ["mastery"] },
              { key: "retrospective", title: "The Chronicler's Account", flavor: "The chronicler writes down how it was done.", objective: "Write a short account of your journey: what worked, what did not, and what you would tell a beginner.", criteria: ["The account covers successes and failures", "It ends with advice for a beginner"], difficulty: "EASY", minutes: 45, skills: ["reflection", "mastery"] },
            ],
          },
        ],
        trial: { key: "trial-of-the-citadel", title: "The Citadel Tournament", flavor: "The citadel gathers to see what you have made.", objective: `Demonstrate your progress on ${s} to an audience of at least one person and ask them for an honest verdict.`, criteria: ["The demonstration happened", "The audience's verdict is recorded", "You decide what the next quest will be"], minutes: 120, skills: ["mastery"] },
      },
    ],
  };
}
