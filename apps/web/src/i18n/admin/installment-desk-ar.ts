/** نصوص متابعة خطط التقسيط (القرار 220، الدفعة 4)، ورموزها في الأخطاء والتنبيهات وسجل التدقيق. */
export const installmentDeskAr = {
  title: "التقسيط",
  lead: "من اشترى بالتقسيط: ما دفعه وما بقي عليه، ومن يحتاج متابعة اليوم.",
  settings: "الشروط والفتح",
  closed: "التقسيط مغلق للعملاء الآن. يُفتح من «الشروط والفتح».",
  statsLabel: "ملخص التقسيط",
  stats: {
    remaining: "باقٍ على العملاء",
    /** {count}: عدد الخطط القائمة. */
    remainingHint: "الخطط القائمة: {count}",
    dueSoon: "يستحق خلال 7 أيام",
    overdue: "حان ولم يُدفع",
    /** {count}: عدد الأقساط. */
    count: "الأقساط: {count}",
    suspended: "اشتراكات مجمَّدة",
    suspendedHint: "حتى يُدفع القسط",
  },
  viewsLabel: "عرض الخطط",
  views: {
    attention: "تحتاج متابعة",
    running: "القائمة",
    completed: "اكتملت",
    ended: "انتهت بلا اكتمال",
    all: "الكل",
  },
  search: {
    legend: "البحث في الخطط",
    label: "الاسم أو مرجع الطلب",
    placeholder: "اسم المشترك أو MSR-…",
    submit: "ابحث",
    clear: "امسح",
  },
  columns: {
    customer: "المشترك",
    plan: "الباقة",
    progress: "المدفوع",
    next: "القسط التالي",
    state: "الحال",
  },
  /** {name}: المشترك. */
  openPlan: "افتح خطة {name}",
  frequency: { weekly: "أسبوعي", monthly: "شهري" },
  /** {paid} و{total}: دفعات. */
  progress: "{paid} من {total} دفعات",
  /** {collected} و{total}: مبلغان. */
  collected: "{collected} من {total}",
  statuses: {
    completed: "اكتملت",
    defaulted: "فُقد الاشتراك",
    cancelled: "أُنهيت",
    pending: "لم تبدأ",
    active: "قائمة",
    suspended: "مجمَّدة",
  },
  stages: {
    upcoming: "منتظم",
    unsent: "الرابط لم يُرسل",
    grace: "في السماح",
    late: "تجاوز السماح",
    suspended: "مجمَّد",
  },
  /** {date}: آخر يوم. */
  until: "حتى {date}",
  unconfirmed: "رسالة لم تصل",
  empty: {
    attention: { title: "لا أحد يحتاج متابعة", lead: "كل الأقساط في مواعيدها." },
    other: { title: "لا خطط هنا", lead: "تظهر الخطة بعد أن يدفع العميل دفعته الأولى." },
    search: { title: "لا نتيجة", lead: "اكتب مرجع الطلب كاملًا، أو جزءًا من الاسم." },
  },
  pagination: "صفحات الخطط",
  /** {from} {to} {total}. */
  range: "{from} إلى {to} من {total}",
  newer: "السابق",
  older: "التالي",
  plan: {
    title: "خطة التقسيط",
    /** {name}: المشترك. */
    heading: "تقسيط {name}",
    actions: { payment: "سجّل دفعة قسط", reschedule: "غيّر الموعد", end: "أنهِ الخطة" },
    /** ماذا يحدث الآن. {n}: رقم القسط. {amount}: قيمته. {due}: موعده. {until}: آخر يوم. */
    outlook: {
      upcoming: "القسط {n} بقيمة {amount} موعده {due}. يُرسل رابطه للعميل في يومه.",
      unsent: "حان القسط {n} ولم يُرسل رابطه بعد. المهلة لا تبدأ قبل إرساله.",
      grace: "القسط {n} بقيمة {amount} لم يُدفع. آخر يوم سماح {until}، وبعده يُجمَّد الاشتراك.",
      late: "انتهى سماح القسط {n} في {until}. يُجمَّد الاشتراك في الدورة التالية.",
      suspended: "الاشتراك مجمَّد لأن القسط {n} لم يُدفع. يُفقد في {until} إن لم يُدفع قبله.",
      suspendedUnsent:
        "الاشتراك مجمَّد لأن القسط {n} لم يُدفع. لم يُرسل تنبيه التجميد بعد، فمهلة الفقدان لم تبدأ.",
      completed: "دُفعت كل الأقساط، والاشتراك للعميل كاملًا.",
      defaulted: "انتهت مدة التجميد بلا سداد، ففقد العميل اشتراكه.",
      cancelled: "أُنهيت الخطة، وانتهى الاشتراك معها.",
    },
    gate: "الدخول اليوم بالبوابة وركاز: أوقف دخول المجمَّد أو من فقد اشتراكه فيهما بنفسك.",
    scheduleTitle: "الدفعات",
    columns: { payment: "الدفعة", due: "الموعد", amount: "المبلغ", state: "الحال" },
    first: "الأولى",
    /** {n}: رقم القسط. */
    part: "القسط {n}",
    paidOnline: "دُفع من الموقع",
    paidManual: { bank_transfer: "دُفع بحوالة", paid_at_club: "دُفع في النادي" },
    /** {date}: يوم السداد. {how}: الطريقة. */
    paid: "{how} في {date}",
    waiting: "لم يحن",
    due: "لم يُدفع",
    lost: "سقط",
    factsTitle: "الاتفاق",
    facts: {
      customer: "المشترك",
      phone: "الجوال",
      order: "الطلب",
      plan: "الباقة",
      collected: "المدفوع",
      remaining: "الباقي",
      grace: "المهلة بعد الموعد",
      signed: "وقّع الشروط",
    },
    /** {name}: الموقّع. {at}: الوقت. */
    graceValue: "سماح {grace} يوم، ثم تجميد {freeze} يوم",
    signedValue: "{name}، {at}",
    messagesTitle: "رسائل العميل",
    messagesEmpty: "تُرسل أول رسالة يوم موعد أول قسط.",
    kinds: {
      due: "رابط القسط",
      grace_ending: "تذكير آخر يوم سماح",
      suspended: "تنبيه التجميد",
      defaulted: "انتهاء الاشتراك",
      paid: "إيصال القسط",
    },
    /** {kind}: نوع الرسالة. {n}: رقم القسط. */
    message: "{kind}، القسط {n}",
    messageStates: {
      pending: "في الانتظار",
      sending: "تُرسل الآن",
      sent: "أُرسلت",
      review: "لم يتأكد وصولها",
      skipped: "لم تعد لازمة",
    },
    resend: "أعد الإرسال",
    told: "أبلغته بنفسي",
  },
  orderCard: {
    title: "بالتقسيط",
    lead: "بطاقة الدفع تعرض الدفعة الأولى وحدها. هذا ما حُصّل من الطلب كله.",
    open: "خطة التقسيط",
  },
  back: "ارجع إلى الخطة",
  unavailable: "لا يمكن هذا الآن: انتهت الخطة، أو تغيّر حالها بعد أن فتحت الصفحة.",
  payment: {
    title: "سجّل دفعة قسط",
    /** {n} و{amount}. */
    lead: "القسط {n} بقيمة {amount}. سجّله بعد أن يصل المال فعلًا.",
    method: "كيف وصل المال",
    methods: { paid_at_club: "في النادي", bank_transfer: "حوالة بنكية" },
    reference: "رقم السند أو الحوالة",
    referenceHint: "الرقم الواحد لا يُسجَّل مرتين.",
    receivedOn: "يوم الاستلام",
    /** {amount}. */
    confirm: "تحققت من وصول {amount} كاملة.",
    consequences: [
      "يُسجَّل القسط مدفوعًا باسمك، ولا يُتراجع عنه من هنا.",
      "إن كان الاشتراك مجمَّدًا يعود فورًا حين لا يبقى قسط متأخر.",
      "يصل العميل إيصال القسط.",
    ],
    submit: "سجّل الدفعة",
  },
  reschedule: {
    title: "غيّر موعد القسط",
    /** {n} و{due}. */
    lead: "القسط {n}، موعده الآن {due}.",
    dueOn: "الموعد الجديد",
    /** {days}: حد التأجيل. */
    dueOnHint: "من اليوم وحتى {days} يومًا.",
    scope: "ما الذي يتغير",
    scopes: { one: "هذا القسط وحده", rest: "هذا القسط وكل ما بعده بعدد الأيام نفسه" },
    consequences: [
      "يُرسل رابط القسط للعميل في موعده الجديد، ثم تبدأ أيام السماح من جديد.",
      "إن كان الاشتراك مجمَّدًا يعود الآن.",
      "لا تُرسل رسالة بالتغيير: أخبر العميل بنفسك.",
    ],
    submit: "غيّر الموعد",
  },
  end: {
    title: "أنهِ الخطة",
    /** {name} و{collected}. */
    lead: "خطة {name}، والمدفوع منها {collected}.",
    reason: "السبب",
    reasons: {
      customer_request: "طلب العميل",
      not_paying: "توقف عن السداد",
      entered_by_mistake: "سُجّلت بالخطأ",
    },
    confirm: "أفهم أن اشتراك العميل ينتهي الآن ولا يعود.",
    consequences: [
      "ينتهي الاشتراك الآن، ولا تُطلب الأقساط الباقية.",
      "لا يرجع مال من هنا. ما يُعاد للعميل يُسجَّل من صفحة الطلب.",
      "لا تُرسل رسالة: أخبر العميل بنفسك.",
    ],
    submit: "أنهِ الخطة والاشتراك",
  },
} as const;

