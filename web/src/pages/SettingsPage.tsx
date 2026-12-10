import { useEffect, useState } from 'react'
import {
  GithubLogoIcon,
  GitlabLogoSimpleIcon,
  LinkSimpleIcon,
  PlugsConnectedIcon,
  SignOutIcon,
} from '@phosphor-icons/react'
import { PageContainer } from '../components/layout/PageContainer'

const API_BASE = ''
type ProviderState = {
  provider: string
  name: string
  configured: boolean
  connected: boolean
  account?: string
  base_url?: string
}
type Settings = {
  providers: ProviderState[]
  llm: { configured: boolean; base_url?: string; default_model?: string }
  policy: {
    max_concurrent_runs: number
    run_timeout_seconds: number
    auto_retry_count: number
  }
}
type AuthMe = {
  id: string
  username: string
  providers: { provider: string; account: string }[]
}

function ProviderIcon({ provider }: { provider: string }) {
  if (provider === 'gitlab')
    return <GitlabLogoSimpleIcon size={19} weight="fill" />
  if (provider === 'github') return <GithubLogoIcon size={19} weight="fill" />
  return <span className="text-[13px] font-bold">G</span>
}

export function SettingsPage() {
  const [settings, setSettings] = useState<Settings | null>(null)
  const [username, setUsername] = useState('')
  const [error, setError] = useState('')
  const [connecting, setConnecting] = useState('')
  useEffect(() => {
    let alive = true
    Promise.all([
      fetch(`${API_BASE}/api/v1/settings`, { credentials: 'include' }),
      fetch(`${API_BASE}/api/v1/auth/me`, { credentials: 'include' }),
    ])
      .then(async ([settingsResponse, meResponse]) => {
        const payload = (await settingsResponse.json()) as {
          data?: Settings
          message?: string
        }
        const me = (await meResponse.json()) as {
          data?: AuthMe
          message?: string
        }
        if (!settingsResponse.ok || !meResponse.ok)
          throw new Error(me.message ?? payload.message ?? '读取平台设置失败')
        if (alive) {
          setSettings(payload.data ?? null)
          setUsername(me.data?.username ?? '')
        }
      })
      .catch((reason: unknown) => {
        if (alive)
          setError(
            reason instanceof Error ? reason.message : '读取平台设置失败',
          )
      })
    return () => {
      alive = false
    }
  }, [])

  async function disconnect(provider: string) {
    const response = await fetch(`${API_BASE}/api/v1/auth/${provider}`, {
      method: 'DELETE',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
    })
    if (!response.ok) {
      setError('断开平台连接失败')
      return
    }
    setSettings((current) =>
      current
        ? {
            ...current,
            providers: current.providers.map((item) =>
              item.provider === provider
                ? { ...item, connected: false, account: undefined }
                : item,
            ),
          }
        : current,
    )
  }

  async function connect(provider: string) {
    setConnecting(provider)
    setError('')
    try {
      const response = await fetch(
        `${API_BASE}/api/v1/auth/${provider}/start`,
        {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
        },
      )
      const payload = (await response.json()) as {
        data?: { authorization_url: string }
        message?: string
      }
      if (!response.ok || !payload.data?.authorization_url)
        throw new Error(payload.message ?? '无法开始平台授权')
      window.location.assign(payload.data.authorization_url)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '无法开始平台授权')
      setConnecting('')
    }
  }

  return (
    <PageContainer
      title="系统设置"
      badge="个人连接"
      description={`GitLab 提供统一登录身份${username ? `（@${username}）` : ''}；连接 GitHub 或 Gitee 后，可用授权账号读取 Issue 与代码仓库。`}
    >
      {error ? (
        <p
          role="alert"
          className="break-words rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-[13px] text-red-700"
        >
          {error}
        </p>
      ) : null}
      <section className="overflow-hidden rounded-2xl border border-neutral-200/80 bg-white">
        <div className="border-b border-neutral-100 px-5 py-4">
          <h2 className="text-[14px] font-medium text-neutral-950">
            代码平台连接
          </h2>
          <p className="mt-1 text-[12.5px] text-neutral-500">
            授权令牌加密保存在服务端，并绑定当前 GitLab 用户。
          </p>
        </div>
        <div className="divide-y divide-neutral-100">
          {(settings?.providers ?? []).map((provider) => (
            <div
              key={provider.provider}
              className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-neutral-200 bg-[#FAFAFA] text-neutral-800">
                  <ProviderIcon provider={provider.provider} />
                </span>
                <div className="min-w-0 flex-1">
                  <h3 className="truncate text-[13.5px] font-medium text-neutral-900">
                    {provider.name}
                  </h3>
                  <p
                    title={
                      provider.provider === 'gitlab'
                        ? '工作台登录身份'
                        : provider.connected
                          ? `已连接 @${provider.account ?? ''}`
                          : provider.configured
                            ? '授权后可选择该平台 Issue 和仓库'
                            : '需要管理员配置 OAuth Client ID / Secret'
                    }
                    className="mt-0.5 truncate text-[12px] text-neutral-500"
                  >
                    {provider.provider === 'gitlab'
                      ? '工作台登录身份'
                      : provider.connected
                        ? `已连接 @${provider.account ?? ''}`
                        : provider.configured
                          ? '授权后可选择该平台 Issue 和仓库'
                          : '需要管理员配置 OAuth Client ID / Secret'}
                  </p>
                </div>
              </div>
              {provider.provider === 'gitlab' ? (
                <span className="inline-flex shrink-0 items-center gap-1.5 self-start whitespace-nowrap rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-[12px] font-medium text-emerald-700 sm:self-center">
                  <PlugsConnectedIcon size={14} />
                  登录平台
                </span>
              ) : provider.connected ? (
                <button
                  type="button"
                  onClick={() => void disconnect(provider.provider)}
                  className="inline-flex shrink-0 items-center gap-1.5 self-start whitespace-nowrap rounded-lg border border-neutral-200 px-3 py-1.5 text-[12px] font-medium text-neutral-600 hover:bg-neutral-50 sm:self-center"
                >
                  <SignOutIcon size={14} />
                  断开连接
                </button>
              ) : (
                <button
                  type="button"
                  disabled={
                    !provider.configured || connecting === provider.provider
                  }
                  onClick={() => void connect(provider.provider)}
                  className={`inline-flex shrink-0 items-center gap-1.5 self-start whitespace-nowrap rounded-lg px-3 py-1.5 text-[12px] font-medium sm:self-center ${provider.configured ? 'bg-neutral-950 text-white hover:bg-neutral-800 disabled:bg-neutral-300' : 'bg-neutral-100 text-neutral-400'}`}
                >
                  <LinkSimpleIcon size={14} />
                  {connecting === provider.provider
                    ? '正在跳转…'
                    : `连接 ${provider.name}`}
                </button>
              )}
            </div>
          ))}
          {!settings ? (
            <p className="px-5 py-8 text-[13px] text-neutral-500">
              正在读取连接状态…
            </p>
          ) : null}
        </div>
      </section>
      <section className="rounded-2xl border border-neutral-200/80 bg-white p-5">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 shrink-0 text-neutral-500">
            <PlugsConnectedIcon size={18} />
          </span>
          <div className="min-w-0">
            <h2 className="text-[14px] font-medium text-neutral-950">
              当前阶段支持范围
            </h2>
            <p className="mt-1.5 text-[12.5px] leading-relaxed text-neutral-500">
              本阶段支持三平台 OAuth 连接、Issue 导入和仓库登记，来源 Issue
              与目标代码仓库可以跨平台选择。PR/MR 创建、CI/Webhook
              同步、评论回写和合并按平台闭环仍在后续迭代。
            </p>
          </div>
        </div>
      </section>
      <section className="space-y-4">
        {[
          {
            title: 'LLM 网关与模型分配',
            description:
              '对接 LiteLLM / new-api，分别为任务拆分、Agent 编码和 AI Review 指定默认模型。',
            configured: settings?.llm.configured,
          },
          {
            title: '执行并发与安全策略',
            description: `全局并发上限 ${settings?.policy.max_concurrent_runs ?? '—'}，任务超时 ${settings?.policy.run_timeout_seconds ?? '—'} 秒。`,
            configured: true,
          },
        ].map((section) => (
          <section
            key={section.title}
            className="flex flex-col justify-between gap-4 rounded-2xl border border-neutral-200/80 bg-white p-5 sm:flex-row sm:items-center"
          >
            <div className="min-w-0 flex-1">
              <h2 className="text-[14px] font-medium text-neutral-950">
                {section.title}
              </h2>
              <p className="mt-1.5 max-w-2xl break-words text-[12.5px] leading-relaxed text-neutral-500">
                {section.description}
              </p>
            </div>
            <span
              className={`inline-flex shrink-0 items-center self-start whitespace-nowrap rounded-lg border px-3 py-1.5 text-[12px] font-medium sm:self-center ${section.configured ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-neutral-200 bg-[#FAFAFA] text-neutral-500'}`}
            >
              {section.configured ? '已配置' : '待配置'}
            </span>
          </section>
        ))}
      </section>
    </PageContainer>
  )
}
