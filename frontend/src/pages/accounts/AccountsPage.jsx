import { createAccount, createAwsKeyPair, deleteAccount, getAccounts, getInstanceOptions } from '../../api'
import { useEffect, useMemo, useState } from 'react'
import { Download, KeyRound, Plus, Trash2 } from 'lucide-react'

import Button from '../../components/ui/Button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/Card'
import EmptyState from '../../components/ui/EmptyState'
import { Field, Input, Select } from '../../components/ui/Field'
import PageHeader from '../../components/ui/PageHeader'
import { formatRegionLabel } from '../../lib/regions'

const initialForm = {
  name: '',
  provider: 'aws',
  access_key_id: '',
  secret_access_key: '',
  token: '',
}

export default function AccountsPage() {
  const [accounts, setAccounts] = useState([])
  const [form, setForm] = useState(initialForm)
  const [submitting, setSubmitting] = useState(false)
  const [keypairForm, setKeypairForm] = useState({
    account_id: '',
    region: '',
    name: '',
  })
  const [keypairSubmitting, setKeypairSubmitting] = useState(false)
  const [keypairResult, setKeypairResult] = useState(null)
  const [awsRegions, setAwsRegions] = useState([])
  const [deletingIds, setDeletingIds] = useState([])

  const loadAccounts = async () => {
    const data = await getAccounts()
    setAccounts(data)
  }

  useEffect(() => {
    loadAccounts()
  }, [])

  useEffect(() => {
    if (!keypairForm.account_id) {
      setAwsRegions([])
      setKeypairForm((prev) => ({ ...prev, region: '' }))
      return
    }
    getInstanceOptions({ account_id: Number(keypairForm.account_id), provider: 'aws' }).then((data) => {
      const regions = Array.isArray(data.regions) ? data.regions : []
      const normalized = regions
        .map((r) => (typeof r === 'string' ? { id: r, name: r } : { id: r.id || r.value || '', name: r.name || r.label || r.id || r.value || '' }))
        .filter((x) => x.id)
      setAwsRegions(normalized)
      if (!keypairForm.region && normalized.length) {
        setKeypairForm((prev) => ({ ...prev, region: normalized[0].id }))
      }
    })
  }, [keypairForm.account_id])

  const credentials = useMemo(() => {
    if (form.provider === 'aws') {
      return {
        access_key_id: form.access_key_id.trim(),
        secret_access_key: form.secret_access_key.trim(),
      }
    }
    return { token: form.token.trim() }
  }, [form])

  const submit = async (e) => {
    e.preventDefault()
    if (!form.name.trim()) {
      alert('请填写账号名称')
      return
    }
    if (form.provider === 'aws' && (!form.access_key_id.trim() || !form.secret_access_key.trim())) {
      alert('请填写 AWS Access Key 与 Secret Key')
      return
    }
    if (form.provider === 'do' && !form.token.trim()) {
      alert('请填写 DO Token')
      return
    }

    setSubmitting(true)
    try {
      await createAccount({
        name: form.name.trim(),
        provider: form.provider,
        credentials,
      })
      setForm(initialForm)
      await loadAccounts()
      alert('账号已创建')
    } finally {
      setSubmitting(false)
    }
  }

  const removeAccount = async (acc) => {
    const confirmed = window.confirm(
      `确认删除账号「${acc.name}」？\n\n只会删除面板内的账号与该账号下的本地实例记录，不会调用云厂商删除真实资源。`,
    )
    if (!confirmed) return

    setDeletingIds((prev) => [...prev, acc.id])
    try {
      await deleteAccount(acc.id)
      setAccounts((prev) => prev.filter((item) => item.id !== acc.id))
      setKeypairForm((prev) => (String(prev.account_id) === String(acc.id) ? { ...prev, account_id: '', region: '' } : prev))
    } catch (error) {
      window.alert(error.response?.data?.detail || error.message || '删除失败')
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
      alert('请选择 AWS 账号')
      return
    }
    if (!keypairForm.region) {
      alert('请选择区域')
      return
    }
    if (!keypairForm.name.trim()) {
      alert('请填写密钥对名称')
      return
    }

    setKeypairSubmitting(true)
    try {
      const data = await createAwsKeyPair({
        account_id: Number(keypairForm.account_id),
        region: keypairForm.region.trim(),
        name: keypairForm.name.trim(),
      })
      setKeypairResult(data)
      downloadPem(`${data.key_name}.pem`, data.private_key_pem)
      alert('密钥对已创建，私钥已下载')
    } finally {
      setKeypairSubmitting(false)
    }
  }

  return (
    <section className="space-y-5">
      <PageHeader
        title="账号管理"
        description="管理 AWS / DigitalOcean 凭证，并创建用于 EC2 / Lightsail 的密钥对。"
      />

      <Card>
        <CardHeader>
          <div>
            <CardTitle>新增账号</CardTitle>
            <CardDescription>凭证仅保存在本地面板数据库，用于后续实例与网络操作。</CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          <form onSubmit={submit} className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <Field label="账号名称" required>
              <Input
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="例如 aws-main"
              />
            </Field>

            <Field label="云厂商" required>
              <Select
                value={form.provider}
                onChange={(e) => setForm({ ...form, provider: e.target.value })}
              >
                <option value="aws">AWS</option>
                <option value="do">DigitalOcean</option>
              </Select>
            </Field>

            {form.provider === 'aws' ? (
              <>
                <Field label="Access Key ID" required>
                  <Input
                    value={form.access_key_id}
                    onChange={(e) => setForm({ ...form, access_key_id: e.target.value })}
                    placeholder="AKIA..."
                    autoComplete="off"
                  />
                </Field>
                <Field label="Secret Access Key" required>
                  <Input
                    type="password"
                    value={form.secret_access_key}
                    onChange={(e) => setForm({ ...form, secret_access_key: e.target.value })}
                    placeholder="..."
                    autoComplete="off"
                  />
                </Field>
              </>
            ) : (
              <Field label="DO Token" required className="md:col-span-2">
                <Input
                  type="password"
                  value={form.token}
                  onChange={(e) => setForm({ ...form, token: e.target.value })}
                  placeholder="dop_v1_..."
                  autoComplete="off"
                />
              </Field>
            )}

            <div className="md:col-span-2">
              <Button type="submit" loading={submitting} disabled={submitting}>
                <Plus size={14} aria-hidden />
                新增账号
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div>
            <CardTitle className="flex items-center gap-2">
              <KeyRound size={14} className="text-zinc-400" aria-hidden />
              创建 AWS 密钥对
            </CardTitle>
            <CardDescription>创建成功后会自动下载 .pem 私钥（仅返回一次，请妥善保存）。</CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          <form onSubmit={submitKeypair} className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <Field label="AWS 账号" required>
              <Select
                value={keypairForm.account_id}
                onChange={(e) => setKeypairForm({ ...keypairForm, account_id: e.target.value })}
              >
                <option value="">请选择</option>
                {accounts
                  .filter((x) => x.provider === 'aws')
                  .map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.name} (#{x.id})
                    </option>
                  ))}
              </Select>
            </Field>

            <Field label="区域" required>
              <Select
                value={keypairForm.region}
                onChange={(e) => setKeypairForm({ ...keypairForm, region: e.target.value })}
              >
                <option value="">请选择</option>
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
                placeholder="simplepanel-key"
              />
            </Field>

            <div className="md:col-span-3">
              <Button type="submit" loading={keypairSubmitting} disabled={keypairSubmitting}>
                <Download size={14} aria-hidden />
                创建并下载 PEM
              </Button>
              {keypairResult?.key_name ? (
                <p className="mt-2 text-xs text-emerald-400">已创建：{keypairResult.key_name}</p>
              ) : null}
            </div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div>
            <CardTitle>已创建账号</CardTitle>
            <CardDescription>共 {accounts.length} 个账号</CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          {accounts.length === 0 ? (
            <EmptyState title="暂无账号" description="请先新增云厂商凭证。" />
          ) : (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {accounts.map((acc) => (
                <div
                  key={acc.id}
                  className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-3 transition-colors hover:border-zinc-700"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold text-zinc-100">{acc.name}</div>
                      <div className="mt-1 text-[11px] uppercase tracking-wide text-zinc-500">{acc.provider}</div>
                      <div className="mt-1 font-mono text-[11px] text-zinc-600">ID · {acc.id}</div>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-2">
                      <span className="rounded-full border border-zinc-700 bg-zinc-900 px-2 py-0.5 text-[10px] uppercase text-zinc-400">
                        {acc.provider}
                      </span>
                      <Button
                        size="sm"
                        variant="danger"
                        disabled={deletingIds.includes(acc.id)}
                        loading={deletingIds.includes(acc.id)}
                        onClick={() => removeAccount(acc)}
                      >
                        <Trash2 size={12} aria-hidden />
                        删除
                      </Button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </section>
  )
}
