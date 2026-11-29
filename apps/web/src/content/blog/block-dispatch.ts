import type { Block } from "./types";

/**
 * معالج لكل نوع كتلة، والنوع يفرض أن لكل نوع معالجه (نوع جديد بلا معالج خطأ ترجمة). يغني عن تبديل
 * طويل يتجاوز حد التعقيد كلما زادت الكتل.
 */
export type BlockHandlers<R> = {
  readonly [K in Block["type"]]: (block: Extract<Block, { readonly type: K }>) => R;
};

export function onBlock<R>(block: Block, handlers: BlockHandlers<R>): R {
  // المعالج المختار يطابق نوع الكتلة نفسها: TypeScript لا يربط الاثنين في فهرسة واحدة
  const handler = handlers[block.type] as (value: Block) => R;
  return handler(block);
}
