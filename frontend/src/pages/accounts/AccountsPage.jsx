import { createAccount, createAwsKeyPair, getAccounts, getInstanceOptions } from '../../api'
import { useEffect, useMemo, useState } from 'react'

const AWS_REGION_LABELS = {
  'us-east-1': '弗吉尼亚北部',
  'us-east-2': '俄亥俄',
  'us-west-1': '加利福利亚北部',
  'us-west-2': '俄勒冈',
  'ca-central-1': '加拿大中部',
  'sa-east-1': '圣保罗',
  'eu-west-1': '爱尔兰',
  'eu-west-2': '伦敦',
  'eu-west-3': '巴黎',
  'eu-north-1': '斯德哥尔摩',
  'eu-central-1': '法兰克福',
  'eu-central-2': '苏黎世',
  'eu-south-1': '米兰',
  'eu-south-2': '西班牙',
  'me-south-1': '巴林',
  'me-central-1': '阿联酋',
  'af-south-1': '开普敦',
  'il-central-1': '特拉维夫',
  'ap-south-1': '孟买',
  'ap-south-2': '海得拉巴',
  'ap-southeast-1': '新加坡',
  'ap-southeast-2': '悉尼',
  'ap-southeast-3': '雅加达',
  'ap-southeast-4': '墨尔本',
  'ap-southeast-5': '马来西亚',
  'ap-southeast-6': '新西兰',
  'ap-southeast-7': '泰国',
  'ap-northeast-1': '东京',
  'ap-northeast-2': '首尔',
  'ap-northeast-3': '大阪',
  'ap-east-1': '香港',
  'ap-east-2': '台北',
  'ca-west-1': '卡尔加里',
  'mx-central-1': '墨西哥',
}

const formatRegionLabel = (id) => {
  if (AWS_REGION_LABELS[id]) {
    return `${AWS_REGION_LABELS[id]} - ${id}`
  }
  return id
}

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
    return {
      token: form.token.trim(),
    }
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
    <section className="space-y-6">
      <div>
        <h2 className="text-lg font-bold">账号管理</h2>
        <p className="text-xs text-zinc-400">新增 AWS / DigitalOcean 账号凭证，并用于后续实例与网络操作。</p>
      </div>

      <form onSubmit={submit} className="grid grid-cols-1 gap-3 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4 md:grid-cols-2">
        <label className="text-sm">
          <span className="mb-1 block text-zinc-300">账号名称</span>
          <input
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            placeholder="例如 aws-main"
            className="w-full rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2 outline-none transition-all hover:opacity-80"
          />
        </label>

        <label className="text-sm">
          <span className="mb-1 block text-zinc-300">云厂商</span>
          <select
            value={form.provider}
            onChange={(e) => setForm({ ...form, provider: e.target.value })}
            className="w-full rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2 outline-none transition-all hover:opacity-80"
          >
            <option value="aws">AWS</option>
            <option value="do">DigitalOcean</option>
          </select>
        </label>

        {form.provider === 'aws' ? (
          <>
            <label className="text-sm">
              <span className="mb-1 block text-zinc-300">Access Key ID</span>
              <input
                value={form.access_key_id}
                onChange={(e) => setForm({ ...form, access_key_id: e.target.value })}
                placeholder="AKIA..."
                className="w-full rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2 outline-none transition-all hover:opacity-80"
              />
            </label>

            <label className="text-sm">
              <span className="mb-1 block text-zinc-300">Secret Access Key</span>
              <input
                type="password"
                value={form.secret_access_key}
                onChange={(e) => setForm({ ...form, secret_access_key: e.target.value })}
                placeholder="..."
                className="w-full rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2 outline-none transition-all hover:opacity-80"
              />
            </label>
          </>
        ) : (
          <label className="text-sm md:col-span-2">
            <span className="mb-1 block text-zinc-300">DO Token</span>
            <input
              type="password"
              value={form.token}
              onChange={(e) => setForm({ ...form, token: e.target.value })}
              placeholder="dop_v1_..."
              className="w-full rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2 outline-none transition-all hover:opacity-80"
            />
          </label>
        )}

        <div className="md:col-span-2">
          <button
            disabled={submitting}
            className="rounded-xl border border-violet-500/40 bg-violet-600/80 px-4 py-2 text-sm font-semibold transition-all hover:opacity-80 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting ? '提交中...' : '新增账号'}
          </button>
        </div>
      </form>

      <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4">
        <div className="mb-3">
          <h3 className="text-sm font-semibold">创建 AWS 密钥对</h3>
          <p className="text-xs text-zinc-400">创建成功后会自动下载 .pem 私钥文件（只会返回一次）。</p>
        </div>
        <form onSubmit={submitKeypair} className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <label className="text-sm">
            <span className="mb-1 block text-zinc-300">AWS 账号</span>
            <select
              value={keypairForm.account_id}
              onChange={(e) => setKeypairForm({ ...keypairForm, account_id: e.target.value })}
              className="w-full rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2 outline-none transition-all hover:opacity-80"
            >
              <option value="">请选择</option>
              {accounts
                .filter((x) => x.provider === 'aws')
                .map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name} (ID: {x.id})
                  </option>
                ))}
            </select>
          </label>

          <label className="text-sm">
            <span className="mb-1 block text-zinc-300">区域</span>
            <select
              value={keypairForm.region}
              onChange={(e) => setKeypairForm({ ...keypairForm, region: e.target.value })}
              className="w-full rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2 outline-none transition-all hover:opacity-80"
            >
              <option value="">请选择</option>
              {awsRegions.map((r) => (
                <option key={r.id} value={r.id}>
                  {formatRegionLabel(r.id)}
                </option>
              ))}
            </select>
          </label>

          <label className="text-sm">
            <span className="mb-1 block text-zinc-300">密钥对名称</span>
            <input
              value={keypairForm.name}
              onChange={(e) => setKeypairForm({ ...keypairForm, name: e.target.value })}
              placeholder="simplepanel-key"
              className="w-full rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2 outline-none transition-all hover:opacity-80"
            />
          </label>

          <div className="md:col-span-3">
            <button
              disabled={keypairSubmitting}
              className="rounded-xl border border-violet-500/40 bg-violet-600/80 px-4 py-2 text-sm font-semibold transition-all hover:opacity-80 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {keypairSubmitting ? '创建中...' : '创建并下载 PEM'}
            </button>
          </div>

          {keypairResult?.key_name && (
            <p className="md:col-span-3 text-xs text-emerald-400">已创建：{keypairResult.key_name}</p>
          )}
        </form>
      </div>

      <div className="rounded-2xl border border-zinc-800 bg-zinc-900/40 p-4">
        <h3 className="mb-3 text-sm font-semibold">已创建账号</h3>
        {accounts.length === 0 ? (
          <p className="text-xs text-zinc-400">暂无账号，请先新增。</p>
        ) : (
          <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
            {accounts.map((acc) => (
              <div key={acc.id} className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-sm font-semibold text-zinc-200">{acc.name}</div>
                    <div className="mt-1 text-xs text-zinc-400">{acc.provider}</div>
                    <div className="mt-1 text-[11px] text-zinc-500">ID: {acc.id}</div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  )
}
