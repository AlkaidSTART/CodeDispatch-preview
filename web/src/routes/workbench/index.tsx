import { useEffect, useRef, useState } from 'react'
import {
  ArrowCounterClockwiseIcon,
  GitBranchIcon,
  KanbanIcon,
  PaperclipIcon,
  SparkleIcon,
} from '@phosphor-icons/react'
import { motion } from 'motion/react'
import { useResetStoreOnUnmount } from '../../lib/useResetStoreOnUnmount'
import { fetchWorkbenchContext } from './api'
import { WorkbenchComposer } from './components/WorkbenchComposer'
import { useWorkbenchStore } from './state/workbenchStore'
import {
  APPROVAL_POLICIES,
  WORKBENCH_MODES,
  WORKBENCH_QUICK_PROMPTS,
  type ApprovalPolicyId,
  type WorkbenchAttachment,
  type WorkbenchContextItem,
  type WorkbenchMessage,
  type WorkbenchModeId,
  type WorkbenchPromptPreset,
} from './types'

function buildLocalAssistantReply(params: {
  prompt: string
  model: string
  mode: WorkbenchModeId
  approvalPolicy: ApprovalPolicyId
  contexts: WorkbenchContextItem[]
  attachments: WorkbenchAttachment[]
}): string {
  const modeLabel =
    WORKBENCH_MODES.find((item) => item.id === params.mode)?.label ?? '默认'
  const policyLabel =
    APPROVAL_POLICIES.find((item) => item.id === params.approvalPolicy)
      ?.label ?? '请求批准'
  const modelText = params.model || '未指定模型（待前往模型网关配置）'
  const contextText =
    params.contexts.length > 0
      ? params.contexts.map((item) => item.label).join('、')
      : '未关联仓库或 Issue'
  const attachmentText =
    params.attachments.length > 0
      ? params.attachments.map((item) => item.name).join('、')
      : '未选择文件'

  const lines = [
    `已收到你的指令，当前处于 AI 工作台前端预览模式（实时流式对话将在下一阶段接入模型网关）：`,
    `- 使用模型：${modelText}`,
    `- 工作模式：${modeLabel}`,
    `- 审批策略：${policyLabel}`,
    `- 关联上下文：${contextText}`,
    `- 已选择文件：${attachmentText}`,
    `- 任务摘要：「${params.prompt}」`,
  ]
  return lines.join('\n')
}

