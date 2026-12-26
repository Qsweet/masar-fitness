import type { SettingValues } from "@masar/domain";
import type { YallaPublicText } from "@/config/routes";
import { formatDate } from "@/i18n/dates";
import { contractAr } from "@/i18n/dictionaries/contract-ar";
import { onlineLegal as t } from "@/i18n/dictionaries/online-legal-ar";
import { fill } from "@/i18n/fill";
import { Card } from "./frame";

/** كل سطر فقرة. المفاتيح بالموضع: النص حر وقد يتكرر سطر. */
function Paragraphs({ text }: { readonly text: string }) {
  return text
    .split("\n")
    .filter((line) => line !== "")
    .map((line, index) => <p key={index}>{line}</p>);
}

/** صفحة قانونية ليلا ستارت من إعدادها في اللوحة: أقسام بعنوان وفقرات نصًّا عاديًّا، بلا HTML. */
export function LegalDocument({
  page,
  setting,
}: {
  readonly page: YallaPublicText;
  readonly setting: SettingValues["legal.yallaTerms"];
}) {
  return (
    <article className="mo-legal" data-testid="yalla-legal">
      <header className="mo-heading">
        <h1>{page === "contract" ? contractAr.titles.yalla : t[page].title}</h1>
        <p>{fill(t.updated, { date: formatDate(setting.updatedOn, "ar") })}</p>
      </header>
      {setting.intro.ar === "" ? null : <Paragraphs text={setting.intro.ar} />}
      {setting.sections.map((section, index) => (
        <Card key={index} title={section.heading.ar}>
          <Paragraphs text={section.body.ar} />
        </Card>
      ))}
    </article>
  );
}
