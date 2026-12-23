import { describe, expect, it } from "vitest";
import { addressSubject, clientIp, UNKNOWN_CLIENT_IP } from "./client-ip";

describe("عنوان العميل لمفتاح الحد", () => {
  it("يأخذ القيمة الأخيرة (ما كتبه الوسيط) لا الأولى التي يختارها العميل", () => {
    expect(clientIp("1.1.1.1, 203.0.113.7")).toBe("203.0.113.7");
    expect(clientIp(" 203.0.113.7 ")).toBe("203.0.113.7");
  });

  it("IPv6 بحروف موحّدة", () => {
    expect(clientIp("2001:DB8::1")).toBe("2001:db8::1");
  });

  it("الغائب أو الفارغ أو غير العنوان يصبح مفتاحًا مشتركًا واحدًا", () => {
    for (const value of [null, "", " , ", "evil<script>", "9".repeat(46)]) {
      expect(clientIp(value)).toBe(UNKNOWN_CLIENT_IP);
    }
  });
});

describe("addressSubject", () => {
  it.each([
    ["203.0.113.7", "203.0.113.7"],
    ["::ffff:203.0.113.7", "203.0.113.7"],
    ["2001:db8:1:2:aaaa::1", "2001:db8:1:2::/64"],
    ["2001:0db8:0001:0002:ffff:ffff:ffff:ffff", "2001:db8:1:2::/64"],
    ["2001:db8::9", "2001:db8:0:0::/64"],
    ["::1", "::1"],
    ["::ffff:cb00:7107", "::ffff:cb00:7107"],
    ["1::2::3", "1::2::3"],
    [UNKNOWN_CLIENT_IP, UNKNOWN_CLIENT_IP],
  ])("%s ← %s", (ip, subject) => {
    expect(addressSubject(ip)).toBe(subject);
  });
});
