import type { NutritionInput } from "@masar/domain";
import Link from "next/link";
import { nutritionText as t } from "@/i18n/dictionaries/nutrition-ar";
import { online } from "@/i18n/dictionaries/online-ar";
import type { NutritionBlocker } from "./member-nutrition";

interface NoticeAction {
  readonly href: string;
  readonly label: string;
}

const PROFILE: NoticeAction = { href: "/online/account", label: t.actions.profile };

/** أين يُكمل المشترك كل إجابة. */
const ACTIONS: Readonly<Record<NutritionInput, NoticeAction>> = {
  sex: { href: "/online/survey/finish?from=review", label: t.actions.safety },
  weightKg: { href: "/online/week#measurements", label: t.actions.weight },
  ageBracket: PROFILE,
  dailyActivity: PROFILE,
  goal: { href: "/online/survey/start?from=review", label: t.actions.goal },
  trainingDays: { href: "/online/survey/training?from=review", label: t.actions.days },
};

function describe(blocker: NutritionBlocker): {
  readonly body: string;
  readonly actions: readonly NoticeAction[];
} {
  switch (blocker.status) {
    case "withheld":
      return { body: online.blockedFood, actions: [] };
    case "unsupported_goal":
      return { body: t.unsupportedGoal, actions: [] };
    case "out_of_range":
      return {
        body: blocker.input === "weightKg" ? t.weightOutOfRange : t.daysOutOfRange,
        actions: [ACTIONS[blocker.input]],
      };
    case "incomplete": {
      const names = blocker.missing.map((input) => t.inputs[input]).join("، ");
      const actions = new Set(blocker.missing.map((input) => ACTIONS[input]));
      return { body: `${t.incomplete} ${names}.`, actions: [...actions] };
    }
  }
}

/** يحل محل الأرقام: يقول لماذا لا رقم، وأين تُكمل الإجابة الناقصة. */
export function NutritionNotice({ blocker }: { readonly blocker: NutritionBlocker }) {
  const { body, actions } = describe(blocker);
  return (
    <>
      <p role="status">{body}</p>
      {actions.length > 0 && (
        <div className="mo-actions">
          {actions.map(({ href, label }) => (
            <Link key={href} className="mo-secondary" href={href}>
              {label}
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
