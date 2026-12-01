"use client";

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
  return (
    <form action={activate} className="mo-form">
      <input type="hidden" name="proof" value={proof} />
      <button className="mo-primary" disabled={proof.length !== PROOF_LENGTH}>
        {label}
      </button>
    </form>
  );
}
