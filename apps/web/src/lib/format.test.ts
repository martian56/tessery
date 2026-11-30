import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fmtMs, fmtNum, fmtUsd, pct, timeAgo } from './format'

describe('timeAgo', () => {
  const now = new Date('2026-11-30T12:00:00Z').getTime()
  beforeEach(() => vi.useFakeTimers({ now }))
  afterEach(() => vi.useRealTimers())

  it('says just now for the last minute', () => {
    expect(timeAgo(now - 30_000)).toBe('just now')
  })

  it('counts minutes, hours and days', () => {
    expect(timeAgo(now - 5 * 60_000)).toBe('5m ago')
    expect(timeAgo(now - 3 * 3_600_000)).toBe('3h ago')
    expect(timeAgo(now - 2 * 86_400_000)).toBe('2d ago')
  })
})

describe('number formatting', () => {
  it('shortens large numbers', () => {
    expect(fmtNum(2_500_000)).toBe('2.5M')
    expect(fmtNum(1_200)).toBe('1.2k')
    expect(fmtNum(42.4)).toBe('42')
    expect(fmtNum(3.14)).toBe('3.1')
  })

  it('switches to seconds from one second up', () => {
    expect(fmtMs(250.4)).toBe('250ms')
    expect(fmtMs(1_500)).toBe('1.50s')
  })

  it('formats money and percentages', () => {
    expect(fmtUsd(1234.6)).toBe(`$${(1235).toLocaleString()}`)
    expect(pct(12.345)).toBe('12.3%')
    expect(pct(50, 0)).toBe('50%')
  })
})
