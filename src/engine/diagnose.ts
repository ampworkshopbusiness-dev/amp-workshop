/**
 * Diagnostic engine.
 *
 * Deliberately simple and auditable: a rider's answer applies integer evidence
 * weights to candidate causes, weights accumulate against each cause's prior,
 * and the ranking is normalised into a confidence figure. It is a *ranker*, not
 * a diagnosis - the UI has to say so.
 */

import type { Answer, Cause, Question, Symptom } from "../data/types";

export interface Ranked {
  cause: Cause;
  /** 0–1, normalised across all candidates. */
  confidence: number;
  /** Raw accumulated score including prior. Exposed for the "why this ranking" panel. */
  score: number;
  /** Net evidence contributed by answers, excluding the prior. */
  evidence: number;
}

export interface EngineState {
  symptomId: string;
  /** question id -> chosen answer id */
  answers: Record<string, string>;
  /** question ids still to ask, in order */
  queue: string[];
  /** set when a dangerous finding halts the flow */
  safetyStop?: { questionId: string; answerId: string; message: string };
  servicePrompt: boolean;
}

/**
 * Decisiveness is relative, not absolute. With nine candidates in play a 40%
 * leader is a clear winner, and a fixed 0.6 bar would make the early exit
 * unreachable on exactly the symptoms where it earns its keep.
 */
const CONFIDENT_FLOOR = 0.34;
/** The leader must be this many times ahead of the runner-up. */
const LEAD_MULTIPLIER = 1.8;
/** A cause this far behind the leader is no longer worth asking about. */
const DROPOUT_MARGIN = 0.08;

export function initState(symptom: Symptom): EngineState {
  const flow = symptom.flow?.length ? symptom.flow : symptom.questions.map((q) => q.id);
  return {
    symptomId: symptom.id,
    answers: {},
    queue: flow.filter((id) => symptom.questions.some((q) => q.id === id)),
    servicePrompt: false,
  };
}

export function questionById(symptom: Symptom, id: string): Question | undefined {
  return symptom.questions.find((q) => q.id === id);
}

export function answerOf(question: Question, answerId: string): Answer | undefined {
  return question.answers.find((a) => a.id === answerId);
}

export function rank(symptom: Symptom, answers: Record<string, string>): Ranked[] {
  const evidence = new Map<string, number>(symptom.causes.map((c) => [c.id, 0]));

  for (const [questionId, answerId] of Object.entries(answers)) {
    const question = questionById(symptom, questionId);
    const answer = question && answerOf(question, answerId);
    if (!answer?.evidence) continue;
    for (const hit of answer.evidence) {
      if (!evidence.has(hit.cause)) continue;
      evidence.set(hit.cause, (evidence.get(hit.cause) ?? 0) + hit.weight);
    }
  }

  // Priors get a floor so an early answer can't fully delete a plausible suspect.
  const raw = symptom.causes.map((cause) => {
    const net = evidence.get(cause.id) ?? 0;
    return { cause, net, score: Math.max(0.15, cause.prior) + net };
  });

  const total = raw.reduce((sum, r) => sum + Math.max(0, r.score), 0) || 1;

  return raw
    .map((r) => ({
      cause: r.cause,
      net: r.net,
      score: r.score,
      confidence: Math.max(0, r.score) / total,
    }))
    .sort((a, b) => b.score - a.score)
    .map(({ cause, score, net, confidence }) => ({ cause, score, confidence, evidence: net }));
}

/**
 * Decides what to ask next.
 *
 * Branching answers can enqueue their own follow-ups; otherwise we walk the
 * declared flow. Questions whose remaining candidates can no longer change the
 * ranking are dropped, which keeps a 5-question flow from asking about brakes
 * once the battery is clearly the answer.
 */
export function nextQuestion(symptom: Symptom, state: EngineState): Question | null {
  if (state.safetyStop) return null;
  const [head, ...rest] = state.queue;
  if (!head) return null;

  const question = questionById(symptom, head);
  if (!question) return nextQuestion(symptom, { ...state, queue: rest });
  return question;
}

/** Apply an answer, honouring safety stops, branches, and pruning. */
export function choose(
  symptom: Symptom,
  state: EngineState,
  questionId: string,
  answerId: string,
): EngineState {
  const question = questionById(symptom, questionId);
  const answer = question && answerOf(question, answerId);
  if (!question || !answer) return state;

  const answers = { ...state.answers, [questionId]: answerId };
  let queue = state.queue.filter((id) => id !== questionId);

  if (answer.stop) {
    return {
      ...state,
      answers,
      queue: [],
      servicePrompt: true,
      safetyStop: {
        questionId,
        answerId,
        message: answer.stopMessage ?? "Stop here and get this looked at by a professional.",
      },
    };
  }

  const branch = question.branch?.[answerId];
  if (branch) {
    // Branch inserts ahead of the remaining flow so the follow-up is answered first.
    queue = [...branch.filter((id) => !queue.includes(id) && !answers[id]), ...queue];
  }

  const next = { ...state, answers, queue, servicePrompt: state.servicePrompt || !!answer.recommendService };
  return { ...next, queue: prune(symptom, next) };
}

/**
 * Drop questions that can no longer matter: if every answer they offer only
 * touches causes already mathematically out of contention, asking is theatre.
 *
 * The confidence shortcut needs at least two observations first - one answer
 * ending the whole flow reads as a broken quiz, not a decisive engine.
 */
function prune(symptom: Symptom, state: EngineState): string[] {
  const table = rank(symptom, state.answers);
  if (table.length < 2) return state.queue;

  const leader = table[0];
  const runner = table[1];
  const decided =
    Object.keys(state.answers).length >= 2 &&
    leader.confidence >= CONFIDENT_FLOOR &&
    leader.confidence >= runner.confidence * LEAD_MULTIPLIER;

  const live = new Set(
    table.filter((r) => leader.confidence - r.confidence <= DROPOUT_MARGIN || r === leader).map((r) => r.cause.id),
  );

  return state.queue.filter((qid) => {
    const q = questionById(symptom, qid);
    if (!q) return false;
    // A guardrail question survives pruning even once the ranking is settled -
    // deciding "it's the cold" is not a license to skip the swollen-pack check.
    if (q.answers.some((a) => a.stop)) return true;
    if (decided) return false;
    const touched = new Set(q.answers.flatMap((a) => (a.evidence ?? []).map((e) => e.cause)));
    // Keep the question if it can still speak about a live candidate.
    return [...touched].some((c) => live.has(c));
  });
}

/**
 * Rebuild the flow state for a URL that already carries answers.
 *
 * Marking the answered questions off the seeded queue is not enough: `choose`
 * prunes the rest once the ranking settles, so a reloaded or shared result would
 * ask checks the live flow had dropped - and quietly lose a safety stop, since
 * that lives on the state rather than in the answers. Replaying through `choose`
 * reproduces the pruning, the branch follow-ups and the stop, so one set of
 * answers is one flow however it arrived.
 */
export function replay(symptom: Symptom, answers: Record<string, string>): EngineState {
  let state = initState(symptom);
  for (const [questionId, answerId] of Object.entries(answers)) {
    state = choose(symptom, state, questionId, answerId);
  }
  return state;
}

/** Questions asked, in ask order, joined to what was answered - for the recap panel. */
export function trail(symptom: Symptom, state: EngineState) {
  return Object.entries(state.answers).flatMap(([questionId, answerId]) => {
    const question = questionById(symptom, questionId);
    const answer = question && answerOf(question, answerId);
    if (!question || !answer) return [];
    return [{ question, answer }];
  });
}
