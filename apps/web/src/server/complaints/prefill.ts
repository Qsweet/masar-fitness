import "server-only";
import { displaySaudiPhone } from "@masar/domain";
import { readAuthenticatedCustomer } from "../account/session";
import { EMPTY_COMPLAINT_VALUES, type ComplaintValues } from "./form-state";

/**
 * جوال صاحب الجلسة وحده (القرار 185): هو ما أثبته بالرمز. الاسم والبريد في الطلبات كتبهما من أنشأ الطلب،
 * وقد يكون غريبًا كتب جوال غيره ولم يدفع، فلا يُعرضان هنا.
 */
export async function complaintPrefill(): Promise<ComplaintValues> {
  const customer = await readAuthenticatedCustomer();
  return customer === null
    ? EMPTY_COMPLAINT_VALUES
    : { ...EMPTY_COMPLAINT_VALUES, mobile: displaySaudiPhone(customer.phoneE164) };
}
