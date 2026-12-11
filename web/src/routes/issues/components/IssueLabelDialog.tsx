import { useState } from 'react'
import { Button, Dialog, Notice } from '../../../components/ui'
import type { IssueLabelInfo } from '../types'

interface IssueLabelDialogProps {
  issueTitle: string
  selected: string[]
  available: IssueLabelInfo[]
  onClose: () => void
  onSave: (labels: string[]) => Promise<void>
}

export function IssueLabelDialog({
  issueTitle,
  selected,
  available,
  onClose,
  onSave,
}: IssueLabelDialogProps) {
  const [selection, setSelection] = useState<Set<string>>(
    () => new Set(selected),
  )
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  function toggleLabel(name: string) {
    setSelection((current) => {
      const next = new Set(current)
      if (next.has(name)) next.delete(name)
      else next.add(name)
      return next
    })
  }

  async function save() {
    setSaving(true)
    setError('')
    try {
      await onSave(Array.from(selection))
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : '更新 Issue Labels 失败',
      )
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog
      open
      title="编辑 Issue Labels"
      description={`选择仓库已有的 Labels；保存后将整体替换“${issueTitle}”当前关联的 Labels。`}
      onClose={() => {
        if (!saving) onClose()
      }}
      maxWidth="3xl"
    >
      <div className="mt-5 space-y-4">
        {error ? <Notice tone="error">{error}</Notice> : null}
        <div className="max-h-80 divide-y divide-neutral-100 overflow-y-auto rounded-xl border border-neutral-200">
          {available.length ? (
            available.map((label) => (
              <label
                key={label.name}
                className="flex cursor-pointer items-start gap-3 px-4 py-3 hover:bg-neutral-50"
              >
                <input
                  type="checkbox"
                  aria-label={`选择 Label ${label.name}`}
                  checked={selection.has(label.name)}
                  disabled={saving}
                  onChange={() => toggleLabel(label.name)}
                  className="mt-1 h-4 w-4 shrink-0 rounded border-neutral-300"
                />
                <span className="min-w-0 flex-1">
                  <span className="flex min-w-0 items-center gap-2">
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full border border-black/10"
                      style={{ backgroundColor: label.color || '#d4d4d4' }}
                    />
                    <span className="truncate text-[13px] font-medium text-neutral-900">
                      {label.name}
                    </span>
                  </span>
                  {label.description ? (
                    <span className="mt-1 block truncate text-[11.5px] text-neutral-500">
                      {label.description}
                    </span>
                  ) : null}
                </span>
              </label>
            ))
          ) : (
            <p className="px-4 py-6 text-[12.5px] text-neutral-500">
              该仓库没有可用的 Label。
            </p>
          )}
        </div>
        <p className="text-[11.5px] text-neutral-500">
          已选择 {selection.size} 个 Label；不选择任何 Label 将清空当前关联。
        </p>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            取消
          </Button>
          <Button disabled={saving} onClick={() => void save()}>
            {saving ? '保存中…' : '保存 Labels'}
          </Button>
        </div>
      </div>
    </Dialog>
  )
}
