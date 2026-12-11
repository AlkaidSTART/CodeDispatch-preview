import { useEffect, useRef, useState } from 'react'
import type { ChangeEvent, KeyboardEvent } from 'react'
import { Link } from '@tanstack/react-router'
import {
  ArrowUpIcon,
  BrainIcon,
  CaretDownIcon,
  CheckIcon,
  GitBranchIcon,
  KanbanIcon,
  PaperclipIcon,
  PlusIcon,
  ShieldCheckIcon,
  SparkleIcon,
  XIcon,
} from '@phosphor-icons/react'
import {
  APPROVAL_POLICIES,
  WORKBENCH_MODES,
  type ApprovalPolicyId,
  type WorkbenchAttachment,
  type WorkbenchContextItem,
  type WorkbenchModeId,
} from '../types'

type OpenMenu = 'repo' | 'issue' | 'model' | 'mode' | 'approval' | null

export interface WorkbenchComposerProps {
  value: string
  onChange: (nextValue: string) => void
  onSubmit: () => void
  models: string[]
  selectedModel: string
  onSelectModel: (model: string) => void
  llmConfigured: boolean
  mode: WorkbenchModeId
  onSelectMode: (mode: WorkbenchModeId) => void
  approvalPolicy: ApprovalPolicyId
  onSelectApprovalPolicy: (policy: ApprovalPolicyId) => void
  availableRepos: WorkbenchContextItem[]
  availableIssues: WorkbenchContextItem[]
  attachedContexts: WorkbenchContextItem[]
  attachments: WorkbenchAttachment[]
  onSelectRepository: (item: WorkbenchContextItem | null) => void
  onToggleIssue: (item: WorkbenchContextItem) => void
  onRemoveContext: (id: string) => void
  onAddAttachments: (items: WorkbenchAttachment[]) => void
  onRemoveAttachment: (id: string) => void
  compact?: boolean
  menuPlacement?: 'top' | 'bottom'
}

