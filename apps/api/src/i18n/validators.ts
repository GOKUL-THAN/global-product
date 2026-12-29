import { ValidateBy, ValidationOptions } from 'class-validator';

export const isTimeZone = (v: unknown) => {
  if (typeof v !== 'string' || !v || v.length > 60) return false;
  try { new Intl.DateTimeFormat('en', { timeZone: v }); return true; } catch { return false; }
};
export const IsZone = (options?: ValidationOptions) =>
  ValidateBy({ name: 'isTimeZone', validator: { validate: isTimeZone, defaultMessage: () => 'Unknown time zone' } }, options);
