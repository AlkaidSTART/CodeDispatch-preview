import { ArrowsClockwiseIcon, CheckIcon } from '@phosphor-icons/react'
import { Button, Dialog, Field } from '../../../components/ui'
import { DEFAULT_PURPOSES, purposeLabel } from '../model'
import type { CandidateRow, Provider, Purpose } from '../types'

interface RepositoryScanDialogProps {
  open: boolean
  providers: Provider[]
  scanProvider: string
  candidates: CandidateRow[]
  scanning: boolean
  saving: boolean
  onClose: () => void
  onProviderChange: (provider: string) => void
  onRescan: () => void
  onToggleCandidate: (path: string) => void
  onTogglePurpose: (path: string, purpose: Purpose) => void
  onSelectUnregistered: () => void
  onClearSelection: () => void
  onRegister: () => void
}

export function RepositoryScanDialog({
  open,
  providers,
  scanProvider,
  candidates,
  scanning,
  saving,
  onClose,
  onProviderChange,
  onRescan,
  onToggleCandidate,
  onTogglePurpose,
  onSelectUnregistered,
  onClearSelection,
  onRegister,
}: RepositoryScanDialogProps) {
  const selectedCount = candidates.filter(
    (candidate) => candidate.selected,
  ).length
  const registeredCount = candidates.filter(
    (candidate) => candidate.registered,
  ).length
  const selectedProvider = providers.find(
    (item) => item.provider === scanProvider,
  )

  return (
    <Dialog
      open={open}
      title="扫描平台仓库"
      description="已登记仓库默认不勾选；选择后可更新元数据和用途。"
      onClose={onClose}
      maxWidth="3xl"
    >
      <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-end">
        <Field label="扫描平台" className="min-w-0 flex-1">
          <select
            value={scanProvider}
            onChange={(event) => onProviderChange(event.target.value)}
            className="w-full rounded-lg border border-neutral-200 bg-white px-3 py-2 text-[13px]"
          >
            {providers.map((item) => (
              <option
                key={item.provider}
                value={item.provider}
                disabled={!item.connected}
              >
                {item.name}
                {item.connected ? '' : ' · 未连接'}
              </option>
            ))}
          </select>
        </Field>
        <Button
          variant="secondary"
          disabled={scanning || !selectedProvider?.connected}
          leadingIcon={<ArrowsClockwiseIcon size={14} />}
          onClick={onRescan}
        >
          {scanning ? '正在扫描…' : '重新扫描'}
        </Button>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#FAFAFA] px-3.5 py-2.5 text-[12px] text-neutral-500">
        <span>
          共 {candidates.length} 个仓库 · 已登记 {registeredCount} 个 · 已选{' '}
          {selectedCount} 个
        </span>
        <span className="flex gap-3">
          <button
            type="button"
            onClick={onSelectUnregistered}
            className="font-medium text-neutral-700 hover:text-neutral-950"
          >
            全选未登记
          </button>
          <button
            type="button"
            onClick={onClearSelection}
            className="font-medium text-neutral-700 hover:text-neutral-950"
          >
            清空选择
          </button>
        </span>
      </div>

      <div className="mt-3 max-h-[45vh] overflow-y-auto rounded-xl border border-neutral-200">
        {scanning ? (
          <p className="px-4 py-10 text-center text-[12.5px] text-neutral-500">
            正在分页读取平台仓库…
          </p>
        ) : candidates.length ? (
          <div className="divide-y divide-neutral-100">
            {candidates.map((candidate) => (
              <div
                key={candidate.provider_project_id}
                className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center"
              >
                <label className="flex min-w-0 flex-1 cursor-pointer items-start gap-3">
                  <input
                    type="checkbox"
                    checked={candidate.selected}
                    onChange={() => onToggleCandidate(candidate.project_path)}
                    aria-label={`选择 ${candidate.name}`}
                    className="mt-1 h-4 w-4 shrink-0 rounded border-neutral-300 accent-neutral-950"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="flex min-w-0 flex-wrap items-center gap-2">
                      <span className="min-w-0 truncate text-[13px] font-medium text-neutral-900">
                        {candidate.name}
                      </span>
                      {candidate.registered ? (
                        <span className="shrink-0 rounded-md border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[10.5px] text-emerald-700">
                          已登记
                        </span>
                      ) : null}
                    </span>
                    <span className="mt-0.5 block truncate font-mono text-[11px] text-neutral-500">
                      {candidate.project_path}
                      {candidate.default_branch
                        ? ` · ${candidate.default_branch}`
                        : ''}
                    </span>
                    {candidate.description ? (
                      <span className="mt-0.5 block truncate text-[11.5px] text-neutral-400">
                        {candidate.description}
                      </span>
                    ) : null}
                  </span>
                </label>
                <div className="flex shrink-0 flex-wrap gap-2 pl-7 sm:justify-end sm:pl-0">
                  {DEFAULT_PURPOSES.map((purpose) => {
                    const checked = candidate.purposes.includes(purpose)
                    return (
                      <label
                        key={purpose}
                        className="inline-flex items-center gap-1.5 rounded-md border border-neutral-200 px-2 py-1 text-[11px] text-neutral-600"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={
                            !candidate.selected ||
                            (checked && candidate.purposes.length === 1)
                          }
                          onChange={() =>
                            onTogglePurpose(candidate.project_path, purpose)
                          }
                          aria-label={`${candidate.name} ${purposeLabel(purpose)}`}
                          className="h-3.5 w-3.5 rounded border-neutral-300 accent-neutral-950"
                        />
                        {purposeLabel(purpose)}
                      </label>
                    )
                  })}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="px-4 py-10 text-center text-[12.5px] text-neutral-500">
            当前平台没有可扫描仓库。
          </p>
        )}
      </div>

      <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="secondary" onClick={onClose}>
          取消
        </Button>
        <Button
          disabled={saving || scanning || selectedCount === 0}
          leadingIcon={<CheckIcon size={14} weight="bold" />}
          onClick={onRegister}
        >
          {saving ? '正在保存…' : `登记选中（${selectedCount}）`}
        </Button>
      </div>
    </Dialog>
  )
}
