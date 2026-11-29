/**
 * نصوص المدونة وصفحات الأشخاص (docs/BLOG.md). المقالات نفسها في القاعدة (القرار 121)؛ هنا الإطار وحده.
 */
export const blogAr = {
  blog: {
    nav: "المدونة",
    title: "المدونة",
    intro: "إجابات واضحة عن اختيار الاشتراك والتمرين والاستشفاء. لا يُنشر مقال قبل أن يراجعه مدرب.",
    metaDescription:
      "مقالات نادي مسار الأبطال في بريدة عن اختيار الاشتراك والتمرين والاستشفاء والتغذية، يراجعها مدرب قبل النشر.",
    /** {club}: اسم النادي */
    feedTitle: "مدونة {club}",
    topics: {
      choosing: { label: "اختيار الاشتراك", lead: "المدة والسعر وما يناسبك قبل أن تدفع." },
      training: { label: "التمرين", lead: "كيف تبدأ وكم مرة تتمرن وكيف تتقدم." },
      recovery: { label: "الاستشفاء", lead: "المسبح والجاكوزي والبخار والراحة بين التمارين." },
      nutrition: { label: "التغذية", lead: "التغذية قبل التمرين وبعده، بلا وعود علاجية." },
    },
    draftBanner: "مسودة بانتظار مراجعة المدرب",
    draftNote: "تظهر في نسخة المعاينة فقط، ولا تُنشر قبل المراجعة.",
    /** تنبيه واحد أعلى فهرس المدونة في نسخة المعاينة، بدل شارة على كل بطاقة. */
    draftsNotice: "المقالات هنا مسودات لم يراجعها المدرب بعد.",
    /** {date}: أحدث تاريخ تحديث بين المسودات، مكتوبًا */
    draftsUpdated: "آخر تحديث للمسودات: {date}.",
    /** {date}: تاريخ مكتوب */
    published: "نُشر {date}",
    updated: "حُدِّث {date}",
    /** {name} — {credential} — {date} */
    reviewed: "راجعه: {name} — {credential} — {date}",
    /** {minutes}: «4 دقائق»، «دقيقتان» */
    readingTime: "{minutes} للقراءة",
    /** صيغ «دقيقة» حسب العدد: 1، 2، 3–10، 11 فأكثر */
    minutes: { one: "دقيقة", two: "دقيقتان", few: "دقائق", many: "دقيقة" },
    breadcrumb: "مسار التنقل",
    summaryTitle: "الخلاصة",
    takeawaysTitle: "أهم النقاط",
    tocTitle: "في هذا المقال",
    sourcesTitle: "المراجع",
    /** {publisher}، {year}: سنة النشر، {date}: تاريخ آخر فتح للرابط */
    sourceLine: "{publisher}، {year}. اطُّلع عليه {date}.",
    relatedTitle: "اقرأ أيضًا",
    recommendationLabel: "اشتراك النادي الآن",
    /** {plan}: اسم الاشتراك الأوفر شهريًا */
    recommendationTitle: "الأوفر شهريًا: {plan}",
    recommendationAction: "قارن الاشتراكات",
    /** {name}: اسم المؤلف الحقيقي، رابط صفحته */
    writtenBy: "كتبه: {name}",
    /** صفحة الشخص (القرار 123) */
    person: {
      /** {name} — {role}: وصف البحث، {club}: اسم النادي */
      metaDescription: "{name}، {role} في {club}.",
      credentialTitle: "المؤهل",
      bioTitle: "نبذة",
      reviewedTitle: "مقالات راجعها",
      writtenTitle: "مقالات كتبها",
      /** نص بديل لصورة الشخص؛ {name}: اسمه */
      photoAlt: "صورة {name}",
    },
  },
};
