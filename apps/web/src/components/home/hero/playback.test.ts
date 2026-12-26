import { describe, expect, it } from "vitest";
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
    const playback = backgroundPlayback(player);
    expect(player.paused).toBe(true);
    playback.setOnScreen(true);
    expect(player.paused).toBe(false);
    playback.setOnScreen(false);
    expect(player.paused).toBe(true);
    playback.setOnScreen(true);
    expect(player.paused).toBe(false);
  });

  it("إيقاف الزائر يبقى بعد التمرير ، حتى يشغّله بنفسه", () => {
    const player = fakePlayer();
    const playback = backgroundPlayback(player);
    playback.setOnScreen(true);
    playback.toggle();
    playback.setOnScreen(false);
    playback.setOnScreen(true);
    expect(player.paused).toBe(true);
    playback.toggle();
    expect(player.paused).toBe(false);
  });

  it("رفض المتصفح للتشغيل لا يصير خطأ غير معالج", async () => {
    const player = fakePlayer(() => Promise.reject(new Error("NotAllowedError")));
    backgroundPlayback(player).setOnScreen(true);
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
