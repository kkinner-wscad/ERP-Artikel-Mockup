export const demoNumberStart = 100001;
export const importNumberStart = 200001;

export function erpNumberKey(number: string) {
  return number.trim().toLowerCase();
}

export function readErpNumber(value: unknown) {
  if (value == null) return undefined;
  if (typeof value === "string") return value.trim() || undefined;
  if (typeof value === "number" && Number.isSafeInteger(value)) return String(value);
  throw new Error("Die zugeordnete ERP-Nummer muss Text oder eine ganze Zahl sein.");
}

export function formatErpNumber(next: number) {
  if (!Number.isInteger(next) || next < demoNumberStart || next > 999999) {
    throw new Error("Der ERP-Nummernkreis ist ausgeschöpft.");
  }
  return String(next);
}
