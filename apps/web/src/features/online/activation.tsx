"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { activate } from "@/server/online/auth-actions";

const PROOF_LENGTH = 43;

function subscribe(callback: () => void) {
  window.addEventListener("hashchange", callback);
  return () => {
    window.removeEventListener("hashchange", callback);
  };
}

export function Activation({ label }: { label: string }) {
  const proof = useSyncExternalStore(
    subscribe,
    () => location.hash.slice(1),
    () => "",
  );
  const valid = proof.length === PROOF_LENGTH;

  return (
    <form action={activate} className="mo-form">
      <input type="hidden" name="proof" value={proof} />
      <button className="mo-primary" disabled={!valid}>
        {label}
      </button>
      {!valid && (
        <p className="mo-meta" role="alert">
          تعذّر قراءة رمز التفعيل من الرابط (قد يكون تطبيق البريد اختصره).{" "}
          <Link className="mo-link" href="/online/sign-in">
            اطلب رابط دخول جديد الآن
          </Link>
        </p>
      )}
    </form>
  );
}
