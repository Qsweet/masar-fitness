import "server-only";
import { getEnv } from "./env";
import { previewShortcutsFor, previewSignalsOf } from "./preview-signals";

export { previewShortcutsFor, type PreviewSignals } from "./preview-signals";

export function previewShortcutsAllowed(): boolean {
  return previewShortcutsFor(previewSignalsOf(getEnv()));
}
