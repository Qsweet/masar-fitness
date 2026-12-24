import { describe, expect, it } from "vitest";
import { brandHosts, hostnameOf, parseDomain, requestBrand } from "./brand-hosts";

const CLUB = "https://club.example";
const YALLA = "yalla.example";

describe("parseDomain", () => {
  it.each([
    ["start.mastersway.co", "start.mastersway.co"],
    ["  Start.MastersWay.co ", "start.mastersway.co"],
    ["https://start.mastersway.co", null],
    ["start.mastersway.co:443", null],
    ["start.mastersway.co/online", null],
    ["user@start.mastersway.co", null],
    ["localhost", null],
    ["10.0.0.1", null],
    ["-bad.example", null],
    ["a..example", null],
    ["", null],
    [undefined, null],
  ])("%s ← %s", (raw, expected) => {
    expect(parseDomain(raw)).toBe(expected);
  });
});

describe("hostnameOf", () => {
  it.each([
    ["Yalla.Example:3100", "yalla.example"],
    ["yalla.example.", "yalla.example"],
    ["yalla.example, evil.test", ""],
    ["yalla.example@evil.test", ""],
    ["yalla.example/evil", ""],
    ["yalla.example:80:80", ""],
    ["[::1]:3000", ""],
    [null, ""],
  ])("%s", (header, expected) => {
    expect(hostnameOf(header)).toBe(expected);
  });
});

describe("brandHosts", () => {
  it("مضيفان: البروتوكول والمنفذ من SITE_URL", () => {
    expect(brandHosts(`${CLUB}/`, YALLA)).toEqual({
      clubOrigin: CLUB,
      clubHost: "club.example",
      yallaOrigin: "https://yalla.example",
      yallaHost: YALLA,
    });
    expect(brandHosts("http://127.0.0.1:3100", "yalla.localhost").yallaOrigin).toBe(
      "http://yalla.localhost:3100",
    );
  });

  it.each([null, undefined, "", "https://yalla.example", "club.example"])(
    "بلا مضيف مستقل صالح (%s): يلا ستارت على أصل النادي",
    (domain) => {
      const hosts = brandHosts(CLUB, domain);
      expect(hosts.yallaHost).toBeNull();
      expect(hosts.yallaOrigin).toBe(CLUB);
    },
  );
});

describe("requestBrand", () => {
  const hosts = brandHosts(CLUB, YALLA);

  it.each([
    ["yalla.example", "yalla"],
    ["YALLA.example:443", "yalla"],
    ["club.example", "club"],
    ["www.yalla.example", "yalla-alias"],
    ["start.mastersway.co", "yalla-alias"],
    ["www.yallastart.co", "yalla-alias"],
    ["yalla.example.evil.test", "other"],
    ["evil-yalla.example", "other"],
    ["127.0.0.1:3000", "loopback"],
    ["localhost", "loopback"],
    ["localhost.evil.test", "other"],
    ["127.0.0.1.evil.test", "other"],
    ["10.0.0.5", "other"],
    ["www.club.example", "club-alias"],
    ["WWW.club.example.:443", "club-alias"],
    ["www.www.club.example", "other"],
    ["yalla.example, club.example", "other"],
    [null, "other"],
  ] as const)("%s ⇒ %s", (header, brand) => {
    expect(requestBrand(hosts, header)).toBe(brand);
  });

  it("الاسم المعروف حين يُضبط مضيفًا معتمدًا ليس اسمًا بديلًا", () => {
    const live = brandHosts("https://mastersway.co", "start.mastersway.co");
    expect(requestBrand(live, "start.mastersway.co")).toBe("yalla");
    expect(requestBrand(live, "mastersway.co")).toBe("club");
  });
});
