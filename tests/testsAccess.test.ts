import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { claim, createCode, join, type Device } from "@/lib/server/auth";
import type { Db } from "@/lib/server/db";
import { TestError, deleteTest, getPhoto, getTest, listTests, putPhoto, returnTest, saveAnswers, saveMarking, saveTest, startTest, submitTest } from "@/lib/server/tests";
import { finalScore, type AnswerKey, type TestSpec } from "@/lib/testModel";
import { SETUP, testDb } from "./serverDb";

let db: Db;
let close: () => void;
let student: Device;
let guardian: Device;
const T0 = 1_800_000_000_000;
const MIN = 60_000;

const spec = (over: Partial<TestSpec> = {}): TestSpec => ({
  title: "Era of One-Party Dominance",
  subject: "polsci",
  chapterIds: ["pol-one-party"],
  minutes: 30,
  due: "2026-12-19",
  note: "Write neatly.",
  questions: [
    { id: "q1", type: "mcq", text: "Who was the first Election Commissioner of India?", marks: 1, options: ["Sukumar Sen", "T. N. Seshan", "K. V. K. Sundaram", "S. P. Sen Verma"] },
    { id: "q2", type: "mcq", text: "The first general election was held in…", marks: 1, options: ["1947", "1950", "1952", "1957"] },
    { id: "q3", type: "short", text: "Why was the Congress called a 'social and ideological coalition'?", marks: 3, wordLimit: 80 },
    { id: "q4", type: "source", text: "Read the passage and answer.", marks: 0, passage: "A passage about the first general election.", parts: [{ id: "q4a", text: "What made the election a test of democracy?", marks: 2 }, { id: "q4b", text: "Name one challenge the Election Commission faced.", marks: 1 }] },
  ],
  ...over,
});
const key: AnswerKey = { q1: { correct: 0 }, q2: { correct: 2 }, q3: { points: "SECRET MODEL ANSWER: many groups and interests" }, q4a: { points: "SECRET: universal adult franchise in a poor country" } };
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 5, 6]);

const code = async (fn: () => Promise<unknown>) => {
  try {
    await fn();
    return "ok";
  } catch (e) {
    return e instanceof TestError ? e.code : `unexpected: ${String(e)}`;
  }
};

beforeAll(async () => {
  process.env.SETUP_CODE = SETUP;
  ({ db, close } = await testDb());
  student = (await claim(db, { setupCode: SETUP, name: "Tester", source: "a" }, T0)).device;
  const invite = await createCode(db, student, "guardian_invite", T0);
  guardian = (await join(db, { code: invite.code, source: "b" }, T0)).device;
});
afterAll(() => close());

describe("creating a test", () => {
  it("only the guardian can create one", async () => {
    expect(await code(() => saveTest(db, student, { id: "t1", spec: spec(), key, assign: true }, T0))).toBe("forbidden");
    expect(await listTests(db, guardian)).toEqual([]);
  });

  it("keeps drafts and templates away from the student", async () => {
    await saveTest(db, guardian, { id: "draft1", spec: spec({ title: "Draft" }), key }, T0);
    await saveTest(db, guardian, { id: "tpl1", spec: spec({ title: "Template" }), key, isTemplate: true, assign: true }, T0);
    expect((await listTests(db, guardian)).map((t) => t.id).sort()).toEqual(["draft1", "tpl1"]);
    expect(await listTests(db, student)).toEqual([]);
    expect(await code(() => getTest(db, student, "draft1"))).toBe("not_found");
    expect(await code(() => startTest(db, student, "tpl1", T0))).toBe("not_found");
  });

  it("won't assign an unfinished test", async () => {
    expect(await code(() => saveTest(db, guardian, { id: "bad", spec: spec({ title: "" }), key, assign: true }, T0))).toBe("invalid");
    expect(await code(() => saveTest(db, guardian, { id: "bad", spec: spec(), key: { q1: { correct: 0 } }, assign: true }, T0))).toBe("invalid"); // q2 has no correct option
    expect(await code(() => saveTest(db, guardian, { id: "bad", spec: spec({ questions: [] }), key, assign: true }, T0))).toBe("invalid");
    expect(await code(() => saveTest(db, guardian, { id: "bad", spec: spec({ title: "" }), key: {} }, T0))).toBe("ok"); // fine as a draft
    await deleteTest(db, guardian, "bad");
  });

  it("assigns a test, and she receives it without the answer key", async () => {
    const t = await saveTest(db, guardian, { id: "t1", spec: spec(), key, assign: true }, T0);
    expect(t.status).toBe("assigned");
    expect(t.key?.q1.correct).toBe(0);
    const [hers] = await listTests(db, student);
    expect(hers).toMatchObject({ id: "t1", status: "assigned" });
    expect(hers.key).toBeUndefined();
    expect(hers.marking).toBeUndefined();
    expect(JSON.stringify(hers)).not.toMatch(/SECRET|correct/);
    expect(hers.spec.questions).toHaveLength(4);
  });
});

