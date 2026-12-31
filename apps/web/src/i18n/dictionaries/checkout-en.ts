import type { Dictionary } from "./ar";
import { contractEn } from "./contract-en";
import { installmentsEn } from "./installments-en";

/** نصوص مسار الشراء بالإنجليزية، بشكل القاموس العربي المرجع نفسه. */
export const checkoutEn: Dictionary["checkout"] = {
  meta: { title: "Complete your order", orderTitle: "Order review" },
  backToPlan: "Back to the membership",
  help: "Help",
  backToPasses: "Back to passes",
  passNotice:
    "A pass is for people without a club membership. If you have an active or frozen membership, the pass will only start after it ends, and its days are not added to it.",
  intro: {
    title: "Complete your order",
    lead: "Review the summary, then enter your name, mobile and email to reserve the order. No payment at this step.",
    /** معاينة الشراء (CHECKOUT_PREVIEW) بدل السطر أعلاه. */
    previewLead:
      "Preview for review: orders here are tests that aren't paid and don't reach the club. Don't enter your real details; use a test name, a mobile like 0500000000 and an email like name@example.com.",
  },
  summary: {
    title: "Order summary",
    subtotal: "Subtotal before discount",
    discount: "Discount",
    total: "Total incl. VAT",
    vat: "Includes VAT {rate}%",
    couponDiscount: "Coupon {code}",
    startRule: {
      on_payment: "The membership starts on the day of payment.",
      on_first_visit: "The membership starts on your first visit to the club after payment.",
    },
    passStartRule: {
      on_payment: "The pass starts on the day of payment.",
      on_first_visit: "The pass starts on your first visit to the club after payment.",
    },
    couponNotCombinable:
      "Your coupon is valid, but the current offer saves you more, so only the offer was applied.",
    eligibilityAtConfirm: "Offer eligibility is checked when you confirm.",
    trust: {
      label: "Payment security",
      encryption: "Secure 256-bit SSL encryption",
      cards: "PCI-DSS certified card processing",
    },
  },
  options: {
    title: "Add-ons and coupon",
    addonsLegend: "Optional add-ons",
    coupon: "Discount coupon",
    couponHint: "Optional. Leave it empty if you don't have one.",
    apply: "Update summary",
    fixCoupon: "Fix or remove the coupon, then update the summary to continue.",
  },
  form: {
    title: "Your details",
    lead: "We reserve the order under your name and mobile, and contact you on it.",
    name: "Name",
    mobile: "Mobile number",
    mobileHint: "Saudi mobile, e.g. 05XXXXXXXX",
    email: "Email address",
    emailHint: "e.g. name@example.com",
    total: "Total on confirmation",
    submit: "Confirm order",
    pending: "Confirming your order…",
    errorSummary: "Please review the following, then confirm again:",
    priceChanged:
      "The order total has changed. Check the new total next to the button, then confirm again.",
    dataChanged: "Your details changed since the last attempt. Review them, then confirm again.",
    whatsappInstead: "Message us on WhatsApp",
    reload: "Reload the page",
    plansInstead: "Choose another membership",
    pay: {
      submit: "Pay {amount}",
      pending: "Opening the payment page…",
      errorSummary: "Check the following, then press “Pay” again:",
      priceChanged:
        "The order total has changed. Check the new amount on the pay button, then press it again.",
      dataChanged:
        "Your details changed since the last attempt. Check them, then press “Pay” again.",
    },
    /** مربع الموافقة: يظهر بعد نشر الشروط وسياسة الاسترجاع معًا */
    agreement: {
      /** {terms} و{returns} و{privacy}: أماكن الروابط */
      text: "I have read and agree to the {terms}, the {returns} and the {privacy}.",
      terms: "Terms and Conditions",
      returns: "Refund and Freeze Policy",
      privacy: "Privacy Policy",
    },
  },
  unavailable: {
    title: "Online purchase isn't available right now",
    lead: "We can't complete this order on the website at the moment. Message us on WhatsApp and we'll complete your membership with you.",
    action: "Subscribe on WhatsApp",
    problemTitle: "We couldn't prepare the order",
    restart: "Start again",
  },
  review: {
    pendingTitle: "Your order is reserved",
    pendingLead: "Keep your order number. We'll complete the payment with you on WhatsApp.",
    expiredTitle: "This order has expired",
    expiredLead:
      "The order wasn't paid before its deadline. Start a new order at the current prices.",
    paidTitle: "Your order is paid",
    paidLead: "Thank you. Message us on WhatsApp with your order number for any question.",
    closedTitle: "This order is closed",
    closedLead: "Message us on WhatsApp with your order number for any question.",
    reference: "Order number",
    buyer: "Buyer details",
    name: "Name",
    mobile: "Mobile",
    status: "Order status",
    statuses: {
      pending: "Awaiting payment",
      paid: "Paid",
      expired: "Expired",
      closed: "Closed",
    },
    expiresAt: "The payment deadline is {time}, club time.",
    lines: "Order details",
    includes: "Includes",
    nextTitle: "Next step",
    paymentUnavailable:
      "Online payment isn't available yet. Send your order number on WhatsApp and we'll complete the payment with you before the deadline.",
    whatsapp: "Send the order number on WhatsApp",
    whatsappMessage: "Hello, I'd like to complete the payment for my order {reference}.",
    /** معاينة الشراء (CHECKOUT_PREVIEW): بدل خطوة الدفع عبر واتساب برقم الطلب. */
    previewNotice:
      "This is a test order on the preview version: it isn't paid and doesn't reach the club. To actually join, message us on WhatsApp.",
    startAgain: "Start a new order",
    annualPerks: {
      current:
        "Your current membership is annual. Once you pay, the new membership starts on the payment day with your remaining days added, and the annual store perks stop that day.",
      possible:
        "If you have an active annual membership: once you pay, the new membership starts on the payment day with your remaining days added, and the annual store perks stop that day.",
    },
  },
  errors: {
    "buyer.name_too_short": "Enter your name, at least two letters.",
    "buyer.name_too_long": "The name is longer than allowed. Shorten it.",
    "buyer.name_invalid": "Enter your name using letters.",
    "buyer.email_required": "Enter your email address.",
    "buyer.email_invalid": "Enter a valid email address, e.g. name@example.com.",
    "mobile.invalid_characters": "Use digits only for the mobile number, e.g. 05XXXXXXXX.",
    "mobile.not_saudi_mobile": "Enter a valid Saudi mobile number, e.g. 05XXXXXXXX.",
    "coupon.invalid_format": "Invalid coupon format: English letters and digits only.",
    "coupon.rejected": "This coupon can't be used for this order. Check it or remove it.",
    "coupon.throttled":
      "We couldn't check the coupon right now because of too many attempts. Wait a little and try again, or remove it to continue.",
    "promotion.ended": "This coupon has expired.",
    "promotion.exhausted": "This coupon has no uses left.",
    "promotion.customer_limit_reached":
      "You've already used this coupon the allowed number of times.",
    "promotion.audience_mismatch": "This coupon isn't available to you.",
    "promotion.audience_unverified":
      "Your eligibility for this coupon is checked when you confirm.",
    "promotion.not_applicable": "This coupon doesn't apply to this order.",
    "cart.product_unavailable": "This membership or one of its add-ons is no longer for sale.",
    "cart.addon_not_attachable": "One of the add-ons can't be added to this membership.",
    "cart.addon_duplicate": "You chose the same add-on more than once.",
    "cart.too_many_addons": "Too many add-ons for one order.",
    "cart.addon_requires_membership": "Add-ons can only be bought with a membership.",
    "cart.zero_total": "An order can't have a zero total.",
    "cart.amount_out_of_range": "The order total is outside the allowed range.",
    "pass.live_membership":
      "You already have a club membership, and a pass is for people without one. Renew your plan from the memberships page or message us on WhatsApp.",
    "service.member_phone":
      "The member price is for the mobile number on your account. Enter that number, or sign out and buy at the listed price.",
    "service.not_ready":
      "This package can't be bought right now. Message us on WhatsApp for what is available.",
    "order.too_many_pending":
      "You have orders awaiting payment. Complete them first or message us on WhatsApp.",
    "checkout.throttled":
      "Too many attempts in a short time. Wait a few minutes and try again, or message us on WhatsApp.",
    "policy.undecided":
      "Online purchase isn't available for this order right now. Message us on WhatsApp.",
    "checkout.agreement_required": "Agree to the terms and the refund policy to continue.",
    ...contractEn.errors,
    ...installmentsEn.errors,
    "form.invalid": "We couldn't read the form. Refresh the page and try again.",
    "form.generic": "We couldn't complete the order. Try again or message us on WhatsApp.",
  },
};
