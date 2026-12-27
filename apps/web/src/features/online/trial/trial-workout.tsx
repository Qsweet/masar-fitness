import Link from "next/link";
import { YALLA_TRIAL_PATH } from "@/config/routes";
import { online } from "@/i18n/dictionaries/online-ar";
import { trialText as t } from "@/i18n/dictionaries/trial-ar";
import { saveTrialSet, trialActivity } from "@/server/online/trial/actions";
import type { TrialTraining } from "@/server/online/trial/portal";
import type { LoggedSetSummary } from "@/server/online/twin";
import { Card } from "../frame";
import { WorkoutPreviewStart } from "../member";
import { FinishWorkoutForm, UnsavedSetsProvider } from "../unsaved-sets";
import { WorkoutPlayer } from "../workout-player";

/** شاشة التمرين نفسها التي للمشترك، بلا كاميرا، وحفظها على صف التجربة. */
export function TrialWorkout({
  portal,
  loggedSets,
}: {
  readonly portal: TrialTraining;
  readonly loggedSets: readonly LoggedSetSummary[];
}) {
  const { active, trial, meta } = portal;
  if (!trial.activity.some((row) => row.activityKey === active.key)) {
    return <WorkoutPreviewStart active={active} isFirstSession={false} action={trialActivity} />;
  }
  return (
    <UnsavedSetsProvider>
      <WorkoutPlayer
        title={active.title}
        activityKey={active.key}
        loggedSets={loggedSets}
        blockTitles={active.blocks.map((block) => block.title)}
        imageUrl={active.imageUrl}
        customBio={active.biomechanics}
        gender={meta.gender ?? "male"}
        femaleStage={meta.femaleStage ?? "standard"}
        trial={{ saveSet: saveTrialSet }}
      />
      <Card>
        <FinishWorkoutForm action={trialActivity} activityKey={active.key} label={online.finish} />
        <Link className="mo-link" href={YALLA_TRIAL_PATH}>
          {t.back}
        </Link>
      </Card>
    </UnsavedSetsProvider>
  );
}