describe("attempting a test", () => {
  it("only the student can start and answer, and only once it has started", async () => {
    expect(await code(() => startTest(db, guardian, "t1", T0))).toBe("forbidden");
    expect(await code(() => saveAnswers(db, student, "t1", { q1: { choice: 0 } }, T0))).toBe("not_open");
    expect(await code(() => submitTest(db, student, "t1", {}, T0))).toBe("not_open");
    const started = await startTest(db, student, "t1", T0 + MIN);
    expect(started).toMatchObject({ status: "in_progress", startedAt: T0 + MIN });
    expect((await startTest(db, student, "t1", T0 + 5 * MIN)).startedAt).toBe(T0 + MIN); // starting twice doesn't reset the clock
    expect(await code(() => saveAnswers(db, guardian, "t1", { q1: { choice: 0 } }, T0 + 2 * MIN))).toBe("forbidden");
  });

  it("the guardian can't change a test once she has started it", async () => {
    expect(await code(() => saveTest(db, guardian, { id: "t1", spec: spec({ title: "Changed" }), key, assign: true }, T0 + 2 * MIN))).toBe("started");
    expect(await code(() => deleteTest(db, guardian, "t1"))).toBe("started");
  });

  it("autosaves her answers and drops anything that isn't part of the test", async () => {
    await saveAnswers(db, student, "t1", { q1: { choice: 0, text: "ignored for mcq" }, q3: { text: "Many groups." }, nope: { text: "x" }, q4a: { text: "Everyone could vote.", photos: ["p1", "../etc"] } }, T0 + 3 * MIN);
    const t = await getTest(db, student, "t1");
    expect(t.answers).toEqual({ q1: { choice: 0 }, q3: { text: "Many groups." }, q4a: { text: "Everyone could vote.", photos: ["p1"] } });
    expect(t.key).toBeUndefined();
  });

  it("stores answer photos privately", async () => {
    await putPhoto(db, student, { id: "p1", testId: "t1", slotId: "q4a", bytes: JPEG }, T0 + 4 * MIN);
    await putPhoto(db, student, { id: "p1", testId: "t1", slotId: "q4a", bytes: JPEG }, T0 + 4 * MIN); // retry is harmless
    expect(await code(() => putPhoto(db, guardian, { id: "p2", testId: "t1", slotId: "q4a", bytes: JPEG }, T0))).toBe("forbidden");
    expect(await code(() => putPhoto(db, student, { id: "p3", testId: "t1", slotId: "q1", bytes: JPEG }, T0))).toBe("bad_request"); // not on an MCQ
    expect(await code(() => putPhoto(db, student, { id: "p4", testId: "t1", slotId: "q3", bytes: new Uint8Array([1, 2, 3, 4, 5]) }, T0))).toBe("bad_image");
    expect(await code(() => putPhoto(db, student, { id: "p5", testId: "t1", slotId: "q3", bytes: new Uint8Array(700_000).fill(0xff) }, T0))).toBe("too_large");
    expect((await getPhoto(db, guardian, "p1")).mime).toBe("image/jpeg");
    expect((await getPhoto(db, student, "p1")).data.length).toBe(JPEG.length);
    // A device linked to some other student gets nothing.
    const stranger: Device = { id: "x", studentId: "someone-else", role: "guardian", label: "" };
    expect(await code(() => getPhoto(db, stranger, "p1"))).toBe("not_found");
    expect(await code(() => getTest(db, stranger, "t1"))).toBe("not_found");
  });

  it("marks multiple-choice on submit and shows her the score, but not the key", async () => {
    const t = await submitTest(db, student, "t1", { answers: { q1: { choice: 0 }, q2: { choice: 1 }, q3: { text: "Many groups." }, q4a: { text: "Everyone could vote.", photos: ["p1"] } }, timeUsedSec: 1200 }, T0 + 21 * MIN);
    expect(t).toMatchObject({ status: "submitted", timeUsedSec: 1200, autoSubmitted: false, late: false });
    expect(t.mcq).toEqual({ score: 1, max: 2 });
    expect(t.key).toBeUndefined();
    expect(JSON.stringify(t)).not.toMatch(/SECRET|correct/);
    // Handing in twice changes nothing, and answers are closed.
    expect((await submitTest(db, student, "t1", { answers: { q2: { choice: 2 } } }, T0 + 22 * MIN)).mcq).toEqual({ score: 1, max: 2 });
    expect(await code(() => saveAnswers(db, student, "t1", { q2: { choice: 2 } }, T0 + 22 * MIN))).toBe("not_open");
    expect(await code(() => putPhoto(db, student, { id: "p9", testId: "t1", slotId: "q3", bytes: JPEG }, T0 + 22 * MIN))).toBe("not_open");
  });
});

