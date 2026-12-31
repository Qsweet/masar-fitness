import type { SettingValues } from "@masar/domain";
import { section } from "./legal";

/**
 * شروط التقسيط المباشر (القرار 220): نصها العربي اعتمده المالك في 2026-12-31. **مسودة غير منشورة**: ينشرها
 * من اللوحة بعد رأي المحامي المكتوب (docs/INSTALLMENTS.md). المهل فيها هي قيم المالك: من غيّرها في اللوحة
 * يعدّل النص معها. الإنجليزي ترجمة، ولم يراجعه المالك.
 */
export const INSTALLMENTS_DEFAULT: SettingValues["legal.installments"] = {
  published: false,
  reviewed: false,
  updatedOn: "",
  intro: { ar: "", en: "" },
  sections: [
    section(
      ["ما يشمله", "What it covers"],
      [
        "التقسيط من نادي مسار الأبطال الرياضي (مركز مسار الأبطال الرياضي) مباشرة، لاشتراك 6 أشهر أو 12 شهرًا فقط.\nلا يُجمع مع كوبون أو خدمة إضافية أو طريقة تقسيط أخرى.\nخطة تقسيط واحدة قائمة لكل مشترك.",
        "Instalments are provided directly by Masar Al-Abtal Sports Club (Masar Al-Abtal Sports Center), for 6-month and 12-month memberships only.\nThey cannot be combined with a coupon, an add-on service or another instalment method.\nEach member may have one open instalment plan.",
      ],
    ),
    section(
      ["السعر", "Price"],
      [
        "مجموع الدفعات يساوي سعر الاشتراك المعروض شاملًا ضريبة القيمة المضافة، بلا فوائد ولا رسوم تقسيط ولا غرامة تأخير.\nمبلغ كل دفعة وموعدها ثابتان من يوم الموافقة، ولا يتغير الموعد إلا بتأجيل من النادي.",
        "The payments add up to the displayed membership price including VAT, with no interest, no instalment fee and no late penalty.\nThe amount and date of each payment are fixed on the day you agree. A date changes only if the club postpones it.",
      ],
    ),
    section(
      ["الدفعة الأولى وبدء الاشتراك", "First payment and start"],
      [
        "يبدأ الاشتراك عند تأكيد سداد الدفعة الأولى.\nيختار المشترك سداد الباقي أسبوعيًا أو شهريًا قبل الدفع، وتظهر له المواعيد كاملة.",
        "The membership starts when the first payment is confirmed.\nBefore paying, the member chooses to pay the rest weekly or monthly and sees every date.",
      ],
    ),
    section(
      ["الدفعات التالية", "Later payments"],
      [
        "يصل رابط كل دفعة إلى جوال المشترك المسجّل في موعدها. لا يُخصم مبلغ من بطاقته تلقائيًا.\nله أن يسدد الدفعة القادمة قبل موعدها من صفحة طلبه.\nعلى المشترك إبلاغ النادي إن تغيّر رقم جواله.",
        "A link for each payment is sent to the member's registered mobile on its date. Nothing is taken from the member's card automatically.\nThe member may pay the next payment early from the order page.\nThe member must tell the club if their mobile number changes.",
      ],
    ),
    section(
      ["التأخر عن السداد", "Late payment"],
      [
        "للمشترك 3 أيام بعد إرسال رابط الدفعة.\nبعدها يُجمَّد الاشتراك ويتوقف الدخول حتى يسدد ما تأخر. مدة هذا التجميد لا تُضاف إلى نهاية الاشتراك.\nإن مضى 14 يومًا على التجميد بلا سداد ينتهي الاشتراك.",
        "The member has 3 days after the payment link is sent.\nThe membership is then frozen and entry stops until the overdue amount is paid. This freeze is not added to the end of the membership.\nIf 14 days of freeze pass without payment, the membership ends.",
      ],
    ),
    section(
      ["انتهاء الاشتراك بسبب عدم السداد", "Membership ended for non-payment"],
      [
        "لا يُسترد ما سُدد، إلا ما يوجبه النظام.\nلا يُطالَب المشترك بالدفعات الباقية بعد انتهاء الاشتراك.",
        "Amounts already paid are not refunded, except where the law requires it.\nThe member is not asked for the remaining payments after the membership ends.",
      ],
    ),
    section(
      ["الإلغاء والاسترداد", "Cancellation and refunds"],
      [
        "تُطبَّق سياسة الاسترجاع المنشورة في الموقع. وسقف أي استرداد ما سدده المشترك فعلًا.\nإن تعذّر على النادي تقديم الخدمة فللمشترك حقوقه النظامية كاملة.",
        "The returns policy published on the website applies. Any refund is limited to what the member has actually paid.\nIf the club cannot provide the service, the member keeps all legal rights.",
      ],
    ),
    section(
      ["الموافقة", "Agreement"],
      [
        "كتابة الاسم ووضع علامة الموافقة توقيع إلكتروني على هذه الشروط وجدول الدفعات. تُحفظ نسخة منهما مع الطلب.",
        "Typing your name and ticking the agreement box is an electronic signature of these terms and the payment schedule. A copy of both is kept with the order.",
      ],
    ),
    section(
      ["التواصل", "Contact"],
      [
        "واتساب النادي: الرد على الشكاوى خلال 24 ساعة.",
        "Club WhatsApp: complaints are answered within 24 hours.",
      ],
    ),
  ],
};
