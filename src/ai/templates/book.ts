import type { Subject } from "./classify";
import type { Blueprint } from "./blueprint";

interface BookFacts {
  readonly plan: string;
  readonly unit: string;
  readonly length: string;
  readonly craft: string;
  readonly research: string;
  readonly readers: string;
}

const FACTS: Readonly<Record<string, BookFacts>> = {
  fiction: { plan: "a protagonist, what they want, what stands in the way and how it ends", unit: "scenes", length: "60,000 words", craft: "scene structure with a turn in every scene", research: "three published novels in the same genre, noting how each opens", readers: "two readers who enjoy the genre" },
  memoir: { plan: "the central question your life story answers and the moments that answer it", unit: "chapters", length: "50,000 words", craft: "turning a remembered moment into a scene with dialogue and detail", research: "three published memoirs, noting how each handles time", readers: "two readers who will be honest about clarity" },
  nonfiction: { plan: "the promise to the reader, the chapter list and the argument of each chapter", unit: "chapters", length: "40,000 words", craft: "explaining one idea per section with an example", research: "the five best existing books on the subject and what each leaves out", readers: "two readers from your intended audience" },
};

export function bookBlueprint(subject: Subject): Blueprint {
  const s = subject.name;
  const t = subject.title;
  const f = (subject.variant && FACTS[subject.variant]) || (FACTS.nonfiction as BookFacts);
  return {
    title: `The Scribe's ${t}`,
    premise: `The Guild's archive has an empty shelf with your name on it. To fill it you will cross the Ruins of Ideas to find your story, the Forest of Drafts where the words pile up, and the Citadel Library where your ${s} becomes a finished manuscript.`,
    goalRestatement: `Plan, draft, revise and finish a complete ${s} manuscript.`,
    skills: [
      { key: "story-architecture", name: "Story Architecture", description: `Planning a ${s} so every part earns its place.` },
      { key: "drafting-stamina", name: "Drafting Stamina", description: "Producing words on a schedule, even on difficult days.", requires: ["story-architecture"] },
      { key: "prose-craft", name: "Prose Craft", description: `Sentences and ${f.unit} that read clearly and well.`, requires: ["story-architecture"] },
      { key: "revision-eye", name: "Revision Eye", description: "Seeing what a draft needs and cutting what it does not.", requires: ["drafting-stamina", "prose-craft"] },
    ],
    regions: [
      {
        key: "ruins-of-ideas",
        title: "The Ruins of Ideas",
        description: `Ancient ruins full of half-remembered stories; here you dig out the one your ${s} will tell.`,
        biome: "RUINS",
        chains: [
          {
            key: "the-excavation",
            title: "The Excavation",
            premise: "Find the book before you write it.",
            quests: [
              { key: "study-the-shelf", title: "Studying the Old Shelves", flavor: "Every scribe first reads what others have written.", objective: `Read or skim ${f.research}.`, criteria: ["Notes exist for each book you studied", "You name one thing your book will do differently"], difficulty: "EASY", minutes: 240, skills: ["story-architecture"] },
              { key: "one-line-pitch", title: "The Carved Inscription", flavor: "If it cannot be carved in one line, it is not yet clear.", objective: `Write a one-sentence pitch and a one-paragraph summary of your ${s}.`, criteria: ["The pitch is a single sentence", "A friend can repeat the idea back after reading it"], difficulty: "TRIVIAL", minutes: 45, skills: ["story-architecture"] },
              { key: "the-outline", title: "Mapping the Catacombs", flavor: "A map keeps the scribe from wandering in the dark.", objective: `Outline the whole book: ${f.plan}.`, criteria: ["Every chapter or section has a one-line summary", "The ending is decided, even if it may change"], difficulty: "STANDARD", minutes: 180, skills: ["story-architecture"] },
            ],
          },
        ],
        trial: { key: "trial-of-the-ruins", title: "The Archivist's Question", flavor: "The archivist asks whether this book deserves a shelf.", objective: `Write a two-page synopsis of your ${s} covering beginning, middle and end, then revise it once.`, criteria: ["The synopsis covers the full arc", "A second version improves on the first", "You can explain why a reader would care"], minutes: 150, skills: ["story-architecture", "prose-craft"] },
      },
      {
        key: "forest-of-drafts",
        title: "The Forest of Drafts",
        description: "A vast forest where the first draft grows one page at a time.",
        biome: "FOREST",
        chains: [
          {
            key: "the-daily-page",
            title: "The Daily Page",
            premise: "The draft is built from showing up.",
            quests: [
              { key: "writing-ritual", title: "Lighting the Scribe's Lamp", flavor: "The lamp lit at the same hour becomes a ritual.", objective: "Choose a fixed writing time and place and write at least 300 words in it on five separate days.", criteria: ["Five dated sessions with word counts", "The time and place stayed the same"], difficulty: "STANDARD", minutes: 150, skills: ["drafting-stamina"] },
              { key: "first-quarter", title: "The First Quarter Mile", flavor: "A quarter of the way is further than most travellers reach.", objective: `Draft the first quarter of your ${s}, roughly a quarter of ${f.length}, without revising as you go.`, criteria: ["The word count reaches a quarter of the target", "You resisted rewriting earlier pages"], difficulty: "HARD", minutes: 480, skills: ["drafting-stamina"] },
            ],
          },
          {
            key: "the-craftsmans-grove",
            title: "The Craftsman's Grove",
            premise: "Sharpen the tools while the draft grows.",
            quests: [
              { key: "craft-study", title: "Lessons of the Grove", flavor: "Even master scribes study their craft.", objective: `Study ${f.craft} in two books you admire and rewrite one of your own ${f.unit} using what you learned.`, criteria: ["Notes on both examples exist", "The rewritten section is saved beside the original"], difficulty: "STANDARD", minutes: 120, skills: ["prose-craft"] },
              { key: "midpoint-draft", title: "The Heart of the Forest", flavor: "The middle is where most manuscripts are lost.", objective: `Keep drafting until the manuscript passes the halfway point of ${f.length}.`, criteria: ["The word count passes the halfway mark", "Your writing log shows steady sessions"], difficulty: "HARD", minutes: 480, skills: ["drafting-stamina", "prose-craft"] },
            ],
          },
        ],
        trial: { key: "trial-of-the-forest", title: "The Last Page of the Draft", flavor: "The forest ends where the draft ends.", objective: `Finish the complete first draft of your ${s}, from first page to last.`, criteria: ["The draft has a beginning, middle and end", "The final word count is recorded", "You wait at least one week before rereading it"], minutes: 480, skills: ["drafting-stamina", "prose-craft"] },
      },
      {
        key: "citadel-library",
        title: "The Citadel Library",
        description: `The great library where drafts become books and your ${s} meets its first readers.`,
        biome: "CITADEL",
        chains: [
          {
            key: "the-revision",
            title: "The Revision",
            premise: "Writing is rewriting.",
            quests: [
              { key: "structural-pass", title: "Rebuilding the Foundations", flavor: "Fix the walls before painting them.", objective: "Reread the whole draft, list its three biggest structural problems and fix them first.", criteria: ["The list of three problems is written", "Each problem has a note on how it was fixed"], difficulty: "HARD", minutes: 360, skills: ["revision-eye"] },
              { key: "beta-readers", title: "The First Patrons", flavor: "A book is finished by its readers.", objective: `Share the revised manuscript with ${f.readers} and collect written feedback.`, criteria: ["Two sets of feedback are received", "Recurring comments are listed"], difficulty: "STANDARD", minutes: 60, skills: ["revision-eye"] },
              { key: "line-edit", title: "Polishing the Gilt", flavor: "Every sentence is weighed once more.", objective: "Line-edit the manuscript, addressing reader feedback and cutting weak or repeated sentences.", criteria: ["Every chapter has had a line-editing pass", "The feedback list is marked as addressed or declined"], difficulty: "HARD", minutes: 480, skills: ["prose-craft", "revision-eye"] },
            ],
          },
        ],
        trial: { key: "trial-of-the-library", title: "The Shelving Ceremony", flavor: "The archivist places your book on the shelf.", objective: `Produce a clean, formatted final manuscript of your ${s} and send it to a publisher, an agent, or a self-publishing platform.`, criteria: ["The manuscript is formatted to the destination's guidelines", "It has been submitted or published", "You record what you would do differently next time"], minutes: 240, skills: ["revision-eye", "prose-craft"] },
      },
    ],
  };
}
