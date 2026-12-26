import type { PurchaseAgreement } from "@masar/domain";
import { useEffect, useRef } from "react";
import { YALLA_LEGAL_ROUTES } from "@/config/routes";
import type { OnlineCheckoutState } from "@/server/online/checkout-state";
import type { CheckoutLabels } from "./checkout-labels";
import { ClubLink } from "./club-link";

const PLACEHOLDER = /\{(terms|returns|privacy)\}/u;
const PROBLEM_ID = "online-agreement-problem";

type LegalLabels = CheckoutLabels["legal"];

function AgreementPart({ part, t }: { readonly part: string; readonly t: LegalLabels }) {
  if (part === "privacy") {
    return (
      <ClubLink path="/privacy" newTab>
        {t.privacy}
      </ClubLink>
    );
  }
  if (part === "terms" || part === "returns") {
    // تبويب جديد: لا تضيع البيانات المكتوبة
    return (
      <a href={YALLA_LEGAL_ROUTES[part]} target="_blank" rel="noopener">
        {t[part]}
      </a>
    );
  }
  return part;
}

/** نسختا ما يراه المشتري الآن: يقارنهما الخادم بالمنشور ولا يحفظ منهما شيئًا. */
function SeenVersions({ versions }: { readonly versions: PurchaseAgreement | null }) {
  return versions === null ? null : (
    <>
      <input type="hidden" name="legalTerms" value={versions.termsVersion} />
      <input type="hidden" name="legalReturns" value={versions.returnsVersion} />
    </>
  );
}

/**
 * الإقرار بالعمر والموافقة. الموافقة لا تُحدَّد مسبقًا أبدًا، ولا تذكر صفحتي الشروط والاسترداد ما لم
 * تكونا منشورتين (القرار 177).
 */
export function BuyerConsents({
  state,
  labels,
}: {
  readonly state: OnlineCheckoutState;
  readonly labels: CheckoutLabels;
}) {
  const t = labels.legal;
  const { problem, versions, values } = state;
  // خطأ العقد أعلى في النموذج، فالتركيز له أولًا
  const focusHere = problem !== null && Object.keys(state.contractErrors).length === 0;
  const box = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (focusHere) box.current?.focus();
  }, [state, focusHere]);
  const text = versions === null ? t.agreementProgramOnly : t.agreement;
  return (
    <>
      <label className="mo-tick">
        <input type="checkbox" name="adult" value="yes" defaultChecked={values.adult} required />
        {labels.age}
      </label>
      <SeenVersions versions={versions} />
      {problem === null ? null : (
        <p id={PROBLEM_ID} className="mo-notice" role="alert">
          {t[problem]}
        </p>
      )}
      <label className="mo-tick">
        <input
          ref={box}
          type="checkbox"
          name="agreement"
          value="yes"
          required
          aria-invalid={problem === null ? undefined : true}
          aria-describedby={problem === null ? undefined : PROBLEM_ID}
        />
        <span>
          {text.split(PLACEHOLDER).map((part, index) => (
            <AgreementPart key={index} part={part} t={t} />
          ))}
        </span>
      </label>
    </>
  );
}
