import type { Subject } from "./classify";
import type { Blueprint } from "./blueprint";

interface ProjectFacts {
  readonly stack: string;
  readonly slice: string;
  readonly users: string;
  readonly hosting: string;
  readonly launch: string;
}

const FACTS: Readonly<Record<string, ProjectFacts>> = {
  web: { stack: "a web framework, a database and a hosting provider", slice: "one page that saves and shows real data", users: "five people who have the problem it solves", hosting: "a public URL with HTTPS and a database backup", launch: "a launch post in a community where your users gather" },
  mobile: { stack: "a mobile framework and a backend or local storage", slice: "one screen that saves and shows real data on a device", users: "five people who would install it", hosting: "a test build distributed through the platform's beta channel", launch: "a store listing with screenshots and a description" },
  game: { stack: "a game engine or framework and an asset source", slice: "one playable loop with a win or lose condition", users: "five players who have never seen it", hosting: "a downloadable or browser-playable build", launch: "a page on a game showcase site with a trailer or GIF" },
  tool: { stack: "a language, a package format and a test runner", slice: "one command that solves the core problem end to end", users: "five developers who would actually run it", hosting: "a published package with version numbers", launch: "a release announcement with a short demo" },
};

export function sideProjectBlueprint(subject: Subject): Blueprint {
  const s = subject.name;
  const t = subject.title;
  const f = (subject.variant && FACTS[subject.variant]) || (FACTS.web as ProjectFacts);
  return {
    title: `The Launch of the ${t}`,
    premise: `The Guild charters your ${s}, on one condition: that it ships. Your road crosses the Workshop Meadow where the idea is cut to size, the Coast of Builders where it takes shape, and the Launch Citadel where real people use it.`,
    goalRestatement: `Design, build and ship your ${s} to real users.`,
    skills: [
      { key: "scoping", name: "Scoping", description: "Cutting an idea down to something that can be finished." },
      { key: "building", name: "Building", description: `Turning the plan for your ${s} into working software.`, requires: ["scoping"] },
      { key: "user-insight", name: "User Insight", description: "Learning what real users need by watching them use it.", requires: ["scoping"] },
      { key: "launching", name: "Launching", description: "Releasing, announcing and supporting a product in public.", requires: ["building", "user-insight"] },
    ],
    regions: [
      {
        key: "workshop-meadow",
        title: "The Workshop Meadow",
        description: `A sunny meadow of workbenches where your ${s} is planned and cut down to size.`,
        biome: "MEADOW",
        chains: [
          {
            key: "the-charter",
            title: "The Charter",
            premise: "Decide exactly what will ship and what will not.",
            quests: [
              { key: "problem-statement", title: "Naming the Problem", flavor: "Every good tool starts as a complaint.", objective: `Write who your ${s} is for, the problem it solves for them, and how they cope today.`, criteria: ["One specific kind of user is named", "Their current workaround is described"], difficulty: "TRIVIAL", minutes: 30, skills: ["scoping", "user-insight"] },
              { key: "cut-the-scope", title: "The Woodcutter's Rule", flavor: "Cut until it hurts, then cut once more.", objective: "List every feature you want, then keep only the three without which the product is pointless.", criteria: ["The full wish list is saved for later", "Exactly three launch features remain"], difficulty: "EASY", minutes: 45, skills: ["scoping"] },
              { key: "choose-the-stack", title: "Choosing the Tools", flavor: "A craftsman chooses tools they already know.", objective: `Choose ${f.stack}, favouring tools you already know, and write down why.`, criteria: ["Each choice has a one-line reason", "Nothing chosen is new to you unless it is unavoidable"], difficulty: "EASY", minutes: 45, skills: ["scoping", "building"] },
            ],
          },
        ],
        trial: { key: "trial-of-the-meadow", title: "The Foreman's Sign-off", flavor: "The foreman signs only a plan that fits the calendar.", objective: `Write a one-page launch plan for your ${s} with three features, the chosen tools and a launch date at most eight weeks away.`, criteria: ["The plan fits on one page", "The launch date is on your calendar", "Each feature has a rough size estimate"], minutes: 60, skills: ["scoping"] },
      },
      {
        key: "coast-of-builders",
        title: "The Coast of Builders",
        description: `A busy harbour where your ${s} is hammered together and tried by its first users.`,
        biome: "COAST",
        chains: [
          {
            key: "the-shipyard",
            title: "The Shipyard",
            premise: "Build the thinnest thing that works.",
            quests: [
              { key: "walking-skeleton", title: "Laying the Keel", flavor: "The keel comes before the sails.", objective: `Build ${f.slice} and get it running somewhere other than your machine.`, criteria: ["It runs outside your development machine", "Real data goes in and comes back out"], difficulty: "STANDARD", minutes: 240, skills: ["building"] },
              { key: "three-features", title: "Rigging the Masts", flavor: "Three masts, three sails, one ship.", objective: "Implement the three launch features from the plan, each usable end to end.", criteria: ["All three features work without manual fixes", "Each has been tried by you as a user would"], difficulty: "HARD", minutes: 480, skills: ["building"] },
            ],
          },
          {
            key: "the-harbour-folk",
            title: "The Harbour Folk",
            premise: "Talk to the people who will sail it.",
            quests: [
              { key: "user-interviews", title: "Tales at the Dockside", flavor: "The dockworkers know what the sea is really like.", objective: `Interview three people from your target users about the problem, without pitching your ${s}.`, criteria: ["Three sets of interview notes exist", "You list one assumption the interviews changed"], difficulty: "STANDARD", minutes: 120, skills: ["user-insight"] },
              { key: "first-users", title: "The Maiden Voyage", flavor: "A ship is tested with passengers aboard.", objective: `Give the working build to ${f.users} and watch at least two of them use it.`, criteria: ["At least two observed sessions are noted", "The three biggest problems they hit are listed"], difficulty: "STANDARD", minutes: 120, skills: ["user-insight", "building"] },
            ],
          },
        ],
        trial: { key: "trial-of-the-coast", title: "The Harbourmaster's Inspection", flavor: "No ship leaves harbour with a known leak.", objective: "Fix the three biggest problems from user testing and confirm with one of the same users that each is solved.", criteria: ["Each problem has a fix recorded", "A returning user confirms the fixes", "No new blocking bugs were introduced"], minutes: 300, skills: ["building", "user-insight"] },
      },
      {
        key: "launch-citadel",
        title: "The Launch Citadel",
        description: `The great gate where your ${s} goes out into the world under your name.`,
        biome: "CITADEL",
        chains: [
          {
            key: "the-launch-tower",
            title: "The Launch Tower",
            premise: "Make it public, then make it known.",
            quests: [
              { key: "production-ready", title: "Sealing the Hull", flavor: "Nothing ships until the hull is sealed.", objective: `Set up ${f.hosting}, plus basic error reporting you will actually check.`, criteria: ["The production build is reachable by others", "An error report reaches you when something breaks"], difficulty: "HARD", minutes: 180, skills: ["building", "launching"] },
              { key: "landing-page", title: "The Herald's Banner", flavor: "A banner tells the town why to come and look.", objective: `Write a short landing page or README explaining what your ${s} does, who it is for, and how to start.`, criteria: ["A stranger understands it in under a minute", "It includes a screenshot or demo"], difficulty: "STANDARD", minutes: 90, skills: ["launching", "user-insight"] },
              { key: "launch-checklist", title: "The Final Inventory", flavor: "Count the barrels before the voyage.", objective: "Run through a launch checklist: backups, a support contact, known issues, and a rollback plan.", criteria: ["Every checklist item is ticked or explained", "The rollback plan has been tried once"], difficulty: "STANDARD", minutes: 60, skills: ["launching"] },
            ],
          },
        ],
        trial: { key: "trial-of-the-launch", title: "The Launch Day", flavor: "The gates open and the town comes to see.", objective: `Launch your ${s} publicly with ${f.launch}, then answer every response for the first week.`, criteria: ["The launch is public and linked from your banner page", "Every response in the first week gets an answer", "You record how many people tried it"], minutes: 240, skills: ["launching", "user-insight"] },
      },
    ],
  };
}
