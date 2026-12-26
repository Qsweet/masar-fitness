import type { ReactElement } from "react";
import type { PayMethod } from "@/config/payments";
import { ApplePayLogo, MadaLogo, TabbyLogo, TamaraLogo } from "./payment-logos";
import type { PayView } from "./pay-view";
import fieldStyles from "./fields.module.css";
import styles from "./method-choice.module.css";

const NOTE_ID = "pay-method-note";

function CardLogos() {
  return (
    <span className={styles.logos}>
      <MadaLogo />
      <ApplePayLogo />
    </span>
  );
}

const LOGOS: Readonly<Record<PayMethod, () => ReactElement>> = {
  moyasar: CardLogos,
  tabby: TabbyLogo,
  tamara: TamaraLogo,
};

/**
 * طريقة الدفع داخل نموذج الشراء نفسه (القرار 176). طريقة مفعّلة واحدة: سطر بشعاراتها وحقل مخفي، بلا
 * اختيار وهمي. أكثر من طريقة: أزرار اختيار أصلية باسم `method` تعمل بلا JavaScript، والأولى مختارة.
 * الخادم يحكم بالتفعيل عند بدء الدفع؛ ما يُرسل هنا اختيار لا إذن.
 */
export function MethodChoice({
  view,
  selected,
}: {
  readonly view: PayView;
  /** ما اختاره المشتري في محاولته السابقة: يعود مع الخطأ كبقية ما أدخله. */
  readonly selected: PayMethod;
}) {
  const checked = view.methods.includes(selected) ? selected : view.methods[0];
  const [only] = view.methods;
  const single = view.methods.length === 1 && only !== undefined;
  return (
    <fieldset className={styles.group} aria-describedby={NOTE_ID}>
      <legend className={fieldStyles.title}>{view.title}</legend>
      {single ? (
        <p className={styles.single}>
          <input type="hidden" name="method" value={only} />
          <span className={fieldStyles.choiceName}>{view.names[only]}</span>
          <CardLogos />
        </p>
      ) : (
        view.methods.map((method) => {
          const Brand = LOGOS[method];
          return (
            <label key={method} className={fieldStyles.choice}>
              <input
                type="radio"
                name="method"
                value={method}
                defaultChecked={method === checked}
              />
              <span className={fieldStyles.choiceName}>{view.names[method]}</span>
              <Brand />
            </label>
          );
        })
      )}
      <p id={NOTE_ID} className={fieldStyles.hint}>
        {view.note}
      </p>
    </fieldset>
  );
}
