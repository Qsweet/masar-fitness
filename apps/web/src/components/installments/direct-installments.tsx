import type { InstallmentFrequency } from "@masar/domain";
import Link from "next/link";
import { buttonClass } from "@/components/ui/button-link";
import { Icon } from "@/components/ui/icon";
import { SectionHead } from "@/components/ui/section-head";
import type { Dictionary } from "@/i18n/dictionaries";
import { fill } from "@/i18n/fill";
import type { DirectOptionView, DirectPlanView } from "./direct-view";
import styles from "./direct-installments.module.css";
import { PaymentTrack } from "./payment-track";

type Copy = Dictionary["installments"];

interface SwitchProps {
  readonly name: string;
  readonly legend: string;
  readonly choices: readonly (readonly [value: string, label: string])[];
  readonly initial: string | undefined;
}

/** مبدّل بأزرار راديو أصلية: CSS يُظهر لوحة المختار، فيعمل بلا JavaScript. خيار واحد: لا مبدّل. */
function Switch({ name, legend, choices, initial }: SwitchProps) {
  return (
    <fieldset className={styles.switch} hidden={choices.length < 2}>
      <legend>{legend}</legend>
      {choices.map(([value, label]) => (
        <label key={value}>
          <input type="radio" name={name} value={value} defaultChecked={value === initial} />
          {label}
        </label>
      ))}
    </fieldset>
  );
}

function Details({ plan, option, copy }: PanelProps) {
  return (
    <dl className={styles.details}>
      <div>
        <dt>{copy.totalLabel}</dt>
        <dd>{fill(copy.total, { total: plan.total })}</dd>
      </div>
      <div>
        <dt>{copy.linkLabel}</dt>
        <dd>{copy.link}</dd>
      </div>
      <div>
        <dt>{copy.lateLabel}</dt>
        <dd>{option.late}</dd>
      </div>
    </dl>
  );
}

interface PanelProps {
  readonly plan: DirectPlanView;
  readonly option: DirectOptionView;
  readonly copy: Copy;
}

/** خيار واحد: ما تدفعه اليوم كبيرًا، ثم الباقي في جملة، ثم الخط، ثم الشروط قبل الزر لا بعده. */
function Panel(props: PanelProps & { readonly slot: number }) {
  const { plan, option, copy, slot } = props;
  return (
    <div className={styles.panel} data-slot={slot} data-frequency={option.frequency}>
      <p className={styles.sum}>
        <strong>{option.first}</strong>
        <span>{copy.today}</span>
      </p>
      <p className={styles.rest}>{option.rest}</p>
      <PaymentTrack points={option.points} label={option.trackLabel} />
      <Details {...props} />
      <Link href={option.href} prefetch={false} className={buttonClass("primary")}>
        {copy.action}
        <span className="sr-only">
          : {plan.term}، {option.label}
        </span>
        <Icon name="arrow" />
      </Link>
    </div>
  );
}

/** ما تعرضه كل الباقات: لوحة ناقصة لاختيار ممكن لا تُترك فارغة. */
function sharedFrequencies(plans: readonly DirectPlanView[]): DirectOptionView[] {
  const has = (plan: DirectPlanView, frequency: InstallmentFrequency) =>
    plan.options.some((option) => option.frequency === frequency);
  return (plans[0]?.options ?? []).filter(({ frequency }) =>
    plans.every((plan) => has(plan, frequency)),
  );
}

/**
 * قسم التقسيط المباشر في صفحة العضويات (القرار 220). لا يظهر إلا والتقسيط مفتوح. أول الباقات في
 * ترتيب الصفحة مختارة، والشهري: أقل عدد دفعات.
 */
export function DirectInstallments({
  plans,
  copy,
}: {
  readonly plans: readonly DirectPlanView[];
  readonly copy: Copy;
}) {
  const frequencies = sharedFrequencies(plans);
  const [first] = plans;
  const terms = plans.map(({ term }) => term).join(` ${copy.or} `);
  if (first === undefined || frequencies.length === 0) {
    return null;
  }
  return (
    <section id="installments" className="section" aria-labelledby="installments-title">
      <div className="container">
        <div className={styles.box}>
          <div className={styles.head}>
            <SectionHead
              id="installments-title"
              title={copy.title}
              lead={fill(copy.lead, { first: first.first, terms })}
              start
            />
            <Switch
              name="installments-plan"
              legend={copy.term}
              choices={plans.map(({ term }, slot) => [String(slot), term])}
              initial="0"
            />
            <Switch
              name="installments-frequency"
              legend={copy.frequency}
              choices={frequencies.map(({ frequency, label }) => [frequency, label])}
              initial={frequencies.at(-1)?.frequency}
            />
          </div>
          <div>
            {plans.flatMap((plan, slot) =>
              plan.options
                .filter((option) => frequencies.some((f) => f.frequency === option.frequency))
                .map((option) => (
                  <Panel
                    key={`${plan.slug}-${option.frequency}`}
                    {...{ plan, option, copy, slot }}
                  />
                )),
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
