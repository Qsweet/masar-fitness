"use client";

import { useEffect, useRef, useState } from "react";
import { buttonClass } from "@/components/ui/button-link";
import { Icon } from "@/components/ui/icon";
import type { ClubVideo } from "@/config/media";
import { setVideoDialogOpen } from "./dialog-state";
import { startPlayback } from "./playback";
import { VideoSources } from "./video-sources";
import styles from "./video-dialog.module.css";

interface VideoDialogProps {
  readonly video: ClubVideo;
  readonly labels: {
    readonly watch: string;
    readonly videoTitle: string;
    readonly videoNote: string;
    readonly close: string;
  };
}

const TITLE_ID = "hero-video-title";

/** فتح الحوار وإغلاقه: يبدأ مقطعه ويوقف فيديو الخلفية خلفه. `opened` بعد أول فتح. */
function useVideoDialog() {
  const dialog = useRef<HTMLDialogElement>(null);
  const player = useRef<HTMLVideoElement>(null);
  const [opened, setOpened] = useState(false);
  // الخروج من الصفحة والحوار مفتوح: لا تبقى الحالة «مفتوح» لزيارة الرئيسية التالية
  useEffect(
    () => () => {
      setVideoDialogOpen(false);
    },
    [],
  );
  const open = () => {
    setOpened(true);
    setVideoDialogOpen(true);
    dialog.current?.showModal();
    if (player.current !== null) {
      startPlayback(player.current);
    }
  };
  const close = () => {
    dialog.current?.close();
  };
  const onClose = () => {
    player.current?.pause();
    setVideoDialogOpen(false);
  };
  return { dialog, player, opened, open, close, onClose };
}

/**
 * «شاهد الفيديو»: المقطع نفسه في نافذة حوار أصلية (dialog) بعناصر تحكم المتصفح، بلا طرف ثالث.
 * الحوار يحبس التركيز ويُغلق بـEsc وبزر الإغلاق وبالنقر خارج المقطع، ويُوقف المقطع عند الإغلاق.
 * لا المصدر (preload="none") ولا صورته يُحمَّلان قبل أول فتح، وفيديو الخلفية يتوقف ما دام الحوار مفتوحًا.
 */
export function VideoDialog({ video, labels }: VideoDialogProps) {
  const { dialog, player, opened, open, close, onClose } = useVideoDialog();
  return (
    <>
      <button type="button" className={buttonClass("outline")} onClick={open}>
        {labels.watch}
        <Icon name="play" />
      </button>
      <dialog
        ref={dialog}
        className={styles.dialog}
        aria-labelledby={TITLE_ID}
        onClose={onClose}
        onClick={(event) => {
          if (event.target === event.currentTarget) {
            close();
          }
        }}
      >
        <div className={styles.dialogHead}>
          <h2 id={TITLE_ID} className={styles.dialogTitle}>
            {labels.videoTitle}
          </h2>
          <button type="button" className={styles.dialogClose} onClick={close}>
            <Icon name="close" />
            <span className="sr-only">{labels.close}</span>
          </button>
        </div>
        <video
          ref={player}
          className={styles.dialogVideo}
          controls
          muted
          playsInline
          preload="none"
          poster={opened ? video.poster.src : undefined}
          aria-describedby={`${TITLE_ID}-note`}
        >
          <VideoSources video={video} />
        </video>
        <p id={`${TITLE_ID}-note`} className={styles.dialogNote}>
          {labels.videoNote}
        </p>
      </dialog>
    </>
  );
}
