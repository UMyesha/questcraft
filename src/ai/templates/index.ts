import { bookBlueprint } from "./book";
import { certificationBlueprint } from "./certification";
import type { ArchetypeId, Subject } from "./classify";
import { fitnessBlueprint } from "./fitness";
import { genericBlueprint } from "./generic";
import { habitBlueprint } from "./habit";
import { instrumentBlueprint } from "./instrument";
import { programmingBlueprint } from "./programming";
import { sideProjectBlueprint } from "./sideProject";
import { spokenLanguageBlueprint } from "./spokenLanguage";
import type { Blueprint } from "./blueprint";

export const BLUEPRINTS: Readonly<Record<ArchetypeId, (subject: Subject) => Blueprint>> = Object.freeze({
  programming: programmingBlueprint,
  instrument: instrumentBlueprint,
  fitness: fitnessBlueprint,
  book: bookBlueprint,
  "side-project": sideProjectBlueprint,
  certification: certificationBlueprint,
  "spoken-language": spokenLanguageBlueprint,
  habit: habitBlueprint,
  generic: genericBlueprint,
});

export { classifyGoal, ARCHETYPES, FALLBACK_SUBJECT, type ArchetypeId, type Classification, type Subject } from "./classify";
export { toContract, type Blueprint } from "./blueprint";
