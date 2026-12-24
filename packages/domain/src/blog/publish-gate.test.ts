import { describe, expect, it } from "vitest";
import {
  blogPublishBlockers,
  canPublishUnreviewed,
  type BlogPublishFacts,
  type GateReview,
} from "./publish-gate";

const REVIEW: GateReview = {
  versionId: "v2",
  decision: "approved",
  reviewer: { active: true, consent: true, canReview: true },
};

const READY: BlogPublishFacts = {
  status: "approved",
  topic: "training",
  currentVersionId: "v2",
  latestReview: REVIEW,
  references: [{ verified: false }, { verified: true }],
};

describe("بوابة النشر", () => {
  it("موافقة مراجع نشط موافق على النسخة نفسها ومرجع موثّق: يُنشر", () => {
    expect(blogPublishBlockers(READY)).toEqual([]);
  });

  it("بلا مراجعة أصلًا: لا نشر", () => {
    expect(blogPublishBlockers({ ...READY, status: "draft", latestReview: null })).toEqual([
      "not_approved",
      "no_review",
    ]);
  });

  it("الموافقة على نسخة أقدم لا تنشر النسخة الحالية", () => {
    const outdated = { ...READY, currentVersionId: "v3" };
    expect(blogPublishBlockers(outdated)).toEqual(["review_outdated"]);
  });

  it("آخر مراجعة طلب تعديل: لا نشر", () => {
    const review = { ...REVIEW, decision: "changes_requested" as const };
    expect(blogPublishBlockers({ ...READY, latestReview: review })).toEqual([
      "review_not_approved",
    ]);
  });

  it.each([
    ["active", "reviewer_inactive"],
    ["consent", "reviewer_no_consent"],
    ["canReview", "reviewer_not_reviewer"],
  ] as const)("مراجع بلا %s: لا نشر", (flag, blocker) => {
    const reviewer = { ...REVIEW.reviewer, [flag]: false };
    const facts = { ...READY, latestReview: { ...REVIEW, reviewer } };
    expect(blogPublishBlockers(facts)).toEqual([blocker]);
  });

  it("الموضوع الصحي بلا مرجع موثّق: لا نشر؛ واختيار الاشتراك لا يلزمه", () => {
    const unverified = { ...READY, references: [{ verified: false }] };
    expect(blogPublishBlockers(unverified)).toEqual(["no_verified_reference"]);
    expect(blogPublishBlockers({ ...unverified, topic: "nutrition" })).toEqual([
      "no_verified_reference",
    ]);
    expect(blogPublishBlockers({ ...unverified, topic: "choosing" })).toEqual([]);
    expect(blogPublishBlockers({ ...READY, topic: "recovery", references: [] })).toEqual([
      "no_verified_reference",
    ]);
  });
});

describe("نشر دفعة الإطلاق بلا مراجعة", () => {
  const LAUNCH = {
    status: "draft",
    versionOrigin: "import",
    firstPublishedAt: null,
    reviewed: false,
  } as const;

  it("نسخة مستوردة لم تُنشر ولم تُراجع: يجوز", () => {
    expect(canPublishUnreviewed(LAUNCH)).toBe(true);
  });

  it.each([
    ["نسخة محرَّرة", { versionOrigin: "staff" }],
    ["نسخة من خط التوليد", { versionOrigin: "pipeline" }],
    ["نُشر من قبل", { firstPublishedAt: new Date() }],
    ["قال فيه مراجع رأيًا", { reviewed: true }],
    ["مؤرشف", { status: "archived" }],
  ] as const)("%s: لا يجوز", (_name, change) => {
    expect(canPublishUnreviewed({ ...LAUNCH, ...change })).toBe(false);
  });
});
