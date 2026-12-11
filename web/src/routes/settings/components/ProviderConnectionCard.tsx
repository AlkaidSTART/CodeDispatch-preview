import {
  ArrowsClockwiseIcon,
  GithubLogoIcon,
  GitlabLogoSimpleIcon,
  LinkSimpleIcon,
  SignOutIcon,
} from '@phosphor-icons/react'
import { Button } from '../../../components/ui'
import type { ProviderState } from '../types'

interface ProviderConnectionCardProps {
  provider: ProviderState
  connecting: string
  onConnect: (provider: string) => void
  onDisconnect: (provider: string) => void
}

function ProviderIcon({ provider }: { provider: string }) {
  if (provider === 'gitlab') {
    return <GitlabLogoSimpleIcon size={19} weight="fill" />
  }
  if (provider === 'github') {
    return <GithubLogoIcon size={19} weight="fill" />
  }
  return <span className="text-[13px] font-bold">G</span>
}

export function ProviderConnectionCard({
  provider,
  connecting,
  onConnect,
  onDisconnect,
}: ProviderConnectionCardProps) {
  const busy = !provider.configured || connecting === provider.provider
  const status = provider.connected
    ? `已连接 @${provider.account ?? ''}`
    : provider.configured
      ? '授权后可读取该平台 Issue 与仓库'
      : '需要管理员配置 OAuth Client ID / Secret'

  return (
    <div className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-neutral-200 bg-[#FAFAFA] text-neutral-800">
          <ProviderIcon provider={provider.provider} />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-[13.5px] font-medium text-neutral-900">
            {provider.name}
          </h3>
          <p
            title={status}
            className="mt-0.5 truncate text-[12px] text-neutral-500"
          >
            {status}
          </p>
        </div>
      </div>
      {provider.connected ? (
        <div className="flex shrink-0 items-center gap-2 self-start sm:self-center">
          <Button
            variant="secondary"
            size="sm"
            disabled={busy}
            leadingIcon={<ArrowsClockwiseIcon size={14} />}
            onClick={() => onConnect(provider.provider)}
          >
            {connecting === provider.provider ? '正在跳转…' : '重新授权'}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            leadingIcon={<SignOutIcon size={14} />}
            onClick={() => onDisconnect(provider.provider)}
          >
            断开连接
          </Button>
        </div>
      ) : (
        <Button
          size="sm"
          disabled={busy}
          leadingIcon={<LinkSimpleIcon size={14} />}
          onClick={() => onConnect(provider.provider)}
          className={
            provider.configured
              ? 'self-start sm:self-center'
              : 'bg-neutral-100 text-neutral-400'
          }
        >
          {connecting === provider.provider
            ? '正在跳转…'
            : `连接 ${provider.name}`}
        </Button>
      )}
    </div>
  )
}
