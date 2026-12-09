import { test } from "node:test";
import assert from "node:assert/strict";
import {
  selectStudyWords,
  loadMasteredWordIds,
  saveMasteredWordIds,
  loadNavigation,
  loadCumulativeStudy,
  saveCumulativeStudy,
  cumulativeSourceKey,
  reverseTextbookWords,
  updateCumulativeRound,
  prepareFlashcards,
  prepareWordStudy,
  loadKnownWordIds,
  loadBookmarkedWordIds,
  loadWordListPreferences,
  saveNavigation,
  saveKnownWordIds,
  saveBookmarkedWordIds,
  saveWordListPreferences,
  wordSessionKey,
  loadWordSession,
  saveWordSession,
  loadGrammarSession,
  saveGrammarSession,
} from "../src/studySession.ts";
import type { StudyWord } from "../src/vocabulary.ts";
import type { GrammarQuestion } from "../src/grammar.ts";
const values = new Map<string, string>();
Object.defineProperty(globalThis, "localStorage", {
  value: {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, value);
    },
  },
  configurable: true,
});
const words: StudyWord[] = [
  { id: "day01-a", word: "apple", meaning: "사과", group: "textbook", day: 1 },
  { id: "day01-b", word: "book", meaning: "책", group: "textbook", day: 1 },
];
const grammar: GrammarQuestion[] = [
  {
    id: "g1",
    before: "She ",
    underlined: "go",
    after: ".",
    isCorrect: false,
    correction: "goes",
    explanation: "3인칭 단수",
  },
  {
    id: "g2",
    before: "He ",
    underlined: "runs",
    after: ".",
    isCorrect: true,
    explanation: "올바른 동사",
  },
];
test("플래시카드는 처음부터 아는 단어를 제외하고 초기화하면 복원한다", () => {
  const cards = prepareFlashcards(words, ["day01-a"], null);
  assert.deepEqual(cards.queue.map((word) => word.id), ["day01-b"]);
  assert.equal(cards.index, 0);
  assert.equal(prepareFlashcards(words, words.map((word) => word.id), null).queue.length, 0);
  const saved = {
    queue: words, index: 0, flipped: true, answer: null, selected: null,
    missed: [], score: 0, choices: [], search: "", knownIds: [],
  };
  const resumed = prepareFlashcards(words, ["day01-a"], saved);
  assert.deepEqual(resumed.queue, [words[1]]);
  assert.equal(resumed.flipped, false);
  const reset = prepareFlashcards(words, [], { ...saved, queue: [words[1]] });
  assert.equal(reset.queue.length, 2);
});
test("단어 뜻과 예문 퀴즈에서도 아는 단어를 제외한다", () => {
  const quizWords: StudyWord[] = [
    { ...words[0], example: "An apple fell.", exampleMeaning: "사과가 떨어졌다." },
    words[1],
  ];
  const saved = {
    queue: quizWords, index: 0, flipped: false, answer: true, selected: "사과",
    missed: [], score: 1, choices: ["사과", "책"], search: "", knownIds: ["day01-a"],
  };
  const meaning = prepareWordStudy(quizWords, ["day01-a"], saved, "meaning");
  assert.deepEqual(meaning.queue.map((word) => word.id), ["day01-b"]);
  assert.equal(meaning.changed, true);
  const example = prepareWordStudy(quizWords, [], null, "example");
  assert.deepEqual(example.queue.map((word) => word.id), ["day01-a"]);
});
test("선택한 섹션, 일차, 탭을 복원하고 손상된 값은 기본값으로 돌린다", () => {
  values.clear();
  assert.deepEqual(loadNavigation(), {
    section: "textbook",
    day: 1,
    mode: "cards",
  });
  saveNavigation({ section: "grammar", day: 12, mode: "example" });
  assert.deepEqual(loadNavigation(), {
    section: "grammar",
    day: 12,
    mode: "example",
  });
  values.set(
    "voca-app.navigation.v1",
    '{"section":"invalid","day":42,"mode":"wrong"}',
  );
  assert.deepEqual(loadNavigation(), {
    section: "textbook",
    day: 1,
    mode: "cards",
  });
});
test("단어 목록의 연관 단어 표시 설정을 계속 유지한다", () => {
  values.clear();
  assert.deepEqual(loadWordListPreferences(), {
    showRelated: true,
  });
  saveWordListPreferences({ showRelated: false });
  assert.deepEqual(loadWordListPreferences(), {
    showRelated: false,
  });
  values.set("voca-app.word-list-preferences.v1", '{"showDerived":false}');
  assert.deepEqual(loadWordListPreferences(), {
    showRelated: false,
  });
});
test("아는 단어 표시는 단어장, 추가 단어, 북마크에서 따로 저장한다", () => {
  values.clear();
  saveKnownWordIds({
    textbook: ["day01-b"],
    extra: [],
    bookmarks: ["day01-a"],
  });
  assert.deepEqual(loadKnownWordIds(words), {
    textbook: ["day01-b"],
    extra: [],
    bookmarks: ["day01-a"],
  });
  assert.deepEqual(loadKnownWordIds([words[0]]), {
    textbook: [],
    extra: [],
    bookmarks: ["day01-a"],
  });
  values.delete("voca-app.known-word-ids.v2");
  values.set(
    "voca-app.known-word-ids.v1",
    '["day01-b"]',
  );
  assert.deepEqual(loadKnownWordIds(words), {
    textbook: ["day01-b"],
    extra: [],
    bookmarks: [],
  });
});
test("북마크 단어는 유효한 단어 ID만 유지한다", () => {
  values.clear();
  saveBookmarkedWordIds(["day01-b"]);
  assert.deepEqual(loadBookmarkedWordIds(words), ["day01-b"]);
  assert.deepEqual(loadBookmarkedWordIds([words[0]]), []);
  values.set(
    "voca-app.bookmarked-word-ids.v1",
    '["day01-b", "day01-b"]',
  );
  assert.deepEqual(loadBookmarkedWordIds(words), []);
});
test("단어 카드와 퀴즈 위치, 뒤집기, 정답 화면, 오답 목록을 복원한다", () => {
  values.clear();
  const key = wordSessionKey("textbook", 1, "meaning");
  saveWordSession(key, words, {
    queue: [words[1], words[0]],
    index: 1,
    flipped: true,
    answer: false,
    selected: "책",
    missed: [words[0]],
    score: 1,
    choices: ["책", "사과"],
    search: "app",
    knownIds: [],
  });
  const restored = loadWordSession(key, words, "meaning");
  assert.deepEqual(
    restored?.queue.map((word) => word.id),
    ["day01-b", "day01-a"],
  );
  assert.equal(restored?.index, 1);
  assert.equal(restored?.answer, false);
  assert.deepEqual(
    restored?.missed.map((word) => word.id),
    ["day01-a"],
  );
  assert.equal(restored?.search, "app");
  assert.equal(
    loadWordSession(wordSessionKey("textbook", 2, "meaning"), words, "meaning"),
    null,
  );
  assert.equal(
    loadWordSession(
      key,
      [{ ...words[0], meaning: "과일" }, words[1]],
      "meaning",
    ),
    null,
  );
  values.set(key, '{"sourceIds":["day01-a"]}');
  assert.equal(loadWordSession(key, words, "meaning"), null);
  const cardKey = wordSessionKey("textbook", 1, "cards");
  saveWordSession(cardKey, words, {
    queue: [words[1], words[0]],
    index: 1,
    flipped: true,
    answer: null,
    selected: null,
    missed: [],
    score: 0,
    choices: [],
    search: "",
    knownIds: ["day01-b"],
  });
  assert.deepEqual(
    loadWordSession(cardKey, words, "cards")?.queue.map((word) => word.id),
    ["day01-b", "day01-a"],
  );
  assert.equal(loadWordSession(cardKey, words, "cards")?.flipped, true);
  saveWordSession(cardKey, words, {
    queue: [words[0]],
    index: 0,
    flipped: false,
    answer: null,
    selected: null,
    missed: [],
    score: 0,
    choices: [],
    search: "",
    knownIds: [],
  });
  assert.deepEqual(
    loadWordSession(cardKey, words, "cards")?.queue.map((word) => word.id),
    ["day01-a"],
  );
});
test("문법 문제 순서, 응답과 점수를 복원하고 바뀐 문제는 재시작한다", () => {
  values.clear();
  saveGrammarSession(grammar, {
    queue: [grammar[1], grammar[0]],
    index: 1,
    selected: false,
    score: 1,
    missed: [grammar[1]],
  });
  const restored = loadGrammarSession(grammar);
  assert.deepEqual(
    restored?.queue.map((question) => question.id),
    ["g2", "g1"],
  );
  assert.equal(restored?.selected, false);
  assert.equal(restored?.score, 1);
  assert.equal(
    loadGrammarSession([{ ...grammar[0], explanation: "새 해설" }, grammar[1]]),
    null,
  );
});