function formatFileSize(size: number): string {
  if (size < 1024) return `${size} B`
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`
  return `${(size / (1024 * 1024)).toFixed(1)} MB`
}

function attachmentFromFile(file: File): WorkbenchAttachment {
  return {
    id: `file:${file.name}:${file.size}:${file.lastModified}:${file.type}`,
    name: file.name,
    size: file.size,
    type: file.type,
  }
}

export function WorkbenchComposer({
  value,
  onChange,
  onSubmit,
  models,
  selectedModel,
  onSelectModel,
  llmConfigured,
  mode,
  onSelectMode,
  approvalPolicy,
  onSelectApprovalPolicy,
  availableRepos,
  availableIssues,
  attachedContexts,
  attachments,
  onSelectRepository,
  onToggleIssue,
  onRemoveContext,
  onAddAttachments,
  onRemoveAttachment,
  compact = false,
  menuPlacement = 'bottom',
}: WorkbenchComposerProps) {
  const [openMenu, setOpenMenu] = useState<OpenMenu>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const canSubmit = value.trim().length > 0 || attachments.length > 0
  const activeMode =
    WORKBENCH_MODES.find((item) => item.id === mode) ?? WORKBENCH_MODES[0]
  const activePolicy =
    APPROVAL_POLICIES.find((item) => item.id === approvalPolicy) ??
    APPROVAL_POLICIES[0]
  const activeRepository = attachedContexts.find((item) => item.kind === 'repo')
  const activeIssues = attachedContexts.filter((item) => item.kind === 'issue')
  const attachedIssueIds = new Set(activeIssues.map((item) => item.id))

  useEffect(() => {
    if (!openMenu) return
    function handlePointerDown(event: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpenMenu(null)
      }
    }
    function handleKeyDown(event: globalThis.KeyboardEvent) {
      if (event.key === 'Escape') {
        setOpenMenu(null)
      }
    }
    document.addEventListener('mousedown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [openMenu])

  useEffect(() => {
    const textarea = textareaRef.current
    if (!textarea) return
    textarea.style.height = 'auto'
    const minHeight = compact ? 52 : 84
    const maxHeight = 200
    const nextHeight = Math.min(
      Math.max(textarea.scrollHeight, minHeight),
      maxHeight,
    )
    textarea.style.height = `${nextHeight}px`
  }, [value, compact])

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (
      event.key === 'Enter' &&
      !event.shiftKey &&
      !event.nativeEvent.isComposing
    ) {
      event.preventDefault()
      if (canSubmit) {
        setOpenMenu(null)
        onSubmit()
      }
    }
  }

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []).map(attachmentFromFile)
    if (files.length > 0) {
      onAddAttachments(files)
    }
    event.target.value = ''
  }

  const popoverPositionClass =
    menuPlacement === 'top' ? 'bottom-full mb-2' : 'top-full mt-2'

  const modelButtonLabel = selectedModel || '模型'
  const issueButtonLabel =
    activeIssues.length === 0
      ? '关联 Issue'
      : activeIssues.length === 1
        ? activeIssues[0].label
        : `已关联 ${activeIssues.length} 个 Issue`

  return (
    <div
      ref={containerRef}
      className="relative w-full rounded-[24px] border border-neutral-200/90 bg-white px-5 pt-4 pb-3.5 shadow-[0_2px_14px_rgba(0,0,0,0.03)] transition-all duration-150 focus-within:border-neutral-300 focus-within:shadow-[0_4px_22px_rgba(0,0,0,0.05)]"
    >
      {attachedContexts.length > 0 ? (
        <div
          className="mb-2.5 flex flex-wrap items-center gap-1.5"
          aria-label="已关联上下文"
        >
          {attachedContexts.map((item) => (
            <span
              key={item.id}
              className="inline-flex max-w-full items-center gap-1.5 rounded-lg border border-neutral-200/80 bg-neutral-50 px-2.5 py-1 text-[12px] text-neutral-700"
            >
              {item.kind === 'repo' ? (
                <GitBranchIcon
                  size={13}
                  weight="regular"
                  className="shrink-0 text-neutral-500"
                />
              ) : (
                <KanbanIcon
                  size={13}
                  weight="regular"
                  className="shrink-0 text-neutral-500"
                />
              )}
              <span className="truncate">{item.label}</span>
              <button
                type="button"
                aria-label={`移除上下文 ${item.label}`}
                onClick={() => onRemoveContext(item.id)}
                className="ml-0.5 rounded p-0.5 text-neutral-400 transition-colors hover:bg-neutral-200/70 hover:text-neutral-800"
              >
                <XIcon size={11} weight="bold" />
              </button>
            </span>
          ))}
        </div>
      ) : null}

      {attachments.length > 0 ? (
        <div
          className="mb-2.5 flex flex-wrap items-center gap-1.5"
          aria-label="已选择文件"
        >
          {attachments.map((item) => (
            <span
              key={item.id}
              className="inline-flex max-w-[280px] items-center gap-1.5 rounded-lg border border-neutral-200/80 bg-[#F7F7F7] px-2.5 py-1 text-[12px] text-neutral-700"
            >
              <PaperclipIcon
                size={13}
                weight="regular"
                className="shrink-0 text-neutral-500"
              />
              <span className="truncate">{item.name}</span>
              <span className="shrink-0 text-[10.5px] text-neutral-400">
                {formatFileSize(item.size)}
              </span>
              <button
                type="button"
                aria-label={`移除文件 ${item.name}`}
                onClick={() => onRemoveAttachment(item.id)}
                className="ml-0.5 rounded p-0.5 text-neutral-400 transition-colors hover:bg-neutral-200/70 hover:text-neutral-800"
              >
                <XIcon size={11} weight="bold" />
              </button>
            </span>
          ))}
        </div>
      ) : null}

      <textarea
        ref={textareaRef}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={handleKeyDown}
        rows={compact ? 2 : 3}
        placeholder="聊聊你的想法，或交给我一件事"
        aria-label="工作台输入框"
        className="block w-full resize-none bg-transparent text-[15px] leading-relaxed text-neutral-900 placeholder:text-neutral-500 outline-none"
      />

      <div className="mt-2 flex items-center justify-between gap-2 pt-1">
        <div className="flex flex-wrap items-center gap-1">
          <input
            ref={fileInputRef}
            type="file"
            multiple
            aria-label="选择要上传的文件"
            onChange={handleFileChange}
            className="hidden"
          />

          {/* File upload */}
          <button
            type="button"
            aria-label="上传文件"
            title="上传文件"
            onClick={() => fileInputRef.current?.click()}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-neutral-500 transition-colors hover:bg-neutral-100 hover:text-neutral-900"
          >
            <PlusIcon size={17} weight="regular" />
          </button>

          {/* Repository Selector */}
          <div className="relative">
            <button
              type="button"
              aria-label="选择仓库"
              aria-haspopup="menu"
              aria-expanded={openMenu === 'repo'}
              onClick={() =>
                setOpenMenu((prev) => (prev === 'repo' ? null : 'repo'))
              }
              className={`flex h-8 max-w-[180px] items-center gap-1.5 rounded-lg px-2.5 text-[13px] text-neutral-500 transition-colors hover:bg-neutral-100 hover:text-neutral-900 ${
                openMenu === 'repo' ? 'bg-neutral-100 text-neutral-900' : ''
              }`}
            >
              <GitBranchIcon size={16} weight="regular" className="shrink-0" />
              <span className="truncate">
                {activeRepository?.label ?? '选择仓库'}
              </span>
              <CaretDownIcon
                size={12}
                weight="bold"
                className="shrink-0 opacity-70"
              />
            </button>

            {openMenu === 'repo' ? (
              <div
                role="menu"
                aria-label="仓库列表"
                className={`absolute left-0 z-30 w-72 rounded-xl border border-neutral-200/90 bg-white p-1.5 shadow-[0_10px_32px_rgba(0,0,0,0.08)] ${popoverPositionClass}`}
              >
                <div className="px-2 py-1 text-[11px] font-medium text-neutral-400">
                  选择目标仓库
                </div>
                {availableRepos.length > 0 ? (
                  <div className="max-h-56 space-y-0.5 overflow-y-auto">
                    <button
                      type="button"
                      role="menuitemradio"
                      aria-label="不选择仓库"
                      aria-checked={!activeRepository}
                      onClick={() => {
                        onSelectRepository(null)
                        setOpenMenu(null)
                      }}
                      className="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-[12.5px] text-neutral-500 transition-colors hover:bg-neutral-100"
                    >
                      <span className="flex items-center gap-2">
                        <XIcon size={14} weight="regular" />
                        <span>不选择仓库</span>
                      </span>
                      {!activeRepository ? (
                        <CheckIcon
                          size={14}
                          weight="bold"
                          className="shrink-0 text-neutral-900"
                        />
                      ) : null}
                    </button>
                    {availableRepos.map((repo) => {
                      const selected = activeRepository?.id === repo.id
                      return (
                        <button
                          key={repo.id}
                          type="button"
                          role="menuitemradio"
                          aria-label={repo.label}
                          aria-checked={selected}
                          onClick={() => {
                            onSelectRepository(selected ? null : repo)
                            setOpenMenu(null)
                          }}
                          className="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-[12.5px] text-neutral-700 transition-colors hover:bg-neutral-100"
                        >
                          <span className="flex min-w-0 items-center gap-2">
                            <GitBranchIcon
                              size={14}
                              weight="regular"
                              className="shrink-0 text-neutral-400"
                            />
                            <span className="min-w-0">
                              <span className="block truncate font-medium text-neutral-900">
                                {repo.label}
                              </span>
                              {repo.subtitle ? (
                                <span className="block truncate text-[11px] text-neutral-400">
                                  {repo.subtitle}
                                </span>
                              ) : null}
                            </span>
                          </span>
                          {selected ? (
                            <CheckIcon
                              size={14}
                              weight="bold"
                              className="shrink-0 text-neutral-900"
                            />
                          ) : null}
                        </button>
                      )
                    })}
                  </div>
                ) : (
                  <p className="px-2 py-1.5 text-[12px] text-neutral-400">
                    暂无已登记仓库，可前往{' '}
                    <Link
                      to="/repos"
                      onClick={() => setOpenMenu(null)}
                      className="text-neutral-700 underline underline-offset-2 hover:text-neutral-950"
                    >
                      业务仓库
                    </Link>{' '}
                    添加
                  </p>
                )}
              </div>
            ) : null}
          </div>

          {/* Issue Selector */}
          <div className="relative">
            <button
              type="button"
              aria-label="关联 Issue"
              aria-haspopup="menu"
              aria-expanded={openMenu === 'issue'}
              onClick={() =>
                setOpenMenu((prev) => (prev === 'issue' ? null : 'issue'))
              }
              className={`flex h-8 max-w-[190px] items-center gap-1.5 rounded-lg px-2.5 text-[13px] text-neutral-500 transition-colors hover:bg-neutral-100 hover:text-neutral-900 ${
                openMenu === 'issue' ? 'bg-neutral-100 text-neutral-900' : ''
              }`}
            >
              <KanbanIcon size={16} weight="regular" className="shrink-0" />
              <span className="truncate">{issueButtonLabel}</span>
              <CaretDownIcon
                size={12}
                weight="bold"
                className="shrink-0 opacity-70"
              />
            </button>

            {openMenu === 'issue' ? (
              <div
                role="menu"
                aria-label="Issue 列表"
                className={`absolute left-0 z-30 w-72 rounded-xl border border-neutral-200/90 bg-white p-1.5 shadow-[0_10px_32px_rgba(0,0,0,0.08)] ${popoverPositionClass}`}
              >
                <div className="px-2 py-1 text-[11px] font-medium text-neutral-400">
                  关联母 Issue
                </div>
                {availableIssues.length > 0 ? (
                  <div className="max-h-56 space-y-0.5 overflow-y-auto">
                    {availableIssues.map((issue) => {
                      const selected = attachedIssueIds.has(issue.id)
                      return (
                        <button
                          key={issue.id}
                          type="button"
                          role="menuitemcheckbox"
                          aria-label={issue.label}
                          aria-checked={selected}
                          onClick={() => onToggleIssue(issue)}
                          className="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-[12.5px] text-neutral-700 transition-colors hover:bg-neutral-100"
                        >
                          <span className="flex min-w-0 items-center gap-2">
                            <KanbanIcon
                              size={14}
                              weight="regular"
                              className="shrink-0 text-neutral-400"
                            />
                            <span className="truncate">{issue.label}</span>
                          </span>
                          {selected ? (
                            <CheckIcon
                              size={14}
                              weight="bold"
                              className="shrink-0 text-neutral-900"
                            />
                          ) : null}
                        </button>
                      )
                    })}
                  </div>
                ) : (
                  <p className="px-2 py-1.5 text-[12px] text-neutral-400">
                    暂无已导入 Issue
                  </p>
                )}
              </div>
            ) : null}
          </div>

          {/* Model Selector */}
          <div className="relative">
            <button
              type="button"
              aria-label="选择模型"
              aria-haspopup="menu"
              aria-expanded={openMenu === 'model'}
              onClick={() =>
                setOpenMenu((prev) => (prev === 'model' ? null : 'model'))
              }
              className={`flex h-8 max-w-[180px] items-center gap-1.5 rounded-lg px-2.5 text-[13px] text-neutral-500 transition-colors hover:bg-neutral-100 hover:text-neutral-900 ${
                openMenu === 'model' ? 'bg-neutral-100 text-neutral-900' : ''
              }`}
            >
              <BrainIcon size={16} weight="regular" className="shrink-0" />
              <span className="truncate">{modelButtonLabel}</span>
              <CaretDownIcon
                size={12}
                weight="bold"
                className="shrink-0 opacity-70"
              />
            </button>

            {openMenu === 'model' ? (
              <div
                role="menu"
                aria-label="模型列表"
                className={`absolute left-0 z-30 w-64 rounded-xl border border-neutral-200/90 bg-white p-1.5 shadow-[0_10px_32px_rgba(0,0,0,0.08)] ${popoverPositionClass}`}
              >
                {models.length > 0 ? (
                  <div className="max-h-56 space-y-0.5 overflow-y-auto">
                    {models.map((modelName) => {
                      const active = modelName === selectedModel
                      return (
                        <button
                          key={modelName}
                          type="button"
                          role="menuitemradio"
                          aria-checked={active}
                          onClick={() => {
                            onSelectModel(modelName)
                            setOpenMenu(null)
                          }}
                          className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-[12.5px] text-neutral-700 transition-colors hover:bg-neutral-100"
                        >
                          <span className="truncate font-medium text-neutral-900">
                            {modelName}
                          </span>
                          {active ? (
                            <CheckIcon
                              size={14}
                              weight="bold"
                              className="shrink-0 text-neutral-900"
                            />
                          ) : null}
                        </button>
                      )
                    })}
                  </div>
                ) : (
                  <div className="px-2.5 py-2 text-[12px] text-neutral-500">
                    <p>
                      {llmConfigured
                        ? '网关暂未配置可选模型列表。'
                        : '尚未配置模型网关。'}
                    </p>
                    <Link
                      to="/models"
                      onClick={() => setOpenMenu(null)}
                      className="mt-1.5 inline-block font-medium text-neutral-900 underline underline-offset-2 hover:text-neutral-700"
                    >
                      前往模型网关配置
                    </Link>
                  </div>
                )}
              </div>
            ) : null}
          </div>

          {/* Mode Selector */}
          <div className="relative">
            <button
              type="button"
              aria-label="选择工作模式"
              aria-haspopup="menu"
              aria-expanded={openMenu === 'mode'}
              onClick={() =>
                setOpenMenu((prev) => (prev === 'mode' ? null : 'mode'))
              }
              className={`flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[13px] text-neutral-500 transition-colors hover:bg-neutral-100 hover:text-neutral-900 ${
                openMenu === 'mode' ? 'bg-neutral-100 text-neutral-900' : ''
              }`}
            >
              <SparkleIcon size={16} weight="regular" className="shrink-0" />
              <span>{activeMode.label}</span>
              <CaretDownIcon
                size={12}
                weight="bold"
                className="shrink-0 opacity-70"
              />
            </button>

            {openMenu === 'mode' ? (
              <div
                role="menu"
                aria-label="工作模式列表"
                className={`absolute left-0 z-30 w-64 rounded-xl border border-neutral-200/90 bg-white p-1.5 shadow-[0_10px_32px_rgba(0,0,0,0.08)] ${popoverPositionClass}`}
              >
                {WORKBENCH_MODES.map((option) => {
                  const active = option.id === mode
                  return (
                    <button
                      key={option.id}
                      type="button"
                      role="menuitemradio"
                      aria-checked={active}
                      onClick={() => {
                        onSelectMode(option.id)
                        setOpenMenu(null)
                      }}
                      className="flex w-full items-start justify-between gap-2 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-neutral-100"
                    >
                      <div>
                        <div className="text-[12.5px] font-medium text-neutral-900">
                          {option.label}
                        </div>
                        <div className="mt-0.5 text-[11.5px] text-neutral-500">
                          {option.description}
                        </div>
                      </div>
                      {active ? (
                        <CheckIcon
                          size={14}
                          weight="bold"
                          className="mt-0.5 shrink-0 text-neutral-900"
                        />
                      ) : null}
                    </button>
                  )
                })}
              </div>
            ) : null}
          </div>

          {/* Approval Policy Selector */}
          <div className="relative">
            <button
              type="button"
              aria-label="选择审批策略"
              aria-haspopup="menu"
              aria-expanded={openMenu === 'approval'}
              onClick={() =>
                setOpenMenu((prev) => (prev === 'approval' ? null : 'approval'))
              }
              className={`flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[13px] text-neutral-600 transition-colors hover:bg-neutral-100 hover:text-neutral-900 ${
                openMenu === 'approval' ? 'bg-neutral-100 text-neutral-900' : ''
              }`}
            >
              <ShieldCheckIcon
                size={16}
                weight="regular"
                className="shrink-0"
              />
              <span>{activePolicy.label}</span>
              <CaretDownIcon
                size={12}
                weight="bold"
                className="shrink-0 opacity-70"
              />
            </button>

            {openMenu === 'approval' ? (
              <div
                role="menu"
                aria-label="审批策略列表"
                className={`absolute left-0 z-30 w-64 rounded-xl border border-neutral-200/90 bg-white p-1.5 shadow-[0_10px_32px_rgba(0,0,0,0.08)] ${popoverPositionClass}`}
              >
                {APPROVAL_POLICIES.map((option) => {
                  const active = option.id === approvalPolicy
                  return (
                    <button
                      key={option.id}
                      type="button"
                      role="menuitemradio"
                      aria-checked={active}
                      onClick={() => {
                        onSelectApprovalPolicy(option.id)
                        setOpenMenu(null)
                      }}
                      className="flex w-full items-start justify-between gap-2 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-neutral-100"
                    >
                      <div>
                        <div className="text-[12.5px] font-medium text-neutral-900">
                          {option.label}
                        </div>
                        <div className="mt-0.5 text-[11.5px] text-neutral-500">
                          {option.description}
                        </div>
                      </div>
                      {active ? (
                        <CheckIcon
                          size={14}
                          weight="bold"
                          className="mt-0.5 shrink-0 text-neutral-900"
                        />
                      ) : null}
                    </button>
                  )
                })}
              </div>
            ) : null}
          </div>
        </div>

        {/* Send Button */}
        <button
          type="button"
          aria-label="发送消息"
          disabled={!canSubmit}
          onClick={() => {
            if (!canSubmit) return
            setOpenMenu(null)
            onSubmit()
          }}
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-all duration-150 ${
            canSubmit
              ? 'bg-neutral-900 text-white hover:bg-neutral-800 active:scale-[0.96]'
              : 'cursor-not-allowed bg-neutral-200/85 text-white'
          }`}
        >
          <ArrowUpIcon size={17} weight="bold" />
        </button>
      </div>
    </div>
  )
}
