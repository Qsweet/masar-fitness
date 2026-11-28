/**
 * عرض الأصدقاء في بيانات المعاينة كما يُنشئه ترحيل `…_showcase_offers` للأندية القائمة (القرار 118):
 * عرض واجهة مخفي بزر واتساب وبلا سعر. قاعدة الاختبار تُفرَّغ قبل البذر فلا يبقى صف الترحيل، فيُنشأ هنا
 * مرة واحدة (لا يُكرَّر ولا يُعدَّل إن وُجد).
 */
import type { Db } from "../src/client";

const FRIENDS_TITLE_AR = "اشترك مع اثنين من أصدقائك";

export async function ensureFriendsOffer(db: Db, clubId: string, now: Date): Promise<void> {
  const existing = await db.showcaseOffer.findFirst({
    where: { clubId, titleAr: FRIENDS_TITLE_AR },
    select: { id: true },
  });
  if (existing !== null) {
    return;
  }
  await db.showcaseOffer.create({
    data: {
      clubId,
      titleAr: FRIENDS_TITLE_AR,
      titleEn: "Join with two friends",
      descriptionAr: "اسأل عن العرض وشروطه عبر واتساب النادي.",
      descriptionEn: "Ask about the offer and its terms on the club's WhatsApp.",
      badgeAr: "عرض الأصدقاء",
      badgeEn: "Friends offer",
      cta: "whatsapp",
      whatsappMessageAr: "مرحبًا، نحن ثلاثة أصدقاء ونرغب في عرض الأصدقاء.",
      whatsappMessageEn: "Hello, we're three friends and we'd like the friends offer.",
      startsAt: now,
      visible: false,
      createdAt: now,
      updatedAt: now,
    },
  });
}
