import { useState } from 'react'
import type { FormEvent } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { SignInIcon, UserPlusIcon } from '@phosphor-icons/react'
import { motion } from 'motion/react'

type AuthMode = 'login' | 'register'

export function LoginPage() {
  const navigate = useNavigate()
  const [mode, setMode] = useState<AuthMode>('login')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const search = new URLSearchParams(window.location.search)
  const oauthFailed = search.get('oauth') === 'failed'
  const authRequired = search.get('auth') === 'required'

  function switchMode(nextMode: AuthMode) {
    setMode(nextMode)
    setError('')
    setPassword('')
    setConfirmPassword('')
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    if (mode === 'register' && password !== confirmPassword) {
      setError('两次输入的密码不一致')
      return
    }
    setSubmitting(true)
    try {
      const response = await fetch(
        `/api/v1/auth/${mode === 'login' ? 'login' : 'register'}`,
        {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username, password }),
        },
      )
      const payload = (await response.json()) as { message?: string }
      if (!response.ok) throw new Error(payload.message ?? '认证失败')
      await navigate({ to: '/inbox' })
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '认证失败')
    } finally {
      setSubmitting(false)
    }
  }

  const isRegister = mode === 'register'

  return (
    <div className="flex min-h-screen w-full items-center justify-center bg-[#FAFAFA] px-6 py-8">
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
        className="w-full max-w-sm rounded-2xl border border-neutral-200/85 bg-white p-8 shadow-[0_8px_30px_rgba(0,0,0,0.03)]"
      >
        <div className="mb-7 flex flex-col items-center text-center">
          <span className="mb-4 flex h-11 w-11 items-center justify-center overflow-hidden rounded-xl border border-neutral-200/90 bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
            <img
              src="/logo.webp"
              alt="CodeDispatch"
              className="h-9 w-9 object-contain"
            />
          </span>
          <h1 className="text-[18px] font-semibold tracking-tight text-neutral-950">
            {isRegister ? '创建 CodeDispatch 账号' : '登录 CodeDispatch'}
          </h1>
          <p className="mt-1.5 text-[13px] text-neutral-500">
            平台账号与代码平台 OAuth 相互独立。
          </p>
        </div>

        <div className="mb-5 grid grid-cols-2 rounded-xl bg-neutral-100 p-1 text-[12.5px] font-medium">
          <button
            type="button"
            aria-pressed={!isRegister}
            onClick={() => switchMode('login')}
            className={`rounded-lg px-3 py-2 transition-colors ${!isRegister ? 'bg-white text-neutral-950 shadow-sm' : 'text-neutral-500 hover:text-neutral-800'}`}
          >
            登录
          </button>
          <button
            type="button"
            aria-pressed={isRegister}
            onClick={() => switchMode('register')}
            className={`rounded-lg px-3 py-2 transition-colors ${isRegister ? 'bg-white text-neutral-950 shadow-sm' : 'text-neutral-500 hover:text-neutral-800'}`}
          >
            首次使用
          </button>
        </div>

        {oauthFailed ? (
          <p
            role="alert"
            className="mb-4 break-words rounded-lg bg-red-50 px-3 py-2 text-[12.5px] text-red-700"
          >
            平台授权失败，请重新登录后在系统设置中重试。
          </p>
        ) : null}
        {authRequired ? (
          <p
            role="alert"
            className="mb-4 break-words rounded-lg bg-amber-50 px-3 py-2 text-[12.5px] text-amber-700"
          >
            请先登录平台账号，再连接代码平台。
          </p>
        ) : null}
        {error ? (
          <p
            role="alert"
            className="mb-4 break-words rounded-lg bg-red-50 px-3 py-2 text-[12.5px] text-red-700"
          >
            {error}
          </p>
        ) : null}

        <form
          aria-label={isRegister ? '创建账号表单' : '登录表单'}
          className="space-y-4"
          onSubmit={(event) => void submit(event)}
        >
          <label className="block">
            <span className="mb-1.5 block text-[12.5px] font-medium text-neutral-700">
              用户名
            </span>
            <input
              name="username"
              autoComplete="username"
              required
              minLength={3}
              maxLength={32}
              pattern="[A-Za-z0-9][A-Za-z0-9_-]{2,31}"
              title="3-32 位字母、数字、下划线或连字符，并以字母或数字开头"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              className="w-full rounded-xl border border-neutral-200 bg-white px-3.5 py-2.5 text-[13.5px] text-neutral-950 outline-none transition focus:border-neutral-400 focus:ring-4 focus:ring-neutral-100"
            />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-[12.5px] font-medium text-neutral-700">
              密码
            </span>
            <input
              name="password"
              type="password"
              autoComplete={isRegister ? 'new-password' : 'current-password'}
              required
              minLength={8}
              maxLength={72}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="w-full rounded-xl border border-neutral-200 bg-white px-3.5 py-2.5 text-[13.5px] text-neutral-950 outline-none transition focus:border-neutral-400 focus:ring-4 focus:ring-neutral-100"
            />
          </label>
          {isRegister ? (
            <label className="block">
              <span className="mb-1.5 block text-[12.5px] font-medium text-neutral-700">
                确认密码
              </span>
              <input
                name="confirm-password"
                type="password"
                autoComplete="new-password"
                required
                minLength={8}
                maxLength={72}
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                className="w-full rounded-xl border border-neutral-200 bg-white px-3.5 py-2.5 text-[13.5px] text-neutral-950 outline-none transition focus:border-neutral-400 focus:ring-4 focus:ring-neutral-100"
              />
            </label>
          ) : null}
          <button
            type="submit"
            disabled={submitting}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-neutral-950 px-4 py-2.5 text-[13.5px] font-medium text-white shadow-[0_1px_2px_rgba(0,0,0,0.08)] transition-colors hover:bg-neutral-800 disabled:cursor-not-allowed disabled:bg-neutral-400"
          >
            {isRegister ? (
              <UserPlusIcon size={17} weight="fill" />
            ) : (
              <SignInIcon size={17} weight="fill" />
            )}
            <span>
              {submitting
                ? isRegister
                  ? '正在创建…'
                  : '正在登录…'
                : isRegister
                  ? '创建账号并登录'
                  : '登录'}
            </span>
          </button>
        </form>

        <p className="mt-4 text-center text-[11.5px] leading-relaxed text-neutral-400">
          登录后在「系统设置」中连接 GitLab、GitHub 或 Gitee
          OAuth，用于读取对应平台仓库与 Issue。
        </p>
      </motion.div>
    </div>
  )
}
