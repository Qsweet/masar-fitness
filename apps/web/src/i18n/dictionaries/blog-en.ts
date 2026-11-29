import type { blogAr } from "./blog-ar";
import type { Widen } from "./widen";

export const blogEn: Widen<typeof blogAr> = {
  blog: {
    nav: "Blog",
    title: "Blog",
    intro:
      "Clear answers on choosing a membership, training and recovery. No article is published before a coach reviews it.",
    metaDescription:
      "Masters Way club articles on choosing a membership, training, recovery and nutrition, reviewed by a coach before publishing.",
    feedTitle: "{club} blog",
    topics: {
      choosing: {
        label: "Choosing a membership",
        lead: "Duration, price and what suits you before you pay.",
      },
      training: {
        label: "Training",
        lead: "How to start, how often to train and how to progress.",
      },
      recovery: { label: "Recovery", lead: "Pool, jacuzzi, steam and rest between sessions." },
      nutrition: {
        label: "Nutrition",
        lead: "Eating before and after training, with no medical promises.",
      },
    },
    draftBanner: "Draft awaiting the coach's review",
    draftNote: "Visible on the preview site only, and not published before review.",
    draftsNotice: "The articles here are drafts the coach has not reviewed yet.",
    draftsUpdated: "Drafts last updated: {date}.",
    published: "Published {date}",
    updated: "Updated {date}",
    reviewed: "Reviewed by {name} — {credential} — {date}",
    readingTime: "{minutes} read",
    minutes: { one: "1 min", two: "2 min", few: "min", many: "min" },
    breadcrumb: "Breadcrumb",
    summaryTitle: "The short answer",
    takeawaysTitle: "Key points",
    tocTitle: "In this article",
    sourcesTitle: "Sources",
    sourceLine: "{publisher}, {year}. Accessed {date}.",
    relatedTitle: "Read next",
    recommendationLabel: "Club membership now",
    recommendationTitle: "Lowest price per month: {plan}",
    recommendationAction: "Compare memberships",
    writtenBy: "Written by {name}",
    /** AI-assistance disclosure (decision 134) */
    aiDisclosure: "This article was drafted with AI assistance and reviewed by a person before publication.",
    person: {
      metaDescription: "{name}, {role} at {club}.",
      credentialTitle: "Credentials",
      bioTitle: "About",
      reviewedTitle: "Articles reviewed",
      writtenTitle: "Articles written",
      photoAlt: "Photo of {name}",
    },
  },
};
