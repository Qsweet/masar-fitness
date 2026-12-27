import { countDigitalTrials } from "@masar/db";
import { trialConversionPercent } from "@masar/domain";
import { Card } from "@/components/admin/ui/kit";
import { Stat, StatGrid } from "@/components/admin/ui/stats";
import { getAdminDictionary } from "@/i18n/admin";
import { formatNumber } from "@/i18n/format";
import { getDb } from "@/server/db";
import { trialTerms } from "@/server/online/trial/terms";

/**
 * أعداد التجربة المجانية (القرار 184): أعداد وحدها، بلا بريد ولا بيانات صحية. لا تظهر ما دامت مطفأة ولم تبدأ
 * تجربة قط، وتبقى بعد إطفائها ما بقيت لها أرقام.
 */
export async function TrialStats({ clubId }: { readonly clubId: string }) {
  const [counts, terms] = await Promise.all([
    countDigitalTrials(getDb(), clubId, new Date()),
    trialTerms(),
  ]);
  const { started, active, trained, converted, heldMails } = counts;
  if (terms === null && started === 0) return null;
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
