type Player = Pick<HTMLVideoElement, "paused" | "play" | "pause">;

/** يبدأ التشغيل. الرفض متوقع وليس خطأ: المتصفح يمنعه (توفير الطاقة) أو أوقفه إيقاف لاحق، فيبقى زر التشغيل. */
export function startPlayback(player: Player): void {
  player.play().catch(() => undefined);
}

export interface BackgroundPlayback {
  readonly setOnScreen: (onScreen: boolean) => void;
  /** زر الزائر: يوقف ما يعمل أو يشغّل الموقوف، واختياره يبقى حتى يغيّره. */
  readonly toggle: () => void;
  /** يعيد حساب التشغيل بعد فتح الحوار أو إغلاقه. */
  readonly sync: () => void;
}

/** فيديو الخلفية يعمل وهو على الشاشة، ولا حوار فوقه، ولم يوقفه الزائر. */
export function backgroundPlayback(player: Player, isCovered: () => boolean): BackgroundPlayback {
  let onScreen = false;
  let stoppedByVisitor = false;
  const sync = () => {
    const shouldPlay = onScreen && !stoppedByVisitor && !isCovered();
    if (shouldPlay && player.paused) {
      startPlayback(player);
    } else if (!shouldPlay && !player.paused) {
      player.pause();
    }
  };
  return {
    sync,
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
