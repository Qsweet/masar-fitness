/**
 * رموز مسار الكتالوج والعروض وإعدادات البيع بنصوصها: أسباب الأخطاء (`DomainError.reason` وأخطاء
 * الحقول)، وتنبيهات النجاح، وأحداث التدقيق وتسميات بياناتها. تُدمج في خرائط `sales-ar.ts`.
 */
export const catalogErrorsAr = {
  "form.fix_fields": "في النموذج حقول تحتاج تصحيحًا. راجع الرسالة تحت كل حقل.",
  "catalog.product_not_found": "المنتج غير موجود.",
  "catalog.kind_invalid": "نوع المنتج غير صالح.",
  "catalog.kind_read_only": "هذا النوع من المنتجات يُعرض للقراءة فقط.",
  "catalog.stale_edit": "عدّل موظف آخر هذا المنتج بعد أن فتحت الصفحة. أعد تحميلها ثم أعد تعديلك.",
  "catalog.slug_invalid": "حروف لاتينية صغيرة وأرقام وشرطات مفردة فقط، حتى 80 حرفًا.",
  "catalog.slug_taken": "هذا المعرّف مستعمل لمنتج آخر. اختر غيره.",
  "catalog.name_length": "من حرفين إلى 80 حرفًا.",
  "catalog.summary_too_long": "الوصف أطول من 200 حرف.",
  "catalog.texts_required_published":
    "المنتج منشور، فلا يُفرَّغ اسمه ولا وصفه بأي لغة. اكتبه، أو أخفِ المنتج أولًا.",
  "catalog.tier_both_languages": "اكتب اسم الفئة باللغتين، أو اتركه فارغًا فيهما.",
  "catalog.tier_too_long": "اسم الفئة أطول من 60 حرفًا.",
  "catalog.sort_order_invalid": "رقم صحيح من 0 إلى 9999.",
  "catalog.price_not_positive": "السعر يجب أن يكون أكبر من صفر.",
  "catalog.duration_out_of_range": "المدة عدد صحيح من 1 إلى 36 شهرًا.",
  "catalog.duration_days_out_of_range":
    "مدة التذكرة عدد صحيح: من يوم إلى 90 يومًا، أو من أسبوع إلى 12 أسبوعًا.",
  "catalog.duration_unit_invalid": "اختر وحدة المدة: أشهر أو أسابيع أو أيام.",
  "catalog.bonus_not_for_pass": "لا أشهر مجانية مع تذكرة اليوم أو الأسبوع. اترك الحقل فارغًا.",
  "catalog.bonus_out_of_range": "الأشهر المجانية عدد صحيح من 0 إلى 12.",
  "catalog.benefit_both_languages": "اكتب الميزة باللغتين، أو أفرغ الصف.",
  "catalog.benefit_too_long": "الميزة أطول من 120 حرفًا.",
  "catalog.too_many_benefits": "12 ميزة على الأكثر.",
  "catalog.version_overlap": "للمنتج نسخة سعرية مجدولة تتداخل مع هذا التغيير. لم يُحفظ شيء.",
  "catalog.publish_required": "المنتج منشور، وتغيير سعره أو مزاياه يحتاج صلاحية النشر.",
  "catalog.status_not_allowed": "هذا الإجراء لا يصح للمنتج في حالته الحالية.",
  "catalog.last_sellable_membership":
    "هذه آخر باقة تُباع الآن. حدّث الصفحة وأكّد أنك تفهم أن الموقع سيبقى بلا اشتراك يُباع.",
  "catalog.publish_blocked.no_current_version": "لا يُنشر: لا سعر سارٍ للمنتج الآن.",
  "catalog.publish_blocked.membership_without_duration": "لا يُنشر: الاشتراك بلا مدة.",
  "catalog.publish_blocked.texts_incomplete": "لا يُنشر: الاسم أو الوصف ناقص بإحدى اللغتين.",
  "catalog.addon_links_invalid": "روابط غير صالحة. حدّث الصفحة وحاول من جديد.",
  "catalog.no_changes": "لا تغيير في السعر ولا المدة ولا المزايا. لم يُحفظ شيء.",
  "promotion.not_found": "العرض غير موجود.",
  "promotion.stale_edit": "عدّل موظف آخر هذا العرض بعد أن فتحت الصفحة. أعد تحميلها ثم أعد تعديلك.",
  "promotion.type_invalid": "اختر نوع العرض من القائمة.",
  "promotion.code_invalid": "من 3 إلى 32 حرفًا لاتينيًا ورقمًا، بلا مسافات ولا رموز.",
  "promotion.code_taken":
    "هذا الرمز مستعمل لعرض آخر في النادي، ولو كان منتهيًا. الرمز لا يُعاد استعماله: اختر غيره.",
  "promotion.code_immutable": "رمز العرض لا يتغير بعد إنشائه.",
  "promotion.name_length": "من حرفين إلى 80 حرفًا.",
  "promotion.discount_kind_invalid": "اختر شكل الخصم من القائمة.",
  "promotion.percent_invalid": "نسبة من 0.01 إلى 100، بخانتين عشريتين على الأكثر.",
  "promotion.amount_not_positive": "المبلغ يجب أن يكون أكبر من صفر.",
  "promotion.scope_invalid": "اختر النطاق من القائمة.",
  "promotion.products_required": "اختر منتجًا واحدًا على الأقل.",
  "promotion.final_price_one_product":
    "عرض السعر النهائي لمنتج واحد: اختر «منتجات محدَّدة» وحدِّد منتجًا واحدًا فقط.",
  "promotion.final_price_not_below_base":
    "سعر العرض يجب أن يكون أقل من سعر المنتج في الكتالوج. راجع السعر الأساسي أولًا.",
  "promotion.final_price_no_base": "لا سعر سارٍ لهذا المنتج في الكتالوج الآن، فلا يُحسب منه عرض.",
  "promotion.products_invalid": "أحد المنتجات المختارة لم يعد متاحًا. حدّث الصفحة واختر من جديد.",
  "promotion.starts_at_invalid": "اكتب تاريخ البداية ووقتها.",
  "promotion.ends_at_invalid": "تاريخ النهاية ووقتها غير صحيحين.",
  "promotion.window_not_ordered": "النهاية يجب أن تكون بعد البداية.",
  "promotion.limit_invalid": "عدد صحيح من 1 إلى 1,000,000، أو اتركه فارغًا.",
  "promotion.members_scope": "سعر الأعضاء عرض تلقائي على منتجات محدَّدة من الخدمات، بلا رمز.",
  "promotion.audience_restricted": "العروض بجمهور مقيَّد غير متاحة من اللوحة.",
  "promotion.automatic_zeroes_sale":
    "هذا الخصم التلقائي يجعل «{name}» مجانيًا، فلا يُباع شيء في نطاقه. اخفض الخصم أو ضيّق النطاق.",
  "promotion.automatic_zeroes_sale_now":
    "صار خصم هذا العرض التلقائي يبلغ سعر منتج يُباع الآن، فلم يُفعَّل. حدّث الصفحة لترى المنتج.",
  "promotion.terms_frozen":
    "استُعمل هذا العرض، فشكل الخصم وقيمته ونطاقه وبدايته لا تتغير. أنهِه وأنشئ نسخة منه.",
  "promotion.archived_final": "العرض منتهٍ نهائيًا: لا يُعدَّل ولا يُفعَّل.",
  "promotion.status_not_allowed": "هذا الإجراء لا يصح للعرض في حالته الحالية.",
  "sales_settings.stale_edit": "تغيّرت الإعدادات بعد أن فتحت الصفحة. أعد تحميلها ثم أعد تعديلك.",
  "sales_settings.cannot_unset": "هذه القيمة محسومة ولا تعود فارغة من هنا. اكتب قيمة.",
  "sales_settings.window_invalid": "عدد صحيح من 1 إلى 43200 دقيقة.",
  "sales_settings.window_below_provider_minimum":
    "المهلة أقصر من أدنى ما تقبله بوابة الدفع المضبوطة.",
  "sales_settings.start_rule_invalid": "اختر قاعدة البدء من القائمة.",
  "sales_settings.no_changes": "القيم كما هي. لم يُحفظ شيء.",
} as const;

