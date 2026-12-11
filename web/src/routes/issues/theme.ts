export interface BadgeTone {
  badge: string
  dot: string
}

export interface WaveTheme {
  column: string
  columnOver: string
  waveBadge: string
  dot: string
  countText: string
  cardAccent: string
  inputFocus: string
  addButton: string
}

const NEUTRAL_BADGE_TONE: BadgeTone = {
  badge: 'border-neutral-200/90 bg-neutral-50/90 text-neutral-600',
  dot: 'bg-neutral-400',
}

const PROVIDER_TONES: Record<string, BadgeTone> = {
  gitlab: {
    badge: 'border-orange-200/80 bg-orange-50/80 text-orange-700',
    dot: 'bg-orange-400',
  },
  github: {
    badge: 'border-indigo-200/80 bg-indigo-50/80 text-indigo-700',
    dot: 'bg-indigo-400',
  },
  gitee: {
    badge: 'border-rose-200/80 bg-rose-50/80 text-rose-700',
    dot: 'bg-rose-400',
  },
}

const ISSUE_STATE_TONES: Record<string, BadgeTone> = {
  open: {
    badge: 'border-emerald-200/80 bg-emerald-50/80 text-emerald-700',
    dot: 'bg-emerald-400',
  },
  opened: {
    badge: 'border-emerald-200/80 bg-emerald-50/80 text-emerald-700',
    dot: 'bg-emerald-400',
  },
  closed: {
    badge: 'border-slate-200/90 bg-slate-50/90 text-slate-600',
    dot: 'bg-slate-400',
  },
  merged: {
    badge: 'border-purple-200/80 bg-purple-50/80 text-purple-700',
    dot: 'bg-purple-400',
  },
}

const PLAN_STATUS_TONES: Record<string, BadgeTone> = {
  DRAFT: {
    badge: 'border-sky-200/80 bg-sky-50/85 text-sky-700',
    dot: 'bg-sky-400',
  },
  PENDING_APPROVAL: {
    badge: 'border-amber-200/80 bg-amber-50/85 text-amber-700',
    dot: 'bg-amber-400',
  },
  RUNNING: {
    badge: 'border-violet-200/80 bg-violet-50/85 text-violet-700',
    dot: 'bg-violet-400',
  },
  PARTIAL_MERGED: {
    badge: 'border-teal-200/80 bg-teal-50/85 text-teal-700',
    dot: 'bg-teal-400',
  },
  COMPLETED: {
    badge: 'border-emerald-200/80 bg-emerald-50/85 text-emerald-700',
    dot: 'bg-emerald-400',
  },
  CANCELLED: {
    badge: 'border-rose-200/80 bg-rose-50/80 text-rose-600',
    dot: 'bg-rose-300',
  },
}

const SAVE_STATE_TONES = {
  locked: {
    badge: 'border-amber-200/80 bg-amber-50/80 text-amber-700',
    dot: 'bg-amber-400',
  },
  dirty: {
    badge: 'border-orange-200/80 bg-orange-50/80 text-orange-700',
    dot: 'bg-orange-400',
  },
  saved: {
    badge: 'border-emerald-200/80 bg-emerald-50/80 text-emerald-700',
    dot: 'bg-emerald-400',
  },
} satisfies Record<'locked' | 'dirty' | 'saved', BadgeTone>

