import type { Subject } from "./classify";
import type { Blueprint } from "./blueprint";

export function certificationBlueprint(subject: Subject): Blueprint {
  const s = subject.name;
  const t = subject.title;
  return {
    title: `The ${t} Examination`,
    premise: `The Guild's examiners hold the seal of ${s}. To earn it you will map the Ruins of the Syllabus, train in the Forest of Practice, and face the examiners themselves in the Citadel Hall.`,
    goalRestatement: `Prepare for and pass the ${s} exam on the first attempt.`,
    skills: [
      { key: "exam-mapping", name: "Exam Mapping", description: `Knowing exactly what the ${s} exam measures and how.` },
      { key: "domain-knowledge", name: "Domain Knowledge", description: `The material itself, studied domain by domain for ${s}.`, requires: ["exam-mapping"] },
      { key: "hands-on-practice", name: "Hands-on Practice", description: "Applying the material in labs, exercises and worked problems.", requires: ["exam-mapping"] },
      { key: "exam-technique", name: "Exam Technique", description: "Timing, question reading and calm under the clock.", requires: ["domain-knowledge", "hands-on-practice"] },
    ],
    regions: [
      {
        key: "ruins-of-the-syllabus",
        title: "The Ruins of the Syllabus",
        description: `Crumbling halls where the official outline of ${s} lies buried; map it before you study it.`,
        biome: "RUINS",
        chains: [
          {
            key: "the-survey",
            title: "The Survey",
            premise: "Learn the shape of the exam before its content.",
            quests: [
              { key: "read-the-blueprint", title: "Unearthing the Outline", flavor: "The examiners publish their map; few read it closely.", objective: `Download the official ${s} exam outline and list every domain with its weighting.`, criteria: ["Every domain and its percentage is listed", "Question format and time limit are noted"], difficulty: "TRIVIAL", minutes: 30, skills: ["exam-mapping"] },
              { key: "diagnostic-test", title: "Testing the Old Walls", flavor: "Find where the walls are weakest.", objective: "Take a full-length practice exam cold, before studying, and record your score per domain.", criteria: ["A score is recorded for every domain", "Your three weakest domains are named"], difficulty: "EASY", minutes: 120, skills: ["exam-mapping"] },
              { key: "study-plan", title: "The Cartographer's Schedule", flavor: "A map of weeks, not miles.", objective: "Book a provisional exam date and build a weekly study plan weighted toward your weakest domains.", criteria: ["The plan covers every week until the exam", "Weak domains get the most hours"], difficulty: "EASY", minutes: 45, skills: ["exam-mapping"] },
            ],
          },
        ],
        trial: { key: "trial-of-the-syllabus", title: "The Surveyor's Seal", flavor: "The surveyor stamps only a complete map.", objective: `Build a one-page ${s} study map: every domain, its weighting, your diagnostic score and the resources you will use.`, criteria: ["Every domain has at least one chosen resource", "Your weakest domain is scheduled first", "The exam date is fixed"], minutes: 60, skills: ["exam-mapping", "domain-knowledge"] },
      },
      {
        key: "forest-of-practice",
        title: "The Forest of Practice",
        description: "Dense woods of reading, labs and flashcards where knowledge is earned domain by domain.",
        biome: "FOREST",
        chains: [
          {
            key: "the-study-grove",
            title: "The Study Grove",
            premise: "Learn the material in the order that matters.",
            quests: [
              { key: "weakest-domain", title: "Clearing the Thicket", flavor: "Start where the undergrowth is thickest.", objective: "Study your weakest domain from your chosen resource, writing a one-page summary in your own words.", criteria: ["The summary is in your own words", "You score at least 70 percent on that domain's practice questions"], difficulty: "STANDARD", minutes: 300, skills: ["domain-knowledge"] },
              { key: "flashcard-deck", title: "The Herbalist's Cards", flavor: "Small cards, reviewed daily, grow deep roots.", objective: "Build a spaced-repetition deck of key facts and review it on ten separate days.", criteria: ["The deck covers every domain", "Ten review days are logged"], difficulty: "STANDARD", minutes: 150, skills: ["domain-knowledge"] },
            ],
          },
          {
            key: "the-training-yard",
            title: "The Training Yard",
            premise: "Knowledge becomes skill only through use.",
            quests: [
              { key: "hands-on-labs", title: "Sparring in the Yard", flavor: "Reading about a sword teaches little.", objective: `Complete hands-on labs or worked problems for the two heaviest-weighted ${s} domains.`, criteria: ["At least five labs or problem sets are finished", "Each has a note on what surprised you"], difficulty: "STANDARD", minutes: 300, skills: ["hands-on-practice"] },
              { key: "explain-it", title: "The Apprentice's Lesson", flavor: "To teach is to learn twice.", objective: "Explain three difficult concepts aloud or in writing to someone who does not know the field.", criteria: ["Three concepts are explained", "You note where your explanation stumbled"], difficulty: "STANDARD", minutes: 90, skills: ["hands-on-practice", "domain-knowledge"] },
            ],
          },
        ],
        trial: { key: "trial-of-the-forest", title: "The Woodland Examiner", flavor: "A second test, to see how far you have come.", objective: "Take a second full-length practice exam under timed conditions and beat your diagnostic score in every domain.", criteria: ["The exam is taken in one sitting under time", "Every domain improves on the diagnostic", "Remaining weak spots are listed"], minutes: 180, skills: ["domain-knowledge", "hands-on-practice"] },
      },
      {
        key: "citadel-hall",
        title: "The Citadel Hall",
        description: `The examination hall where the seal of ${s} is granted to those who are ready.`,
        biome: "CITADEL",
        chains: [
          {
            key: "the-final-preparations",
            title: "The Final Preparations",
            premise: "Sharpen technique and arrive calm.",
            quests: [
              { key: "error-log", title: "The Book of Mistakes", flavor: "Every wrong answer is a lesson in disguise.", objective: "Review every practice question you got wrong, writing why the right answer is right.", criteria: ["Every missed question has an explanation", "Patterns in your mistakes are listed"], difficulty: "HARD", minutes: 240, skills: ["exam-technique", "domain-knowledge"] },
              { key: "timed-drills", title: "Racing the Hourglass", flavor: "The hourglass never waits.", objective: "Do three timed question sets at real exam pace, flagging and returning to hard questions.", criteria: ["All three sets finish within time", "Your average time per question is recorded"], difficulty: "HARD", minutes: 180, skills: ["exam-technique"] },
              { key: "exam-logistics", title: "Readying the Satchel", flavor: "Arrive with nothing left to chance.", objective: "Confirm the exam booking, identification, route or online setup, and plan a light final two days.", criteria: ["Booking and identification are confirmed", "The final two days are planned with rest"], difficulty: "EASY", minutes: 30, skills: ["exam-technique"] },
            ],
          },
        ],
        trial: { key: "trial-of-the-hall", title: "The Examiners' Seal", flavor: "The hall falls quiet. Begin.", objective: `Sit the ${s} exam under official conditions, then record the overall result and every domain score.`, criteria: ["The exam has been taken", "The result is recorded", "If it was not passed, a retake plan targets the weakest domains"], minutes: 240, skills: ["exam-technique", "domain-knowledge"] },
      },
    ],
  };
}
