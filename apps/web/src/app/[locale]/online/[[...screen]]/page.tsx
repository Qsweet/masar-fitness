import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { JsonLd } from "@/components/json-ld";
import { ActivationCard } from "@/features/online/activation-card";
import { Notice, OnlineFrame } from "@/features/online/frame";
import { LegalDocument } from "@/features/online/legal-document";
import { HealthGateCard } from "@/features/online/health-gate-card";
import { Account } from "@/features/online/account";
import { OnlineScanHub } from "@/features/online/online-scan-hub";
import { Today, Workout } from "@/features/online/member";
import { memberNutrition } from "@/features/online/member-nutrition";
import { visibleNotice } from "@/features/online/online-display";
import { PlanCockpit } from "@/features/online/plan-cockpit";
import { ProgressCockpit } from "@/features/online/progress-cockpit";
import { Offer, Payment, SignIn, Store } from "@/features/online/store";
import { SignedContract } from "@/features/online/signed-contract";
import { Survey } from "@/features/online/survey";
import { isYallaPublicText, type YallaPublicText } from "@/config/routes";
import { isLegalPageLive } from "@/content/site/legal-live";
import { pageTracking } from "@/server/tracking/page-tracking";
import { getSiteContent } from "@/server/content/site-content";
import { getEnv } from "@/server/env";
import { currentEnrollment, isProgramOpen } from "@/server/online/auth";
import { readYallaCms } from "@/server/online/cms";
import { onlineEnabled, onlinePreview } from "@/server/online/config";
import { readEngagementSnapshot } from "@/server/online/engagement";
import { liveYallaLegalPages, yallaLegalMetadata, yallaPublicText } from "@/server/online/legal";
import { loadMemberPerkSpotlights } from "@/server/online/member-perks";
import { resolveVisitorGender } from "@/server/online/gender";
import {
  readAccountPortal,
  readExtendedProfile,
  readMeasurements,
  readPortal,
} from "@/server/online/portal";
import { buildOnlineJsonLdGraph, buildOnlineMetadata } from "@/server/online/seo-geo";
import { readSessionSets } from "@/server/online/twin";
import "./online.css";
import "./landing.css";
import "./online-mobile-native.css";
import "./member-shell.css";
import "./yalla-pages.css";

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { screen: parts = [] } = await params;
  const screen = parts[0] ?? "store";
  if (isYallaPublicText(screen)) {
    return (await legalSetting(screen)) === null ? {} : yallaLegalMetadata(screen);
  }
  const cms = screen === "store" || screen === "program" ? await readYallaCms() : undefined;
  return buildOnlineMetadata(screen, getEnv().SITE_URL, cms);
}

/** إعداد الصفحة القانونية المنشور (أو مسودته للموظف في المعاينة)، أو null: الصفحة 404. */
async function legalSetting(page: YallaPublicText) {
  const setting = yallaPublicText((await getSiteContent("ar")).settings, page);
  return isLegalPageLive(setting) ? setting : null;
}

/** نصوص اللوحة العامة، ونسخ العقد الموقّعة التي تحرس نفسها بكوكي الشراء أو جلسة الحساب. */
async function textView(screen: string, { order }: Awaited<Params["searchParams"]>) {
  if (screen === "signed-contract") {
    return <SignedContract orderId={typeof order === "string" ? order : undefined} />;
  }
  if (!isYallaPublicText(screen)) return undefined;
  const setting = await legalSetting(screen);
  return setting === null ? notFound() : <LegalDocument page={screen} setting={setting} />;
}

type Params = PageProps<"/[locale]/online/[[...screen]]">;

/** تعرض تنبيهها بنفسها بحسب حالة الطلب. */
const ORDER_SCREENS: ReadonlySet<string> = new Set(["payment", "status"]);

function publicView(
  screen: string,
  step: string | undefined,
  preview: boolean,
  search: Awaited<Params["searchParams"]>,
) {
  switch (screen) {
    case "store":
      return <Store preview={preview} search={search} />;
    case "program":
      return step ? <Offer slug={step} preview={preview} search={search} /> : notFound();
    case "payment":
    case "status":
      return (
        <Payment
          preview={preview}
          status={screen === "status"}
          notice={visibleNotice(search.notice, false)}
        />
      );
    case "sign-in":
      return <SignIn preview={preview} />;
    case "activate":
      return preview ? notFound() : <ActivationCard joining={search.notice === "join"} />;
    case "survey":
      return <Survey step={step} fromReview={search.from === "review"} />;
    default:
      return undefined;
  }
}

