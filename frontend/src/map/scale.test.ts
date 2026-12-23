import { expect, test } from 'vitest'
import { binOf, diverging, sequential } from './scale'

test('a change with one sign still separates places; mixed signs stay around zero', () => {
  const warming = [1.12, 1.3, 1.47, 1.58, 1.75, 1.95]
  const scale = diverging(warming, 'dtas')
  expect(warming.map((v) => binOf(v, scale))).toEqual([0, 1, 2, 3, 4, 5])
  expect(diverging([-3, 4], 'dpr').colors).toHaveLength(7)
})

test('temperature steps follow the values, so a few hot places do not flatten the rest', () => {
  const values = [20.8, 20.9, 21.3, 21.3, 21.6, 21.9, 21.9, 22, 22.2, 23.3, 24.1, 26.4]
  const scale = sequential(values, 'heat')
  expect(new Set(values.map((v) => binOf(v, scale))).size).toBeGreaterThanOrEqual(5)
})
