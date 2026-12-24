/** تنبيهات شحن المحفظة في سجل التدقيق (`openTopupAlert`): حدث لكل نوع حادثة قد يفتحها الشحن. */
export const walletAuditActionsAr = {
  "wallet.admin_credited": "أُضيف رصيد من الإدارة",
  wallet_topup_provider_reversed: "عكس المزوّد دفعة شحن محفظة، والرصيد لم يتغير",
  wallet_topup_order_already_paid: "دفعة ثانية على شحن محفظة سُوّي",
  wallet_topup_amount_mismatch: "مبلغ مدفوع لا يطابق شحن المحفظة، ولم يُضف",
  wallet_topup_currency_mismatch: "عملة لا تطابق شحن المحفظة، ولم يُضف",
  wallet_topup_coupon_applied_by_provider: "خصم طبّقه المزوّد على شحن محفظة، ولم يُضف",
  wallet_topup_unknown_reference: "مرجع لا يطابق شحن المحفظة، ولم يُضف",
} as const;

export const walletAuditDetailsAr = {
  topupId: "الشحن",
  providerStatus: "الحالة عند المزوّد",
  providerSessionId: "جلسة الدفع",
} as const;