async function renderCoreMemberScreen(
  screen: string,
  portal: Awaited<ReturnType<typeof readPortal>>,
  preview: boolean,
  alternate: boolean,
  completedCount: number,
) {
  if (screen === "today") {
    const [weights, engagement, perks] = await Promise.all([
      readMeasurements(portal.enrollment.orderId),
      readEngagementSnapshot(portal.enrollment, completedCount),
      loadMemberPerkSpotlights(portal.meta.gender ?? "male"),
    ]);
    return (
      <Today
        portal={portal}
        preview={preview}
        weights={weights.map((entry) => entry.kg)}
        nutrition={memberNutrition(portal, weights.at(-1))}
        engagement={engagement}
        perks={perks}
      />
    );
  }
  if (screen === "workout") {
    const loggedSets =
      portal.active && portal.clearance === "cleared"
        ? await readSessionSets(portal.enrollment.programOrderId, portal.active.key)
        : [];
    return <Workout portal={portal} loggedSets={loggedSets} />;
  }
  if (screen === "plan") {
    const [weights, engagement] = await Promise.all([
      readMeasurements(portal.enrollment.orderId),
      readEngagementSnapshot(portal.enrollment, completedCount),
    ]);
    return (
      <PlanCockpit
        portal={portal}
        nutrition={memberNutrition(portal, weights.at(-1))}
        alternate={alternate}
        engagement={engagement}
      />
    );
  }
  return <ProgressCockpit portal={portal} />;
}

async function memberView(screen: string, preview: boolean, alternate: boolean) {
  if (screen === "meals") redirect("/online/plan");
  if (!["today", "workout", "scan", "plan", "week", "account"].includes(screen)) notFound();
  if (screen === "account") {
    return <Account portal={await readAccountPortal()} preview={preview} />;
  }
  const portal = await readPortal();
  if (screen === "scan") {
    if (portal.clearance !== "cleared") return <HealthGateCard clearance={portal.clearance} />;
    return (
      <OnlineScanHub
        gender={portal.meta.gender ?? "male"}
        femaleStage={portal.meta.femaleStage ?? "standard"}
      />
    );
  }
  const completedCount = portal.activity.filter((row) => row.completedAt !== null).length;
  return renderCoreMemberScreen(screen, portal, preview, alternate, completedCount);
}

function buildQuerySuffix(search: Awaited<Params["searchParams"]>): string {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(search)) {
    if (typeof v === "string") qs.set(k, v);
  }
  const query = qs.toString();
  return query ? `?${query}` : "";
}

function onlineRoute(params: Awaited<Params["params"]>, search: Awaited<Params["searchParams"]>) {
  const { locale, screen: parts = [] } = params;
  if (!onlineEnabled() || parts.length > 2) notFound();
  if (locale !== "ar") {
    const suffix = parts.length > 0 ? `/${parts.join("/")}` : "";
    redirect(`/ar/online${suffix}${buildQuerySuffix(search)}`);
  }
  const [screen = "store", step] = parts;
  if (step !== undefined && screen !== "survey" && screen !== "program") notFound();
  return { screen, step };
}

export default async function OnlinePage({ params, searchParams }: Params) {
  const [resolvedParams, search, member] = await Promise.all([
    params,
    searchParams,
    currentEnrollment(),
  ]);
  const { screen, step } = onlineRoute(resolvedParams, search);
  const preview = onlinePreview();
  const storedGender = member
    ? readExtendedProfile(member.orderId, member.profile).gender
    : undefined;
  const frameGender = storedGender ?? (await resolveVisitorGender(search));
  const content =
    (await textView(screen, search)) ??
    publicView(screen, step, preview, search) ??
    (await memberView(screen, preview, search.alternate === "1"));
  const showJsonLd = screen === "store" || screen === "program";
  const cms = showJsonLd ? await readYallaCms() : undefined;
  const { settings } = await getSiteContent("ar");
  return (
    <OnlineFrame
      preview={preview}
      screen={screen}
      member={member !== null}
      gender={frameGender}
      legalPages={liveYallaLegalPages(settings)}
      trackingActive={(await pageTracking()) !== null}
    >
      {showJsonLd && <JsonLd data={buildOnlineJsonLdGraph(getEnv().SITE_URL, cms)} />}
      {!ORDER_SCREENS.has(screen) && (
        <Notice value={visibleNotice(search.notice, member !== null && !isProgramOpen(member))} />
      )}
      {content}
    </OnlineFrame>
  );
}
