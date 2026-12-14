import type { MetadataRoute } from "next";

/** بيان تطبيق الويب التقدمي (PWA Manifest) لتثبيت يلا ستارت على iOS وAndroid كتطبيق أصيل. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "يلا ستارت — Yalla Start",
    short_name: "يلا ستارت",
    description:
      "منصة يلا ستارت السعودية للتدريب الرياضي والتغذية بإشراف مدربين معتمدين وتحليل القوام بالذكاء الاصطناعي.",
    start_url: "/ar/online",
    display: "standalone",
    dir: "rtl",
    lang: "ar",
    background_color: "#f4f6f9",
    theme_color: "#f4f6f9",
    orientation: "portrait",
    icons: [
      {
        src: "/icon.png",
        sizes: "512x512",
        type: "image/png",
      },
    ],
  };
}