export const catalogNoticesAr = {
  product_created: "أُنشئ المنتج مسودة. لا يظهر في الموقع حتى تنشره.",
  product_updated: "حُفظت الهوية.",
  product_unchanged: "لا تغيير. لم يُحفظ شيء.",
  product_version_created: "حُفظت نسخة سعرية جديدة وتسري الآن.",
  product_benefits_updated: "حُفظت المزايا.",
  product_addon_links_updated: "حُفظت روابط الإضافة.",
  product_published: "نُشر المنتج، وهو في الموقع الآن.",
  product_unpublished: "أُخفي المنتج من الموقع.",
  product_archived: "أُرشف المنتج.",
  promotion_created: "أُنشئ العرض مسودة. لا يُقبل حتى تفعّله.",
  promotion_updated: "حُفظ التعديل.",
  promotion_updated_exhausted:
    "حُفظ التعديل. الحد الكلي الجديد بلغه الاستخدام النشط، فالعرض مستنفد الآن.",
  promotion_activated: "فُعّل العرض، ويسري على أول طلب تالٍ.",
  promotion_paused: "أُوقف العرض مؤقتًا.",
  promotion_ended: "أُنهي العرض نهائيًا.",
  sales_settings_updated: "حُفظت إعدادات البيع، وتسري على الطلبات الجديدة.",
} as const;

