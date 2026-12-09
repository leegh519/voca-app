import type { GrammarQuestion } from "./grammar";
import type { StudyWord } from "./vocabulary";
import { notifyStudyStateChanged } from "./localStudyState.ts";

export type Mode = "cards" | "meaning" | "example" | "list";
export type Section = "textbook" | "extra" | "bookmarks" | "grammar";
export type KnownWordScope = Exclude<Section, "grammar">;
export type KnownWordIdsByScope = Record<KnownWordScope, string[]>;

export type Navigation = { section: Section; day: number; mode: Mode };
export type WordListPreferences = {
  showRelated: boolean;
};
export type WordSession = {
  queue: StudyWord[];
  index: number;
  flipped: boolean;
  answer: boolean | null;
  selected: string | null;
  missed: StudyWord[];
  score: number;
  choices: string[];
  search: string;
  knownIds: string[];
};
export type GrammarSession = {
  queue: GrammarQuestion[];
  index: number;
  selected: boolean | null;
  score: number;
  missed: GrammarQuestion[];
};

const NAVIGATION_KEY = "voca-app.navigation.v1";
const WORD_LIST_PREFERENCES_KEY = "voca-app.word-list-preferences.v1";
const LEGACY_KNOWN_WORD_IDS_KEY = "voca-app.known-word-ids.v1";
const KNOWN_WORD_IDS_KEY = "voca-app.known-word-ids.v2";
const BOOKMARKED_WORD_IDS_KEY = "voca-app.bookmarked-word-ids.v1";
const WORD_SESSION_PREFIX = "voca-app.word-session.v1:";
const GRAMMAR_SESSION_KEY = "voca-app.grammar-session.v1";
const sections: Section[] = ["textbook", "extra", "bookmarks", "grammar"];
const modes: Mode[] = ["cards", "meaning", "example", "list"];

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function read(key: string): unknown {
  try {
    const value = localStorage.getItem(key);
    return value === null ? null : JSON.parse(value);
  } catch {
    return null;
  }
}
function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    notifyStudyStateChanged();
  } catch {
    // The current session remains usable when storage is unavailable.
  }
}
function idsOf<T extends { id: string }>(items: T[]): string[] {
  return items.map((item) => item.id);
}
function versionOf(items: unknown[]) {
  const text = JSON.stringify(items);
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) {
    hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
  }
  return hash >>> 0;
}
function sameIds(value: unknown, items: { id: string }[]) {
  return (
    Array.isArray(value) &&
    value.length === items.length &&
    value.every((id, index) => id === items[index].id)
  );
}
function restoreItems<T extends { id: string }>(
  value: unknown,
  items: T[],
): T[] | null {
  if (!Array.isArray(value) || !value.every((id) => typeof id === "string"))
    return null;
  const byId = new Map(items.map((item) => [item.id, item]));
  const result = value.map((id) => byId.get(id));
  return new Set(value).size === value.length &&
    result.every((item) => item !== undefined)
    ? (result as T[])
    : null;
}

