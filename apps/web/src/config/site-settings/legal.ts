import type { SettingValues } from "@masar/domain";

/**
 * نصا الشروط وسياسة الاسترجاع للنادي وحده، **مسودةً غير منشورة**: الصفحتان تردّان 404 حتى ينشرهما المالك
 * من اللوحة. مصدرهما مسودة الشروط المتفق عليها معه (docs/POLICIES_2027.md)، ولا يذكران عقدًا موقّعًا ولا
 * يلا ستارت. السجل والرقم الضريبي ورقم الترخيص من بيانات المنشأة في اللوحة، لا هنا.
 */
export const section = (heading: readonly [string, string], body: readonly [string, string]) => ({
  heading: { ar: heading[0], en: heading[1] },
  body: { ar: body[0], en: body[1] },
});

export const TERMS_DEFAULT: SettingValues["legal.terms"] = {
  published: false,
  reviewed: false,
  updatedOn: "",
  intro: {
    ar: "تنظّم هذه الشروط شراءك من موقع نادي مسار الأبطال. اقرأها مع سياسة الخصوصية وسياسة الاسترجاع قبل الدفع.",
    en: "These terms govern your purchases from the Masar Al-Abtal website. Read them with the privacy policy and the returns policy before you pay.",
  },
  sections: [
    section(
      ["من نحن", "Who we are"],
      [
        "نادي مسار الأبطال الرياضي، واسمه النظامي «مركز مسار الأبطال الرياضي».\nالعنوان: 4870 الطريق الدائري الغربي، حي الرحاب، بريدة 52581.\nهذه الشروط للنادي وحده، ولا تشمل برنامج يلا ستارت.",
        "Masar Al-Abtal Sports Club, legally registered as مركز مسار الأبطال الرياضي (Masar Al-Abtal Sports Center).\nAddress: 4870 Western Ring Road, Ar Rihab, Buraidah 52581.\nThese terms cover the club only and do not cover the Yalla Start programme.",
      ],
    ),
    section(
      ["ما نقدّمه", "What we provide"],
      [
        "اشتراك النادي للرجال من 18 عامًا فأكثر. يشمل صالة الحديد والتمارين الوظيفية والحصص الجماعية والمسبح والجاكوزي والساونا والبخار، في أوقات العمل المنشورة في الموقع.\nتذكرة اليوم أو الأسبوع دخول لمدتها، بالمرافق المذكورة في صفحتها.\nالتدريب الشخصي وتعليم السباحة للكبار والتأهيل الرياضي لا يشملها الاشتراك. تُباع باقات مستقلة يظهر سعرها وعدد حصصها وصلاحيتها قبل الدفع.\nالتأهيل الرياضي تدريب، وليس علاجًا طبيعيًا ولا تشخيصًا طبيًا، ولا يُقدَّم إلا وفق تصريح الجهة المختصة.",
        "Club membership is for men aged 18 and over. It covers the weights hall, functional training, group classes, pool, jacuzzi, sauna and steam room, during the opening hours published on the website.\nA day or week pass gives entry for its period, with the facilities listed on its page.\nPersonal training, adult swimming lessons and sports rehabilitation are not included in the membership. They are sold as separate packages, with the price, number of sessions and validity shown before you pay.\nSports rehabilitation is training, not physiotherapy or medical diagnosis, and is provided only under the permit of the competent authority.",
      ],
    ),
    section(
      ["الحصص والمواعيد", "Sessions and appointments"],
      [
        "تحجز مواعيدك من صفحة طلبك بعد الدفع، ويُغلق الحجز عند اكتمال العدد.\nلا يمكنك إلغاء موعد مؤكد، والغياب عنه يُحتسب من حصصك، مع حفظ حقوقك النظامية.\nإذا ألغى النادي موعدًا، تعود الحصة إلى رصيدك وتختار موعدًا بديلًا.\nالباقة مع النادي وليست مع مدرب بعينه. وقد نوفر مدربًا بديلًا بمؤهلات مناسبة عند الحاجة.\nتنتهي الحصص غير المستخدمة بانتهاء صلاحية الباقة.",
        "You book your appointments from your order page after payment. Booking closes when a session is full.\nYou cannot cancel a confirmed appointment, and a missed one counts as a used session, without affecting your legal rights.\nIf the club cancels an appointment, the session returns to your balance and you choose another time.\nYour package is with the club, not with a specific coach. We may provide a substitute coach with suitable qualifications when needed.\nUnused sessions lapse when the package validity ends.",
      ],
    ),
    section(
      ["الطلب والموافقة", "Your order and consent"],
      [
        "تعرض صفحة الشراء الباقة ومدتها والسعر الإجمالي قبل الدفع. وتوافق على هذه الشروط قبل الدفع، ويتم العقد بإتمام الدفع.\nإذا أخطأت في بيانات طلبك، فأخبرنا خلال 24 ساعة لنصححها، ما لم تكن قد استخدمت الخدمة.",
        "The purchase page shows the package, its duration and the total price before you pay. You accept these terms before paying, and the contract is formed when the payment is complete.\nIf you make a mistake in your order details, tell us within 24 hours and we will correct it, provided you have not used the service.",
      ],
    ),
    section(
      ["الأسعار والدفع", "Prices and payment"],
      [
        "الأسعار بالريال السعودي، وتشمل ضريبة القيمة المضافة.\nتدفع مرة واحدة. لا تجديد تلقائيًا، ولا نسحب مبلغًا آخر من بطاقتك.\nطرق الدفع المتاحة هي الظاهرة في صفحة الدفع وقت الشراء. وإن كان بينها مزوّد تقسيط، فالموافقة والأقساط تخضع لشروطه.\nالعروض صالحة حتى تاريخها المعلن.",
        "Prices are in Saudi riyals and include VAT.\nYou pay once. There is no automatic renewal, and we take no further amount from your card.\nThe available payment methods are those shown on the payment page at the time of purchase. If they include an instalment provider, approval and instalments are subject to its terms.\nOffers are valid until their announced date.",
      ],
    ),
    section(
      ["بداية الاشتراك ومدته", "Start and duration"],
      [
        "يبدأ اشتراك النادي والتذاكر وصلاحية باقات البرامج من يوم الدفع.\nإذا جدّدت قبل انتهاء اشتراكك، يبدأ الجديد من يوم الدفع وتُضاف إليه أيامك المتبقية.",
        "Club memberships, passes and the validity of programme packages start on the day of payment.\nIf you renew before your membership ends, the new one starts on the day of payment and your remaining days are added to it.",
      ],
    ),
    section(
      ["الاشتراك شخصي", "Your membership is personal"],
      [
        "لا يجوز أن يستخدم اشتراكك أو حسابك شخص آخر. حافظ على بيانات دخولك، وأخبرنا إن شككت في استخدام غيرك لها.",
        "No one else may use your membership or account. Keep your login details safe, and tell us if you suspect that someone else is using them.",
      ],
    ),
    section(
      ["الصحة والسلامة", "Health and safety"],
      [
        "ممارسة الرياضة لها مخاطر، منها الإجهاد والإصابة. استشر طبيبك قبل البدء إن كنت مصابًا أو لديك حالة صحية.\nأخبر المدرب بأي حالة قد تؤثر في سلامتك، واتبع تعليمات الأجهزة والمسبح.\nإذا شعرت بألم في الصدر أو دوار أو ضيق في التنفس، توقف واطلب المساعدة فورًا.",
        "Exercise carries risks, including strain and injury. Consult your doctor before starting if you are injured or have a health condition.\nTell the coach about any condition that may affect your safety, and follow the instructions for the equipment and pool.\nIf you feel chest pain, dizziness or shortness of breath, stop and seek help immediately.",
      ],
    ),
    section(
      ["قواعد النادي وإنهاء الاشتراك", "Club rules and termination"],
      [
        "يجوز للنادي إيقاف اشتراكك أو إنهاؤه في هذه الحالات وحدها:\nالاعتداء على الأعضاء أو العاملين أو تهديدهم.\nالإضرار المتعمد بالمرافق.\nالسماح لشخص آخر باستخدام اشتراكك.\nبيع المنشطات المحظورة أو تعاطيها داخل النادي.\nتكرار مخالفة قواعد السلامة بعد إنذار مكتوب.\nنخبرك بالسبب كتابة، ولك الرد قبل القرار النهائي، إلا إذا وُجد خطر عاجل. وإذا انتهى الاشتراك، حُسبت المدة المتبقية كما في سياسة الاسترجاع، بعد خصم قيمة الضرر الثابت.\nلك إنهاء الاشتراك إذا أخلّ النادي بالتزاماته الجوهرية.",
        "The club may suspend or end your membership only for:\nAssaulting or threatening members or staff.\nDeliberately damaging the facilities.\nAllowing another person to use your membership.\nSelling or using prohibited performance-enhancing drugs inside the club.\nRepeatedly breaking safety rules after a written warning.\nWe give you the reason in writing, and you may respond before the final decision unless there is an urgent danger. If the membership ends, the remaining period is calculated as in the returns policy, less the value of proven damage.\nYou may end the membership if the club breaches its essential obligations.",
      ],
    ),
    section(
      ["استخدام الموقع والمحتوى", "Using the website and content"],
      [
        "نصوص الموقع وصوره وشعاراته مملوكة للنادي أو مرخّصة له. يحق لك استخدامها لنفسك، ولا يجوز نسخها أو بيعها أو محاولة الدخول غير المصرّح به إلى الموقع.",
        "The website’s text, images and logos belong to the club or are licensed to it. You may use them for yourself. You may not copy or sell them, or attempt unauthorised access to the website.",
      ],
    ),
    section(
      ["المسؤولية", "Liability"],
      [
        "نلتزم بتقديم الخدمة كما وُصفت، ونتحمل ما يقع بسبب إهمالنا أو إخلالنا. ولا نتحمل ما ينتج عن بيانات غير صحيحة قدّمتها، أو عن مخالفة تعليمات السلامة، أو عن قوة قاهرة، ما لم يكن لنا دور في الضرر.",
        "We provide the service as described and are responsible for what results from our negligence or breach. We are not responsible for the results of incorrect information you provided, failure to follow safety instructions, or force majeure, unless we contributed to the harm.",
      ],
    ),
    section(
      ["بياناتك", "Your data"],
      [
        "نستخدم بياناتك وفق سياسة الخصوصية. ولا نشاركها مع طرف آخر لغير ما ورد فيها دون موافقتك.",
        "We use your data under the privacy policy. We do not share it with others for purposes not stated there without your consent.",
      ],
    ),
    section(
      ["الشكاوى والنظام المطبق", "Complaints and governing law"],
      [
        "أرسل شكواك إلى واتساب النادي، ونرد خلال 24 ساعة. تخضع هذه الشروط لأنظمة المملكة العربية السعودية، وتنظر المحاكم المختصة فيها أي خلاف. ولك في كل وقت تقديم شكوى إلى الجهة الحكومية المختصة.",
        "Send complaints to the club’s WhatsApp, and we will reply within 24 hours. These terms are governed by the laws of Saudi Arabia, and its competent courts hear any dispute. You may complain to the competent government authority at any time.",
      ],
    ),
    section(
      ["تعديل الشروط", "Changes to these terms"],
      [
        "تسري على طلبك النسخة المنشورة وقت شرائه. ولا يسري تعديل لاحق على اشتراك قائم إلا بموافقتك، أو إذا كان في مصلحتك، أو أوجبه النظام.\nالنسخة العربية هي الأصل. وإن اختلفت معها الترجمة الإنجليزية، طُبّق النص الأوسع حماية لك.",
        "The version published when you buy applies to your order. A later change applies to an existing membership only if you agree, if it benefits you, or if the law requires it.\nThe Arabic version is the original. If the English translation differs from it, the text that protects you more applies.",
      ],
    ),
  ],
};

