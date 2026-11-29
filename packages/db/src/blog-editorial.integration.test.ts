import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  createDb,
  createTopic,
  failGenerationRun,
  findAdminArticle,
  generationRunning,
  listGenerationRuns,
  listTopics,
  nextQueuedTopic,
  saveGeneratedDraft,
  setTopicStatus,
  startGenerationRun,
  type Db,
  type RunProgress,
} from "./index";
import { createTestClub } from "./test-support/commerce-fixtures";
import { testDatabaseUrl } from "./test-support/commerce-orders";
import { resetCommerceTables } from "./test-support/reset-database";
import { createTestStaff, type TestStaff } from "./test-support/staff-fixtures";

/** خط التوليد في القاعدة (القرارات 130–136): القائمة، ودورة واحدة، والمسودة المحفوظة. */
let db: Db;
let clubId: string;
let owner: TestStaff;

const NOW = new Date("2026-12-01T05:00:00Z");
const STALE = new Date("2026-12-01T03:00:00Z");
const PROGRESS: RunProgress = {
  costCents: 312,
  inputTokens: 90_000,
  outputTokens: 12_000,
  stageLog: [
    {
      stage: "planner",
      outcome: "ok",
      model: "claude-opus-5-5",
      inputTokens: 1,
      outputTokens: 2,
      costCents: 3,
    },
  ],
};

function topicInput(keyword: string, priority = 3) {
  return {
    titleIdea: `فكرة ${keyword}`,
    intent: "informational" as const,
    targetKeyword: keyword,
    locale: "ar" as const,
    blogTopic: "training" as const,
    priority,
  };
}

async function addTopic(keyword: string, priority = 3): Promise<string> {
  const created = await createTopic(db, {
    clubId,
    staffId: owner.id,
    topic: topicInput(keyword, priority),
    now: NOW,
  });
  if (!created.ok) {
    throw created.error;
  }
  return created.value;
}

function start(topicId: string, now = NOW) {
  return startGenerationRun(db, {
    clubId,
    topicId,
    trigger: "timer",
    requestedBy: null,
    now,
    staleBefore: STALE,
  });
}

beforeAll(() => {
  db = createDb(testDatabaseUrl());
});

afterAll(async () => {
  await resetCommerceTables(db);
  await db.$disconnect();
});

beforeEach(async () => {
  await resetCommerceTables(db);
  clubId = await createTestClub(db);
  owner = await createTestStaff(db, clubId, { role: "owner" });
});

describe("قائمة الموضوعات", () => {
  it("الأعلى أولوية أولًا، والكلمة المكررة مرفوضة، والأرشفة تخرجه من الانتظار", async () => {
    const low = await addTopic("الصيام والتمرين", 4);
    const high = await addTopic("عدد أيام التمرين", 1);
    expect((await nextQueuedTopic(db, clubId))?.id).toBe(high);
    const again = await createTopic(db, {
      clubId,
      staffId: owner.id,
      topic: topicInput("عدد أيام التمرين"),
      now: NOW,
    });
    expect(!again.ok && again.error.reason).toBe("editorial.topic.duplicate");
    expect(
      (
        await setTopicStatus(db, {
          clubId,
          staffId: owner.id,
          topicId: high,
          to: "archived",
          now: NOW,
        })
      ).ok,
    ).toBe(true);
    expect((await nextQueuedTopic(db, clubId))?.id).toBe(low);
    expect((await listTopics(db, clubId)).map((topic) => topic.status)).toEqual([
      "queued",
      "archived",
    ]);
  });
});

