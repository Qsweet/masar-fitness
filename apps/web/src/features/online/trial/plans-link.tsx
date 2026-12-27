import Link from "next/link";
import { trialText as t } from "@/i18n/dictionaries/trial-ar";

const PLANS_PATH = "/online#subscribe";

export function PlansLink({ primary = false }: { readonly primary?: boolean }) {
  return (
    <div className="mo-actions">
      <Link className={primary ? "mo-primary" : "mo-link"} href={PLANS_PATH}>
        {t.plans}
      </Link>
    </div>
  );
}
