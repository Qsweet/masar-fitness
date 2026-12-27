import type { contractAr } from "./contract-ar";
import type { Widen } from "./widen";

export const contractEn: Widen<typeof contractAr> = {
  titles: { club: "Membership contract", yalla: "Yalla Start contract" },
  metaDescription: "The Masar Al-Abtal membership contract.",
  form: {
    read: "Full contract text",
    openPage: "Open the contract on its own page",
    signature: "Your full name (your electronic signature)",
    signatureHint: "First and family name. Typing it here signs the contract.",
    consent:
      "I have read and agree to the contract, and I sign it electronically with my name typed above.",
  },
  errors: {
    "contract.signature_required":
      "Type your full name to sign the contract: first and family name.",
    "contract.signature_invalid": "Type your signature name in letters, up to 120 characters.",
    "contract.consent_required": "Tick the contract agreement to continue.",
    "contract.text_changed":
      "The contract changed while you were filling in your details. Read it as it is now, then agree again.",
  },
  existing: {
    notice:
      "This order already exists, so we did not create a second one. Its contract is signed as “{name}”. If the name is wrong, contact us and we will help.",
    contact: "Contact us about the name",
  },
  copy: {
    open: "View the signed contract",
    lead: "Your copy of the contract you signed with this order, as it was when you signed.",
    order: "Order number",
    signer: "Signed electronically by",
    signedAt: "Signed at",
    version: "Contract version",
    unpaid: "This order is not paid at the moment.",
    print: "Print or save PDF",
    back: "Back to the order",
    others: "Your other contracts",
  },
};
