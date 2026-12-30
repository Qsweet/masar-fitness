import { describe, expect, it } from "vitest";
import { clubLinks } from "./club-links";

describe("clubLinks", () => {
  it("مقال الجاكوزي يقود إلى مرافق الاستشفاء لا إلى الأسعار وحدها", () => {
    expect(clubLinks("recovery", { kind: "memberships" })[0]).toEqual({
      id: "recovery",
      path: "/facilities#recovery",
    });
  });

  it("لا يتكرر البرنامج الذي في بطاقة المقال", () => {
    const ids = clubLinks("nutrition", { kind: "personalTraining" }).map(({ id }) => id);
    expect(ids).toEqual(["weights", "trial"]);
  });

  it("مقالات البيت للرجال والنساء بلا روابط إلى نادي الرجال", () => {
    expect(clubLinks("online", { kind: "online" })).toEqual([]);
  });
});
