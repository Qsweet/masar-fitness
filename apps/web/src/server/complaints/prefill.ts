import "server-only";
import { readBuyerContact } from "@masar/db";
import { displaySaudiPhone } from "@masar/domain";
import { readAuthenticatedCustomer } from "../account/session";
import { getDb } from "../db";
import { EMPTY_COMPLAINT_VALUES, type ComplaintValues } from "./form-state";

/** ما يحفظه حساب صاحب الجلسة: جواله، واسم آخر طلب له وبريده. زائر بلا جلسة: حقول فارغة. */
export async function complaintPrefill(): Promise<ComplaintValues> {
  const customer = await readAuthenticatedCustomer();
  if (customer === null) {
    return EMPTY_COMPLAINT_VALUES;
  }
  const contact = await readBuyerContact(getDb(), customer);
  return {
    ...EMPTY_COMPLAINT_VALUES,
    mobile: displaySaudiPhone(customer.phoneE164),
    name: contact?.name ?? "",
    email: contact?.email ?? "",
  };
}
