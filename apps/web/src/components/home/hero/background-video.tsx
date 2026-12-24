"use client";

import { useState } from "react";
import { Icon } from "@/components/ui/icon";
import type { ClubVideo } from "@/config/media";
import { cx } from "@/lib/cx";
import { useMotionAllowed } from "./motion-allowed";
import { useBackgroundPlayback } from "./use-background-playback";
import { VideoSources } from "./video-sources";
import styles from "./background-video.module.css";

interface BackgroundVideoProps {
  readonly video: ClubVideo;
  readonly labels: { readonly pause: string; readonly play: string };
}

/**
 * فيديو الخلفية فوق الصورة الثابتة: يُركَّب بعد التحميل فقط ولا يُركَّب مع تقليل الحركة أو توفير البيانات أو
 * شبكة 2G، فلا يؤخر عنصر LCP (الصورة).
 */
export function BackgroundVideo(props: BackgroundVideoProps) {
  return useMotionAllowed() ? <LoopingVideo {...props} /> : null;
}

/**
 * يُنزَّل ويعمل حين تكون الواجهة على الشاشة (`preload="none"`)، ويظهر بتلاشٍ حين يبدأ التشغيل فعلًا. زر الإيقاف
 * ظاهر دائمًا (WCAG 2.2.2). المقطع صامت فلا يحتاج ترجمة نصية، وهو زخرفي للقارئ (aria-hidden) فمعناه في العنوان.
 */
function LoopingVideo({ video, labels }: BackgroundVideoProps) {
  const { attach, toggle } = useBackgroundPlayback();
  const [playing, setPlaying] = useState(false);
  return (
    <>
      <video
        ref={attach}
        className={cx(styles.video, playing && styles.videoOn)}
        muted
        loop
        playsInline
        preload="none"
        aria-hidden="true"
        tabIndex={-1}
        onPlaying={() => {
          setPlaying(true);
        }}
        onPause={() => {
          setPlaying(false);
        }}
      >
        <VideoSources video={video} />
      </video>
      <button type="button" className={styles.toggle} onClick={toggle}>
        <Icon name={playing ? "pause" : "play"} />
        <span className="sr-only">{playing ? labels.pause : labels.play}</span>
      </button>
    </>
  );
}