test("아는 단어는 단계 확장 때 초기화되어 누적 복습한다", () => {
  const source = Array.from({ length: 120 }, (_, i) => ({ ...words[0], id: `word-${i}` }));
  let round = { limit: 40, knownIds: [] as string[] };
  for (const limit of [40, 80]) {
    const ids = source.slice(0, limit).map((word) => word.id);
    const partial = updateCumulativeRound(source, round, ids.slice(1));
    assert.equal(partial.limit, limit);
    round = updateCumulativeRound(source, partial, ids);
    assert.equal(round.limit, limit + 40);
    assert.deepEqual(round.knownIds, []);
    assert.equal(prepareFlashcards(source.slice(0, round.limit), round.knownIds, null).queue.length, limit + 40);
    assert.equal(prepareWordStudy(source.slice(0, round.limit), round.knownIds, null, "meaning").queue.length, limit + 40);
  }
  const complete = updateCumulativeRound(source, round, source.map((word) => word.id));
  assert.equal(complete.limit, 120);
  assert.equal(complete.knownIds.length, 120);
});
test("누적 복습은 남은 단어가 40개 미만이어도 완료하고 일차별 상태를 복원한다", () => {
  const source = Array.from({ length: 45 }, (_, i) => ({ ...words[0], id: `word-${i}` }));
  const expanded = updateCumulativeRound(source, { limit: 40, knownIds: [] }, source.slice(0, 40).map((word) => word.id));
  assert.equal(source.slice(0, expanded.limit).length, 45);
  const complete = updateCumulativeRound(source, expanded, source.map((word) => word.id));
  assert.equal(complete.knownIds.length, 45);
  assert.equal(updateCumulativeRound([], { limit: 40, knownIds: [] }, []).limit, 40);
  const key = cumulativeSourceKey(1, source);
  assert.notEqual(key, cumulativeSourceKey(2, source));
  assert.notEqual(key, cumulativeSourceKey(1, source.slice(1)));
  saveCumulativeStudy({ [key]: expanded });
  assert.deepEqual(loadCumulativeStudy()[key], expanded);
  values.set("voca-app.cumulative-study.v1", JSON.stringify({ bad: { limit: -20, knownIds: [] } }));
  assert.deepEqual(loadCumulativeStudy(), {});
});