export function loadNavigation(): Navigation {
  const saved = read(NAVIGATION_KEY);
  return {
    section:
      object(saved) && sections.includes(saved.section as Section)
        ? (saved.section as Section)
        : "textbook",
    day:
      object(saved) &&
      Number.isInteger(saved.day) &&
      Number(saved.day) >= 1 &&
      Number(saved.day) <= 20
        ? Number(saved.day)
        : 1,
    mode:
      object(saved) && modes.includes(saved.mode as Mode)
        ? (saved.mode as Mode)
        : "cards",
  };
}
export function saveNavigation(value: Navigation) {
  write(NAVIGATION_KEY, value);
}
export function loadWordListPreferences(): WordListPreferences {
  const saved = read(WORD_LIST_PREFERENCES_KEY);
  return {
    showRelated:
      !object(saved)
        ? true
        : typeof saved.showRelated === "boolean"
          ? saved.showRelated
          : saved.showDerived !== false && saved.showSynonyms !== false,
  };
}
export function saveWordListPreferences(value: WordListPreferences) {
  write(WORD_LIST_PREFERENCES_KEY, value);
}
function validIds(value: unknown, sourceIds: Set<string>): string[] | null {
  if (
    !Array.isArray(value) ||
    !value.every((id) => typeof id === "string") ||
    new Set(value).size !== value.length
  )
    return null;
  return value.filter((id) => sourceIds.has(id));
}
export function loadKnownWordIds(source: StudyWord[]): KnownWordIdsByScope {
  const sourceIds = new Set(source.map((word) => word.id));
  const saved = read(KNOWN_WORD_IDS_KEY);
  if (object(saved)) {
    const textbook = validIds(saved.textbook, sourceIds);
    const extra = validIds(saved.extra, sourceIds);
    const bookmarks = validIds(saved.bookmarks, sourceIds);
    if (textbook && extra && bookmarks) return { textbook, extra, bookmarks };
  }
  const legacy = validIds(read(LEGACY_KNOWN_WORD_IDS_KEY), sourceIds) ?? [];
  return {
    textbook: legacy.filter(
      (id) => source.find((word) => word.id === id)?.group === "textbook",
    ),
    extra: legacy.filter(
      (id) => source.find((word) => word.id === id)?.group === "extra",
    ),
    bookmarks: [],
  };
}
export function saveKnownWordIds(ids: KnownWordIdsByScope) {
  write(KNOWN_WORD_IDS_KEY, ids);
}
export function loadBookmarkedWordIds(source: StudyWord[]): string[] {
  const saved = read(BOOKMARKED_WORD_IDS_KEY);
  if (
    !Array.isArray(saved) ||
    !saved.every((id) => typeof id === "string") ||
    new Set(saved).size !== saved.length
  )
    return [];
  const sourceIds = new Set(source.map((word) => word.id));
  return saved.filter((id) => sourceIds.has(id));
}
export function saveBookmarkedWordIds(ids: string[]) {
  write(BOOKMARKED_WORD_IDS_KEY, ids);
}
export function loadMasteredWordIds(source: StudyWord[]): string[] {
  const saved = read("voca-app.mastered-word-ids.v1");
  if (!Array.isArray(saved) || !saved.every((id) => typeof id === "string")) return [];
  const ids = new Set(source.map((word) => word.id));
  return [...new Set(saved)].filter((id) => ids.has(id));
}
export function saveMasteredWordIds(ids: string[]) {
  write("voca-app.mastered-word-ids.v1", ids);
}
export function selectStudyWords(source: StudyWord[], masteredIds: string[], mode: Mode): StudyWord[] {
  if (mode === "list") return source;
  const mastered = new Set(masteredIds);
  return source.filter((word) => !mastered.has(word.id));
}
export function prepareFlashcards(
  source: StudyWord[],
  knownIds: string[],
  saved: WordSession | null,
) {
  return prepareWordStudy(source, knownIds, saved, "cards");
}
export function prepareWordStudy(
  source: StudyWord[],
  knownIds: string[],
  saved: WordSession | null,
  mode: Exclude<Mode, "list">,
) {
  const known = new Set(knownIds);
  const eligible = source.filter(
    (word) =>
      !known.has(word.id) &&
      (mode !== "example" || Boolean(word.example?.trim())),
  );
  const eligibleIds = new Set(eligible.map((word) => word.id));
  const savedKnown = new Set(saved?.knownIds ?? []);
  const knownChanged = Boolean(
    saved &&
      (savedKnown.size !== known.size ||
        knownIds.some((id) => !savedKnown.has(id))),
  );
  const quizNeedsRestart = Boolean(
    saved &&
      mode !== "cards" &&
      (knownChanged || saved.queue.some((word) => !eligibleIds.has(word.id))),
  );
  const previous = quizNeedsRestart ? eligible : saved?.queue ?? eligible;
  const previousIds = new Set(previous.map((word) => word.id));
  const queue = [
    ...previous.filter((word) => eligibleIds.has(word.id)),
    ...(mode === "cards"
      ? eligible.filter((word) => !previousIds.has(word.id))
      : []),
  ];
  const nextId = previous
    .slice(saved?.index ?? 0)
    .find((word) => eligibleIds.has(word.id))?.id;
  const index = Math.max(0, queue.findIndex((word) => word.id === nextId));
  const flipped = saved?.queue[saved.index]?.id === queue[index]?.id
    ? saved?.flipped ?? false
    : false;
  const changed = Boolean(
    quizNeedsRestart ||
      (saved &&
      (saved.index !== index ||
        saved.queue.length !== queue.length ||
          saved.queue.some((word, position) => word.id !== queue[position]?.id))),
  );
  return { queue, index, flipped, changed };
}
export function wordSessionKey(
  section: Exclude<Section, "grammar">,
  day: number,
  mode: Mode,
) {
  return `${WORD_SESSION_PREFIX}${section}:${section === "textbook" ? day : 0}:${mode}`;
}
export function loadWordSession(
  key: string,
  source: StudyWord[],
  mode: Mode,
): WordSession | null {
  const saved = read(key);
  if (
    !object(saved) ||
    !sameIds(saved.sourceIds, source) ||
    saved.sourceVersion !== versionOf(source)
  )
    return null;
  const queue = restoreItems(saved.queueIds, source);
  const missed = restoreItems(saved.missedIds, source);
  if (
    !queue ||
    !missed ||
    !Number.isInteger(saved.index) ||
    Number(saved.index) < 0 ||
    Number(saved.index) > queue.length ||
    typeof saved.flipped !== "boolean" ||
    !(saved.answer === null || typeof saved.answer === "boolean") ||
    !(saved.selected === null || typeof saved.selected === "string") ||
    !Number.isInteger(saved.score) ||
    Number(saved.score) < 0 ||
    Number(saved.score) > queue.length ||
    !Array.isArray(saved.choices) ||
    !saved.choices.every((choice) => typeof choice === "string") ||
    typeof saved.search !== "string" ||
    (saved.knownIds !== undefined &&
      (!Array.isArray(saved.knownIds) ||
        !saved.knownIds.every((id) => typeof id === "string") ||
        new Set(saved.knownIds).size !== saved.knownIds.length))
  )
    return null;
  if (mode === "cards" && queue.some((word) => !source.includes(word))) return null;
  if (mode === "list" && !sameIds(saved.queueIds, source)) return null;
  if (mode === "example" && queue.some((word) => !word.example?.trim()))
    return null;
  return {
    queue,
    missed,
    index: Number(saved.index),
    flipped: saved.flipped,
    answer: saved.answer,
    selected: saved.selected,
    score: Number(saved.score),
    choices: saved.choices,
    search: saved.search,
    knownIds: Array.isArray(saved.knownIds) ? saved.knownIds : [],
  };
}
export function saveWordSession(
  key: string,
  source: StudyWord[],
  session: WordSession,
) {
  write(key, {
    sourceIds: idsOf(source),
    sourceVersion: versionOf(source),
    queueIds: idsOf(session.queue),
    missedIds: idsOf(session.missed),
    index: session.index,
    flipped: session.flipped,
    answer: session.answer,
    selected: session.selected,
    score: session.score,
    choices: session.choices,
    search: session.search,
    knownIds: session.knownIds,
  });
}
export function loadGrammarSession(
  source: GrammarQuestion[],
): GrammarSession | null {
  const saved = read(GRAMMAR_SESSION_KEY);
  if (
    !object(saved) ||
    !sameIds(saved.sourceIds, source) ||
    saved.sourceVersion !== versionOf(source)
  )
    return null;
  const queue = restoreItems(saved.queueIds, source);
  const missed = restoreItems(saved.missedIds, source);
  if (
    !queue ||
    !missed ||
    !Number.isInteger(saved.index) ||
    Number(saved.index) < 0 ||
    Number(saved.index) > queue.length ||
    !(saved.selected === null || typeof saved.selected === "boolean") ||
    !Number.isInteger(saved.score) ||
    Number(saved.score) < 0 ||
    Number(saved.score) > queue.length
  )
    return null;
  return {
    queue,
    missed,
    index: Number(saved.index),
    selected: saved.selected,
    score: Number(saved.score),
  };
}
export function saveGrammarSession(
  source: GrammarQuestion[],
  session: GrammarSession,
) {
  write(GRAMMAR_SESSION_KEY, {
    sourceIds: idsOf(source),
    sourceVersion: versionOf(source),
    queueIds: idsOf(session.queue),
    missedIds: idsOf(session.missed),
    index: session.index,
    selected: session.selected,
    score: session.score,
  });
}

