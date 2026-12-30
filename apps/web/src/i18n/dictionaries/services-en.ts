import type { ServicesDictionary } from "./services-ar";

/** بالإنجليزية كلمة واحدة لكل الخدمات. */
const SESSION = {
  count: { one: "1 session", two: "2 sessions", few: "sessions", many: "sessions" },
  free: {
    one: "1 free session",
    two: "2 free sessions",
    few: "free sessions",
    many: "free sessions",
  },
  length: "Session length: {minutes}",
  title: "Your sessions and bookings",
  remaining: "Sessions left",
  allBooked: "You have booked every session in this package.",
  validityRule:
    "The package is valid for {days} from payment. Book your sessions within that time.",
};

export const servicesEn: ServicesDictionary = {
  units: { session: SESSION, class: SESSION },
  withFree: "{paid} + {free}, {total} in total",
  weekDays: {
    one: "1 day a week",
    two: "2 days a week",
    few: "days a week",
    many: "days a week",
  },
  minutes: { one: "1 minute", two: "2 minutes", few: "minutes", many: "minutes" },
  seats: { one: "1 place", two: "2 places", few: "places", many: "places" },
  validity: "Valid for {days} from payment",
  offer: {
    title: "Packages and prices",
    see: "See packages and prices",
    choose: "Choose package",
    vat: "VAT included",
    coachesTitle: "Coaches",
    coachesLead: "You pick your coach and time after payment, from the open slots.",
    nextSlot: "Next open slot",
    certificates: "Certificates",
    photoAlt: "Photo of {name}",
    member: {
      guest: "{link} to get this price at checkout.",
      signIn: "Sign in",
      public: "Non-members",
      members: "Members",
      yours: "Your member price",
      condition: "For active club memberships, whether you joined on this site or at the club.",
    },
    steps: [
      { title: "Choose your package", line: "You see the price and length before you pay." },
      { title: "Pay on the site", line: "With the methods shown on the payment page." },
      { title: "Book your sessions", line: "Pick the day, time and coach from the open slots." },
    ],
  },
  checkout: {
    back: "Back to packages",
    rulesTitle: "Before you pay",
    rules: {
      capacity: "Booking depends on open slots, and a slot closes when it is full.",
      noCancel:
        "You cannot cancel a confirmed session, and it is not refunded if you miss it, subject to your legal rights.",
      missed: "A booked session you miss still counts.",
      clubCancels:
        "If the club cannot provide a session, it returns to your package and you book another slot, or it is handled as the law requires.",
      substitute:
        "If needed, a substitute coach with suitable qualifications may take the session.",
      rehab:
        "This programme is physical conditioning and sports rehab. It is not physiotherapy, diagnosis or clinical treatment. Cases that need medical care belong with a licensed health provider.",
    },
    memberApplied:
      "The member price is for the mobile number on your account. Any other number pays the listed price.",
    memberSignIn:
      "Already a club member? Sign in with your mobile number to see the member price before you pay.",
    memberSignInAction: "Member sign-in",
    memberUnknown:
      "We couldn't check your membership right now. If you are a member, try again in a few minutes or message us on WhatsApp before you pay.",
    notMember:
      "The member price is for active memberships, and we found none for your account's mobile number. If you are a member, message us on WhatsApp before you pay.",
    closedTitle: "This package can't be bought right now",
    closedLead:
      "It has no open slots or complete details on the site at the moment. Message us on WhatsApp and we'll tell you what is available.",
    ask: "Ask on WhatsApp",
  },
  order: {
    paidLead:
      "Payment received. Book your sessions on this page, or in My account with the same mobile number.",
    receiptNote: "Your receipt is saved.",
    bookNow: "Book a session",
  },
  booking: {
    accountTitle: "My services",
    bought: "Your package",
    weekly: "Days you can book",
    until: "Valid until",
    riyadh: "{date} Riyadh time",
    ofTotal: "{left} of {total}",
    upcoming: "Upcoming bookings",
    noUpcoming: "No bookings yet.",
    past: "Past bookings",
    dayTime: "{day}, {time}",
    status: {
      booked: "Time has passed",
      attended: "Attended",
      no_show: "Missed, and counted",
      cancelled: "Cancelled",
    },
    choose: "Choose a slot",
    chooseLead: "Times are in Riyadh time. Book at least 3 hours ahead: pick a day, then a slot.",
    days: "Days with slots",
    laterDays: "Later days",
    coaches: "Coaches",
    allCoaches: "All coaches",
    withCoach: "with {coach}",
    seatsLeft: "{seats} left",
    full: "Full",
    yours: "Booked by you",
    pick: "Book",
    confirm: {
      title: "Confirm your booking",
      line: "{day}, {time}, with {coach}",
      rule: "After you confirm, you cannot cancel this session, and it counts even if you miss it, subject to your legal rights.",
      submit: "Confirm booking",
      pending: "Booking…",
      back: "Choose another slot",
    },
    done: "Your session is booked: {day}, {time}, with {coach}.",
    state: {
      expired: "This package has expired, so no new bookings can be made on it.",
      closed: "This package is closed. Message us on WhatsApp if you have a question.",
      noSlots:
        "There are no open slots within your package dates right now. Message us on WhatsApp.",
      makeup:
        "Your original package period has ended. You can now book only a replacement for a session the club cancelled, one slot each.",
    },
    problems: {
      slot_full: "This slot filled up before you confirmed. Choose another one.",
      slot_started: "This slot has started. Choose a later one.",
      too_soon: "Book at least 3 hours before the session. Choose a later slot.",
      stale: "This slot is no longer available. Choose another one.",
      after_validity: "This slot is after your package ends. Choose an earlier one.",
      customer_overlap: "You have another booking at the same time.",
      not_bookable: "This slot can't be booked from this page. Choose another one.",
      no_sessions_left: "Your package has no sessions left to book.",
      daily_limit: "You already have a session that day. The package allows one a day.",
      weekly_limit: "You have booked all your days that week. Choose another week.",
      makeup_only:
        "This slot is after your package period. It is only for replacing a session the club cancelled.",
      entitlement_expired: "This package has expired, so no new bookings can be made on it.",
      payment_under_review:
        "The payment for this order is under review, so booking is paused until that ends. Message us on WhatsApp.",
      throttled: "Too many attempts in a short time. Wait a few minutes and try again.",
      generic: "We couldn't book that. Refresh the page and try again, or message us on WhatsApp.",
    },
    whatsapp: "Message us on WhatsApp",
    whatsappMessage: "Hello, I need help with the bookings for my order {reference}.",
  },
};
