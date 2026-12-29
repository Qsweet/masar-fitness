import type { Dictionary } from "./ar";

export const privacyEn: Dictionary["privacy"] = {
  meta: {
    title: "Privacy policy",
    description:
      "What the club's website collects and why, which parties receive measurement data, and how to turn it off.",
  },
  title: "Privacy policy",
  lead: "What this website collects and why, and how you control it.",
  providers: ["Google", "Meta", "Snapchat", "TikTok", "X", "OpenAI", "Microsoft"],
  sections: [
    {
      heading: "What we collect when you buy",
      body: "Your name and mobile number to complete your order and contact you about it, and the order and payment record because it is a financial record. We never store your card details: payment happens on the payment provider's page.",
    },
    {
      heading: "Essential cookies",
      body: "Small files that keep your cart, your choice in privacy settings, and the campaign or ad that brought you, so we can measure our campaigns in our own records. They are always on because the site cannot work without them.",
    },
    {
      heading: "Analytics and advertising",
      body: "The site runs the measurement and advertising tools the club has turned on from {providers}. You can turn them off at any time from “Privacy settings” at the bottom of the page, and they will no longer load. These parties process data on their own servers, some outside Saudi Arabia. Within analytics we may use Microsoft Clarity to record scrolling and clicks, so we can see where visitors get stuck. What you type in fields is not recorded, and it does not run in your account, on your order page, or on the rehab, trial and fitness check pages.",
    },
    {
      heading: "What ad platforms receive when you buy",
      body: "Unless you turn advertising off, we tell the platform that you bought, the order value and the membership code, together with your mobile number converted to a SHA-256 code as the platform requires to link the purchase to the ad. We never send the number itself, and we send none of this for a new order if you turned advertising off before it.",
    },
    {
      heading: "Changing your choice",
      body: "Use the “Privacy settings” link at the bottom of the site’s pages, at any time. The tools stop as soon as you save your choice, and we keep it in your browser for 180 days. The club site and the Yalla Start site each keep their own choice.",
    },
    {
      heading: "Questions",
      body: "Message us on the club's WhatsApp or email, shown at the bottom of the page.",
    },
  ],
  complaints: {
    heading: "Complaints and suggestions",
    body: "We keep your name, mobile and the text of your request, plus your email and your membership or order number if you add them, to review the request and reply to you. Inside the club, only the owner and the manager can read them. Advertising tools do not load on the complaints page, and we never send the text to advertising platforms.",
  },
};
