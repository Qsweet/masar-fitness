/** English text of the unfinished-order reminder. Same placeholders as `recovery-ar.ts`. */
export const recoveryEn = {
  message:
    "Hi {name}, your Masar Al-Abtal order ({reference}) for {total} is still awaiting payment.\nComplete your membership here:\n{link}",
  expiredMessage:
    "Hi {name}, your Masar Al-Abtal order ({reference}) was not completed and has expired.\nYou can start a new order at the current price here:\n{link}",
  total: "{amount} SAR",
} as const;
