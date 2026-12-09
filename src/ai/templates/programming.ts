import type { Subject } from "./classify";
import type { Blueprint } from "./blueprint";

/** Per-language facts, so a Java campaign and a Python campaign differ in substance. */
interface LanguageFacts {
  readonly toolchain: string;
  readonly packages: string;
  readonly tests: string;
  readonly idiom: string;
  readonly project: string;
  readonly concurrency: string;
}

const FACTS: Readonly<Record<string, LanguageFacts>> = {
  python: { toolchain: "python and a virtual environment", packages: "pip and a requirements file", tests: "pytest", idiom: "list comprehensions and context managers", project: "a command-line expense tracker", concurrency: "asyncio" },
  java: { toolchain: "a JDK with Maven or Gradle", packages: "Maven Central dependencies", tests: "JUnit", idiom: "interfaces, records and generics", project: "a library-lending REST service", concurrency: "the java.util.concurrent executors" },
  javascript: { toolchain: "Node and npm", packages: "npm packages", tests: "a test runner such as Vitest", idiom: "promises, closures and array methods", project: "a browser habit tracker", concurrency: "the event loop and async functions" },
  typescript: { toolchain: "Node with the TypeScript compiler", packages: "typed npm packages", tests: "Vitest", idiom: "union types, narrowing and generics", project: "a typed kanban board API", concurrency: "async functions and Promise.all" },
  rust: { toolchain: "rustup and cargo", packages: "crates from crates.io", tests: "cargo test", idiom: "ownership, borrowing and enums with match", project: "a fast log-file analyser", concurrency: "threads with channels" },
  go: { toolchain: "the go toolchain and modules", packages: "Go modules", tests: "go test with table tests", idiom: "interfaces, slices and error values", project: "a URL-shortening HTTP service", concurrency: "goroutines and channels" },
  "c#": { toolchain: "the dotnet SDK", packages: "NuGet packages", tests: "xUnit", idiom: "LINQ, records and properties", project: "a personal budgeting console app", concurrency: "async and await" },
  "c++": { toolchain: "a compiler with CMake", packages: "vcpkg or Conan libraries", tests: "GoogleTest", idiom: "RAII, references and the standard containers", project: "a text-adventure engine", concurrency: "std::thread and std::mutex" },
  kotlin: { toolchain: "Gradle with the Kotlin plugin", packages: "Gradle dependencies", tests: "JUnit with Kotlin assertions", idiom: "null safety, data classes and extension functions", project: "a recipe-scaling service", concurrency: "coroutines" },
  swift: { toolchain: "Xcode or the Swift package manager", packages: "Swift packages", tests: "XCTest", idiom: "optionals, structs and protocols", project: "a workout-log app", concurrency: "async and await with actors" },
  ruby: { toolchain: "Ruby with Bundler", packages: "gems", tests: "RSpec or Minitest", idiom: "blocks, iterators and modules", project: "a bookmark manager", concurrency: "threads and queues" },
  php: { toolchain: "PHP with Composer", packages: "Composer packages", tests: "PHPUnit", idiom: "typed properties, arrays and namespaces", project: "a guestbook web app", concurrency: "queued background jobs" },
  sql: { toolchain: "a local PostgreSQL database", packages: "schema migrations", tests: "assertion queries against known data", idiom: "joins, grouping and window functions", project: "a reporting database for a small shop", concurrency: "transactions and isolation levels" },
};

const DEFAULT_FACTS: LanguageFacts = {
  toolchain: "the language's compiler or interpreter",
  packages: "its package manager",
  tests: "its standard test framework",
  idiom: "its core data structures and control flow",
  project: "a small command-line utility you would use yourself",
  concurrency: "its concurrency primitives",
};

