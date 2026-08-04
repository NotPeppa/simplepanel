import { createInstance, getAccounts, getInstanceOptions } from '../../api'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Rocket } from 'lucide-react'

import Button from '../../components/ui/Button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/Card'
import { Field, Input, Select } from '../../components/ui/Field'
import PageHeader from '../../components/ui/PageHeader'
import { formatRegionLabel } from '../../lib/regions'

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

export default function CreatePage() {
  const [accounts, setAccounts] = useState([])
  const optionsRequestRef = useRef(0)
  const [submitting, setSubmitting] = useState(false)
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
    [accounts, form.account_id],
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

  const selectedSpec = useMemo(() => {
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
    return `Memory ${memory} · CPU ${cpu} · Disk ${disk} · Transfer ${transfer}`
  }, [options.sizes, form.size])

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
    setSubmitting(true)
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
    } finally {
      setSubmitting(false)
    }
  }

  const isLightsail = form.provider === 'aws' && form.resource_type === 'lightsail'
  const isEc2 = form.provider === 'aws' && form.resource_type === 'ec2'

  return (
    <section className="space-y-5">
      <PageHeader
        title="创建实例"
        description="选择账号与规格后提交创建任务。创建结果可在任务中心查看。"
      />

      <Card>
        <CardHeader>
          <div>
            <CardTitle>实例配置</CardTitle>
            <CardDescription>选项会随账号、资源类型与区域联动刷新。</CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          <form onSubmit={submit} className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <Field label="账号" required>
              <Select
                value={form.account_id}
                onChange={(e) => setForm({ ...form, account_id: e.target.value })}
              >
                <option value="">请选择</option>
                {accounts.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name} ({x.provider})
                  </option>
                ))}
              </Select>
            </Field>

            <Field label="厂商">
              <Input value={form.provider || '-'} disabled />
            </Field>

            <Field label="资源类型" required>
              <Select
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
              >
                <option value="">请选择</option>
                {options.resource_types.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
              </Select>
            </Field>

            <Field label="区域" required>
              <Select
                value={form.region}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    region: e.target.value,
                    image: '',
                    size: '',
                  }))
                }
              >
                <option value="">请选择</option>
                {options.regions.map((x) => (
                  <option key={x.id} value={x.id}>
                    {formatRegionLabel(x.id, form.provider) || x.name}
                  </option>
                ))}
              </Select>
            </Field>

            <Field label="实例名称" required>
              <Input
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </Field>

            <Field label="镜像" required>
              {isLightsail ? (
                <Select value={form.image} onChange={(e) => setForm({ ...form, image: e.target.value })}>
                  <option value="">请选择</option>
                  {options.images.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.name}
                    </option>
                  ))}
                </Select>
              ) : (
                <>
                  <Input
                    list="image-options"
                    value={form.image}
                    onChange={(e) => setForm({ ...form, image: e.target.value })}
                    onBlur={(e) => setForm((prev) => ({ ...prev, image: resolveOptionId(options.images, e.target.value) }))}
                    placeholder="输入镜像名称或 ID"
                  />
                  <datalist id="image-options">
                    {options.images.map((x) => (
                      <option key={x.id} value={x.id} label={x.name} />
                    ))}
                  </datalist>
                </>
              )}
            </Field>

            <Field label="规格" required hint={selectedSpec || undefined}>
              {isLightsail ? (
                <Select value={form.size} onChange={(e) => setForm({ ...form, size: e.target.value })}>
                  <option value="">请选择</option>
                  {options.sizes.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.name}
                    </option>
                  ))}
                </Select>
              ) : (
                <>
                  <Input
                    list="size-options"
                    value={form.size}
                    onChange={(e) => setForm({ ...form, size: e.target.value })}
                    onBlur={(e) => setForm((prev) => ({ ...prev, size: resolveOptionId(options.sizes, e.target.value) }))}
                    placeholder="输入规格名称或 ID"
                  />
                  <datalist id="size-options">
                    {options.sizes.map((x) => (
                      <option key={x.id} value={x.id} label={x.name} />
                    ))}
                  </datalist>
                </>
              )}
            </Field>

            {isEc2 && (
              <>
                <Field label="密钥对">
                  <Select value={form.key_name} onChange={(e) => setForm({ ...form, key_name: e.target.value })}>
                    <option value="">请选择</option>
                    {options.key_pairs.map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.name}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="硬盘大小（GB）" hint="留空使用镜像默认大小">
                  <Input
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
                    placeholder="例如 20"
                  />
                </Field>
              </>
            )}

            {isLightsail && (
              <Field label="密钥对">
                <Select value={form.key_name} onChange={(e) => setForm({ ...form, key_name: e.target.value })}>
                  <option value="">请选择</option>
                  {options.key_pairs.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.name}
                    </option>
                  ))}
                </Select>
              </Field>
            )}

            <Field label="数量" required>
              <Input
                type="number"
                min="1"
                value={form.count}
                onChange={(e) => setForm({ ...form, count: e.target.value })}
              />
            </Field>

            <div className="md:col-span-2 pt-1">
              <Button type="submit" loading={submitting} disabled={submitting}>
                <Rocket size={14} aria-hidden />
                提交创建
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </section>
  )
}
