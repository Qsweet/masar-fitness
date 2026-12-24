import type { StaticImageData } from "next/image";

type DataImage = `data:image/${string}`;

function isDataImage(value: string | undefined): value is DataImage {
  return value?.startsWith("data:image/") ?? false;
}

/**
 * ما يظهر قبل وصول الصورة: المصغَّرة نفسها (8 بكسلات) يكبّرها المتصفح فتبدو ضبابية. ‎`placeholder="blur"`‎ في
 * Next يلفها بـSVG فيه مرشّح `feGaussianBlur` بحجم الصورة، ورسمه وحده أخّر LCP نصف ثانية على صورة بعرض
 * الشاشة (القرار 160)، وعلى الرئيسية ستة عشر منها.
 */
export function softPlaceholder(photo: StaticImageData): DataImage | "empty" {
  return isDataImage(photo.blurDataURL) ? photo.blurDataURL : "empty";
}
