import { createContext, useContext } from 'react'
import { ar } from './ar'
import { en, type Key } from './en'

export type Lang = 'en' | 'ar'
export const dictionaries: Record<Lang, Record<Key, string>> = { en, ar }

export const firstLang = (stored: string | null, preferred: string): Lang =>
  stored === 'en' || stored === 'ar' ? stored : preferred.startsWith('ar') ? 'ar' : 'en'

/** Everything that depends on the language. Digits are Western in both. */
export function words(lang: Lang) {
  const locale = lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB'
  const t = (key: Key, values: Record<string, string | number> = {}) =>
    dictionaries[lang][key].replace(/\{(\w+)\}/g, (_, name) => String(values[name]))
  const number = (value: number, signed = false, digits = 1) =>
    // A left-to-right isolate keeps a minus sign in front of its number inside Arabic text.
    `\u2066${new Intl.NumberFormat(locale, { maximumFractionDigits: digits, signDisplay: signed ? 'exceptZero' : 'auto' }).format(value)}\u2069`
  return {
    lang,
    t,
    number,
    /** A figure with its unit, kept left to right. */
    amount: (value: number | null | undefined, unit: string, signed = false) =>
      value == null ? t('noData') : `\u2066${number(value, signed)} ${unit}\u2069`,
    /** Unit symbols, names and lists of codes stay left to right inside Arabic text. */
    ltr: (text: string) => `\u2066${text}\u2069`,
    // The word joiner keeps the two years on one line.
    span: (from: number, to: number) => `\u2066${from}–\u2060${to}\u2069`,
    period: (period: string) =>
      /^\d+$/.test(period)
        ? new Intl.DateTimeFormat(locale, { month: 'long', timeZone: 'UTC' }).format(Date.UTC(2000, +period - 1, 15))
        : t(period as Key),
    name: (thing: { name_en: string; name_ar: string }) => (lang === 'ar' ? thing.name_ar : thing.name_en),
    date: (iso: string) => new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(new Date(iso)),
  }
}

export type Words = ReturnType<typeof words>
export const I18n = createContext<Words>(words('en'))
export const useWords = () => useContext(I18n)
