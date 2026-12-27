import { describe, expect, it } from "vitest";
import {
  canMoveComplaint,
  categoriesOf,
  COMPLAINT_CATEGORIES,
  COMPLAINT_DEPARTMENTS,
  COMPLAINT_STATUSES,
  DEPARTMENT_OF_CATEGORY,
  isComplaintOverdue,
  isComplaintUnanswered,
  type ComplaintStatus,
} from "./complaint";
import {
  COMPLAINT_REFERENCE_PATTERN,
  complaintReference,
  parseComplaintReference,
} from "./reference";

const NOW = new Date("2027-01-10T12:00:00Z");
const HOUR_MS = 3_600_000;
const hoursAgo = (hours: number) => new Date(NOW.getTime() - hours * HOUR_MS);

describe("توجيه الشكوى", () => {
  it("كل تصنيف في قسم واحد، والأقسام تغطي التصنيفات كلها", () => {
    expect(COMPLAINT_DEPARTMENTS.flatMap(categoriesOf).sort()).toEqual(
      [...COMPLAINT_CATEGORIES].sort(),
    );
  });

  it("الشكوى على الموظفين والمدربين إلى الإدارة", () => {
    expect(DEPARTMENT_OF_CATEGORY.staff).toBe("management");
    expect(DEPARTMENT_OF_CATEGORY.coaches).toBe("management");
  });
});

describe("انتقال الحالة", () => {
  const ALLOWED: Readonly<Record<ComplaintStatus, readonly ComplaintStatus[]>> = {
    new: ["in_review", "closed"],
    in_review: ["in_progress", "resolved", "closed"],
    in_progress: ["resolved", "closed"],
    resolved: ["in_progress", "closed"],
    closed: [],
  };

  it.each(COMPLAINT_STATUSES)("%s: المسموح وحده", (from) => {
    expect(COMPLAINT_STATUSES.filter((to) => canMoveComplaint(from, to))).toEqual(
      COMPLAINT_STATUSES.filter((to) => ALLOWED[from].includes(to)),
    );
  });
});

describe("تجاوز مدة الرد", () => {
  const open = { status: "new", createdAt: hoursAgo(25), firstRespondedAt: null } as const;

  it("بعد 24 ساعة بلا رد أول، لا عندها ولا قبلها", () => {
    expect(isComplaintOverdue(open, NOW)).toBe(true);
    expect(isComplaintOverdue({ ...open, createdAt: hoursAgo(24) }, NOW)).toBe(false);
    expect(isComplaintOverdue({ ...open, createdAt: hoursAgo(23) }, NOW)).toBe(false);
  });

  it("المراجعة وحدها ليست ردًا، والرد المسجَّل أو الإغلاق ينهي العلامة", () => {
    expect(isComplaintOverdue({ ...open, status: "in_review" }, NOW)).toBe(true);
    expect(isComplaintOverdue({ ...open, firstRespondedAt: hoursAgo(1) }, NOW)).toBe(false);
    expect(isComplaintOverdue({ ...open, status: "resolved" }, NOW)).toBe(false);
    expect(isComplaintOverdue({ ...open, status: "closed" }, NOW)).toBe(false);
  });
});

describe("انتهت بلا رد", () => {
  it("تم الحل أو الإغلاق بلا رد مسجَّل وحدهما", () => {
    const unanswered = COMPLAINT_STATUSES.filter((status) =>
      isComplaintUnanswered({ status, firstRespondedAt: null }),
    );
    expect(unanswered).toEqual(["resolved", "closed"]);
    expect(isComplaintUnanswered({ status: "closed", firstRespondedAt: NOW })).toBe(false);
  });
});

describe("الرقم المرجعي", () => {
  it("شكله ثابت، وكل بايت محرف من الأبجدية", () => {
    expect(complaintReference(new Uint8Array(12))).toBe("CMP-0000-0000-0000");
    for (let start = 0; start < 256; start += 12) {
      const bytes = Uint8Array.from({ length: 12 }, (_, index) => (start + index) % 256);
      expect(complaintReference(bytes)).toMatch(COMPLAINT_REFERENCE_PATTERN);
    }
    expect(() => complaintReference(new Uint8Array(4))).toThrow();
  });

  it("يُقرأ كما يكتبه الناس", () => {
    const stored = "CMP-01AB-CDEF-9XYZ";
    for (const typed of [
      stored,
      " cmp-01ab-cdef-9xyz ",
      "01ABCDEF9XYZ",
      "CMP 01AB CDEF 9XYZ",
      "CMP-٠١AB-CDEF-٩XYZ",
      "CMP-OIAB-CDEF-9XYZ",
      "CMP-OLAB-CDEF-9XYZ",
    ]) {
      expect(parseComplaintReference(typed), typed).toBe(stored);
    }
  });

  it("رمز يبدأ بحروف البادئة نفسها لا يُقص منه شيء", () => {
    expect(parseComplaintReference("CMP0-1111-2222")).toBe("CMP-CMP0-1111-2222");
  });

  it.each(["", "CMP-", "CMP-01AB-CDEF", "CMP-01AB-CDEF-9XYU", "CMP-01AB-CDEF-9XYZ-1", "شكوى"])(
    "مرفوض: «%s»",
    (typed) => {
      expect(parseComplaintReference(typed)).toBeNull();
    },
  );
});
