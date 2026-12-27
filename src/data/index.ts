import type { Symptom } from "./types";
import { batterySymptoms } from "./symptoms/battery";
import { motorSymptoms } from "./symptoms/motor";
import { electricalSymptoms } from "./symptoms/electrical";
import { displaySymptoms } from "./symptoms/display";
import { brakeSymptoms } from "./symptoms/brakes";
import { drivetrainSymptoms } from "./symptoms/drivetrain";
import { suspensionSymptoms } from "./symptoms/suspension";
import { everydaySymptoms } from "./symptoms/everyday";
import { moreSymptoms } from "./symptoms/more";
import { codeCount } from "./codes";
import { controllerSymptoms } from "./symptoms/controller";

export const symptoms: Symptom[] = [
  ...batterySymptoms,
  ...motorSymptoms,
  ...electricalSymptoms,
  ...displaySymptoms,
  ...brakeSymptoms,
  ...drivetrainSymptoms,
  ...suspensionSymptoms,
  ...controllerSymptoms,
  ...everydaySymptoms,
  ...moreSymptoms,
];

export const symptomById = new Map(symptoms.map((s) => [s.id, s]));
export const symptomBySlug = new Map(symptoms.map((s) => [s.slug, s]));

export function symptomsOf(categoryId: string): Symptom[] {
  return symptoms.filter((s) => s.categoryId === categoryId);
}

/** Authored volume, surfaced as an honest "what's actually here" figure. */
export const coverage = {
  symptoms: symptoms.length,
  questions: symptoms.reduce((n, s) => n + s.questions.length, 0),
  causes: symptoms.reduce((n, s) => n + s.causes.length, 0),
  /** Brand codes listed on /codes, counted from the data rather than typed again. */
  codes: codeCount,
  checks: symptoms.reduce(
    (n, s) => n + s.questions.reduce((m, q) => m + (q.steps?.length ?? 0), 0),
    0,
  ),
};

export * from "./types";
export * from "./categories";
export { validateContent } from "./validate";
