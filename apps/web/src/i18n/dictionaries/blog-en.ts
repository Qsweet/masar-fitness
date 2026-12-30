import type { blogAr } from "./blog-ar";
import type { Widen } from "./widen";

export const blogEn: Widen<typeof blogAr> = {
  blog: {
    nav: "Blog",
    title: "Blog",
    intro:
      "Clear answers on choosing a gym, training, swimming, recovery and nutrition. Every article lists its sources, and those a coach has reviewed carry the coach's name.",
    metaDescription:
      "Masters Way club articles on choosing a membership, training, swimming, recovery and nutrition, with sources listed in every article.",
    feedTitle: "{club} blog",
    topics: {
      choosing: {
        label: "Choosing a gym and membership",
        lead: "What to check in a gym, a coach and a term before you pay.",
      },
      training: {
        label: "Training",
        lead: "How to start, how often to train and how to progress.",
      },
      swimming: {
        label: "Swimming and the pool",
        lead: "Learning to swim as an adult and training in the water.",
      },
      recovery: { label: "Recovery", lead: "Sauna, jacuzzi, steam and rest between sessions." },
      nutrition: {
        label: "Nutrition",
        lead: "Eating before and after training, with no medical promises.",
      },
      online: {
        label: "Online training",
        lead: "Home workouts and choosing a remote coach, for men and women.",
      },
    },
    topicsNav: "Blog sections",
    more: "More",
    draftBanner: "Draft awaiting the coach's review",
    draftNote: "Visible on the preview site only, and not published before review.",
    draftsNotice: "The articles here are drafts the coach has not reviewed yet.",
    draftsUpdated: "Drafts last updated: {date}.",
    published: "Published {date}",
    updated: "Updated {date}",
    reviewed: "Reviewed by {name} — {credential} — {date}",
    reviewedWithoutCredential: "Reviewed by {name} — {date}",
    readingTime: "{minutes} read",
    minutes: { one: "1 min", two: "2 min", few: "min", many: "min" },
    breadcrumb: "Breadcrumb",
    summaryTitle: "The short answer",
    takeawaysTitle: "Key points",
    tocTitle: "In this article",
    sourcesTitle: "Sources",
    sourceLine: "{publisher}, {year}. Accessed {date}.",
    relatedTitle: "Read next",
    club: {
      title: "At Masters Way in Buraidah",
      note: "The club is for men aged 18 and over.",
      links: {
        weights: "Strength floor and machines",
        water: "Indoor pool",
        recovery: "Jacuzzi, sauna and steam",
        personalTraining: "Personal training with a coach",
        swimming: "Swimming lessons for adults",
        location: "Location and opening hours",
        trial: "Book a free trial",
      },
    },
    recommendationLabel: "Club membership now",
    recommendationTitle: "Lowest price per month: {plan}",
    recommendationAction: "Compare memberships",
    recommendationPlanAction: "Membership details",
    programLabel: "A club programme",
    programAction: "Programme details",
    programAsk: "Ask on WhatsApp",
    onlineLabel: "Online training",
    onlineTitle: "Yalla Start",
    onlineLine:
      "A home programme for men and women (18+): home workouts, meals from the Saudi kitchen and coach review. In Arabic. One payment, no automatic renewal.",
    onlineAction: "See Yalla Start",
    writtenBy: "Written by {name}",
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
