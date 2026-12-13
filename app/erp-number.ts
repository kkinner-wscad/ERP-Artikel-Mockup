export const demoNumberStart = 100001;
export const importNumberStart = 200001;

export function formatErpNumber(next: number) {
  if (!Number.isInteger(next) || next < demoNumberStart || next > 999999) {
    throw new Error("Der ERP-Nummernkreis ist ausgeschöpft.");
  }
  return String(next);
}