export function programmingBlueprint(subject: Subject): Blueprint {
  const s = subject.name;
  const t = subject.title;
  const f = (subject.variant && FACTS[subject.variant]) || DEFAULT_FACTS;
  return {
    title: `The ${t} Codex`,
    premise: `The Guild has opened the ${t} Codex to you. Three regions lie ahead: the Syntax Meadows where every program begins, the Forest of Modules where code learns to cooperate, and the Citadel of Craft where you will ship something real in ${s}.`,
    goalRestatement: `Learn to write, test and ship real programs in ${s}.`,
    skills: [
      { key: "syntax-fluency", name: `${t} Syntax`, description: `Reading and writing everyday ${s} without reaching for a reference.` },
      { key: "data-modelling", name: "Data Modelling", description: `Shaping problems into types and collections that ${s} handles well.`, requires: ["syntax-fluency"] },
      { key: "testing-discipline", name: "Testing Discipline", description: `Proving code works with ${f.tests} before trusting it.`, requires: ["syntax-fluency"] },
      { key: "shipping-craft", name: "Shipping Craft", description: "Packaging, documenting and releasing work another person can run.", requires: ["data-modelling", "testing-discipline"] },
    ],
    regions: [
      {
        key: "syntax-meadows",
        title: "The Syntax Meadows",
        description: `Open fields where your first ${s} programs take root and the toolchain stops being a mystery.`,
        biome: "MEADOW",
        chains: [
          {
            key: "first-light",
            title: "First Light",
            premise: `Install the tools and make ${s} answer you.`,
            quests: [
              { key: "kindle-the-toolchain", title: "Kindle the Toolchain", flavor: "Every journey starts with a working forge.", objective: `Install ${f.toolchain} and run a program that prints your name and today's date.`, criteria: ["The program runs from a terminal without errors", "You can explain what each line of it does"], difficulty: "TRIVIAL", minutes: 30, skills: ["syntax-fluency"] },
              { key: "variables-and-branches", title: "Forks in the Path", flavor: "A program that cannot decide is only a recipe.", objective: `Write a ${s} program that reads a number and reports whether it is even, odd, negative or zero.`, criteria: ["All four cases print the right message", "Invalid input is handled without a crash"], difficulty: "EASY", minutes: 45, skills: ["syntax-fluency"] },
              { key: "loops-and-functions", title: "The Looping Well", flavor: "Repetition, tamed, becomes power.", objective: `Write three small functions in ${s}: one sums a list, one finds its largest value, one counts words in a sentence.`, criteria: ["Each function is called with at least two different inputs", "No function is longer than twenty lines"], difficulty: "EASY", minutes: 60, skills: ["syntax-fluency"] },
            ],
          },
        ],
        trial: { key: "trial-of-syntax", title: "Trial of the Meadow Warden", flavor: "The warden asks for one program built from everything you know.", objective: `Build a number-guessing game in ${s} with a loop, branching hints, input validation and a final score.`, criteria: ["The game can be played start to finish", "Bad input never crashes it", "The code is split into named functions"], minutes: 120, skills: ["syntax-fluency"] },
      },
      {
        key: "forest-of-modules",
        title: "The Forest of Modules",
        description: `Dense woods where ${s} programs grow into modules, data structures and tests that guard them.`,
        biome: "FOREST",
        chains: [
          {
            key: "shapes-of-data",
            title: "Shapes of Data",
            premise: `Learn how ${s} wants data to be organised.`,
            quests: [
              { key: "collections-study", title: "The Collector's Satchel", flavor: "Lists, maps and sets each carry a different load.", objective: `Model a small library catalogue in ${s} using ${f.idiom}, supporting add, search and remove.`, criteria: ["Searching by title and by author both work", "Removing a missing book is handled gracefully"], difficulty: "STANDARD", minutes: 90, skills: ["data-modelling"] },
              { key: "modules-and-packages", title: "Roots and Packages", flavor: "No coder works alone; libraries are old allies.", objective: `Split the catalogue into separate modules and add one dependency through ${f.packages}.`, criteria: ["The project builds from a clean checkout", "The dependency is declared, not copied in"], difficulty: "STANDARD", minutes: 75, skills: ["data-modelling", "shipping-craft"] },
            ],
          },
          {
            key: "wardens-of-correctness",
            title: "Wardens of Correctness",
            premise: "Code you cannot test is code you cannot change.",
            quests: [
              { key: "first-test-suite", title: "Oaths of the Test Suite", flavor: "A test is a promise the code must keep.", objective: `Write at least eight ${f.tests} tests for the catalogue, including empty and duplicate cases.`, criteria: ["All tests pass", "At least two tests cover edge cases"], difficulty: "STANDARD", minutes: 90, skills: ["testing-discipline"] },
              { key: "error-handling", title: "Mending Broken Bridges", flavor: "Failure handled well is a feature.", objective: `Make the catalogue load from and save to a file, handling missing or corrupt files with clear ${s} error handling.`, criteria: ["A missing file starts an empty catalogue", "A corrupt file produces a readable message, not a crash"], difficulty: "STANDARD", minutes: 90, skills: ["testing-discipline", "data-modelling"] },
            ],
          },
        ],
        trial: { key: "trial-of-modules", title: "The Grove Keeper's Audit", flavor: "The keeper reads every line and runs every test.", objective: `Refactor the catalogue so data, storage and interface live in separate ${s} modules, with the test suite still green.`, criteria: ["Each module has a single clear responsibility", "Every test still passes after the refactor", "A friend can run it from your written instructions"], minutes: 180, skills: ["data-modelling", "testing-discipline"] },
      },
      {
        key: "citadel-of-craft",
        title: "The Citadel of Craft",
        description: `The high citadel where ${s} work leaves your machine and survives contact with other people.`,
        biome: "CITADEL",
        chains: [
          {
            key: "the-capstone-forge",
            title: "The Capstone Forge",
            premise: `Plan, build and release ${f.project}.`,
            quests: [
              { key: "capstone-blueprint", title: "Drafting the Blueprint", flavor: "A plan written down is half a project built.", objective: `Write a one-page plan for ${f.project}: features, data model, and what will be left out.`, criteria: ["The plan lists no more than five features", "It names what is deliberately out of scope"], difficulty: "EASY", minutes: 45, skills: ["data-modelling", "shipping-craft"] },
              { key: "concurrency-study", title: "Many Hands at Once", flavor: "Some work must happen side by side.", objective: `Use ${f.concurrency} in ${s} to perform two slow operations at the same time and measure the speed-up.`, criteria: ["Both timings are recorded", "Shared data is protected from races"], difficulty: "HARD", minutes: 120, skills: ["syntax-fluency", "testing-discipline"] },
              { key: "capstone-build", title: "Raising the Walls", flavor: "The plan meets the keyboard.", objective: `Implement every planned feature of ${f.project} with tests for the core logic.`, criteria: ["Every planned feature works end to end", "The core logic has automated tests"], difficulty: "HARD", minutes: 360, skills: ["data-modelling", "testing-discipline", "shipping-craft"] },
            ],
          },
        ],
        trial: { key: "trial-of-craft", title: "The Citadel Release", flavor: "The gates open only for work that others can use.", objective: `Publish ${f.project} with a README, installation steps and a tagged release that another person installs and runs.`, criteria: ["Someone else installs and runs it from your README", "The release is tagged with a version number", "Known limitations are written down honestly"], minutes: 240, skills: ["shipping-craft", "testing-discipline"] },
      },
    ],
  };
}
