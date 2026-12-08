/** Payment types, stored in the database and exported as this exact text. */
export const PAYMENT_TYPES = ['No Charge', 'Cash', 'Card', 'Cheque', 'Invoice'] as const;

export type PaymentType = (typeof PAYMENT_TYPES)[number];

/** Default payment type on first use. */
export const INITIAL_PAYMENT_TYPE: PaymentType = 'Cash';

export function isPaymentType(value: unknown): value is PaymentType {
  return typeof value === 'string' && (PAYMENT_TYPES as readonly string[]).includes(value);
}
