import { createInstance, getAccounts, getInstanceOptions } from '../../api'
import { useEffect, useMemo, useRef, useState } from 'react'

const AWS_REGION_LABELS = {
  'us-east-1': '弗吉尼亚北部',
  'us-east-2': '俄亥俄',
  'us-west-1': '加州北部',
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

const formatRegionLabel = (id, provider) => {
  if (provider === 'aws' && AWS_REGION_LABELS[id]) {
    return `${AWS_REGION_LABELS[id]} - ${id}`
  }
  return id
}

const normalizeOptions = (items) => {
  if (!Array.isArray(items)) return []
  return items
    .map((item) => {
      if (typeof item === 'string') return { id: item, name: item, spec: null }
      return {
        id: item.id || item.value || '',
        name: item.name || item.label || item.id || item.value || '',
        spec: item.spec || null,
      }
    })
    .filter((x) => x.id)
}

const resolveOptionId = (items, value) => {
  if (!value) return value
  const exact = items.find((x) => x.id === value)
  if (exact) return value
  const keyword = value.toLowerCase()
  const match = items.find((x) => `${x.name} ${x.id}`.toLowerCase().includes(keyword))
  return match?.id || value
}

const resolveOptionLabel = (items, value) => {
  if (!value) return value
  const match = items.find((x) => x.id === value || x.name === value)
  if (match) return match.name
  const keyword = value.toLowerCase()
  const fuzzy = items.find((x) => `${x.name} ${x.id}`.toLowerCase().includes(keyword))
  return fuzzy?.name || value
}

export default function CreatePage() {
  const [accounts, setAccounts] = useState([])
  const optionsRequestRef = useRef(0)
  const [options, setOptions] = useState({
    resource_types: [
      { id: 'ec2', name: 'ec2' },
      { id: 'lightsail', name: 'lightsail' },
    ],
    regions: [],
    images: [],
    sizes: [],
    key_pairs: [],
  })
  const [form, setForm] = useState({
    provider: '',
    resource_type: '',
    account_id: '',
    region: '',
    name: 'simple-node',
    image: '',
    size: 't3.micro',
    key_name: '',
    count: 1,
    extra: {
      disk_size_gb: '',
    },
  })

  useEffect(() => {
    getAccounts().then(setAccounts)
  }, [])

  const selectedAccount = useMemo(
    () => accounts.find((x) => String(x.id) === String(form.account_id)),
    [accounts, form.account_id]
  )

  useEffect(() => {
    if (!form.account_id) return
    const provider = selectedAccount?.provider || form.provider
    setForm((prev) => ({
      ...prev,
      provider: provider || prev.provider,
      resource_type: provider === 'aws' ? prev.resource_type : 'droplet',
      region: '',
      image: '',
      size: 't3.micro',
      key_name: '',
      extra: {
        ...prev.extra,
        disk_size_gb: '',
      },
    }))
    setOptions((prev) => ({
      ...prev,
      resource_types:
        provider === 'aws'
          ? [
              { id: 'ec2', name: 'ec2' },
              { id: 'lightsail', name: 'lightsail' },
            ]
          : [{ id: 'droplet', name: 'droplet' }],
      regions: [],
      images: [],
      sizes: [],
      key_pairs: [],
    }))
  }, [form.account_id, selectedAccount])

  useEffect(() => {
    if (!form.account_id) return
    const provider = selectedAccount?.provider || form.provider
    const params = {
      account_id: Number(form.account_id),
      provider,
      resource_type: form.resource_type || undefined,
      region: form.region || undefined,
    }
    const requestId = optionsRequestRef.current + 1
    optionsRequestRef.current = requestId
    getInstanceOptions(params).then((data) => {
      if (optionsRequestRef.current !== requestId) return
      const regions = normalizeOptions(data.regions)
      const images = normalizeOptions(data.images)
      const sizes = normalizeOptions(data.sizes)
      const keyPairs = normalizeOptions(data.key_pairs)
      setOptions((prev) => ({
        ...prev,
        regions,
        images,
        sizes,
        key_pairs: keyPairs,
      }))
      if (!form.provider && provider) {
        setForm((prev) => ({ ...prev, provider }))
      }
      if (!form.region && regions.length) {
        setForm((prev) => ({ ...prev, region: regions[0].id }))
      }
      const imageIds = new Set(images.map((x) => x.id))
      if ((!form.image || !imageIds.has(form.image)) && images.length) {
        setForm((prev) => ({ ...prev, image: images[0].id }))
      }
      const sizeIds = new Set(sizes.map((x) => x.id))
      if ((!form.size || !sizeIds.has(form.size)) && sizes.length) {
        const defaultSize = sizes.find((x) => x.id === 't3.micro') || sizes[0]
        setForm((prev) => ({ ...prev, size: defaultSize.id }))
      }
      if (!form.key_name && keyPairs.length) {
        setForm((prev) => ({ ...prev, key_name: keyPairs[0].id }))
      }
    })
  }, [form.account_id, form.resource_type, form.region, selectedAccount, form.provider])

  const submit = async (e) => {
    e.preventDefault()
    const payload = {
      ...form,
      account_id: Number(form.account_id),
      count: Number(form.count),
    }
    if (payload.extra?.disk_size_gb) {
      payload.extra.disk_size_gb = Number(payload.extra.disk_size_gb)
    } else if (payload.extra) {
      delete payload.extra.disk_size_gb
    }
    if (payload.key_name) {
      payload.extra = {
        ...(payload.extra || {}),
        key_name: payload.key_name,
      }
    }
    try {
      const result = await createInstance(payload)
      if (result?.code && result.code !== 20000) {
        const detail = result?.data?.error ? `\n${result.data.error}` : ''
        alert(`${result.message || '创建失败'}${detail}`)
        return
      }
      alert('已提交创建任务')
    } catch (err) {
      const message = err?.response?.data?.message || err?.message || '创建失败'
      alert(message)
    }
  }

  return (
    <section className="space-y-4">
      <h2 className="text-lg font-bold">创建实例</h2>
      <form onSubmit={submit} className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <label className="text-sm">
          <span className="mb-1 block text-zinc-300">账号</span>
          <select
            value={form.account_id}
            onChange={(e) => setForm({ ...form, account_id: e.target.value })}
            className="w-full rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2 outline-none transition-all hover:opacity-80"
          >
            <option value="">请选择</option>
            {accounts.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name} ({x.provider})
              </option>
            ))}
          </select>
        </label>

        <label className="text-sm">
          <span className="mb-1 block text-zinc-300">厂商</span>
          <input
            value={form.provider}
            disabled
            className="w-full rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2 text-zinc-400 outline-none"
          />
        </label>

        <label className="text-sm">
          <span className="mb-1 block text-zinc-300">资源类型</span>
          <select
            value={form.resource_type}
            onChange={(e) =>
              setForm((prev) => ({
                ...prev,
                resource_type: e.target.value,
                image: '',
                size: '',
                key_name: '',
              }))
            }
            className="w-full rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2 outline-none transition-all hover:opacity-80"
          >
            <option value="">请选择</option>
            {options.resource_types.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </select>
        </label>

        <label className="text-sm">
          <span className="mb-1 block text-zinc-300">区域</span>
          <select
            value={form.region}
            onChange={(e) =>
              setForm((prev) => ({
                ...prev,
                region: e.target.value,
                image: '',
                size: '',
              }))
            }
            className="w-full rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2 outline-none transition-all hover:opacity-80"
          >
            <option value="">请选择</option>
            {options.regions.map((x) => (
              <option key={x.id} value={x.id}>
                {formatRegionLabel(x.id, form.provider) || x.name}
              </option>
            ))}
          </select>
        </label>

        <label className="text-sm">
          <span className="mb-1 block text-zinc-300">实例名称</span>
          <input
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            className="w-full rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2 outline-none transition-all hover:opacity-80"
          />
        </label>

        <label className="text-sm">
          <span className="mb-1 block text-zinc-300">镜像</span>
          {form.provider === 'aws' && form.resource_type === 'lightsail' ? (
            <select
              value={form.image}
              onChange={(e) => setForm({ ...form, image: e.target.value })}
              className="w-full rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2 outline-none transition-all hover:opacity-80"
            >
              <option value="">请选择</option>
              {options.images.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </select>
          ) : (
            <>
              <input
                list="image-options"
                value={form.image}
                onChange={(e) => setForm({ ...form, image: e.target.value })}
                onBlur={(e) => setForm((prev) => ({ ...prev, image: resolveOptionId(options.images, e.target.value) }))}
                placeholder="输入镜像名称或ID"
                className="w-full rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm outline-none transition-all placeholder:text-zinc-500 hover:opacity-80"
              />
              <datalist id="image-options">
                {options.images.map((x) => (
                  <option key={x.id} value={x.id} label={x.name} />
                ))}
              </datalist>
            </>
          )}
        </label>

        <label className="text-sm">
          <span className="mb-1 block text-zinc-300">规格</span>
          {form.provider === 'aws' && form.resource_type === 'lightsail' ? (
            <select
              value={form.size}
              onChange={(e) => setForm({ ...form, size: e.target.value })}
              className="w-full rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2 outline-none transition-all hover:opacity-80"
            >
              <option value="">请选择</option>
              {options.sizes.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </select>
          ) : (
            <>
              <input
                list="size-options"
                value={form.size}
                onChange={(e) => setForm({ ...form, size: e.target.value })}
                onBlur={(e) => setForm((prev) => ({ ...prev, size: resolveOptionId(options.sizes, e.target.value) }))}
                placeholder="输入规格名称或ID"
                className="w-full rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm outline-none transition-all placeholder:text-zinc-500 hover:opacity-80"
              />
              <datalist id="size-options">
                {options.sizes.map((x) => (
                  <option key={x.id} value={x.id} label={x.name} />
                ))}
              </datalist>
            </>
          )}
          {options.sizes.length > 0 && (
            <div className="mt-1 text-xs text-zinc-500">
              {(() => {
                const selected = options.sizes.find((x) => x.id === form.size)
                if (!selected?.spec) return null
                const memory = selected.spec.memory_gb ? `${selected.spec.memory_gb} GB` : '-'
                const cpu = selected.spec.cpu ?? '-'
                const disk = selected.spec.disk_gb ? `${selected.spec.disk_gb} GB` : '-'
                const transfer = selected.spec.transfer_gb
                  ? `${selected.spec.transfer_gb} GB/月`
                  : selected.spec.transfer_tb
                    ? `${selected.spec.transfer_tb} TB/月`
                    : selected.spec.transfer || '-'
                return `Memory ${memory} / Processing ${cpu} / Storage ${disk} / Transfer ${transfer}`
              })()}
            </div>
          )}
        </label>

        {form.provider === 'aws' && form.resource_type === 'ec2' && (
          <>
            <label className="text-sm">
              <span className="mb-1 block text-zinc-300">密钥对</span>
              <select
                value={form.key_name}
                onChange={(e) => setForm({ ...form, key_name: e.target.value })}
                className="w-full rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2 outline-none transition-all hover:opacity-80"
              >
                <option value="">请选择</option>
                {options.key_pairs.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="text-sm">
              <span className="mb-1 block text-zinc-300">硬盘大小（GB）</span>
              <input
                type="number"
                min="1"
                value={form.extra?.disk_size_gb ?? ''}
                onChange={(e) =>
                  setForm({
                    ...form,
                    extra: {
                      ...form.extra,
                      disk_size_gb: e.target.value,
                    },
                  })
                }
                placeholder="留空使用镜像默认大小"
                className="w-full rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2 outline-none transition-all placeholder:text-zinc-500 hover:opacity-80"
              />
            </label>
          </>
        )}

        {form.provider === 'aws' && form.resource_type === 'lightsail' && (
          <label className="text-sm">
            <span className="mb-1 block text-zinc-300">密钥对</span>
            <select
              value={form.key_name}
              onChange={(e) => setForm({ ...form, key_name: e.target.value })}
              className="w-full rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2 outline-none transition-all hover:opacity-80"
            >
              <option value="">请选择</option>
              {options.key_pairs.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </select>
          </label>
        )}

        <label className="text-sm">
          <span className="mb-1 block text-zinc-300">数量</span>
          <input
            type="number"
            min="1"
            value={form.count}
            onChange={(e) => setForm({ ...form, count: e.target.value })}
            className="w-full rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2 outline-none transition-all hover:opacity-80"
          />
        </label>

        <div className="md:col-span-2">
          <button className="rounded-xl border border-violet-500/40 bg-violet-600/80 px-4 py-2 text-sm font-semibold transition-all hover:opacity-80">
            提交创建
          </button>
        </div>
      </form>
    </section>
  )
}
