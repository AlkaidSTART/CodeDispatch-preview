import { useState } from 'react'
import { Button, Dialog, Field } from '../../../components/ui'
import type { ImportIssueInput, Provider, Repository } from '../types'

interface ImportIssueDialogProps {
  open: boolean
  providers: Provider[]
  repositories: Repository[]
  busy: boolean
  onClose: () => void
  onSubmit: (input: ImportIssueInput) => Promise<void>
}

export function ImportIssueDialog({
  open,
  providers,
  repositories,
  busy,
  onClose,
  onSubmit,
}: ImportIssueDialogProps) {
  const [provider, setProvider] = useState('gitlab')
  const [projectPath, setProjectPath] = useState('')
  const [iid, setIid] = useState('')
  const availableRepos = repositories.filter(
    (repo) =>
      (repo.purposes?.includes('issue') ?? repo.kind === 'issue') &&
      providers.find((item) => item.provider === repo.provider)?.connected,
  )
  const selectedProvider = providers.find((item) => item.provider === provider)

  function close() {
    setProjectPath('')
    setIid('')
    onClose()
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    await onSubmit({
      provider,
      project_path: projectPath,
      iid: Number(iid),
    })
    setProjectPath('')
    setIid('')
  }

  return (
    <Dialog
      open={open}
      title="导入平台 Issue"
      description="选择已登记的 Issue 仓库并导入单个 Issue。"
      onClose={close}
    >
      <form onSubmit={(event) => void submit(event)} className="mt-5 space-y-4">
        <Field label="来源平台">
          <select
            value={provider}
            onChange={(event) => {
              setProvider(event.target.value)
              setProjectPath('')
            }}
            className="w-full rounded-lg border border-neutral-200 bg-white px-3 py-2 text-[13px]"
          >
            {providers.map((item) => (
              <option
                key={item.provider}
                value={item.provider}
                disabled={!item.connected}
              >
                {item.name}
                {item.connected
                  ? ''
                  : item.configured
                    ? ' · 未连接'
                    : ' · 未配置'}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Issue 仓库">
          <select
            required
            value={projectPath}
            onChange={(event) => setProjectPath(event.target.value)}
            className="w-full rounded-lg border border-neutral-200 bg-white px-3 py-2 text-[13px]"
          >
            <option value="">选择已登记仓库</option>
            {availableRepos
              .filter((repo) => repo.provider === provider)
              .map((repo) => (
                <option key={repo.id} value={repo.project_path}>
                  {repo.project_path}
                </option>
              ))}
          </select>
        </Field>
        <Field label="Issue 编号">
          <input
            required
            min="1"
            type="number"
            value={iid}
            onChange={(event) => setIid(event.target.value)}
            placeholder="例如 101"
            className="w-full rounded-lg border border-neutral-200 px-3 py-2 text-[13px]"
          />
        </Field>
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={close}>
            取消
          </Button>
          <Button
            type="submit"
            disabled={busy || !selectedProvider?.connected || !projectPath}
          >
            {busy ? '正在导入…' : '导入 Issue'}
          </Button>
        </div>
      </form>
    </Dialog>
  )
}
