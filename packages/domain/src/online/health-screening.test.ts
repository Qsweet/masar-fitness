import { describe, expect, it } from "vitest";
import {
  resolveHealthClearance,
  type HealthClearance,
  type HealthScreeningFacts,
} from "./health-screening";

const clearedMan: HealthScreeningFacts = {
  completed: true,
  sex: "male",
  safety: "clear",
  pregnancy: undefined,
  femaleStage: "standard",
};
const clearedWoman: HealthScreeningFacts = { ...clearedMan, sex: "female", pregnancy: "clear" };

type Row = readonly [string, HealthScreeningFacts, HealthClearance];

const rows: readonly Row[] = [
  ["رجل أجاب «لا»", clearedMan, "cleared"],
  ["امرأة أجابت «لا» في السؤالين", clearedWoman, "cleared"],
  ["بلا مرحلة محفوظة", { ...clearedWoman, femaleStage: undefined }, "cleared"],
  ["أجاب «نعم»", { ...clearedMan, safety: "risk" }, "review"],
  ["فضّل عدم الإجابة", { ...clearedMan, safety: "undisclosed" }, "review"],
  ["لم يُجب", { ...clearedMan, safety: undefined }, "incomplete"],
  ["لم يؤكد إجاباته", { ...clearedMan, completed: false }, "incomplete"],
  ["امرأة لم تُسأل عن الحمل", { ...clearedWoman, pregnancy: undefined }, "incomplete"],
  ["حامل أو بعد الولادة", { ...clearedWoman, pregnancy: "risk" }, "review"],
  ["فضّلت عدم الإجابة عن الحمل", { ...clearedWoman, pregnancy: "undisclosed" }, "review"],
  ["حامل في الحساب و«لا» في الفحص", { ...clearedWoman, femaleStage: "pregnant" }, "review"],
  ["بعد الولادة في الحساب", { ...clearedWoman, femaleStage: "postpartum_nursing" }, "review"],
  ["غيّرت إجابة الجنس بعد إجابة حمل", { ...clearedMan, pregnancy: "risk" }, "review"],
  ["لم يُسأل عن الجنس", { ...clearedMan, sex: undefined }, "incomplete"],
  ["رجل ومرحلته المحفوظة حمل", { ...clearedMan, femaleStage: "pregnant" }, "review"],
];

describe("بوابة السلامة البدنية (القرار 142)", () => {
  it.each(rows)("%s", (_name, facts, expected) => {
    expect(resolveHealthClearance(facts)).toBe(expected);
  });
});
