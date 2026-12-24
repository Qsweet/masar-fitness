"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { ADMIN_ROUTES } from "@/config/admin";
import { requireStaff } from "@/server/admin/guard";
import {
  DEFAULT_YALLA_CMS,
  resetYallaCms,
  saveYallaCms,
  yallaCmsSchema,
  type YallaCmsConfig,
} from "@/server/online/cms";

const FEATURE_COUNT = 6;
const STEP_COUNT = 3;
const FAQ_COUNT = 4;

function text(form: FormData, key: string, fallback: string): string {
  const val = form.get(key);
  const trimmed = typeof val === "string" ? val.trim() : "";
  return trimmed.length > 0 ? trimmed : fallback;
}

function lines(form: FormData, key: string, fallback: readonly string[]): string[] {
  const raw = form.get(key);
  if (typeof raw !== "string") return [...fallback];
  const parsed = raw
    .split(/\r?\n/u)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  return parsed.length > 0 ? parsed : [...fallback];
}

function parseFeatureItems(form: FormData) {
  return Array.from({ length: FEATURE_COUNT }, (_, i) => {
    const def = DEFAULT_YALLA_CMS.whySection.items[i] ?? { title: "ميزة", desc: "وصف" };
    return {
      title: text(form, `why_title_${String(i)}`, def.title),
      desc: text(form, `why_desc_${String(i)}`, def.desc),
    };
  });
}

function parseHowSteps(form: FormData) {
  return Array.from({ length: STEP_COUNT }, (_, i) => {
    const def = DEFAULT_YALLA_CMS.howSection.steps[i] ?? { title: "خطوة", desc: "وصف" };
    return {
      title: text(form, `step_title_${String(i)}`, def.title),
      desc: text(form, `step_desc_${String(i)}`, def.desc),
    };
  });
}

function parseFaqs(form: FormData) {
  return Array.from({ length: FAQ_COUNT }, (_, i) => {
    const def = DEFAULT_YALLA_CMS.faqs[i] ?? { question: "سؤال", answer: "إجابة" };
    return {
      question: text(form, `faq_q_${String(i)}`, def.question),
      answer: text(form, `faq_a_${String(i)}`, def.answer),
    };
  });
}

function extractCmsFromForm(form: FormData): YallaCmsConfig {
  const d = DEFAULT_YALLA_CMS;
  return {
    hero: {
      kicker: text(form, "hero_kicker", d.hero.kicker),
      title: text(form, "hero_title", d.hero.title),
      subtitle: text(form, "hero_subtitle", d.hero.subtitle),
      primaryCtaMale: text(form, "hero_cta_male", d.hero.primaryCtaMale),
      primaryCtaFemale: text(form, "hero_cta_female", d.hero.primaryCtaFemale),
      secondaryCta: text(form, "hero_cta_sec", d.hero.secondaryCta),
      trustStrip: text(form, "hero_trust", d.hero.trustStrip),
      heroImageMale: text(form, "hero_img_male", d.hero.heroImageMale),
      heroImageFemale: text(form, "hero_img_female", d.hero.heroImageFemale),
      readinessScore: text(form, "hero_readiness", d.hero.readinessScore),
    },
    whySection: {
      title: text(form, "why_title", d.whySection.title),
      subtitle: text(form, "why_subtitle", d.whySection.subtitle),
      items: parseFeatureItems(form),
    },
    howSection: {
      title: text(form, "how_title", d.howSection.title),
      torsoImage: text(form, "how_torso_img", d.howSection.torsoImage),
      steps: parseHowSteps(form),
    },
    pricing: {
      title: text(form, "pricing_title", d.pricing.title),
      subtitle: text(form, "pricing_subtitle", d.pricing.subtitle),
      popularBadge: text(form, "pricing_badge", d.pricing.popularBadge),
      tier1Features: lines(form, "tier1_features", d.pricing.tier1Features),
      tier2Features: lines(form, "tier2_features", d.pricing.tier2Features),
      tier3Features: lines(form, "tier3_features", d.pricing.tier3Features),
    },
    faqs: parseFaqs(form),
    bottomCta: {
      titleMale: text(form, "bottom_title_male", d.bottomCta.titleMale),
      titleFemale: text(form, "bottom_title_female", d.bottomCta.titleFemale),
      subtitle: text(form, "bottom_subtitle", d.bottomCta.subtitle),
      ctaMale: text(form, "bottom_cta_male", d.bottomCta.ctaMale),
      ctaFemale: text(form, "bottom_cta_female", d.bottomCta.ctaFemale),
    },
    seo: {
      metaTitle: text(form, "seo_title", d.seo.metaTitle),
      metaDescription: text(form, "seo_desc", d.seo.metaDescription),
      ogImage: text(form, "seo_og_img", d.seo.ogImage),
    },
  };
}

export async function saveYallaCmsAction(form: FormData): Promise<void> {
  const { staff } = await requireStaff("content.publish");
  const candidate = extractCmsFromForm(form);
  const parsed = yallaCmsSchema.safeParse(candidate);
  if (!parsed.success) {
    redirect(`${ADMIN_ROUTES.onlineContent}?notice=invalid`);
  }
  await saveYallaCms(staff.clubId, staff.id, parsed.data);
  revalidatePath("/[locale]/online", "layout");
  revalidatePath(ADMIN_ROUTES.onlineContent);
  redirect(`${ADMIN_ROUTES.onlineContent}?notice=saved`);
}

export async function resetYallaCmsAction(): Promise<void> {
  const { staff } = await requireStaff("content.publish");
  await resetYallaCms(staff.clubId, staff.id);
  revalidatePath("/[locale]/online", "layout");
  revalidatePath(ADMIN_ROUTES.onlineContent);
  redirect(`${ADMIN_ROUTES.onlineContent}?notice=reset`);
}