/** أحداث الكتالوج والعروض وإعدادات البيع في سجل التدقيق. المفاتيح رموز يكتبها الكود. */
export const catalogAuditActionsAr = {
  product_created: "أُنشئ منتج",
  product_updated: "عُدّلت هوية منتج",
  product_version_created: "نسخة سعرية جديدة",
  product_benefits_updated: "عُدّلت مزايا منتج",
  product_addon_links_updated: "عُدّلت روابط إضافة",
  product_published: "نُشر منتج",
  product_unpublished: "أُخفي منتج",
  product_archived: "أُرشف منتج",
  product_price_imported: "استُورد سعر منتج من دفعة الأسعار",
  service_package_imported: "أُنشئت باقة تدريب شخصي من الاستيراد",
  promotion_created: "أُنشئ عرض",
  promotion_updated: "عُدّل عرض",
  promotion_activated: "فُعّل عرض",
  promotion_paused: "أُوقف عرض مؤقتًا",
  promotion_ended: "أُنهي عرض",
  sales_settings_updated: "عُدّلت إعدادات البيع",
} as const;

/** تسميات مفاتيح `data` في أسطر تدقيق هذا المسار. */
export const catalogAuditDetailsAr = {
  slug: "المعرّف",
  kind: "النوع",
  versionId: "النسخة",
  previousVersionId: "النسخة السابقة",
  priceMinor: "السعر بالهللة",
  previousPriceMinor: "السعر السابق بالهللة",
  durationMonths: "المدة بالأشهر",
  bonusMonths: "الأشهر المجانية",
  changed: "ما تغيّر",
  benefits: "عدد المزايا",
  linked: "باقات مرتبطة",
  added: "أضيف",
  removed: "أزيل",
  lastSellable: "آخر باقة تُباع",
  code: "الرمز",
  discountKind: "شكل الخصم",
  percentBps: "النسبة بنقاط الأساس",
  scope: "النطاق",
  maxRedemptions: "الحد الكلي",
  maxPerCustomer: "الحد لكل عميل",
  termsFrozen: "الشروط مجمَّدة",
  windowBefore: "المهلة قبل",
  windowAfter: "المهلة بعد",
  startRuleBefore: "قاعدة البدء قبل",
  startRuleAfter: "قاعدة البدء بعد",
} as const;

/** أسماء الحقول المتغيرة في مفتاح `changed`. */
export const catalogChangedFieldsAr = {
  title_ar: "الاسم بالعربية",
  title_en: "الاسم بالإنجليزية",
  summary_ar: "الوصف بالعربية",
  summary_en: "الوصف بالإنجليزية",
  tier_ar: "اسم الفئة بالعربية",
  tier_en: "اسم الفئة بالإنجليزية",
  sort_order: "الترتيب",
  price: "السعر",
  duration: "المدة",
  bonus: "الأشهر المجانية",
  benefits: "المزايا",
} as const;
