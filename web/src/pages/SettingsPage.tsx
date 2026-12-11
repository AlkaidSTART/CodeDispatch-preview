import { useEffect, useState } from 'react'
import { useNavigate } from '@tanstack/react-router'
import {
  ArrowsClockwiseIcon,
  GithubLogoIcon,
  GitlabLogoSimpleIcon,
  LinkSimpleIcon,
  PlugsConnectedIcon,
  SignOutIcon,
  UserCircleIcon,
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
  llm?: { configured: boolean; base_url?: string; default_model?: string }
  policy?: {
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

function providerName(provider: string | null) {
  if (provider === 'gitlab') return 'GitLab'
  if (provider === 'github') return 'GitHub'
  if (provider === 'gitee') return 'Gitee'
  return '代码平台'
}

export function SettingsPage() {
  const navigate = useNavigate()
  const search = new URLSearchParams(window.location.search)
  const connectedProvider = search.get('connected')
  const connectionFailed = search.get('connect') === 'failed'
  const [settings, setSettings] = useState<Settings | null>(null)
  const [username, setUsername] = useState('')
  const [error, setError] = useState(() =>
    connectionFailed
      ? `${providerName(search.get('provider'))} 授权未完成，请重新尝试连接。`
      : '',
  )
  const [notice, setNotice] = useState(() =>
    connectedProvider
      ? `${providerName(connectedProvider)}${search.get('account') ? ` @${search.get('account')}` : ''} 已连接`
      : '',
  )
  const [connecting, setConnecting] = useState('')
  const [signingOut, setSigningOut] = useState(false)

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
    setError('')
    setNotice('')
    const response = await fetch(`${API_BASE}/api/v1/auth/${provider}`, {
      method: 'DELETE',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
    })
    if (!response.ok) {
      const payload = (await response.json()) as { message?: string }
      setError(payload.message ?? '断开平台连接失败')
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
    setNotice(`${providerName(provider)} 已断开连接`)
  }

  async function connect(provider: string) {
    setConnecting(provider)
    setError('')
    setNotice('')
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

  async function signOut() {
    setSigningOut(true)
    setError('')
    try {
      const response = await fetch(`${API_BASE}/api/v1/auth/logout`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
      })
      if (!response.ok) throw new Error('退出登录失败')
      await navigate({ to: '/login' })
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '退出登录失败')
      setSigningOut(false)
    }
  }

  return (
    <PageContainer
      title="系统设置"
      badge="账号与集成"
      description={`当前使用 CodeDispatch 本地账号${username ? ` @${username}` : ''}；GitLab、GitHub、Gitee OAuth 仅用于连接仓库访问权限，不参与平台登录。`}
    >
      {error ? (
        <p
          role="alert"
          className="break-words rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-[13px] text-red-700"
        >
          {error}
        </p>
      ) : null}
      {notice ? (
        <p
          role="status"
          className="break-words rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-[13px] text-emerald-700"
        >
          {notice}
        </p>
      ) : null}

      <section className="flex flex-col justify-between gap-4 rounded-2xl border border-neutral-200/80 bg-white p-5 sm:flex-row sm:items-center">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-neutral-200 bg-[#FAFAFA] text-neutral-700">
            <UserCircleIcon size={21} weight="duotone" />
          </span>
          <div className="min-w-0">
            <h2 className="text-[14px] font-medium text-neutral-950">
              平台账号
            </h2>
            <p className="mt-0.5 truncate text-[12.5px] text-neutral-500">
              {username ? `@${username}` : '正在读取账号…'}
            </p>
          </div>
        </div>
        <button
          type="button"
          disabled={signingOut || !username}
          onClick={() => void signOut()}
          className="inline-flex shrink-0 items-center justify-center gap-1.5 self-start whitespace-nowrap rounded-lg border border-neutral-200 px-3 py-1.5 text-[12px] font-medium text-neutral-600 hover:bg-neutral-50 disabled:cursor-not-allowed disabled:text-neutral-300 sm:self-center"
        >
          <SignOutIcon size={14} />
          {signingOut ? '正在退出…' : '退出登录'}
        </button>
      </section>

      <section className="overflow-hidden rounded-2xl border border-neutral-200/80 bg-white">
        <div className="border-b border-neutral-100 px-5 py-4">
          <h2 className="text-[14px] font-medium text-neutral-950">
            代码平台 OAuth 连接
          </h2>
          <p className="mt-1 text-[12.5px] text-neutral-500">
            三个平台均按当前本地账号独立绑定；授权令牌加密保存在服务端。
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
                      provider.connected
                        ? `已连接 @${provider.account ?? ''}`
                        : provider.configured
                          ? '授权后可读取该平台 Issue 与仓库'
                          : '需要管理员配置 OAuth Client ID / Secret'
                    }
                    className="mt-0.5 truncate text-[12px] text-neutral-500"
                  >
                    {provider.connected
                      ? `已连接 @${provider.account ?? ''}`
                      : provider.configured
                        ? '授权后可读取该平台 Issue 与仓库'
                        : '需要管理员配置 OAuth Client ID / Secret'}
                  </p>
                </div>
              </div>
              {provider.connected ? (
                <div className="flex shrink-0 items-center gap-2 self-start sm:self-center">
                  <button
                    type="button"
                    disabled={
                      !provider.configured || connecting === provider.provider
                    }
                    onClick={() => void connect(provider.provider)}
                    className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-neutral-200 px-3 py-1.5 text-[12px] font-medium text-neutral-700 hover:bg-neutral-50 disabled:cursor-not-allowed disabled:text-neutral-300"
                  >
                    <ArrowsClockwiseIcon size={14} />
                    {connecting === provider.provider
                      ? '正在跳转…'
                      : '重新授权'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void disconnect(provider.provider)}
                    className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-neutral-200 px-3 py-1.5 text-[12px] font-medium text-neutral-600 hover:bg-neutral-50"
                  >
                    <SignOutIcon size={14} />
                    断开连接
                  </button>
                </div>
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
              本阶段支持本地账号登录、三平台 OAuth 连接、Issue
              导入，以及授权后的仓库自动扫描和批量登记。来源 Issue
              与目标代码仓库可以跨平台选择，同一仓库支持多种用途。PR/MR
              创建、CI/Webhook 同步、评论回写和合并按平台闭环仍在后续迭代。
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
            configured: settings?.llm?.configured,
          },
          {
            title: '执行并发与安全策略',
            description: `全局并发上限 ${settings?.policy?.max_concurrent_runs ?? '—'}，任务超时 ${settings?.policy?.run_timeout_seconds ?? '—'} 秒。`,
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
