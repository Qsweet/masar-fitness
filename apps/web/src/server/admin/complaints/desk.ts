import "server-only";
import {
  countComplaints,
  listComplaints,
  openComplaint,
  staffActor,
  type ComplaintCount,
  type ComplaintDetail,
  type ComplaintReader,
  type ComplaintRow,
} from "@masar/db";
import {
  complaintPeriodStart,
  DomainError,
  hasPermission,
  type ComplaintPeriod,
} from "@masar/domain";
import { COMPLAINTS_PAGE_SIZE } from "@/config/admin-complaints";
import { getDb } from "../../db";
import type { StaffContext } from "../session";
import type { ComplaintsFilter } from "./query";

/**
 * قراءة الشكاوى للوحة (القرار 185). الصلاحية تُفحص هنا أيضًا لا في الصفحة وحدها، والنادي من جلسة الموظف،
 * وسطر التدقيق يُكتب قبل أن يرجع أي صف.
 */
type Reader = Pick<StaffContext, "staff">;

export function complaintReader({ staff }: Reader, now: Date): ComplaintReader {
  if (!hasPermission(staff.role, "complaints.manage")) {
    throw new DomainError("invariant", "complaints.read_forbidden");
  }
  return { clubId: staff.clubId, actor: staffActor(staff.id), now };
}

export async function listComplaintsForStaff(
  context: Reader,
  filter: ComplaintsFilter,
  now: Date,
): Promise<{ readonly rows: readonly ComplaintRow[]; readonly total: number }> {
  const reader = complaintReader(context, now);
  if (filter.typed !== "" && filter.reference === undefined) {
    return { rows: [], total: 0 };
  }
  const { status, category, department, priority, overdue, reference } = filter;
  return listComplaints(getDb(), reader, {
    status,
    category,
    department,
    priority,
    overdue,
    reference,
    limit: COMPLAINTS_PAGE_SIZE,
    offset: (filter.page - 1) * COMPLAINTS_PAGE_SIZE,
  });
}

export function openComplaintForStaff(
  context: Reader,
  id: string,
  now: Date,
): Promise<ComplaintDetail | null> {
  return openComplaint(getDb(), complaintReader(context, now), id);
}

export function complaintCountsForStaff(
  context: Reader,
  period: ComplaintPeriod,
  now: Date,
): Promise<ComplaintCount[]> {
  const { clubId } = complaintReader(context, now);
  return countComplaints(getDb(), clubId, complaintPeriodStart(period, now), now);
}
