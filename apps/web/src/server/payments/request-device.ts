import "server-only";
import { headers } from "next/headers";

const MOBILE_AGENT = /Mobi|Android|iPhone|iPad|iPod/iu;

/** نوع الجهاز من ترويسات الطلب، أو undefined إن لم يعرّف المتصفح نفسه. لا يُخزَّن ولا يُسجَّل. */
export function isMobileRequest(list: Pick<Headers, "get">): boolean | undefined {
  const hint = list.get("sec-ch-ua-mobile");
  if (hint === "?1") return true;
  if (hint === "?0") return false;
  const agent = list.get("user-agent") ?? "";
  return agent === "" ? undefined : MOBILE_AGENT.test(agent);
}

export async function requestIsMobile(): Promise<boolean | undefined> {
  return isMobileRequest(await headers());
}
