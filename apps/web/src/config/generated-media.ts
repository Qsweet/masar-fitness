import type { StaticImageData } from "next/image";
import aiBodyScan from "@/assets/generated/ai-body-scan.jpg";
import goalFitness from "@/assets/generated/goal-fitness.jpg";
import goalMuscleGain from "@/assets/generated/goal-muscle-gain.jpg";
import goalRehab from "@/assets/generated/goal-rehab.jpg";
import goalWeightLoss from "@/assets/generated/goal-weight-loss.jpg";
import heroAthlete from "@/assets/generated/hero-athlete.jpg";

/**
 * أصول بصرية مولَّدة بالهوية الجديدة (Obsidian & Championship Gold) حتى تُستبدل لاحقًا بصور النادي الحية.
 */
export const GENERATED_MEDIA: Readonly<{
  heroAthlete: StaticImageData;
  aiBodyScan: StaticImageData;
  goals: readonly StaticImageData[];
}> = {
  heroAthlete,
  aiBodyScan,
  goals: [goalWeightLoss, goalMuscleGain, goalRehab, goalFitness],
};
