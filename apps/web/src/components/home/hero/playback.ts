type Player = Pick<HTMLVideoElement, "paused" | "play" | "pause">;

/** يبدأ التشغيل. الرفض متوقع وليس خطأ: المتصفح يمنعه (توفير الطاقة) أو أوقفه إيقاف لاحق، فيبقى زر التشغيل. */
export function startPlayback(player: Player): void {
  player.play().catch(() => undefined);
}

export interface BackgroundPlayback {
  readonly setOnScreen: (onScreen: boolean) => void;
  /** زر الزائر: يوقف ما يعمل أو يشغّل الموقوف، واختياره يبقى حتى يغيّره. */
  readonly toggle: () => void;
}

/** فيديو الخلفية يعمل وهو على الشاشة ولم يوقفه الزائر. */
export function backgroundPlayback(player: Player): BackgroundPlayback {
  let onScreen = false;
  let stoppedByVisitor = false;
  const sync = () => {
    const shouldPlay = onScreen && !stoppedByVisitor;
    if (shouldPlay && player.paused) {
      startPlayback(player);
    } else if (!shouldPlay && !player.paused) {
      player.pause();
    }
  };
  return {
    setOnScreen: (next) => {
      onScreen = next;
      sync();
    },
    toggle: () => {
      stoppedByVisitor = !player.paused;
      sync();
    },
  };
}
