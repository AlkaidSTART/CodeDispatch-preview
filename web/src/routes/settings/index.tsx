import { useEffect } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { PlugsConnectedIcon } from '@phosphor-icons/react'
import { useResetStoreOnUnmount } from '../../lib/useResetStoreOnUnmount'
import { PageContainer } from '../../components/layout/PageContainer'
import { Notice } from '../../components/ui'
import {
  disconnectProvider,
  fetchSettingsPageData,
  signOut,
  startProviderAuthorization,
} from './api'
import { AccountCard } from './components/AccountCard'
import { ProviderConnectionCard } from './components/ProviderConnectionCard'
import { providerName } from './model'
import { useSettingsStore } from './state/settingsStore'

export function SettingsPage() {
  const navigate = useNavigate()
  const search = new URLSearchParams(window.location.search)
  const connectedProvider = search.get('connected')
  const connectionFailed = search.get('connect') === 'failed'
  const initialError = connectionFailed
    ? `${providerName(search.get('provider'))} 授权未完成，请重新尝试连接。`
    : ''
  const initialNotice = connectedProvider
    ? `${providerName(connectedProvider)}${search.get('account') ? ` @${search.get('account')}` : ''} 已连接`
    : ''
  const {
    settings,
    username,
    error,
    notice,
    connecting,
    signingOut,
    initialize,
    setSettings,
    setUsername,
    setError,
    setNotice,
    setConnecting,
    setSigningOut,
    reset,
  } = useSettingsStore()
  const activeRef = useResetStoreOnUnmount(reset)

  useEffect(() => {
    initialize(initialError, initialNotice)
    let alive = true
    void fetchSettingsPageData()
      .then((data) => {
        if (!alive) return
        setSettings(data.settings)
        setUsername(data.username)
      })
      .catch((reason: unknown) => {
        if (alive) {
          setError(
            reason instanceof Error ? reason.message : '读取平台设置失败',
          )
        }
      })
    return () => {
      alive = false
    }
  }, [
    initialError,
    initialNotice,
    initialize,
    setError,
    setSettings,
    setUsername,
  ])

  async function disconnect(provider: string) {
    setError('')
    setNotice('')
    try {
      await disconnectProvider(provider)
      if (!activeRef.current) return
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
    } catch (reason) {
      if (activeRef.current) {
        setError(reason instanceof Error ? reason.message : '断开平台连接失败')
      }
    }
  }

  async function connect(provider: string) {
    setConnecting(provider)
    setError('')
    setNotice('')
    try {
      const authorizationUrl = await startProviderAuthorization(provider)
      if (!activeRef.current) return
      window.location.assign(authorizationUrl)
    } catch (reason) {
      if (activeRef.current) {
        setError(reason instanceof Error ? reason.message : '无法开始平台授权')
        setConnecting('')
      }
    }
  }

  async function handleSignOut() {
    setSigningOut(true)
    setError('')
    try {
      await signOut()
      if (!activeRef.current) return
      await navigate({ to: '/login' })
    } catch (reason) {
      if (activeRef.current) {
        setError(reason instanceof Error ? reason.message : '退出登录失败')
        setSigningOut(false)
      }
    }
  }

  return (
    <PageContainer
      title="系统设置"
      badge="账号与集成"
      description={`当前使用 CodeDispatch 本地账号${username ? ` @${username}` : ''}；GitLab、GitHub、Gitee OAuth 仅用于连接仓库访问权限，不参与平台登录。`}
    >
      {error ? <Notice tone="error">{error}</Notice> : null}
      {notice ? <Notice tone="success">{notice}</Notice> : null}

      <AccountCard
        username={username}
        signingOut={signingOut}
        onSignOut={() => void handleSignOut()}
      />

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
            <ProviderConnectionCard
              key={provider.provider}
              provider={provider}
              connecting={connecting}
              onConnect={(value) => void connect(value)}
              onDisconnect={(value) => void disconnect(value)}
            />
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
