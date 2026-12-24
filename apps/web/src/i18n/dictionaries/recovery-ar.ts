/**
 * نص تذكير الطلب غير المكتمل المرسل للعميل. {name} الاسم، {reference} رقم الطلب، {total} الإجمالي،
 * {link} رابط إتمام الطلب.
 */
export const recoveryAr = {
  message:
    "أهلًا {name}، لاحظنا أن طلبك في مسار الأبطال ({reference}) بقيمة {total} لم يكتمل بعد.\nيمكنك إتمام الاشتراك مباشرة من هنا قبل انتهاء المهلة:\n{link}",
  total: "{amount} ر.س",
} as const;
