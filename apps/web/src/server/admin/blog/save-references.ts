import "server-only";
import { saveBlogVersion } from "@masar/db";
import { err, ok } from "@masar/domain";
import { getDb } from "../../db";
import { failureOf, type FormValues } from "../field-form";
import type { StaffContext } from "../session";
import { parseReferences } from "./references-form";
import { editableArticle, versionContent, type SaveOutcome } from "./save-article";

/** حفظ مراجع النسخة (القرار 121): نسخة جديدة بالنص نفسه والمراجع الجديدة، والمقال مسودة. */
export async function saveReferences(
  context: StaffContext,
  values: FormValues,
  now: Date,
): Promise<SaveOutcome> {
  const { clubId, id: staffId } = context.staff;
  const editable = await editableArticle(clubId, values);
  if (!editable.ok) {
    return editable;
  }
  const { article, doc: current } = editable.value;
  const id = article.record.id;
  const parsed = parseReferences(values);
  if (!parsed.ok) {
    return err(failureOf(parsed.issues));
  }
  const saved = await saveBlogVersion(getDb(), {
    clubId,
    staffId,
    articleId: id,
    lockToken: values.lockToken ?? "",
    topic: article.record.topic,
    authorId: article.record.authorId,
    content: versionContent(current, parsed.references),
    now,
  });
  return saved.ok ? ok({ id }) : err(failureOf(saved.error));
}