export const installmentErrorsAr = {
  "order.refund_blocked_by_live_installment":
    "العميل يدفع قسطًا الآن. انتظر نتيجة دفعته ثم سجّل الاسترداد.",
  "installments.plan_closed": "هذه الخطة انتهت، فلا يتغير فيها شيء.",
  "installments.payment_in_progress": "العميل يدفع القسط الآن. انتظر نتيجة دفعته ثم حاول.",
  "installments.message_in_progress": "رسالة هذا القسط تُرسل الآن. حاول بعد دقيقة.",
  "installments.not_next": "سُدد هذا القسط أو تغيّر. افتح الخطة لترى القسط التالي.",
  "installments.due_on_invalid": "اختر يومًا من اليوم وحتى 60 يومًا.",
  "installments.due_on_same": "هذا هو الموعد الحالي. اختر يومًا آخر.",
  "installments.due_on_after_next":
    "هذا الموعد يبلغ القسط الذي بعده. اختر يومًا قبله، أو انقل ما بعده معه.",
  "installments.end_reason_invalid": "اختر سببًا من القائمة.",
  "installments.confirmation_required": "ضع علامة التأكيد أولًا.",
  "installments.message_not_in_review": "هذه الرسالة لم تعد تحتاج إعادة إرسال.",
  "installments.not_ready": "لا يُفتح التقسيط وفي القائمة ما هو ناقص.",
} as const;

