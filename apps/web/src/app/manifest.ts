import type { MetadataRoute } from "next";

/** بيان تطبيق الويب التقدمي (PWA Manifest) لتثبيت يلا ستارت على iOS وAndroid كتطبيق أصيل. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "مسار الأبطال × يلا ستارت — Masters Way",
    short_name: "مسار الأبطال",
    description:
      "نادي مسار الأبطال الرياضي ومنظومة يلا ستارت للتدريب والتغذية بالذكاء الاصطناعي بإشراف مدربين معتمدين.",
    start_url: "/ar",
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
