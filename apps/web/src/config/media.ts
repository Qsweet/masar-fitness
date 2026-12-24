import type { StaticImageData } from "next/image";
import hero1280 from "@/assets/media/hero-1280.mp4";
import hero1920 from "@/assets/media/hero-1920.mp4";
import hero854 from "@/assets/media/hero-854.mp4";
import heroPosterPortrait from "@/assets/media/hero-poster-portrait.jpg";
import heroPoster from "@/assets/media/hero-poster.jpg";

/** مصدر فيديو بعرضه: المتصفح يختار أول مصدر يطابق استعلامه. */
export interface VideoSource {
  readonly src: string;
  /** استعلام الشاشة؛ غائب للمصدر الأخير الاحتياطي */
  readonly media?: string;
}

export interface ClubVideo {
  readonly poster: StaticImageData;
  /** قص الصورة نفسها (وسطها، 828×1080) لواجهة طولية على الهاتف: لا يُنزَّل ما تقصه الشاشة، وما يظهر أدق */
  readonly posterPortrait: StaticImageData;
  /** من الأكبر إلى الأصغر */
  readonly sources: readonly VideoSource[];
  readonly type: string;
}

/**
 * مقطع الواجهة: لقطات حقيقية من حصة جماعية في النادي أرسلها المالك، مصحَّحة الألوان، صامتة، 12.7 ثانية
 * تتكرر. مدرَّجة بألوان الهوية (القرار 58): الأحمر والبرتقالي مطفآن (قمصان أندية وشعارات أطراف أخرى)،
 * والأخضر والأزرق مخففان، والأصفر كما هو. ثلاث نسخ بالعرض (1920 و1280 و854) في ‎assets/media‎ تُستورد فيحمل
 * رابطها بصمة محتواها ويُخزَّن دائمًا (ENG-090)، والإطار الأول صورة ثابتة (عنصر LCP).
 */
export const HERO_VIDEO: ClubVideo = {
  poster: heroPoster,
  posterPortrait: heroPosterPortrait,
  sources: [
    { src: hero1920, media: "(min-width: 1440px)" },
    { src: hero1280, media: "(min-width: 800px)" },
    { src: hero854 },
  ],
  type: "video/mp4",
};
