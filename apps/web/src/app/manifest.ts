import type { MetadataRoute } from "next";

/** بيان تطبيق الويب التقدمي (PWA Manifest) لإمكانية تثبيت مسار الأبطال × عَزْم على iOS وAndroid. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "مسار الأبطال الرياضي | عَزْم أونلاين",
    short_name: "مسار الأبطال",
    description: "نادي مسار الأبطال الرياضي في بريدة ومنظومة عَزْم للتدريب الرقمي والتغذية.",
    start_url: "/",
    display: "standalone",
    dir: "rtl",
    lang: "ar",
    background_color: "#09090b",
    theme_color: "#09090b",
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
