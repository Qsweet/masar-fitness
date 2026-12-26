export { PROMOTION_DISPLAY_STATES, promotionDisplayState } from "./display-state";
export type { PromotionDisplayState, PromotionStateFacts } from "./display-state";
export { checkPromotionEdit, promotionEditPolicy } from "./edit-policy";
export type { PromotionEditLock, PromotionEditPolicy, PromotionTerms } from "./edit-policy";
export {
  DISCOUNT_KINDS,
  PROMOTION_LIMITS,
  PROMOTION_SCOPE_KINDS,
  PROMOTION_TYPES,
  finalPriceDiscount,
  validatePromotionDraft,
} from "./promotion-draft";
export type {
  PromotionDraft,
  PromotionDraftContext,
  PromotionDraftInput,
  PromotionType,
} from "./promotion-draft";
export {
  PROMOTION_STATUS_ACTIONS,
  decidePromotionStatus,
  endsAtWhenEnded,
  isPromotionStatusAction,
} from "./transitions";
export type { PromotionStatusAction, PromotionStatusDecision } from "./transitions";
export { automaticZeroedProducts } from "./automatic-guard";
export type { AutomaticTerms, SellablePrice } from "./automatic-guard";
