import { countDigitalTrials, type TrialCounts } from "@masar/db";
import { trialConversionPercent } from "@masar/domain";
import { Card } from "@/components/admin/ui/kit";
import { Stat, StatGrid } from "@/components/admin/ui/stats";
import { getAdminDictionary } from "@/i18n/admin";
import { formatNumber } from "@/i18n/format";
import { getDb } from "@/server/db";
import { trialTerms } from "@/server/online/trial/terms";

/**
 * أعداد التجربة المجانية (القرار 184): أعداد وحدها، بلا بريد ولا بيانات صحية. null: مطفأة ولم تبدأ تجربة قط. وتبقى
 * بعد إطفائها ما بقيت لها أرقام.
 */
export async function readTrialCounts(clubId: string): Promise<TrialCounts | null> {
  const [counts, terms] = await Promise.all([
    countDigitalTrials(getDb(), clubId, new Date()),
    trialTerms(),
  ]);
  return terms === null && counts.started === 0 ? null : counts;
}

export function TrialStats({ counts }: { readonly counts: TrialCounts }) {
  const { started, active, trained, converted, heldMails } = counts;
  const { trialLabel, trial: text } = getAdminDictionary().online.home;
  const rate = trialConversionPercent(converted, started);
  return (
    <Card title={trialLabel}>
      <StatGrid label={trialLabel}>
        <Stat label={text.started} value={formatNumber(started)} hint={text.startedHint} />
        <Stat label={text.active} value={formatNumber(active)} hint={text.activeHint} />
        <Stat label={text.trained} value={formatNumber(trained)} hint={text.trainedHint} />
        <Stat label={text.converted} value={formatNumber(converted)} hint={text.convertedHint} />
        <Stat
          label={text.rate}
          value={rate === null ? "—" : `${formatNumber(rate)}%`}
          hint={text.rateHint}
        />
        {heldMails > 0 && (
          <Stat label={text.held} value={formatNumber(heldMails)} hint={text.heldHint} />
        )}
      </StatGrid>
    </Card>
  );
}
