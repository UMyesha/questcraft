import type { Subject } from "./classify";
import type { Blueprint } from "./blueprint";

/** Per-family technique, so piano and drums are different journeys. */
interface InstrumentFacts {
  readonly posture: string;
  readonly technique: string;
  readonly scale: string;
  readonly coordination: string;
  readonly piece: string;
  readonly reading: string;
}

const FACTS: Readonly<Record<string, InstrumentFacts>> = {
  bass: { posture: "strap height, plucking-hand anchor and fretting-hand shape", technique: "alternating two-finger plucking", scale: "the major and minor pentatonic box shapes", coordination: "locking root notes to a kick-drum pattern", piece: "a groove-driven song with a walking or syncopated bass line", reading: "bass tablature and rhythm notation" },
  guitar: { posture: "seated posture, pick grip and fretting-hand thumb position", technique: "clean open chords and changes between them", scale: "the minor pentatonic scale in two positions", coordination: "strumming patterns while changing chords", piece: "a full song with verse and chorus chord changes", reading: "chord charts and tablature" },
  strings: { posture: "holding position and relaxed strumming wrist", technique: "the four basic open chords", scale: "the C major scale on the top strings", coordination: "island strum patterns with clean changes", piece: "a complete song you can sing along to", reading: "chord diagrams and simple tablature" },
  keys: { posture: "bench height, curved fingers and relaxed wrists", technique: "five-finger patterns in both hands", scale: "C, G and F major scales hands together", coordination: "hands playing different rhythms at once", piece: "a short classical or pop piece with both hands", reading: "treble and bass clef notation" },
  bowed: { posture: "instrument hold and a balanced bow grip", technique: "straight bowing on open strings", scale: "one-octave D and A major scales", coordination: "bow changes matched to finger placement", piece: "a folk tune or étude with shifting dynamics", reading: "standard notation in your instrument's clef" },
  drums: { posture: "throne height, stick grip and pedal heel position", technique: "single and double stroke rudiments", scale: "the basic eighth-note rock beat with variations", coordination: "independent hands and feet across a groove", piece: "a full song played along to a recording with fills", reading: "drum notation for kit parts" },
  voice: { posture: "aligned posture and breathing from the diaphragm", technique: "sustained tones with steady breath support", scale: "major scales sung on vowels across your comfortable range", coordination: "pitch accuracy while shaping clear words", piece: "a complete song performed with expression", reading: "melody lines in standard notation" },
  wind: { posture: "embouchure, breath support and hand position", technique: "long tones with a steady sound", scale: "two major scales slurred and tongued", coordination: "articulation matched to finger changes", piece: "a melody or étude with phrasing and dynamics", reading: "standard notation for your instrument" },
};

const DEFAULT_FACTS: InstrumentFacts = {
  posture: "a comfortable, sustainable playing position",
  technique: "producing a clean, controlled sound",
  scale: "your instrument's first major scale",
  coordination: "keeping time while changing notes",
  piece: "a complete piece from start to finish",
  reading: "the notation your instrument uses",
};

