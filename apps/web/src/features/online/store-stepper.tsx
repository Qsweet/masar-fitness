const STEP_ONE = 1;
export const STEP_TWO = 2;
export const STEP_THREE = 3;

export function OnlineCheckoutStepper({
  activeStep,
}: {
  readonly activeStep: typeof STEP_TWO | typeof STEP_THREE;
}) {
  const steps = [
    { num: STEP_ONE, label: "اختيار الباقة" },
    { num: STEP_TWO, label: "بياناتك والدفع" },
    { num: STEP_THREE, label: "التفعيل الفوري" },
  ] as const;
  return (
    <ol className="mo-stepper" aria-label="خطوات الاشتراك">
      {steps.map((s) => {
        const state = s.num < activeStep ? "done" : s.num === activeStep ? "active" : "idle";
        return (
          <li key={s.num} data-state={state}>
            <span className="mo-stepper-dot" aria-hidden="true">
              {state === "done" ? "✓" : s.num}
            </span>
            <span>{s.label}</span>
          </li>
        );
      })}
    </ol>
  );
}
