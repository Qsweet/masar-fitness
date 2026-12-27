"use server";

import {
  addComplaintNote,
  assignComplaint,
  moveComplaint,
  prioritizeComplaint,
  recordComplaintResponse,
} from "@masar/db";
import { COMPLAINT_PRIORITIES, COMPLAINT_STATUSES, sanitizeFreeText } from "@masar/domain";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { ADMIN_PATH } from "@/config/admin";
import { complaintAdminPath, COMPLAINT_NOTE_MAX } from "@/config/admin-complaints";
import { requireComplaints } from "../../complaints/flag";
import { getDb } from "../../db";
import { withNotice } from "../blog/notice-path";
import { complaintReader } from "../complaints/desk";
import { failed, idField, textField, type AdminFormState } from "../form";
import { requireStaff } from "../guard";

/**
 * أفعال الشكوى (القرار 185): كلها بـ`complaints.manage`، والنسخة المرسومة تُرسل مع كل فعل فلا يطمس موظف
 * تعديل زميله. القاعدة تفرض الانتقال وتكتب سطر التدقيق في المعاملة نفسها، وسببها نصه في قاموس اللوحة.
 */
const INVALID = "complaint.invalid_request";
const CODE_LENGTH = 20;
const REVISION_SHAPE = /^[0-9]{1,9}$/;
/** المتصفح يرسل نهاية السطر محرفين. */
const NOTE_INPUT_MAX = COMPLAINT_NOTE_MAX * 2;

function readTarget(formData: FormData) {
  const id = idField(formData, "complaintId");
  const revision = textField(formData, "revision", CODE_LENGTH);
  return id === null || !REVISION_SHAPE.test(revision) ? null : { id, revision: Number(revision) };
}

function code<T extends string>(formData: FormData, name: string, codes: readonly T[]) {
  const value = textField(formData, name, CODE_LENGTH);
  return codes.find((candidate) => candidate === value);
}

/** ملاحظة أو سبب بعد التنظيف: فارغ إن لم يُكتب شيء، وnull إن طال. */
function readNote(formData: FormData, name: string): string | null {
  const typed = textField(formData, name, NOTE_INPUT_MAX);
  const body = sanitizeFreeText(typed.replace(/\r\n?/g, "\n"));
  return body.length > COMPLAINT_NOTE_MAX ? null : body;
}

/** الهيكل يُعاد رسمه مع الصفحة: بدونه يبقى عدّاد القائمة على رقمه قبل الفعل. */
function finish(id: string, notice: string): never {
  revalidatePath(ADMIN_PATH, "layout");
  redirect(withNotice(complaintAdminPath(id), notice));
}

export async function moveComplaintAction(
  _previous: AdminFormState,
  formData: FormData,
): Promise<AdminFormState> {
  const context = await requireStaff("complaints.manage");
  requireComplaints();
  const target = readTarget(formData);
  const status = code(formData, "status", COMPLAINT_STATUSES);
  if (target === null || status === undefined) {
    return failed(INVALID);
  }
  const reason = readNote(formData, "reason");
  if (reason === null) {
    return failed("complaint.note_invalid");
  }
  const move = { to: status, authorId: context.staff.id, reason: reason === "" ? null : reason };
  const moved = await moveComplaint(getDb(), complaintReader(context, new Date()), target, move);
  if (!moved.ok) {
    return failed(moved.error.reason);
  }
  finish(target.id, "complaint_moved");
}

export async function prioritizeComplaintAction(
  _previous: AdminFormState,
  formData: FormData,
): Promise<AdminFormState> {
  const context = await requireStaff("complaints.manage");
  requireComplaints();
  const target = readTarget(formData);
  const priority = code(formData, "priority", COMPLAINT_PRIORITIES);
  if (target === null || priority === undefined) {
    return failed(INVALID);
  }
  const reader = complaintReader(context, new Date());
  const saved = await prioritizeComplaint(getDb(), reader, target, priority);
  if (!saved.ok) {
    return failed(saved.error.reason);
  }
  finish(target.id, "complaint_prioritized");
}

export async function assignComplaintAction(
  _previous: AdminFormState,
  formData: FormData,
): Promise<AdminFormState> {
  const context = await requireStaff("complaints.manage");
  requireComplaints();
  const target = readTarget(formData);
  const assigneeId = formData.get("assigneeId") === "" ? null : idField(formData, "assigneeId");
  if (target === null || (assigneeId === null && formData.get("assigneeId") !== "")) {
    return failed(INVALID);
  }
  const reader = complaintReader(context, new Date());
  const saved = await assignComplaint(getDb(), reader, target, assigneeId);
  if (!saved.ok) {
    return failed(saved.error.reason);
  }
  finish(target.id, "complaint_assigned");
}

export async function respondComplaintAction(
  _previous: AdminFormState,
  formData: FormData,
): Promise<AdminFormState> {
  const context = await requireStaff("complaints.manage");
  requireComplaints();
  const target = readTarget(formData);
  if (target === null) {
    return failed(INVALID);
  }
  const reader = complaintReader(context, new Date());
  const saved = await recordComplaintResponse(getDb(), reader, target);
  if (!saved.ok) {
    return failed(saved.error.reason);
  }
  finish(target.id, "complaint_responded");
}

export async function addComplaintNoteAction(
  _previous: AdminFormState,
  formData: FormData,
): Promise<AdminFormState> {
  const context = await requireStaff("complaints.manage");
  requireComplaints();
  const complaintId = idField(formData, "complaintId");
  if (complaintId === null) {
    return failed(INVALID);
  }
  const body = readNote(formData, "note");
  if (body === null || body === "") {
    return failed("complaint.note_invalid");
  }
  const reader = complaintReader(context, new Date());
  const note = { complaintId, authorId: context.staff.id, body };
  const saved = await addComplaintNote(getDb(), reader, note);
  if (!saved.ok) {
    return failed(saved.error.reason);
  }
  finish(complaintId, "complaint_noted");
}
