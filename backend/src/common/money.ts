/**
 * All monetary amounts in StockFlow are stored as integer minor units
 * (e.g. kobo for NGN, cents for USD) to prevent IEEE-754 floating-point drift.
 */

export function assertMinorUnits(amountMinor: number, fieldName = "amount"): void {
  if (!Number.isSafeInteger(amountMinor) || amountMinor < 0) {
    throw new Error(
      `${fieldName} must be a non-negative safe integer in minor currency units (got ${amountMinor})`,
    );
  }
}

export function toMinorUnits(majorAmount: number): number {
  if (!Number.isFinite(majorAmount) || majorAmount < 0) {
    throw new Error(`Invalid major currency amount: ${majorAmount}`);
  }
  return Math.round(majorAmount * 100);
}

export function fromMinorUnits(amountMinor: number): number {
  assertMinorUnits(amountMinor);
  return amountMinor / 100;
}

export function formatMinorMoney(
  amountMinor: number,
  currencyCode = "NGN",
): string {
  assertMinorUnits(amountMinor);
  const major = amountMinor / 100;
  const code = currencyCode.toUpperCase();
  const locale = code === "NGN" ? "en-NG" : "en-US";

  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency: code,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(major);
}