export function instrumentBlueprint(subject: Subject): Blueprint {
  const s = subject.name;
  const t = subject.title;
  const f = (subject.variant && FACTS[subject.variant]) || DEFAULT_FACTS;
  const verb = subject.variant === "voice" ? "sing" : `play ${s}`;
  const on = subject.variant === "voice" ? "" : ` on ${s}`;
  return {
    title: `The ${t} Ballad`,
    premise: `The bards of the Guild will teach you ${s}, but only through practice you can hear. Your road runs from the Meadow of First Notes, through the Echoing Coast of rhythm and reading, to the Citadel Stage where you will perform.`,
    goalRestatement: `Learn to ${verb} well enough to perform a complete piece for others.`,
    skills: [
      { key: "technique", name: `${t} Technique`, description: `Physical control of ${s}: ${f.technique}.` },
      { key: "timekeeping", name: "Timekeeping", description: "Holding a steady pulse with and without a metronome.", requires: ["technique"] },
      { key: "music-reading", name: "Reading Music", description: `Turning ${f.reading} into sound.`, requires: ["technique"] },
      { key: "performance", name: "Performance", description: "Playing through mistakes for a listener, with expression.", requires: ["timekeeping", "music-reading"] },
    ],
    regions: [
      {
        key: "meadow-of-first-notes",
        title: "The Meadow of First Notes",
        description: `A quiet meadow where your hands and ${s} come to an understanding.`,
        biome: "MEADOW",
        chains: [
          {
            key: "the-first-sound",
            title: "The First Sound",
            premise: `Build the habits every ${s} player relies on.`,
            quests: [
              { key: "set-the-stance", title: "Setting the Stance", flavor: "Bad posture is a debt paid in sore wrists.", objective: `Learn ${f.posture}, then record a one-minute video to compare against a reference.`, criteria: ["The recording shows the posture held for a full minute", "You note one thing to correct next time"], difficulty: "TRIVIAL", minutes: 30, skills: ["technique"] },
              { key: "clean-tone", title: "A Clean Tone", flavor: "Before speed comes clarity.", objective: `Practise ${f.technique} slowly for four sessions of fifteen minutes each.`, criteria: ["Four practice sessions are logged", "A recording of the last session sounds even and clean"], difficulty: "EASY", minutes: 60, skills: ["technique"] },
              { key: "meet-the-metronome", title: "Meeting the Metronome", flavor: "The metronome is a stern but honest teacher.", objective: `Play ${f.scale} with a metronome at 60 beats per minute without dropping a beat.`, criteria: ["Two clean passes in a row at 60 bpm", "Tempo is written in your practice log"], difficulty: "EASY", minutes: 60, skills: ["technique", "timekeeping"] },
            ],
          },
        ],
        trial: { key: "trial-of-first-notes", title: "The Shepherd's Ear", flavor: "The shepherd listens for a sound that is yours.", objective: `Record yourself playing ${f.scale} and a simple melody${on}, steady and clean at 70 beats per minute.`, criteria: ["The recording has no restarts", "Every note is audible and in time", "You compare it to your first recording and note progress"], minutes: 90, skills: ["technique", "timekeeping"] },
      },
      {
        key: "echoing-coast",
        title: "The Echoing Coast",
        description: `A shoreline of rhythms and written music, where ${s} becomes a language you can read.`,
        biome: "COAST",
        chains: [
          {
            key: "tides-of-rhythm",
            title: "Tides of Rhythm",
            premise: "Rhythm is the ground music walks on.",
            quests: [
              { key: "subdivide-the-beat", title: "Counting the Waves", flavor: "Every beat hides smaller beats inside it.", objective: "Clap and then play quarter, eighth and triplet patterns against a metronome, counting aloud.", criteria: ["Each subdivision is played for one minute without drifting", "You can switch between them on cue"], difficulty: "STANDARD", minutes: 60, skills: ["timekeeping"] },
              { key: "coordination-drill", title: "The Twin Currents", flavor: "Two motions, one musician.", objective: `Work on ${f.coordination} until it holds at a comfortable tempo for two minutes.`, criteria: ["Two minutes at a steady tempo", "Your log shows the tempo rising across sessions"], difficulty: "STANDARD", minutes: 90, skills: ["technique", "timekeeping"] },
            ],
          },
          {
            key: "the-written-shore",
            title: "The Written Shore",
            premise: "Learn to read what other musicians wrote down.",
            quests: [
              { key: "decode-notation", title: "Runes in the Sand", flavor: "The marks on the page are older than any teacher.", objective: `Learn ${f.reading} well enough to name every symbol in a sixteen-bar exercise.`, criteria: ["Every note and rest in the exercise is named correctly", "You can clap its rhythm without playing"], difficulty: "STANDARD", minutes: 75, skills: ["music-reading"] },
              { key: "sight-reading", title: "Reading the Tide", flavor: "Unfamiliar music, read in real time.", objective: `Sight-read five short unfamiliar exercises${on}, one per day, recording each first attempt.`, criteria: ["Five first-attempt recordings exist", "The fifth has fewer stops than the first"], difficulty: "STANDARD", minutes: 75, skills: ["music-reading", "timekeeping"] },
            ],
          },
        ],
        trial: { key: "trial-of-the-coast", title: "The Lighthouse Duet", flavor: "The keeper plays; you must keep up.", objective: `Learn a sixteen-bar piece from notation and play it${on} along with a backing track at full tempo.`, criteria: ["You stay with the backing track to the end", "Rhythms match the written part", "A recording of the duet is saved"], minutes: 150, skills: ["music-reading", "timekeeping"] },
      },
      {
        key: "citadel-stage",
        title: "The Citadel Stage",
        description: `The great hall where your music is heard by an audience, mistakes and all.`,
        biome: "CITADEL",
        chains: [
          {
            key: "the-repertoire",
            title: "The Repertoire",
            premise: `Prepare ${f.piece}.`,
            quests: [
              { key: "choose-the-piece", title: "Choosing the Ballad", flavor: "A performer picks a song worth the work.", objective: `Choose ${f.piece} slightly above your level and mark its hardest four bars.`, criteria: ["The piece and a recording of it are saved", "The four hardest bars are marked"], difficulty: "EASY", minutes: 30, skills: ["music-reading"] },
              { key: "slow-practice", title: "The Patient Forge", flavor: "Slow is smooth, and smooth becomes fast.", objective: "Practise the hardest four bars at half tempo, raising the metronome five beats only after three clean passes.", criteria: ["Your log shows each tempo step", "The passage reaches at least eighty percent of full tempo"], difficulty: "HARD", minutes: 180, skills: ["technique", "timekeeping"] },
              { key: "dress-rehearsal", title: "Dress Rehearsal", flavor: "The stage lights warm before the show.", objective: "Play the whole piece three times in a row as if performing, without stopping for mistakes.", criteria: ["Three complete run-throughs without restarting", "You note where nerves affected the playing"], difficulty: "HARD", minutes: 90, skills: ["performance"] },
            ],
          },
        ],
        trial: { key: "trial-of-the-stage", title: "The Citadel Recital", flavor: "The hall falls silent. It is your turn.", objective: `Perform ${f.piece}${on} for at least one listener, live or recorded in a single take.`, criteria: ["The performance is one unedited take", "At least one person heard it", "You write down what went well and what to try next"], minutes: 60, skills: ["performance", "technique"] },
      },
    ],
  };
}