const WAVE_THEMES: readonly WaveTheme[] = [
  {
    column: 'border-sky-200/75 bg-sky-50/40',
    columnOver: 'border-sky-400 bg-sky-50/85 ring-2 ring-sky-200/60',
    waveBadge: 'border-sky-200/80 bg-white/90 text-sky-700',
    dot: 'bg-sky-400',
    countText: 'text-sky-700/70',
    cardAccent: 'border-sky-100/90 border-l-[3px] border-l-sky-300',
    inputFocus: 'focus:border-sky-300',
    addButton:
      'border-sky-200/90 bg-white/80 text-sky-700 hover:border-sky-300 hover:bg-sky-50/60 hover:text-sky-800',
  },
  {
    column: 'border-violet-200/75 bg-violet-50/40',
    columnOver: 'border-violet-400 bg-violet-50/85 ring-2 ring-violet-200/60',
    waveBadge: 'border-violet-200/80 bg-white/90 text-violet-700',
    dot: 'bg-violet-400',
    countText: 'text-violet-700/70',
    cardAccent: 'border-violet-100/90 border-l-[3px] border-l-violet-300',
    inputFocus: 'focus:border-violet-300',
    addButton:
      'border-violet-200/90 bg-white/80 text-violet-700 hover:border-violet-300 hover:bg-violet-50/60 hover:text-violet-800',
  },
  {
    column: 'border-teal-200/75 bg-teal-50/40',
    columnOver: 'border-teal-400 bg-teal-50/85 ring-2 ring-teal-200/60',
    waveBadge: 'border-teal-200/80 bg-white/90 text-teal-700',
    dot: 'bg-teal-400',
    countText: 'text-teal-700/70',
    cardAccent: 'border-teal-100/90 border-l-[3px] border-l-teal-300',
    inputFocus: 'focus:border-teal-300',
    addButton:
      'border-teal-200/90 bg-white/80 text-teal-700 hover:border-teal-300 hover:bg-teal-50/60 hover:text-teal-800',
  },
  {
    column: 'border-rose-200/75 bg-rose-50/40',
    columnOver: 'border-rose-400 bg-rose-50/85 ring-2 ring-rose-200/60',
    waveBadge: 'border-rose-200/80 bg-white/90 text-rose-700',
    dot: 'bg-rose-400',
    countText: 'text-rose-700/70',
    cardAccent: 'border-rose-100/90 border-l-[3px] border-l-rose-300',
    inputFocus: 'focus:border-rose-300',
    addButton:
      'border-rose-200/90 bg-white/80 text-rose-700 hover:border-rose-300 hover:bg-rose-50/60 hover:text-rose-800',
  },
  {
    column: 'border-amber-200/75 bg-amber-50/40',
    columnOver: 'border-amber-400 bg-amber-50/85 ring-2 ring-amber-200/60',
    waveBadge: 'border-amber-200/80 bg-white/90 text-amber-700',
    dot: 'bg-amber-400',
    countText: 'text-amber-700/70',
    cardAccent: 'border-amber-100/90 border-l-[3px] border-l-amber-300',
    inputFocus: 'focus:border-amber-300',
    addButton:
      'border-amber-200/90 bg-white/80 text-amber-700 hover:border-amber-300 hover:bg-amber-50/60 hover:text-amber-800',
  },
]

const LABEL_TONES: readonly string[] = [
  'border-sky-200/75 bg-sky-50/75 text-sky-700',
  'border-violet-200/75 bg-violet-50/75 text-violet-700',
  'border-teal-200/75 bg-teal-50/75 text-teal-700',
  'border-rose-200/75 bg-rose-50/75 text-rose-700',
  'border-amber-200/75 bg-amber-50/75 text-amber-700',
]

export function getProviderTone(provider: string): BadgeTone {
  return PROVIDER_TONES[provider.trim().toLowerCase()] ?? NEUTRAL_BADGE_TONE
}

export function getIssueStateTone(state: string): BadgeTone {
  return ISSUE_STATE_TONES[state.trim().toLowerCase()] ?? NEUTRAL_BADGE_TONE
}

export function getPlanStatusTone(status: string): BadgeTone {
  return PLAN_STATUS_TONES[status.trim().toUpperCase()] ?? NEUTRAL_BADGE_TONE
}

export function getSaveStateTone(
  editable: boolean,
  hasChanges: boolean,
): BadgeTone {
  if (!editable) return SAVE_STATE_TONES.locked
  return hasChanges ? SAVE_STATE_TONES.dirty : SAVE_STATE_TONES.saved
}

export function getWaveTheme(wave: number): WaveTheme {
  const safeIndex =
    (((Math.max(1, Math.floor(wave)) - 1) % WAVE_THEMES.length) +
      WAVE_THEMES.length) %
    WAVE_THEMES.length
  return WAVE_THEMES[safeIndex]
}

export function getLabelTone(label: string): string {
  let hash = 0
  for (let i = 0; i < label.length; i += 1) {
    hash = (hash * 31 + label.charCodeAt(i)) >>> 0
  }
  return LABEL_TONES[hash % LABEL_TONES.length]
}