describe("checking and returning", () => {
  it("only the guardian can mark, and multiple-choice can't be re-marked by hand", async () => {
    expect(await code(() => saveMarking(db, student, "t1", { perQuestion: { q3: { marks: 3 } } }, T0 + 30 * MIN))).toBe("forbidden");
    const t = await saveMarking(db, guardian, "t1", { perQuestion: { q1: { marks: 0 }, q3: { marks: 99, comment: "Good, add one example." } } }, T0 + 30 * MIN);
    expect(t.marking?.perQuestion).toEqual({ q3: { marks: 3, comment: "Good, add one example." } }); // capped at the question's marks; q1 ignored
    expect(t.mcq?.correct).toEqual({ q1: true, q2: false });
  });

  it("can't be returned until every written answer has marks", async () => {
    expect(await code(() => returnTest(db, guardian, "t1", { perQuestion: { q3: { marks: 2 } } }, T0 + 31 * MIN))).toBe("unmarked");
    expect((await getTest(db, student, "t1")).status).toBe("submitted");
    expect(await code(() => returnTest(db, student, "t1", {}, T0 + 31 * MIN))).toBe("forbidden");
  });

  it("shows her marks, comments and the model answers only after it is returned", async () => {
    const before = await getTest(db, student, "t1");
    expect(before.marking).toBeUndefined();
    const marking = { perQuestion: { q3: { marks: 2, comment: "Good, add one example." }, q4a: { marks: 1.5 }, q4b: { marks: 0 } }, overall: "Solid start.", improve: "Give one example per point." };
    const returned = await returnTest(db, guardian, "t1", marking, T0 + 32 * MIN);
    expect(returned.status).toBe("returned");
    const hers = await getTest(db, student, "t1");
    expect(hers.key?.q3.points).toContain("SECRET MODEL ANSWER");
    expect(hers.marking?.improve).toBe("Give one example per point.");
    expect(hers.mcq?.correct).toEqual({ q1: true, q2: false });
    expect(finalScore(hers)).toEqual({ marks: 4.5, max: 8, percent: 56 });
    expect(await code(() => saveMarking(db, guardian, "t1", marking, T0 + 40 * MIN))).toBe("not_submitted"); // returned is final
  });
});

describe("time", () => {
  it("accepts an auto-submit that arrives late, and flags it", async () => {
    await saveTest(db, guardian, { id: "t2", spec: spec({ minutes: 10 }), key, assign: true }, T0);
    await startTest(db, student, "t2", T0);
    const t = await submitTest(db, student, "t2", { answers: { q1: { choice: 0 } }, timeUsedSec: 99_999, auto: true }, T0 + 40 * MIN);
    expect(t).toMatchObject({ status: "submitted", autoSubmitted: true, late: true, timeUsedSec: 600 });
    expect(t.mcq).toEqual({ score: 1, max: 2 });
  });

  it("a test she hasn't started can still be edited or withdrawn", async () => {
    await saveTest(db, guardian, { id: "t3", spec: spec(), key, assign: true }, T0);
    expect((await saveTest(db, guardian, { id: "t3", spec: spec({ title: "Edited" }), key, assign: true }, T0 + MIN)).spec.title).toBe("Edited");
    await saveTest(db, guardian, { id: "t3", spec: spec(), key }, T0 + 2 * MIN); // back to a draft
    expect((await listTests(db, student)).map((t) => t.id)).not.toContain("t3");
    await deleteTest(db, guardian, "t3");
    expect(await code(() => getTest(db, guardian, "t3"))).toBe("not_found");
  });
});