export const RETURNS_DEFAULT: SettingValues["legal.returns"] = {
  published: false,
  reviewed: false,
  updatedOn: "",
  intro: {
    ar: "تشرح هذه السياسة متى يحق لك إلغاء ما اشتريته من موقع مسار الأبطال، وكيف نعيد المبلغ، وكيف تجمّد اشتراكك.",
    en: "This policy explains when you can cancel a purchase made on the Masar Al-Abtal website, how we refund you, and how to freeze your membership.",
  },
  sections: [
    section(
      ["الإلغاء خلال 7 أيام", "Cancelling within 7 days"],
      [
        "لك إلغاء ما اشتريته من الموقع خلال 7 أيام من تاريخ الشراء، واسترداد كامل المبلغ، ما لم تكن قد استخدمته.\nاستخدام الاشتراك أو التذكرة هو دخول النادي، واستخدام باقة الحصص هو حضور حصة منها أو الغياب عن موعد مؤكد.\nوقبل الشراء، يمكنك تجربة النادي مجانًا بحجز من صفحة التجربة المجانية.",
        "You may cancel a website purchase within 7 days of buying it and receive a full refund, provided you have not used it.\nUsing a membership or pass means entering the club. Using a session package means attending one of its sessions or missing a confirmed appointment.\nBefore you buy, you can try the club free by booking on the free trial page.",
      ],
    ),
    section(
      ["بعد 7 أيام أو بعد الاستخدام", "After 7 days or after use"],
      [
        "لا يُسترد المبلغ عند الإلغاء دون سبب. ونعيد إليك قيمة المتبقي في الحالات الآتية:\nإغلاق النادي أكثر من شهر متواصل.\nإخلال النادي بالتزام جوهري تجاهك.\nإصابة وقعت لك داخل النادي وتمنعك من ممارسة الرياضة، بتقرير طبي.\nقيمة المتبقي من الاشتراك: المبلغ المدفوع × الأيام المتبقية ÷ كل أيام الاشتراك، ومنها الأشهر المجانية.",
        "We do not refund cancellations made without a reason. We do refund the value of what remains if:\nThe club closes for more than one continuous month.\nThe club breaches an essential obligation to you.\nYou are injured inside the club and a medical report confirms that you cannot exercise.\nThe remaining value of a membership is: amount paid × days remaining ÷ total membership days, including free months.",
      ],
    ),
    section(
      ["استرداد باقات التدريب الشخصي", "Refunds for personal training packages"],
      [
        "إذا استحققت استرداد جزء من قيمة باقة فيها حصص مجانية، نحسبه هكذا:\nتُحسب الحصص التي استخدمتها من الحصص المدفوعة أولًا.\nالمبلغ المسترد: المبلغ المدفوع × الحصص المدفوعة المتبقية ÷ كل الحصص المدفوعة.\nتسقط الحصص المجانية المتبقية عند الاسترداد، ولا يُدفع مقابلها مبلغ.\nمثال: باقة بسعر 675 ريالًا فيها 6 حصص مدفوعة وحصتان مجانيتان. إذا استخدمت 3 حصص، فالمبلغ المسترد 337.50 ريالًا.",
        "If you are entitled to a partial refund on a package that includes free sessions, we calculate it as follows:\nSessions you have used are counted from the paid sessions first.\nRefund: amount paid × paid sessions remaining ÷ total paid sessions.\nAny remaining free sessions lapse on refund and have no cash value.\nExample: a package costs SAR 675 and includes 6 paid sessions and 2 free sessions. If you have used 3 sessions, the refund is SAR 337.50.",
      ],
    ),
    section(
      ["أيام إغلاق النادي", "Days when the club is closed"],
      [
        "نعوّضك عن أيام الإغلاق بإضافتها إلى نهاية اشتراكك، إلا إذا كان الإغلاق معلنًا لك قبل الاشتراك أو بسبب قوة قاهرة.",
        "We add closure days to the end of your membership, unless the closure was announced to you before you joined or was caused by force majeure.",
      ],
    ),
    section(
      ["تجميد الاشتراك", "Freezing a membership"],
      [
        "اشتراك الشهر: حتى 5 أيام، مرة واحدة.\nاشتراك 3 أشهر: حتى 15 يومًا، على مرتين.\nاشتراك 6 أشهر: حتى 30 يومًا، على 3 مرات.\nاشتراك 12 شهرًا: حتى 60 يومًا، على 4 مرات.\nاطلب التجميد من إدارة النادي قبل بدايته. وتُضاف أيامه إلى نهاية اشتراكك.\nلا تدخل الأشهر المجانية في حساب مدة التجميد، ولا تُجمَّد تذاكر اليوم والأسبوع.\nإذا منعتك إصابة وقعت داخل النادي من التمرين، يُجمَّد اشتراكك للمدة المذكورة في التقرير الطبي، ولا تُخصم من رصيدك أعلاه.",
        "1-month membership: up to 5 days, once.\n3-month membership: up to 15 days, in up to 2 freezes.\n6-month membership: up to 30 days, in up to 3 freezes.\n12-month membership: up to 60 days, in up to 4 freezes.\nRequest the freeze from the club management before it starts. Its days are added to the end of your membership.\nFree months do not count towards the freeze allowance, and day and week passes cannot be frozen.\nIf an injury inside the club prevents you from training, we freeze your membership for the period stated in the medical report. This does not reduce the allowance above.",
      ],
    ),
    section(
      ["الترقية إلى اشتراك أطول", "Upgrading to a longer membership"],
      [
        "يمكنك الانتقال إلى اشتراك أطول بدفع فرق السعر، بطلب من إدارة النادي قبل انتهاء اشتراكك.",
        "You can move to a longer membership by paying the price difference. Ask the club management before your membership ends.",
      ],
    ),
    section(
      ["الخصم المكرر أو الزائد", "Duplicate or excess charges"],
      [
        "إذا خُصم المبلغ مرتين، أو خُصم أكثر من السعر المعروض، نعيد الزيادة كاملة بعد التحقق من العملية.",
        "If you are charged twice, or more than the displayed price, we refund the full excess after verifying the transaction.",
      ],
    ),
    section(
      ["كيف تطلب الاسترداد", "How to request a refund"],
      [
        "أرسل طلبك كتابة إلى واتساب النادي.\nاذكر اسمك ورقم الطلب ورقم الجوال المستخدم في الشراء. لا ترسل رقم بطاقتك.\nنرد على طلبك خلال 24 ساعة.\nإن كان لك حق الاسترداد، أعدنا المبلغ خلال 14 يومًا من تاريخ طلبك، وبطريقة الدفع نفسها.",
        "Send your request in writing to the club’s WhatsApp.\nInclude your name, order number and the mobile number used for the purchase. Do not send your card number.\nWe reply within 24 hours.\nIf you are entitled to a refund, we pay it within 14 days of your request, using the same payment method.",
      ],
    ),
    section(
      ["حقوقك النظامية", "Your legal rights"],
      [
        "لا تنقص هذه السياسة أي حق تقرره لك الأنظمة في المملكة العربية السعودية، ومنها وثيقة حماية المستهلك الخاصة بالمراكز والصالات الرياضية. وإن لم نحل شكواك، فلك تقديمها إلى الجهة المختصة.",
        "This policy does not reduce any right you have under the laws of Saudi Arabia, including the consumer protection document for sports centres and gyms. If we do not resolve your complaint, you may submit it to the competent authority.",
      ],
    ),
  ],
};

/**
 * شروط يلا ستارت وسياسة استردادها (القرار 177) وعقدا العلامتين (القرار 183): فارغة عمدًا. لا نص مقترحًا هنا؛
 * يلصقه المالك من اللوحة بعد اعتماد المستشار القانوني.
 */
export const EMPTY_LEGAL_DEFAULT: SettingValues["legal.yallaTerms"] = {
  published: false,
  reviewed: false,
  updatedOn: "",
  intro: { ar: "", en: "" },
  sections: [],
};