export function WorkbenchPage() {
  const [inputValue, setInputValue] = useState('')
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const remoteData = useWorkbenchStore((state) => state.remoteData)
  const selectedModel = useWorkbenchStore((state) => state.selectedModel)
  const mode = useWorkbenchStore((state) => state.mode)
  const approvalPolicy = useWorkbenchStore((state) => state.approvalPolicy)
  const attachedContexts = useWorkbenchStore((state) => state.attachedContexts)
  const attachments = useWorkbenchStore((state) => state.attachments)
  const messages = useWorkbenchStore((state) => state.messages)
  const setRemoteData = useWorkbenchStore((state) => state.setRemoteData)
  const setSelectedModel = useWorkbenchStore((state) => state.setSelectedModel)
  const setMode = useWorkbenchStore((state) => state.setMode)
  const setApprovalPolicy = useWorkbenchStore(
    (state) => state.setApprovalPolicy,
  )
  const selectRepository = useWorkbenchStore((state) => state.selectRepository)
  const toggleIssue = useWorkbenchStore((state) => state.toggleIssue)
  const removeContext = useWorkbenchStore((state) => state.removeContext)
  const addAttachments = useWorkbenchStore((state) => state.addAttachments)
  const removeAttachment = useWorkbenchStore((state) => state.removeAttachment)
  const clearAttachments = useWorkbenchStore((state) => state.clearAttachments)
  const appendMessages = useWorkbenchStore((state) => state.appendMessages)
  const resetConversation = useWorkbenchStore(
    (state) => state.resetConversation,
  )
  const reset = useWorkbenchStore((state) => state.reset)
  useResetStoreOnUnmount(reset)

  useEffect(() => {
    let active = true
    void fetchWorkbenchContext()
      .then((data) => {
        if (!active) return
        setRemoteData(data)
      })
      .catch(() => {
        // Keep graceful empty defaults when context endpoints are unavailable.
      })
    return () => {
      active = false
    }
  }, [setRemoteData])

  useEffect(() => {
    if (messages.length > 0) {
      messagesEndRef.current?.scrollIntoView?.({ behavior: 'smooth' })
    }
  }, [messages.length])

  function handleSubmit() {
    const trimmed = inputValue.trim()
    const snapshotAttachments = [...attachments]
    if (!trimmed && snapshotAttachments.length === 0) return

    const prompt = trimmed || '请分析我选择的文件。'
    const now = new Date().toISOString()
    const snapshotContexts = [...attachedContexts]
    const userMessage: WorkbenchMessage = {
      id: `user-${Date.now()}-${messages.length}`,
      role: 'user',
      content: prompt,
      createdAt: now,
      model: selectedModel || undefined,
      mode,
      approvalPolicy,
      contexts: snapshotContexts,
      attachments: snapshotAttachments,
    }
    const assistantMessage: WorkbenchMessage = {
      id: `assistant-${Date.now()}-${messages.length + 1}`,
      role: 'assistant',
      content: buildLocalAssistantReply({
        prompt,
        model: selectedModel,
        mode,
        approvalPolicy,
        contexts: snapshotContexts,
        attachments: snapshotAttachments,
      }),
      createdAt: now,
      model: selectedModel || undefined,
      mode,
      approvalPolicy,
      contexts: snapshotContexts,
      attachments: snapshotAttachments,
    }

    appendMessages([userMessage, assistantMessage])
    setInputValue('')
    clearAttachments()
  }

  function handleSelectPreset(preset: WorkbenchPromptPreset) {
    setMode(preset.mode)
    setInputValue(preset.prompt)
  }

  function handleResetConversation() {
    resetConversation()
    setInputValue('')
  }

  const hasConversation = messages.length > 0

  if (!hasConversation) {
    return (
      <div className="flex min-h-full w-full flex-col items-center justify-center px-4 py-10 sm:px-8">
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
          className="w-full max-w-[760px]"
        >
          <div className="mb-7 text-center">
            <h1 className="text-[24px] font-semibold tracking-tight text-neutral-950 sm:text-[26px]">
              AI 工作台
            </h1>
            <p className="mt-1.5 text-[13.5px] text-neutral-500">
              从这里发起想法讨论、需求拆解或代码协作任务
            </p>
          </div>

          <WorkbenchComposer
            value={inputValue}
            onChange={setInputValue}
            onSubmit={handleSubmit}
            models={remoteData.models}
            selectedModel={selectedModel}
            onSelectModel={setSelectedModel}
            llmConfigured={remoteData.llmConfigured}
            mode={mode}
            onSelectMode={setMode}
            approvalPolicy={approvalPolicy}
            onSelectApprovalPolicy={setApprovalPolicy}
            availableRepos={remoteData.repos}
            availableIssues={remoteData.issues}
            attachedContexts={attachedContexts}
            attachments={attachments}
            onSelectRepository={selectRepository}
            onToggleIssue={toggleIssue}
            onRemoveContext={removeContext}
            onAddAttachments={addAttachments}
            onRemoveAttachment={removeAttachment}
            menuPlacement="bottom"
          />

          <div
            className="mt-4 flex flex-wrap items-center justify-center gap-2"
            aria-label="快捷任务建议"
          >
            {WORKBENCH_QUICK_PROMPTS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => handleSelectPreset(preset)}
                className="inline-flex items-center gap-1.5 rounded-full border border-neutral-200/85 bg-white px-3.5 py-1.5 text-[12.5px] text-neutral-600 transition-colors hover:border-neutral-300 hover:bg-neutral-50 hover:text-neutral-950"
              >
                <SparkleIcon
                  size={13}
                  weight="regular"
                  className="text-neutral-400"
                />
                <span>{preset.label}</span>
              </button>
            ))}
          </div>
        </motion.div>
      </div>
    )
  }

  return (
    <div className="flex h-full min-h-full w-full flex-col">
      <header className="flex h-14 shrink-0 items-center justify-between border-b border-neutral-200/75 bg-white/95 px-6 backdrop-blur-sm">
        <div className="flex items-center gap-2">
          <h1 className="text-[14.5px] font-semibold tracking-tight text-neutral-950">
            AI 工作台
          </h1>
          <span className="rounded-md bg-neutral-100 px-2 py-0.5 text-[11px] font-medium text-neutral-500">
            本地预览
          </span>
        </div>
        <button
          type="button"
          onClick={handleResetConversation}
          className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200/90 bg-white px-3 py-1.5 text-[12.5px] font-medium text-neutral-700 transition-colors hover:bg-neutral-50 hover:text-neutral-950"
        >
          <ArrowCounterClockwiseIcon size={14} weight="regular" />
          <span>新建对话</span>
        </button>
      </header>

      <div className="flex-1 overflow-y-auto px-4 py-6 sm:px-8">
        <div className="mx-auto flex w-full max-w-[760px] flex-col gap-5">
          {messages.map((message) => {
            const isUser = message.role === 'user'
            return (
              <div
                key={message.id}
                className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
              >
                {isUser && message.contexts.length > 0 ? (
                  <div className="mb-1.5 flex flex-wrap justify-end gap-1.5">
                    {message.contexts.map((ctx) => (
                      <span
                        key={ctx.id}
                        className="inline-flex items-center gap-1 rounded-md border border-neutral-200/80 bg-neutral-50 px-2 py-0.5 text-[11.5px] text-neutral-600"
                      >
                        {ctx.kind === 'repo' ? (
                          <GitBranchIcon size={12} weight="regular" />
                        ) : (
                          <KanbanIcon size={12} weight="regular" />
                        )}
                        <span>{ctx.label}</span>
                      </span>
                    ))}
                  </div>
                ) : null}

                {isUser && message.attachments.length > 0 ? (
                  <div
                    className="mb-1.5 flex flex-wrap justify-end gap-1.5"
                    aria-label="消息附件"
                  >
                    {message.attachments.map((attachment) => (
                      <span
                        key={attachment.id}
                        className="inline-flex max-w-[260px] items-center gap-1 rounded-md border border-neutral-200/80 bg-neutral-50 px-2 py-0.5 text-[11.5px] text-neutral-600"
                      >
                        <PaperclipIcon size={12} weight="regular" />
                        <span className="truncate">{attachment.name}</span>
                      </span>
                    ))}
                  </div>
                ) : null}

                <div
                  className={
                    isUser
                      ? 'max-w-[85%] rounded-2xl bg-neutral-900 px-4 py-2.5 text-[14px] leading-relaxed whitespace-pre-wrap text-white'
                      : 'w-full rounded-2xl border border-neutral-200/85 bg-[#FAFAFA] px-4 py-3.5 text-[14px] leading-relaxed whitespace-pre-wrap text-neutral-800'
                  }
                >
                  {message.content}
                </div>
              </div>
            )
          })}
          <div ref={messagesEndRef} />
        </div>
      </div>

      <div className="shrink-0 bg-gradient-to-t from-white via-white to-white/80 px-4 pt-2 pb-5 sm:px-8">
        <div className="mx-auto w-full max-w-[760px]">
          <WorkbenchComposer
            value={inputValue}
            onChange={setInputValue}
            onSubmit={handleSubmit}
            models={remoteData.models}
            selectedModel={selectedModel}
            onSelectModel={setSelectedModel}
            llmConfigured={remoteData.llmConfigured}
            mode={mode}
            onSelectMode={setMode}
            approvalPolicy={approvalPolicy}
            onSelectApprovalPolicy={setApprovalPolicy}
            availableRepos={remoteData.repos}
            availableIssues={remoteData.issues}
            attachedContexts={attachedContexts}
            attachments={attachments}
            onSelectRepository={selectRepository}
            onToggleIssue={toggleIssue}
            onRemoveContext={removeContext}
            onAddAttachments={addAttachments}
            onRemoveAttachment={removeAttachment}
            compact
            menuPlacement="top"
          />
        </div>
      </div>
    </div>
  )
}
