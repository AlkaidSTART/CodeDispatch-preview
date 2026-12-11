import { describe, expect, it } from 'vitest'
import {
  getIssueStateTone,
  getLabelTone,
  getPlanStatusTone,
  getProviderTone,
  getSaveStateTone,
  getWaveTheme,
} from './theme'

describe('issues macaron theme helpers', () => {
  it('returns distinct macaron tones for supported providers and neutral fallback', () => {
    const gitlab = getProviderTone('gitlab')
    const github = getProviderTone('GitHub')
    const gitee = getProviderTone('GITEE')
    const unknown = getProviderTone('bitbucket')

    expect(gitlab.badge).not.toBe(github.badge)
    expect(github.badge).not.toBe(gitee.badge)
    expect(gitlab.badge).not.toBe(gitee.badge)
    expect(unknown.badge).toContain('neutral')
  })

  it('maps issue source states including opened/closed/merged and fallback', () => {
    expect(getIssueStateTone('open').badge).toBe(
      getIssueStateTone('opened').badge,
    )
    expect(getIssueStateTone('open').badge).toContain('emerald')
    expect(getIssueStateTone('closed').badge).toContain('slate')
    expect(getIssueStateTone('merged').badge).toContain('purple')
    expect(getIssueStateTone('unknown').badge).toContain('neutral')
  })

  it('maps orchestration plan statuses to distinct macaron badges', () => {
    const statuses = [
      'DRAFT',
      'PENDING_APPROVAL',
      'RUNNING',
      'PARTIAL_MERGED',
      'COMPLETED',
      'CANCELLED',
    ]
    const badges = new Set(
      statuses.map((status) => getPlanStatusTone(status).badge),
    )

    expect(badges.size).toBe(statuses.length)
    expect(getPlanStatusTone('unknown').badge).toContain('neutral')
  })

  it('maps save state tones for locked, dirty, and saved states', () => {
    const locked = getSaveStateTone(false, false)
    const dirty = getSaveStateTone(true, true)
    const saved = getSaveStateTone(true, false)

    expect(locked.badge).toContain('amber')
    expect(dirty.badge).toContain('orange')
    expect(saved.badge).toContain('emerald')
  })

  it('cycles through 5 distinct macaron wave themes and clamps non-positive waves', () => {
    const waveThemes = [1, 2, 3, 4, 5].map((wave) => getWaveTheme(wave))
    const uniqueColumns = new Set(waveThemes.map((theme) => theme.column))

    expect(uniqueColumns.size).toBe(5)
    expect(getWaveTheme(6)).toEqual(getWaveTheme(1))
    expect(getWaveTheme(0)).toEqual(getWaveTheme(1))
    expect(getWaveTheme(-2)).toEqual(getWaveTheme(1))
  })

  it('returns deterministic macaron label tones', () => {
    const toneA = getLabelTone('backend')
    const toneB = getLabelTone('backend')

    expect(toneA).toBe(toneB)
    expect(toneA).toContain('border-')
  })
})
