import type { offersAr } from "./offers-ar";
import type { Widen } from "./widen";

export const offersEn: Widen<typeof offersAr> = {
  offers: {
    eyebrow: "Offers",
    title: "Limited-time offers",
    lead: "The club's current offers at their real prices. Each one ends at its stated time.",
    railLabel: "Current offers",
    swipe: "Swipe to see more offers",
    remaining: "Time left on this offer",
    units: { days: "Days", hours: "Hours", minutes: "Min", seconds: "Sec" },
    endsAt: "Ends on {date}",
    endsToday: "Ends today",
    endsTomorrow: "Ends tomorrow",
    ended: "This offer has ended",
    timeZoneNote: "Riyadh time",
    was: "Was",
    perPerson: "{amount} {unit} per person when {count} join",
    people: { one: "1 person", two: "2 people", few: "people", many: "people" },
    vat: "VAT included",
    buy: "Get this offer",
    whatsapp: "Ask about it on WhatsApp",
  },
};
