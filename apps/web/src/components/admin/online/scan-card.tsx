import type { ReactNode } from "react";
import type { AdminDictionary } from "@/i18n/admin";
import { formatDay } from "@/i18n/admin/format";
import { fill, fillNodes } from "@/i18n/fill";
import { formatNumber } from "@/i18n/format";
import { saveCoachScanReviewAction } from "@/server/admin/actions/online-support";
import type { AdminMemberScanRow } from "@/server/admin/online/queries";
import { AdminForm } from "../admin-form";
import { TextAreaField, TextField } from "../ui/fields";
import { Badge, Card, Ltr } from "../ui/kit";
import { Stat, StatGrid } from "../ui/stats";
import styles from "./online.module.css";

type Text = AdminDictionary["online"]["scans"];

const NOTE_MAX_LENGTH = 600;
const COACH_NAME_MAX_LENGTH = 80;
const NOTE_ROWS = 4;
const EMPTY = "—";

/** الفرق بين أحدث قراءة والأولى بإشارته، أو undefined حين تنقص إحداهما. */
function deltaHint(item: AdminMemberScanRow, text: Text): ReactNode {
  if (item.bodyScanBaseline === undefined || item.bodyScanLatest === undefined) {
    return undefined;
  }
  const diff = item.bodyScanLatest.overallScore - item.bodyScanBaseline.overallScore;
  const points = `${diff > 0 ? "+" : ""}${formatNumber(diff)}`;
  // الرقم بإشارته معزول الاتجاه: الإشارة قبل رقم وحيد في نص عربي تنقلب إلى ما بعده
  return fillNodes(text.delta, { points: <Ltr key="points">{points}</Ltr> });
}

function ScanStats({ item, text }: { readonly item: AdminMemberScanRow; readonly text: Text }) {
  const current = item.bodyScanLatest ?? item.bodyScanBaseline;
  const score = (value: number | undefined) =>
    value === undefined ? { value: EMPTY } : { value: formatNumber(value), unit: text.outOf };
  const form = item.lastFormScan;
  return (
    <StatGrid label={fill(text.statsLabel, { program: item.programNameAr })}>
      <Stat label={text.stats.baseline} {...score(item.bodyScanBaseline?.overallScore)} />
      <Stat
        label={text.stats.latest}
        {...score(item.bodyScanLatest?.overallScore)}
        hint={deltaHint(item, text)}
      />
      <Stat
        label={text.stats.priority}
        value={current?.topPriorityAr ?? EMPTY}
        hint={
          current === undefined
            ? undefined
            : fill(text.ratio, { ratio: formatNumber(current.shoulderToHipRatio) })
        }
      />
      <Stat
        label={text.stats.form}
        {...score(form?.averageScore)}
        hint={
          form === undefined
            ? text.none
            : fill(text.formHint, {
                exercise: form.exerciseNameAr,
                reps: formatNumber(form.totalReps),
              })
        }
      />
    </StatGrid>
  );
}

interface ScanCardProps {
  readonly item: AdminMemberScanRow;
  readonly text: Text;
  readonly errors: AdminDictionary["errors"];
  readonly timezone: string;
  /** اسم الموظف: القيمة الأولى لاسم المدرب حين لا مراجعة سابقة. */
  readonly staffName: string;
  /** كتابة التوجيه تحتاج `catalog.write`. مرحلة الحمل تظهر لمن يكتب وحده. */
  readonly canWrite: boolean;
}

function ReviewForm({
  item,
  text,
  errors,
  staffName,
}: Omit<ScanCardProps, "timezone" | "canWrite">) {
  return (
    <AdminForm
      action={saveCoachScanReviewAction}
      labels={{ submit: text.submit, errors }}
      variant="secondary"
      block
    >
      <input type="hidden" name="orderId" value={item.orderId} />
      <TextField
        id={`scan-coach-${item.orderId}`}
        name="coachName"
        label={text.coachName}
        hint={text.coachNameHint}
        maxLength={COACH_NAME_MAX_LENGTH}
        defaultValue={item.coachScanReview?.reviewedByName ?? staffName}
        autoComplete="off"
        required
      />
      <TextAreaField
        id={`scan-note-${item.orderId}`}
        name="noteAr"
        label={text.note}
        hint={text.noteHint}
        rows={NOTE_ROWS}
        maxLength={NOTE_MAX_LENGTH}
        defaultValue={item.coachScanReview?.noteAr ?? ""}
        required
      />
    </AdminForm>
  );
}

function audience(item: AdminMemberScanRow, text: Text, showStage: boolean): string | undefined {
  if (item.gender === undefined) {
    return undefined;
  }
  const stage = item.femaleStage;
  const staged = showStage && (stage === "pregnant" || stage === "postpartum_nursing");
  return staged ? `${text.genders.female} · ${text.stages[stage]}` : text.genders[item.gender];
}

/** قراءات مشترك: أرقام القوام والتمرين، ثم نموذج توجيه المدرب أو التوجيه المحفوظ للقارئ. */
export function ScanCard({ item, text, errors, timezone, staffName, canWrite }: ScanCardProps) {
  const review = item.coachScanReview;
  const badge = (
    <Badge tone={review === undefined ? "warning" : "success"}>
      {review === undefined ? text.pending : text.reviewed}
    </Badge>
  );
  const meta = [
    audience(item, text, canWrite),
    review === undefined
      ? undefined
      : fill(text.lastReview, { date: formatDay(new Date(review.reviewedAtIso), timezone) }),
  ].filter((part) => part !== undefined);
  return (
    <Card
      title={item.programNameAr}
      badge={badge}
      description={meta.length === 0 ? undefined : meta.join(" · ")}
      action={<Ltr>{item.subscriberEmail}</Ltr>}
    >
      <div className={styles.body}>
        <ScanStats item={item} text={text} />
        {canWrite ? (
          <div className={styles.form}>
            <ReviewForm item={item} text={text} errors={errors} staffName={staffName} />
          </div>
        ) : (
          <>
            {review === undefined ? null : (
              <blockquote className={styles.quote}>
                <span className={styles.quoteLabel}>
                  {fill(text.noteBy, { coach: review.reviewedByName })}
                </span>
                {review.noteAr}
              </blockquote>
            )}
            <p className={styles.note}>{text.readOnly}</p>
          </>
        )}
      </div>
    </Card>
  );
}
