"use client";

import Link from "next/link";
import { useSyncExternalStore, type ReactNode } from "react";
import { activate } from "@/server/online/auth-actions";

const PROOF_LENGTH = 43;

function subscribe(callback: () => void) {
  window.addEventListener("hashchange", callback);
  return () => {
    window.removeEventListener("hashchange", callback);
  };
}

const SIGN_IN_RETRY = { href: "/online/sign-in", label: "اطلب رابط دخول جديد الآن" };

/** `join`: موافقة على جمع مشتريات البريد، بنصها فوق الزر. رابط التجربة المجانية بإجرائه وصفحته. */
export function Activation({
  label,
  join,
  action = activate,
  retry = SIGN_IN_RETRY,
  children,
}: {
  readonly label: string;
  readonly join: string | null;
  readonly action?: (form: FormData) => Promise<void>;
  readonly retry?: { readonly href: string; readonly label: string };
  /** حقول قبل الزر تُرسل مع الرابط. */
  readonly children?: ReactNode;
}) {
  const proof = useSyncExternalStore<string | null>(
    subscribe,
    () => location.hash.slice(1).trim(),
    () => null,
  );
  const hydrated = proof !== null;
  const valid = hydrated && proof.length === PROOF_LENGTH;

  return (
    <form action={action} className="mo-form">
      <input type="hidden" name="proof" value={proof ?? ""} />
      {join !== null && (
        <>
          <p className="mo-meta">{join}</p>
          <input type="hidden" name="join" value="yes" />
        </>
      )}
      {children}
      <button className="mo-primary" disabled={!valid}>
        {label}
      </button>
      {hydrated && !valid && (
        <p className="mo-meta" role="alert">
          تعذّر قراءة رمز التفعيل من الرابط (قد يكون تطبيق البريد اختصره).{" "}
          <Link className="mo-link" href={retry.href}>
            {retry.label}
          </Link>
        </p>
      )}
    </form>
  );
}