describe("دورة واحدة لكل نادٍ", () => {
  it("بدآن متزامنان: ينجح واحد ويُرفض الآخر بـbusy", async () => {
    const topic = await addTopic("التمرين للمبتدئين");
    const results = await Promise.all([start(topic), start(topic), start(topic)]);
    expect(results.filter((result) => result.ok)).toHaveLength(1);
    const reasons = results.flatMap((result) => (result.ok ? [] : [result.error.reason]));
    expect(reasons).toEqual(["editorial.run.busy", "editorial.run.busy"]);
    expect(await generationRunning(db, clubId, STALE)).toBe(true);
  });

  it("دورة جارية قديمة (عملية ماتت) تُغلق stale عند البدء التالي", async () => {
    const topic = await addTopic("الاستشفاء بعد التمرين");
    const old = await start(topic, new Date("2026-12-01T01:00:00Z"));
    expect(old.ok).toBe(true);
    const next = await start(topic);
    expect(next.ok).toBe(true);
    const runs = await listGenerationRuns(db, clubId);
    expect(runs.map((run) => [run.status, run.failureReason])).toEqual([
      ["running", null],
      ["failed", "stale"],
    ]);
  });

  it("الفشل يحسب على الموضوع (الثاني يخرجه)، والسقف لا يحسب، والتكرار يعلّمه", async () => {
    const topic = await addTopic("البروتين بعد التمرين");
    for (const reason of ["budget_exhausted", "safety_failed", "insufficient_sources"] as const) {
      const run = await start(topic);
      if (!run.ok) throw run.error;
      await failGenerationRun(db, { runId: run.value, reason, progress: PROGRESS, now: NOW });
    }
    const [saved] = await listTopics(db, clubId);
    expect([saved?.status, saved?.attempts]).toEqual(["failed", 2]);
    const runs = await listGenerationRuns(db, clubId);
    expect(runs.map((run) => run.status).sort()).toEqual(["failed", "failed", "stopped"]);
    expect(runs[0]?.stageLog[0]).toMatchObject({ stage: "planner", costCents: 3 });
  });
});

async function expectDraft(articleId: string): Promise<void> {
  const article = await findAdminArticle(db, clubId, articleId);
  if (article === null) {
    throw new Error("draft not saved");
  }
  expect([article.status, article.origin]).toEqual(["in_review", "pipeline"]);
  expect([article.current.aiAssisted, article.current.createdBy]).toEqual([true, null]);
  expect(article.current.references[0]).toMatchObject({ machineCheckedAt: NOW, verifiedAt: null });
  const runs = await listGenerationRuns(db, clubId);
  expect(runs.map((run) => [run.status, run.articleId, run.costCents])).toEqual([
    ["succeeded", articleId, 312],
  ]);
  const topics = await listTopics(db, clubId);
  expect(topics.map((topic) => [topic.status, topic.articleId])).toEqual([["drafted", articleId]]);
}

describe("مسودة الخط", () => {
  it("مقال بانتظار المراجعة، مُفصَح عنه، مراجعه مفحوصة آليًا لا بشريًا، والدورة والموضوع مربوطان", async () => {
    const topic = await addTopic("النوم والتعافي");
    const run = await start(topic);
    if (!run.ok) throw run.error;
    const doc = {
      translations: { ar: { title: "النوم", description: "د", keyTakeaways: [], sections: [] } },
    };
    const saved = await saveGeneratedDraft(db, {
      clubId,
      runId: run.value,
      topicId: topic,
      slug: "sleep-and-recovery",
      topic: "recovery",
      content: {
        doc,
        locales: ["ar"],
        coverAssetId: null,
        mediaIds: [],
        references: [
          {
            url: "https://www.who.int/news-room/fact-sheets/detail/physical-activity",
            title: "Physical activity",
            publisher: { ar: "منظمة الصحة العالمية", en: "World Health Organization" },
            year: 2024,
            lang: "en",
            accessedOn: "2026-12-01",
            excerpt:
              "Regular physical activity is proven to help prevent and manage noncommunicable diseases",
            machineCheckedAt: NOW,
          },
        ],
      },
      progress: PROGRESS,
      now: NOW,
    });
    if (!saved.ok) throw saved.error;
    await expectDraft(saved.value);
  });

  it("نسخة الخط بلا إفصاح مرفوضة في القاعدة", async () => {
    const insert = db.$executeRaw`
      INSERT INTO blog_articles (id, club_id, slug, topic, status, origin, created_at, updated_at)
      VALUES (gen_random_uuid(), ${clubId}::uuid, 'x-raw', 'training', 'draft', 'pipeline', now(), now())`;
    await expect(insert).resolves.toBe(1);
    const version = db.$executeRaw`
      INSERT INTO blog_article_versions (id, club_id, article_id, seq, doc, schema_version, digest, locales, origin, created_at, topic, ai_assisted)
      SELECT gen_random_uuid(), club_id, id, 1, '{"translations":{}}', 1, repeat('a', 64), ARRAY['ar'], 'pipeline', now(), 'training', false
      FROM blog_articles WHERE slug = 'x-raw'`;
    await expect(version).rejects.toThrow("blog_article_versions_pipeline_disclosed");
  });
});
