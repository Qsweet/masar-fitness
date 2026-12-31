import type { installmentsAr } from "./installments-ar";
import type { Widen } from "./widen";

export const installmentsEn: Widen<typeof installmentsAr> = {
  line: "Or interest-free instalments: {first} now, the rest weekly or monthly",
  title: "Interest-free instalments, approved instantly",
  lead: "Split a {terms} membership directly with the club: pay {first} now and your membership starts right away. No finance company, no waiting for approval.",
  or: "or",
  term: "Membership",
  frequency: "The rest",
  frequencies: { weekly: "Every week", monthly: "Every month" },
  today: "Today",
  after: "After {days}",
  rest: {
    weekly: "then {count} of {each} every week",
    monthly: "then {count} of {each} every month",
  },
  lastPart: "the last is {last}",
  payments: { one: "1 payment", two: "2 payments", few: "payments", many: "payments" },
  totalLabel: "Total",
  total: "{total}, the same membership price with no interest or fees",
  linkLabel: "How you pay",
  link: "We send a link for each payment to your mobile on its due date",
  lateLabel: "If you are late",
  late: "You have {grace} after the due date. Then your membership is frozen until you pay, and it ends after {freeze} without payment.",
  action: "Join with instalments",
  track: "{count}, the last after {last}",
  faq: "Yes, on the {terms} memberships, directly with the club and interest-free: you pay {first} when you join and the rest weekly or monthly, with instant approval.",
  faqProviders: "You can also pay in instalments with {providers}, under their terms.",
  errors: {
    "installments.closed": "Instalments are paused right now. You can pay the full amount.",
    "installments.not_available":
      "Instalments are not available for this membership. You can pay the full amount.",
    "installments.terms_changed":
      "The price or the instalment terms changed while you were filling in your details. Reload the page to see them as they are now.",
    "installments.sign_in_required":
      "Sign in with your mobile first: payment links go to your registered number.",
    "installments.open_plan":
      "You already have a membership with unpaid instalments. Finish those first, or pay for this one in full.",
    "installments.consent_required": "Tick the box to accept the instalment terms.",
  },
  checkout: {
    title: "How do you want to pay?",
    note: "Club instalments are interest-free and approved instantly.",
    full: "The full amount",
    fullDetail: "{total} now",
    planLabel: { weekly: "Weekly payments", monthly: "Monthly payments" },
    planDetail: "{first} now, {rest}",
    unavailable:
      "Instalments are not available for this membership right now. You can pay the full amount.",
    signInTitle: "Sign in with your mobile to pay in instalments",
    signInLead:
      "We send the next payment links to your mobile, so we check it is yours before you pay. You come straight back here.",
    signInAction: "Sign in and continue",
    termsTitle: "Instalment terms",
    read: "Full terms",
    openPage: "Open the terms on their own page",
    consent:
      "I have read and accept the instalment terms ({plan}), and I sign them electronically with my name above.",
    mobileHint: "Your account mobile. Payment links are sent to it.",
  },
  order: {
    title: "Your membership payments",
    paid: "Paid",
    first: "First payment",
    next: "Next payment",
    due: "Due {date}",
    pay: "Pay {amount} now",
    verifying: "We are checking your payment. Refresh this page in a moment.",
    refresh: "Check the payment",
    suspended:
      "Your membership is frozen because a payment is late. It resumes once nothing is overdue.",
    completed: "You have paid for your membership in full. Thank you.",
    ended: "The instalment plan for this membership has ended. Contact us if you have a question.",
    account: "Open the payment page",
  },
  terms: {
    title: "Instalment terms",
    description: "Terms for paying a Masters Way membership in instalments directly to the club.",
  },
};