test("하루 단어는 마지막부터 역순으로 40개씩 누적하며 원본과 기존 순서의 기록을 보존한다", () => {
  const original = Array.from({ length: 100 }, (_, i) => ({ ...words[0], id: `word-${i + 1}` }));
  const reversed = reverseTextbookWords(original);
  assert.equal(original[0].id, "word-1");
  assert.deepEqual(reversed.slice(0, 40).map((word) => word.id),
    Array.from({ length: 40 }, (_, i) => `word-${100 - i}`));
  let round = updateCumulativeRound(reversed, { limit: 40, knownIds: [] }, reversed.slice(0, 40).map((word) => word.id));
  assert.equal(round.limit, 80);
  assert.equal(reversed.slice(0, round.limit).at(-1)?.id, "word-21");
  assert.deepEqual(round.knownIds, []);
  assert.notEqual(cumulativeSourceKey(1, original), cumulativeSourceKey(1, reversed));
  assert.deepEqual(reverseTextbookWords(original.slice(0, 7)).map((word) => word.id),
    ["word-7", "word-6", "word-5", "word-4", "word-3", "word-2", "word-1"]);
});

 test("기존 20개 단위 진행은 기록을 유지하며 40개 단위로 올림한다", () => {
  values.set("voca-app.cumulative-study.v1", JSON.stringify({
    first: { limit: 20, knownIds: ["word-1"] },
    later: { limit: 60, knownIds: [] },
  }));
  assert.deepEqual(loadCumulativeStudy(), {
    first: { limit: 40, knownIds: ["word-1"] },
    later: { limit: 80, knownIds: [] },
  });
});

 test("암기 완료만으로도 다음 단계로 진행하고 아는 단어와 별도로 유지된다", () => {
  const source = Array.from({length: 80}, (_, i) => ({...words[0], id: `master-${i}`}));
  const mastered = source.slice(0,40).map((word) => word.id);
  const round = updateCumulativeRound(source, {limit:40, knownIds:[]}, [], mastered);
  assert.equal(round.limit,80);
  assert.deepEqual(round.knownIds,[]);
  const remaining = source.filter((word) => !mastered.includes(word.id));
  assert.equal(prepareFlashcards(remaining, [], null).queue.length,40);
  assert.equal(prepareWordStudy(remaining, [], null, "meaning").queue.length,40);
 });

test("추가 단어 암기 완료는 저장 후 아는 단어 초기화와 무관하게 모든 학습에서 제외되고 목록에서 복구된다", () => {
  const source: StudyWord[] = words.map((word, i) => ({...word, id:`extra-mastered-${i}`, group:"extra", example:"Public services matter.", exampleMeaning:"공공 서비스는 중요하다."}));
  saveMasteredWordIds([source[0].id]);
  saveKnownWordIds({textbook:[], extra:[source[1].id], bookmarks:[]});
  saveKnownWordIds({textbook:[], extra:[], bookmarks:[]});
  const restored = loadMasteredWordIds(source);
  assert.deepEqual(restored,[source[0].id]);
  for (const mode of ["cards","meaning","example"] as const) {
    const active = selectStudyWords(source, restored, mode);
    const session = prepareWordStudy(active, [], null, mode);
    assert.deepEqual(session.queue.map((word) => word.id),[source[1].id]);
  }
  assert.equal(selectStudyWords(source, restored, "list").length,2);
  saveMasteredWordIds([]);
  assert.equal(prepareFlashcards(selectStudyWords(source,loadMasteredWordIds(source),"cards"),[],null).queue.length,2);
});
