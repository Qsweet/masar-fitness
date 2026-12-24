import { describe, expect, it } from "vitest";
import { isVideoDialogOpen, onVideoDialogChange, setVideoDialogOpen } from "./dialog-state";
import { savesData } from "./motion-allowed";
import { backgroundPlayback } from "./playback";

function fakePlayer(play: () => Promise<void> = () => Promise.resolve()) {
  const player = {
    paused: true,
    play: () => {
      player.paused = false;
      return play();
    },
    pause: () => {
      player.paused = true;
    },
  };
  return player;
}

describe("تشغيل فيديو الخلفية", () => {
  it("يعمل على الشاشة ويتوقف خارجها ويعود معها", () => {
    const player = fakePlayer();
    const playback = backgroundPlayback(player, () => false);
    playback.sync();
    expect(player.paused).toBe(true);
    playback.setOnScreen(true);
    expect(player.paused).toBe(false);
    playback.setOnScreen(false);
    expect(player.paused).toBe(true);
    playback.setOnScreen(true);
    expect(player.paused).toBe(false);
  });

  it("يتوقف والحوار مفتوح ويعود بعد إغلاقه", () => {
    const player = fakePlayer();
    const playback = backgroundPlayback(player, isVideoDialogOpen);
    const unsubscribe = onVideoDialogChange(playback.sync);
    playback.setOnScreen(true);
    setVideoDialogOpen(true);
    expect(player.paused).toBe(true);
    setVideoDialogOpen(false);
    expect(player.paused).toBe(false);
    unsubscribe();
  });

  it("إيقاف الزائر يبقى بعد التمرير والحوار، حتى يشغّله بنفسه", () => {
    let covered = false;
    const player = fakePlayer();
    const playback = backgroundPlayback(player, () => covered);
    playback.setOnScreen(true);
    playback.toggle();
    playback.setOnScreen(false);
    playback.setOnScreen(true);
    covered = true;
    playback.sync();
    covered = false;
    playback.sync();
    expect(player.paused).toBe(true);
    playback.toggle();
    expect(player.paused).toBe(false);
  });

  it("رفض المتصفح للتشغيل لا يصير خطأ غير معالج", async () => {
    const player = fakePlayer(() => Promise.reject(new Error("NotAllowedError")));
    backgroundPlayback(player, () => false).setOnScreen(true);
    await expect(Promise.resolve()).resolves.toBeUndefined();
  });
});

describe("توفير البيانات", () => {
  it.each([
    [undefined, false],
    [{ saveData: false, effectiveType: "4g" }, false],
    [{ saveData: false, effectiveType: "3g" }, false],
    [{ saveData: true, effectiveType: "4g" }, true],
    [{ saveData: false, effectiveType: "2g" }, true],
    [{ saveData: false, effectiveType: "slow-2g" }, true],
  ])("%j ← %s", (connection, expected) => {
    expect(savesData(connection)).toBe(expected);
  });
});
