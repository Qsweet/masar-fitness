import { useCallback, useRef } from "react";
import { isVideoDialogOpen, onVideoDialogChange } from "./dialog-state";
import { backgroundPlayback, type BackgroundPlayback } from "./playback";

/** يربط فيديو الخلفية بظهوره على الشاشة وبحوار المقطع. `attach` مرجع العنصر و`toggle` زر الزائر. */
export function useBackgroundPlayback() {
  const playback = useRef<BackgroundPlayback>(null);
  const attach = useCallback((element: HTMLVideoElement) => {
    const current = backgroundPlayback(element, isVideoDialogOpen);
    playback.current = current;
    const observer = new IntersectionObserver((entries) => {
      current.setOnScreen(entries.at(-1)?.isIntersecting ?? false);
    });
    observer.observe(element);
    const unsubscribe = onVideoDialogChange(current.sync);
    return () => {
      observer.disconnect();
      unsubscribe();
      playback.current = null;
    };
  }, []);
  const toggle = useCallback(() => {
    playback.current?.toggle();
  }, []);
  return { attach, toggle };
}
