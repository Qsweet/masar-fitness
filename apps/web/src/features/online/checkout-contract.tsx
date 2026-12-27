import { useEffect, useRef, type ReactNode } from "react";
import { MAX_NAME_INPUT_LENGTH } from "@/config/checkout";
import { CONTRACT_ROUTES } from "@/config/routes";
import type { OnlineCheckoutState } from "@/server/online/checkout-state";
import type { CheckoutLabels } from "./checkout-labels";

/** عقد يلا ستارت كما رسمه الخادم: النص ونسخته من القراءة نفسها. */
export interface YallaContractView {
  readonly version: string;
  readonly body: ReactNode;
}

interface Props {
  readonly contract: YallaContractView;
  readonly state: OnlineCheckoutState;
  readonly labels: CheckoutLabels["contract"];
}

const HINT_ID = "online-signature-hint";
const ERROR_IDS = { signature: "online-signature-problem", contract: "online-contract-problem" };

function Problem({
  field,
  state,
  labels,
}: Pick<Props, "state" | "labels"> & { readonly field: "signature" | "contract" }) {
  const reason = state.contractErrors[field];
  const text = Object.entries(labels.errors).find(([key]) => key === reason)?.[1];
  return text === undefined ? null : (
    <p id={ERROR_IDS[field]} className="mo-notice" role="alert">
      {text}
    </p>
  );
}

function SignatureFields({ contract, state, labels }: Props) {
  const { signature: signatureError, contract: consentError } = state.contractErrors;
  const name = useRef<HTMLInputElement>(null);
  const consent = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (signatureError !== undefined) name.current?.focus();
    else if (consentError !== undefined) consent.current?.focus();
  }, [state, signatureError, consentError]);
  return (
    <>
      <Problem field="signature" state={state} labels={labels} />
      <label>
        {labels.signature}
        <input
          ref={name}
          type="text"
          name="signature"
          autoComplete="off"
          maxLength={MAX_NAME_INPUT_LENGTH}
          defaultValue={state.values.signature}
          required
          aria-invalid={signatureError === undefined ? undefined : true}
          aria-describedby={
            signatureError === undefined ? HINT_ID : `${HINT_ID} ${ERROR_IDS.signature}`
          }
        />
      </label>
      <p id={HINT_ID} className="mo-meta">
        {labels.signatureHint}
      </p>
      <Problem field="contract" state={state} labels={labels} />
      <label className="mo-tick">
        <input
          // نص آخر بلا إعادة تحميل: مربع جديد غير محدد
          key={contract.version}
          ref={consent}
          type="checkbox"
          name="contractConsent"
          value="yes"
          required
          aria-invalid={consentError === undefined ? undefined : true}
          aria-describedby={consentError === undefined ? undefined : ERROR_IDS.contract}
        />
        <span>{labels.consent}</span>
      </label>
    </>
  );
}

/** عقد يلا ستارت في صفحة الدفع: نصه مفتوحًا داخل إطار يُمرَّر ويُطوى، ثم التوقيع والموافقة. */
export function ContractSection({ contract, state, labels }: Props) {
  return (
    <section aria-labelledby="online-contract-title" className="mo-contract">
      <h3 id="online-contract-title">{labels.title}</h3>
      <input type="hidden" name="contractVersion" value={contract.version} />
      <details open className="mo-terms">
        <summary>{labels.read}</summary>
        <div
          tabIndex={0}
          role="region"
          aria-label={labels.read}
          className="mo-contract-text"
          data-testid="contract-text"
        >
          {contract.body}
        </div>
      </details>
      <a href={CONTRACT_ROUTES.yalla} target="_blank" rel="noopener">
        {labels.openPage}
      </a>
      <SignatureFields contract={contract} state={state} labels={labels} />
    </section>
  );
}
