import { describe, expect, it } from 'vitest'
import { ar } from './ar'
import { en } from './en'

const holes = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort()

describe('dictionaries', () => {
  it('have the same keys, none empty, with the same placeholders', () => {
    expect(Object.keys(ar).sort()).toEqual(Object.keys(en).sort())
    for (const key of Object.keys(en) as (keyof typeof en)[]) {
      expect(ar[key], key).not.toBe('')
      expect(holes(ar[key]), key).toEqual(holes(en[key]))
    }
  })
})