export const installmentNoticesAr = {
  installment_paid: "سُجّلت دفعة القسط.",
  installment_rescheduled: "تغيّر الموعد. أخبر العميل بنفسك.",
  installment_plan_ended: "أُنهيت الخطة وانتهى الاشتراك.",
  installment_message_requeued: "ستُرسل الرسالة خلال دقائق.",
  installment_message_confirmed: "سُجّل أنك أبلغت العميل. المهلة تبدأ من اليوم.",
  installments_opened: "فُتح التقسيط للعملاء.",
  installments_closed: "أُغلق التقسيط. الاتفاقات القائمة مستمرة.",
} as const;

export const installmentAuditActionsAr = {
  installment_plan_activated: "بدأت خطة التقسيط",
  installment_second_plan: "للعميل خطة تقسيط أخرى قائمة",
  installment_paid: "سُدد قسط",
  installment_plan_suspended: "جُمِّدت خطة التقسيط",
  installment_plan_defaulted: "انتهت خطة التقسيط بلا سداد",
  installment_plan_ended: "أُنهيت خطة التقسيط",
  installment_rescheduled: "تغيّر موعد قسط",
  installment_message_requeued: "أُعيد إرسال رسالة قسط",
  installment_message_confirmed: "أُبلغ العميل بالقسط يدويًا",
  installment_plan_refunded: "أُغلقت خطة التقسيط مع الاسترداد",
  installments_opened: "فُتح التقسيط للعملاء",
  installments_closed: "أُغلق التقسيط",
  membership_frozen: "جُمِّد الاشتراك",
  membership_resumed: "عاد الاشتراك من التجميد",
  membership_forfeited: "انتهى الاشتراك بلا سداد",
} as const;

export const installmentAuditDetailsAr = {
  sequence: "القسط",
  dueOnBefore: "الموعد السابق",
  dueOnAfter: "الموعد الجديد",
  movedCount: "أقساط تغيّر موعدها",
} as const;
