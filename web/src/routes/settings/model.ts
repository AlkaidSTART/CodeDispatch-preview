export function providerName(provider: string | null) {
  if (provider === 'gitlab') return 'GitLab'
  if (provider === 'github') return 'GitHub'
  if (provider === 'gitee') return 'Gitee'
  return '代码平台'
}