export const CUMULATIVE_BATCH_SIZE = 40;

export type CumulativeRound = { limit: number; knownIds: string[] };
export type CumulativeStudy = Record<string, CumulativeRound>;
const CUMULATIVE_KEY = "voca-app.cumulative-study.v1";
export function reverseTextbookWords(words: StudyWord[]) {
  return [...words].reverse();
}
export function cumulativeSourceKey(day: number, words: StudyWord[]) {
  return `${day}:${versionOf(words)}`;
}
export function loadCumulativeStudy(): CumulativeStudy {
  const saved = read(CUMULATIVE_KEY);
  if (!object(saved)) return {};
  return Object.fromEntries(Object.entries(saved).filter((entry): entry is [string, CumulativeRound] => {
    const [, value] = entry;
    return object(value) && Number.isInteger(value.limit) && Number(value.limit) >= 20 &&
    Number(value.limit) % 20 === 0 && Array.isArray(value.knownIds) &&
    value.knownIds.every((id) => typeof id === "string") &&
    new Set(value.knownIds).size === value.knownIds.length;
  }).map(([key, value]) => [key, {
    ...value,
    limit: Math.ceil(value.limit / CUMULATIVE_BATCH_SIZE) * CUMULATIVE_BATCH_SIZE,
  }])) as CumulativeStudy;
}
export function saveCumulativeStudy(value: CumulativeStudy) {
  write(CUMULATIVE_KEY, value);
}
export function updateCumulativeRound(
  words: StudyWord[], round: CumulativeRound, knownIds: string[], masteredIds: string[] = [],
): CumulativeRound {
  const active = words.slice(0, round.limit);
  const known = new Set([...knownIds, ...masteredIds]);
  if (active.length > 0 && round.limit < words.length && active.every((word) => known.has(word.id))) {
    return { limit: round.limit + CUMULATIVE_BATCH_SIZE, knownIds: [] };
  }
  return { limit: round.limit, knownIds: [...new Set(knownIds)].filter((id) => active.some((word) => word.id === id)) };
}
