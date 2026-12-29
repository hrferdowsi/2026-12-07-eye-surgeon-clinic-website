// (cr-11-T17, cr-11-63) The words of the phone field, one set for every form in each language
// (content/messages.md, "The phone field in three parts"). `{phone}` is the office's number: a
// link beside the field, its text in the summary.
import type { FieldErrorCode, FieldName } from '@clinic/shared/core'

export interface PhoneWords {
  legend: string
  /** Country, country code, number. */
  labels: readonly [string, string, string]
  /** The hint with Iran chosen, and with any other country. */
  iran: string
  elsewhere: string
  choose: string
  other: string
  /** Between the country and its code in the line under the row. */
  sep: string
  digits: string
  noCode: string
  /** (cr-11-T121, cr-11-70) The tick that remembers the country, the hint under it, and the hint
   *  while the country shown is a remembered one. */
  keep: readonly [string, string, string]
  /** Beside a number that is not a whole mobile number, on the forms that take only one. */
  mobile: string
  errors: Partial<Record<FieldName, Partial<Record<FieldErrorCode, string>>>>
}

/** Builds a language's set from its sentences. */
export function phoneWords(
  w: Omit<PhoneWords, 'errors' | 'mobile'> & {
    country: string
    noNumber: string
    whole: string
    /** Where only a mobile or a foreign number is taken. */
    mobile: string
    unknown: string
    mismatch: string
  },
): PhoneWords {
  const { country, noNumber, whole, mobile, unknown, mismatch, ...rest } = w
  return {
    ...rest,
    errors: {
      tel: { required: noNumber, digits: w.digits, invalid: whole },
      tel_cc: { required: w.noCode, invalid: unknown, mismatch },
      tel_country: { required: country, invalid: country },
    },
    mobile,
  }
}

/** The refusals of a form's phone field; `mobile` for one that takes no landline. */
export function phoneErrors(words: PhoneWords, mobile = false): PhoneWords['errors'] {
  const { errors, mobile: whole } = words
  return mobile ? { ...errors, tel: { ...errors.tel, invalid: whole } } : errors
}
