import { createAccount, createAwsKeyPair, deleteAccount, getAccounts, getInstanceOptions } from '../../api'
import { useEffect, useMemo, useState } from 'react'
import {
  CheckCircle2,
  Cloud,
  Download,
  Eye,
  EyeOff,
  KeyRound,
  Plus,
  ShieldCheck,
  Trash2,
  UserRoundX,
} from 'lucide-react'

import { ProviderBadge } from '../../components/ProviderBadge'
import Button from '../../components/ui/Button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/Card'
import { useConfirm } from '../../components/ui/ConfirmDialog'
import EmptyState from '../../components/ui/EmptyState'
import { Field, Input, Select } from '../../components/ui/Field'
import PageHeader from '../../components/ui/PageHeader'
import { useToast } from '../../components/ui/Toast'
import { formatRegionLabel } from '../../lib/regions'

const initialForm = {
  name: '',
  provider: 'aws',
  access_key_id: '',
  secret_access_key: '',
  token: '',
}

export default function AccountsPage() {
  const toast = useToast()
  const confirm = useConfirm()

  const [accounts, setAccounts] = useState([])
  const [form, setForm] = useState(initialForm)
  const [showSecret, setShowSecret] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [keypairForm, setKeypairForm] = useState({
    account_id: '',
    resource_type: 'ec2',
    region: '',
    name: '',
  })
  const [keypairSubmitting, setKeypairSubmitting] = useState(false)
  const [keypairResult, setKeypairResult] = useState(null)
  const [awsRegions, setAwsRegions] = useState([])
  const [regionError, setRegionError] = useState('')
  const [deletingIds, setDeletingIds] = useState([])

  const loadAccounts = async () => {
    const data = await getAccounts()
    setAccounts(Array.isArray(data) ? data : [])
  }

  useEffect(() => {
    loadAccounts()
  }, [])

  useEffect(() => {
    if (!keypairForm.account_id) {
      setAwsRegions([])
      setRegionError('')
      setKeypairForm((prev) => ({ ...prev, region: '' }))
      return
    }
    let cancelled = false
    setAwsRegions([])
    setRegionError('')
    getInstanceOptions({
      account_id: Number(keypairForm.account_id),
      provider: 'aws',
      resource_type: keypairForm.resource_type,
      regions_only: true,
    })
      .then((data) => {
        if (cancelled) return
        const regions = Array.isArray(data.regions) ? data.regions : []
        const normalized = regions
          .map((r) =>
            typeof r === 'string'
              ? { id: r, name: r }
              : { id: r.id || r.value || '', name: r.name || r.label || r.id || r.value || '' },
          )
          .filter((x) => x.id)
        setAwsRegions(normalized)
        setKeypairForm((prev) => ({
          ...prev,
          region: normalized.some((r) => r.id === prev.region)
            ? prev.region
            : prev.resource_type === 'lightsail'
              ? ''
              : normalized[0]?.id || '',
        }))
      })
      .catch((error) => {
        if (!cancelled) setRegionError(error.response?.data?.detail || error.message || '区域加载失败')
      })
    return () => {
      cancelled = true
    }
  }, [keypairForm.account_id, keypairForm.resource_type])

  const credentials = useMemo(() => {
    if (form.provider === 'aws') {
      return {
        access_key_id: form.access_key_id.trim(),
        secret_access_key: form.secret_access_key.trim(),
      }
    }
    return { token: form.token.trim() }
  }, [form])

  const awsAccounts = useMemo(() => accounts.filter((x) => x.provider === 'aws'), [accounts])
  const doAccounts = useMemo(() => accounts.filter((x) => x.provider === 'do'), [accounts])

  const submit = async (e) => {
    e.preventDefault()
    if (!form.name.trim()) {
      toast.warning('请填写账号名称')
      return
    }
    if (form.provider === 'aws' && (!form.access_key_id.trim() || !form.secret_access_key.trim())) {
      toast.warning('请完整填写 AWS Access Key 与 Secret Access Key')
      return
    }
    if (form.provider === 'do' && !form.token.trim()) {
      toast.warning('请填写 DigitalOcean API Token')
      return
    }

    setSubmitting(true)
    try {
      await createAccount({
        name: form.name.trim(),
        provider: form.provider,
        credentials,
      })
      const createdName = form.name.trim()
      setForm(initialForm)
      setShowSecret(false)
      await loadAccounts()
      toast.success('云厂商账号已添加', createdName)
    } catch (error) {
      toast.error('添加账号失败', error.response?.data?.detail || error.message || '请求异常')
    } finally {
      setSubmitting(false)
    }
  }

  const removeAccount = async (acc) => {
    const ok = await confirm({
      title: '确认解绑并删除该账号？',
      badge: `${acc.name} (${acc.provider.toUpperCase()} · ID #${acc.id})`,
      description: '仅从本地面板移除凭证与该账号下的本地实例缓存记录，不会调用云厂商接口销毁真实云上资源。',
      confirmText: '确认删除账号',
      variant: 'danger',
    })
    if (!ok) return

    setDeletingIds((prev) => [...prev, acc.id])
    try {
      await deleteAccount(acc.id)
      setAccounts((prev) => prev.filter((item) => item.id !== acc.id))
      setKeypairForm((prev) =>
        String(prev.account_id) === String(acc.id) ? { ...prev, account_id: '', region: '' } : prev,
      )
      toast.success('账号已删除', acc.name)
    } catch (error) {
      toast.error('删除账号失败', error.response?.data?.detail || error.message || '请求异常')
    } finally {
      setDeletingIds((prev) => prev.filter((id) => id !== acc.id))
    }
  }

  const downloadPem = (fileName, content) => {
    const blob = new Blob([content], { type: 'application/x-pem-file' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = fileName
    document.body.appendChild(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(url)
  }

  const submitKeypair = async (e) => {
    e.preventDefault()
    if (!keypairForm.account_id) {
      toast.warning('请选择 AWS 账号')
      return
    }
    if (!keypairForm.region) {
      toast.warning('请选择目标地域')
      return
    }
    if (!keypairForm.name.trim()) {
      toast.warning('请填写密钥对名称')
      return
    }

    setKeypairSubmitting(true)
    try {
      const data = await createAwsKeyPair({
        account_id: Number(keypairForm.account_id),
        resource_type: keypairForm.resource_type,
        region: keypairForm.region.trim(),
        name: keypairForm.name.trim(),
      })
      downloadPem(`${data.key_name}.pem`, data.private_key_pem)
      setKeypairResult({
        key_name: data.key_name,
        resource_type: keypairForm.resource_type,
        region: keypairForm.region,
      })
      toast.success('密钥对已创建并触发下载', `${data.key_name}.pem（私钥仅返回一次，请妥善保管）`)
    } catch (error) {
      toast.error('创建密钥对失败', error.response?.data?.detail || error.message || '请求异常')
    } finally {
      setKeypairSubmitting(false)
    }
  }

  return (
    <section className="space-y-6">
      <PageHeader
        eyebrow="Credentials & SSH Keys"
        title="账号管理"
        description="集中托管 AWS IAM 密钥与 DigitalOcean Personal Access Token，并一键签发区域级 SSH 登录密钥对。"
      />

      {/* Connected Cloud Accounts First */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2.5">
            <Cloud size={16} className="text-brand-500" aria-hidden />
            <div>
              <CardTitle>已绑定云厂商账号</CardTitle>
              <CardDescription>凭证保存在本地数据库中，供实例编排、同步与安全组接口调用。</CardDescription>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="rounded-full border border-panel-border bg-surface-2 px-2.5 py-0.5 font-semibold text-ink-secondary">
              总计 {accounts.length}
            </span>
            <span className="rounded-full border border-amber-500/25 bg-amber-500/10 px-2.5 py-0.5 font-semibold text-amber-700 dark:text-amber-300">
              AWS {awsAccounts.length}
            </span>
            <span className="rounded-full border border-sky-500/25 bg-sky-500/10 px-2.5 py-0.5 font-semibold text-sky-700 dark:text-sky-300">
              DO {doAccounts.length}
            </span>
          </div>
        </CardHeader>
        <CardContent>
          {accounts.length === 0 ? (
            <EmptyState
              compact
              icon={UserRoundX}
              title="暂无已绑定云账号"
              description="请在下方「新增云厂商凭证」表单中添加您的第一个 AWS 或 DigitalOcean 账号。"
            />
          ) : (
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
              {accounts.map((acc) => (
                <div
                  key={acc.id}
                  className="group relative flex flex-col justify-between rounded-2xl border border-panel-border bg-surface-2/55 p-4 transition-all duration-150 hover:border-panel-border-strong hover:bg-surface-2 hover:shadow-card"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-[15px] font-bold tracking-tight text-ink">{acc.name}</span>
                      </div>
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <ProviderBadge provider={acc.provider} size="xs" />
                        <span className="font-mono text-[11px] text-ink-faint">ID #{acc.id}</span>
                      </div>
                    </div>

                    <Button
                      size="xs"
                      variant="danger"
                      disabled={deletingIds.includes(acc.id)}
                      loading={deletingIds.includes(acc.id)}
                      onClick={() => removeAccount(acc)}
                    >
                      <Trash2 size={11} aria-hidden />
                      解绑
                    </Button>
                  </div>

                  <div className="mt-4 flex items-center justify-between border-t border-panel-border/70 pt-2.5 text-[11px] text-ink-muted">
                    <span className="inline-flex items-center gap-1">
                      <ShieldCheck size={12} className="text-emerald-500" aria-hidden />
                      凭证已就绪
                    </span>
                    <span>
                      {acc.provider === 'aws' ? 'EC2 · Lightsail · SG' : 'Droplet · IPv6'}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Two-Column Action Workspace */}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
        {/* Left: Add Cloud Account */}
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2.5">
              <Plus size={16} className="text-brand-500" aria-hidden />
              <div>
                <CardTitle>新增云厂商凭证</CardTitle>
                <CardDescription>建议使用具备最小必要权限的 IAM 用户密钥或受限 Token。</CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <form onSubmit={submit} className="space-y-4">
              {/* Visual Provider Switcher */}
              <div>
                <span className="mb-1.5 block text-xs font-semibold text-ink-secondary">
                  选择云服务商 <span className="text-rose-500 dark:text-rose-400">*</span>
                </span>
                <div className="grid grid-cols-2 gap-2.5">
                  {[
                    { id: 'aws', name: 'Amazon Web Services', sub: 'Access Key + Secret' },
                    { id: 'do', name: 'DigitalOcean', sub: 'Personal Access Token' },
                  ].map((p) => {
                    const active = form.provider === p.id
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setForm({ ...form, provider: p.id })}
                        className={[
                          'flex cursor-pointer flex-col items-start rounded-xl border p-3 text-left transition-all',
                          active
                            ? 'border-brand-500 bg-brand-500/10 ring-2 ring-brand-500/20'
                            : 'border-panel-border bg-surface-2/60 hover:border-panel-border-strong',
                        ].join(' ')}
                      >
                        <ProviderBadge provider={p.id} size="xs" />
                        <span className="mt-2 text-xs font-bold text-ink">{p.name}</span>
                        <span className="mt-0.5 text-[11px] text-ink-faint">{p.sub}</span>
                      </button>
                    )
                  })}
                </div>
              </div>

              <Field label="账号备注名称" required hint="用于在面板中区分不同业务或环境的云账号">
                <Input
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder={form.provider === 'aws' ? '例如 aws-prod-tokyo' : '例如 do-sgp-edge'}
                />
              </Field>

              {form.provider === 'aws' ? (
                <div className="space-y-3.5">
                  <Field label="AWS Access Key ID" required>
                    <Input
                      value={form.access_key_id}
                      onChange={(e) => setForm({ ...form, access_key_id: e.target.value })}
                      placeholder="AKIA..."
                      autoComplete="off"
                      className="font-mono"
                    />
                  </Field>
                  <Field label="AWS Secret Access Key" required>
                    <div className="relative">
                      <Input
                        type={showSecret ? 'text' : 'password'}
                        value={form.secret_access_key}
                        onChange={(e) => setForm({ ...form, secret_access_key: e.target.value })}
                        placeholder="输入 Secret Access Key"
                        autoComplete="off"
                        className="pr-10 font-mono"
                      />
                      <button
                        type="button"
                        onClick={() => setShowSecret((v) => !v)}
                        aria-label={showSecret ? '隐藏密钥' : '显示密钥'}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 cursor-pointer rounded-md p-1 text-ink-faint hover:text-ink"
                      >
                        {showSecret ? <EyeOff size={15} aria-hidden /> : <Eye size={15} aria-hidden />}
                      </button>
                    </div>
                  </Field>
                </div>
              ) : (
                <Field label="DigitalOcean API Token" required>
                  <div className="relative">
                    <Input
                      type={showSecret ? 'text' : 'password'}
                      value={form.token}
                      onChange={(e) => setForm({ ...form, token: e.target.value })}
                      placeholder="dop_v1_..."
                      autoComplete="off"
                      className="pr-10 font-mono"
                    />
                    <button
                      type="button"
                      onClick={() => setShowSecret((v) => !v)}
                      aria-label={showSecret ? '隐藏 Token' : '显示 Token'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 cursor-pointer rounded-md p-1 text-ink-faint hover:text-ink"
                    >
                      {showSecret ? <EyeOff size={15} aria-hidden /> : <Eye size={15} aria-hidden />}
                    </button>
                  </div>
                </Field>
              )}

              <Button type="submit" size="lg" loading={submitting} disabled={submitting} className="w-full shadow-glow">
                <Plus size={15} aria-hidden />
                保存并绑定云账号
              </Button>
            </form>
          </CardContent>
        </Card>

        {/* Right: Generate AWS SSH Key Pair */}
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2.5">
              <KeyRound size={16} className="text-brand-500" aria-hidden />
              <div>
                <CardTitle>签发 AWS SSH 密钥对</CardTitle>
                <CardDescription>
                  在目标地域直接创建 EC2 或 Lightsail 密钥对，创建成功后自动下载 <code className="font-mono">.pem</code> 私钥。
                </CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <form onSubmit={submitKeypair} className="space-y-4">
              <Field label="选择 AWS 账号" required>
                <Select
                  value={keypairForm.account_id}
                  onChange={(e) => setKeypairForm({ ...keypairForm, account_id: e.target.value })}
                >
                  <option value="">{awsAccounts.length ? '请选择 AWS 账号' : '请先在左侧添加 AWS 账号'}</option>
                  {awsAccounts.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.name} (#{x.id})
                    </option>
                  ))}
                </Select>
              </Field>

              <div>
                <span className="mb-1.5 block text-xs font-semibold text-ink-secondary">
                  目标产品域 <span className="text-rose-500 dark:text-rose-400">*</span>
                </span>
                <div className="grid grid-cols-2 gap-2 rounded-xl border border-panel-border bg-surface-2 p-1">
                  {[
                    { id: 'ec2', label: 'Amazon EC2' },
                    { id: 'lightsail', label: 'AWS Lightsail' },
                  ].map((rt) => {
                    const active = keypairForm.resource_type === rt.id
                    return (
                      <button
                        key={rt.id}
                        type="button"
                        onClick={() => setKeypairForm({ ...keypairForm, resource_type: rt.id })}
                        className={[
                          'cursor-pointer rounded-lg py-2 text-xs font-semibold transition-all',
                          active ? 'bg-surface text-ink shadow-card' : 'text-ink-muted hover:text-ink',
                        ].join(' ')}
                      >
                        {rt.label}
                      </button>
                    )
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <Field label="所属地域" required error={regionError || undefined}>
                  <Select
                    value={keypairForm.region}
                    disabled={!keypairForm.account_id}
                    onChange={(e) => setKeypairForm({ ...keypairForm, region: e.target.value })}
                  >
                    <option value="">请选择地域</option>
                    {awsRegions.map((r) => (
                      <option key={r.id} value={r.id}>
                        {formatRegionLabel(r.id, 'aws')}
                      </option>
                    ))}
                  </Select>
                </Field>

                <Field label="密钥对名称" required>
                  <Input
                    value={keypairForm.name}
                    onChange={(e) => setKeypairForm({ ...keypairForm, name: e.target.value })}
                    placeholder="例如 simplepanel-hk-key"
                    className="font-mono"
                  />
                </Field>
              </div>

              <Button
                type="submit"
                variant="secondary"
                size="lg"
                loading={keypairSubmitting}
                disabled={keypairSubmitting || !awsAccounts.length}
                className="w-full"
              >
                <Download size={15} aria-hidden />
                创建密钥对并下载 PEM 私钥
              </Button>

              {keypairResult?.key_name ? (
                <div className="flex items-start gap-2.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 text-xs text-emerald-700 dark:text-emerald-300">
                  <CheckCircle2 size={16} className="mt-0.5 shrink-0" aria-hidden />
                  <div className="leading-relaxed">
                    <span className="font-bold">已生成并下载：</span>
                    <code className="font-mono">{keypairResult.key_name}.pem</code>（
                    {keypairResult.resource_type.toUpperCase()} · {formatRegionLabel(keypairResult.region, 'aws')}）
                    <div className="mt-0.5 text-[11px] opacity-85">
                      Linux / macOS 连接前请执行 <code className="font-mono">chmod 400 {keypairResult.key_name}.pem</code>
                    </div>
                  </div>
                </div>
              ) : null}
            </form>
          </CardContent>
        </Card>
      </div>
    </section>
  )
}
