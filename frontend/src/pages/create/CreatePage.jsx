import { createInstance, getAccounts, getInstanceOptions, importAwsKeyPair } from '../../api'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Cpu,
  Database,
  Gauge,
  HardDrive,
  KeyRound,
  Minus,
  Plus,
  RefreshCw,
  Rocket,
  Server,
  Upload,
  X,
} from 'lucide-react'

import { ProviderBadge, ResourceTypeBadge } from '../../components/ProviderBadge'
import Button from '../../components/ui/Button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/Card'
import { Field, Input, Select } from '../../components/ui/Field'
import PageHeader from '../../components/ui/PageHeader'
import { useToast } from '../../components/ui/Toast'
import { formatRegionLabel } from '../../lib/regions'

const RESOURCE_META = {
  ec2: {
    title: 'Amazon EC2',
    desc: '弹性云服务器，支持自定义规格、AMI 镜像与 EBS 卷容量',
  },
  lightsail: {
    title: 'AWS Lightsail',
    desc: '套餐式轻量实例，捆绑计算、SSD 存储与固定月度流量包',
  },
  droplet: {
    title: 'DigitalOcean Droplet',
    desc: '简洁高效的 Linux 虚拟机，支持全球多数据中心快速开通',
  },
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

export default function CreatePage({ onNavigate }) {
  const toast = useToast()
  const [accounts, setAccounts] = useState([])
  const optionsRequestRef = useRef(0)
  const refreshOptionsRef = useRef(false)
  const keyFileInputRef = useRef(null)
  const [submitting, setSubmitting] = useState(false)
  const [keyUploadFile, setKeyUploadFile] = useState(null)
  const [keyUploadName, setKeyUploadName] = useState('')
  const [optionsError, setOptionsError] = useState('')
  const [optionsLoading, setOptionsLoading] = useState(false)
  const [refreshCounter, setRefreshCounter] = useState(0)
  const [options, setOptions] = useState({
    resource_types: [
      { id: 'ec2', name: 'ec2' },
      { id: 'lightsail', name: 'lightsail' },
    ],
    regions: [],
    availability_zones: [],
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
      availability_zone: '',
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
    setKeyUploadFile(null)
    setKeyUploadName('')
    if (keyFileInputRef.current) keyFileInputRef.current.value = ''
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
        availability_zone: '',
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
      availability_zones: [],
      images: [],
      sizes: [],
      key_pairs: [],
    }))
  }, [form.account_id, selectedAccount])

  useEffect(() => {
    if (!form.account_id) return
    const provider = selectedAccount?.provider || form.provider
    if (provider === 'aws' && !form.resource_type) {
      optionsRequestRef.current += 1
      setOptionsError('')
      setOptionsLoading(false)
      return
    }
    const params = {
      account_id: Number(form.account_id),
      provider,
      resource_type: form.resource_type || undefined,
      region: form.region || undefined,
    }
    const requestId = optionsRequestRef.current + 1
    optionsRequestRef.current = requestId
    setOptionsError('')
    setOptionsLoading(true)
    const refresh = refreshOptionsRef.current
    refreshOptionsRef.current = false
    getInstanceOptions(params, { refresh })
      .then((data) => {
        if (optionsRequestRef.current !== requestId) return
        const regions = normalizeOptions(data.regions)
        const availabilityZones = normalizeOptions(data.availability_zones)
        const images = normalizeOptions(data.images)
        const sizes = normalizeOptions(data.sizes)
        const keyPairs = normalizeOptions(data.key_pairs)
        setOptions((prev) => ({
          ...prev,
          regions,
          availability_zones: availabilityZones,
          images,
          sizes,
          key_pairs: keyPairs,
        }))
        if (!form.provider && provider) {
          setForm((prev) => ({ ...prev, provider }))
        }
        if (!form.region && regions.length && form.resource_type !== 'lightsail') {
          setForm((prev) => ({ ...prev, region: regions[0].id }))
        }
        if (form.resource_type === 'lightsail') {
          setForm((prev) => ({
            ...prev,
            extra: {
              ...prev.extra,
              availability_zone: availabilityZones.some((zone) => zone.id === prev.extra?.availability_zone)
                ? prev.extra.availability_zone
                : availabilityZones[0]?.id || '',
            },
          }))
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
          setForm((prev) => (prev.key_name ? prev : { ...prev, key_name: keyPairs[0].id }))
        }
      })
      .catch((error) => {
        if (optionsRequestRef.current !== requestId) return
        setOptionsError(error.response?.data?.detail || error.message || '实例选项加载失败')
        setOptions((prev) => ({ ...prev, images: [], sizes: [], key_pairs: [] }))
      })
      .finally(() => {
        if (optionsRequestRef.current === requestId) setOptionsLoading(false)
      })
  }, [form.account_id, form.resource_type, form.region, selectedAccount, form.provider, refreshCounter])

  const selectedSizeDetail = useMemo(() => {
    const selected = options.sizes.find((x) => x.id === form.size)
    if (!selected?.spec) return null
    const memory = selected.spec.memory_gb ? `${selected.spec.memory_gb} GB` : '-'
    const cpu = selected.spec.cpu != null ? `${selected.spec.cpu} vCPU` : '-'
    const disk = selected.spec.disk_gb ? `${selected.spec.disk_gb} GB` : '-'
    const transfer = selected.spec.transfer_gb
      ? `${selected.spec.transfer_gb} GB/月`
      : selected.spec.transfer_tb
        ? `${selected.spec.transfer_tb} TB/月`
        : selected.spec.transfer || '-'
    return { cpu, memory, disk, transfer }
  }, [options.sizes, form.size])

  const selectedImageObj = useMemo(
    () => options.images.find((x) => x.id === form.image) || null,
    [options.images, form.image],
  )

  const handleResourceTypeChange = (nextType) => {
    setKeyUploadFile(null)
    setKeyUploadName('')
    if (keyFileInputRef.current) keyFileInputRef.current.value = ''
    setForm((prev) => ({
      ...prev,
      resource_type: nextType,
      region: '',
      image: '',
      size: '',
      key_name: '',
      extra: { ...prev.extra, availability_zone: '' },
    }))
  }

  const submit = async (e) => {
    e.preventDefault()
    setSubmitting(true)
    try {
      if (!form.account_id || !form.resource_type || !form.region || !form.name.trim() || !form.image || !form.size) {
        throw new Error('请先完整填写账号、资源类型、区域、实例名称、镜像和规格')
      }
      if (form.resource_type === 'lightsail' && !form.extra?.availability_zone) {
        throw new Error('请选择 Lightsail 可用区')
      }
      let keyName = form.key_name
      if (keyUploadFile) {
        if (!form.account_id || !form.region || !['ec2', 'lightsail'].includes(form.resource_type)) {
          throw new Error('请先选择 AWS 账号、资源类型和区域')
        }
        if (!keyUploadName.trim()) throw new Error('请填写上传后的密钥对名称')
        if (keyUploadFile.size > 16384) throw new Error('密钥文件不能超过 16 KB')
        const imported = await importAwsKeyPair({
          account_id: Number(form.account_id),
          resource_type: form.resource_type,
          region: form.region,
          name: keyUploadName.trim(),
          key_material: await keyUploadFile.text(),
        })
        keyName = imported.key_name
        setForm((prev) => ({ ...prev, key_name: keyName }))
        setOptions((prev) => ({
          ...prev,
          key_pairs: prev.key_pairs.some((item) => item.id === keyName)
            ? prev.key_pairs
            : [...prev.key_pairs, { id: keyName, name: keyName }],
        }))
        setKeyUploadFile(null)
        setKeyUploadName('')
        if (keyFileInputRef.current) keyFileInputRef.current.value = ''
      }
      const extra = { ...form.extra }
      if (extra.disk_size_gb) extra.disk_size_gb = Number(extra.disk_size_gb)
      else delete extra.disk_size_gb
      if (keyName) extra.key_name = keyName
      const payload = {
        ...form,
        account_id: Number(form.account_id),
        count: Number(form.count),
        key_name: keyName,
        extra,
      }
      const result = await createInstance(payload)
      if (result?.code && result.code !== 20000) {
        const detail = result?.data?.error ? `${result.data.error}` : ''
        toast.error(result.message || '创建失败', detail)
        return
      }
      toast.success('已提交创建任务', `${form.name} × ${form.count} 台 · 可在任务中心查看进度`)
    } catch (err) {
      const message = err?.response?.data?.detail || err?.response?.data?.message || err?.message || '创建失败'
      toast.error('创建实例失败', message)
    } finally {
      setSubmitting(false)
    }
  }

  const isLightsail = form.provider === 'aws' && form.resource_type === 'lightsail'
  const isEc2 = form.provider === 'aws' && form.resource_type === 'ec2'

  const missingFields = useMemo(() => {
    const list = []
    if (!form.account_id) list.push('云账号')
    if (!form.resource_type) list.push('资源类型')
    if (!form.region) list.push('地域')
    if (isLightsail && !form.extra?.availability_zone) list.push('可用区')
    if (!form.image) list.push('系统镜像')
    if (!form.size) list.push('实例规格')
    if (!form.name.trim()) list.push('实例名称')
    return list
  }, [form, isLightsail])

  return (
    <section className="space-y-6">
      <PageHeader
        eyebrow="Provisioning Workbench"
        title="创建实例"
        description="按步骤选择目标云账号、地域、镜像与计算规格。区域与镜像元数据会自动缓存至本地，加速重复部署。"
        actions={
          <Button
            variant="secondary"
            size="sm"
            disabled={!form.account_id || (form.provider === 'aws' && !form.resource_type) || optionsLoading}
            onClick={() => {
              refreshOptionsRef.current = true
              setRefreshCounter((value) => value + 1)
            }}
          >
            <RefreshCw size={14} className={optionsLoading ? 'animate-spin' : ''} aria-hidden />
            {optionsLoading ? '同步云端配置中...' : '强制刷新配置缓存'}
          </Button>
        }
      />

      <form id="sp-create-form" onSubmit={submit} className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        {/* Left Main Configuration Steps */}
        <div className="space-y-5 lg:col-span-8">
          {/* Step 1: Target & Region */}
          <Card>
            <CardHeader>
              <div className="flex items-center gap-3">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-brand-500/15 font-mono text-xs font-bold text-brand-600 dark:text-brand-300">
                  01
                </span>
                <div>
                  <CardTitle>目标账号与地域</CardTitle>
                  <CardDescription>选定云账号后将加载对应的产品类型与可用数据中心。</CardDescription>
                </div>
              </div>
              {selectedAccount ? <ProviderBadge provider={selectedAccount.provider} /> : null}
            </CardHeader>
            <CardContent className="space-y-4">
              {optionsError ? (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3.5 text-xs text-rose-700 dark:text-rose-300"
                >
                  <AlertCircle size={16} className="mt-0.5 shrink-0" aria-hidden />
                  <div className="min-w-0 leading-relaxed">{optionsError}</div>
                </div>
              ) : null}

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <Field
                  label="云厂商账号"
                  required
                  extra={
                    !accounts.length && onNavigate ? (
                      <button
                        type="button"
                        onClick={() => onNavigate('accounts')}
                        className="cursor-pointer font-medium text-brand-600 hover:underline dark:text-brand-400"
                      >
                        去添加账号 →
                      </button>
                    ) : null
                  }
                >
                  <Select
                    value={form.account_id}
                    onChange={(e) => setForm({ ...form, account_id: e.target.value })}
                  >
                    <option value="">请选择云账号</option>
                    {accounts.map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.name} ({x.provider.toUpperCase()})
                      </option>
                    ))}
                  </Select>
                </Field>

                <Field label="地域 (Region)" required>
                  <Select
                    value={form.region}
                    disabled={!form.account_id || (form.provider === 'aws' && !form.resource_type)}
                    onChange={(e) => {
                      setKeyUploadFile(null)
                      setKeyUploadName('')
                      if (keyFileInputRef.current) keyFileInputRef.current.value = ''
                      setForm((prev) => ({
                        ...prev,
                        region: e.target.value,
                        image: '',
                        size: '',
                        key_name: '',
                        extra: { ...prev.extra, availability_zone: '' },
                      }))
                    }}
                  >
                    <option value="">{optionsLoading && !options.regions.length ? '加载地域中...' : '请选择地域'}</option>
                    {options.regions.map((x) => (
                      <option key={x.id} value={x.id}>
                        {formatRegionLabel(x.id, form.provider) || x.name}
                      </option>
                    ))}
                  </Select>
                </Field>
              </div>

              {/* Visual Resource Type Cards */}
              <div>
                <span className="mb-2 block text-xs font-semibold text-ink-secondary">
                  计算产品类型 <span className="text-rose-500 dark:text-rose-400">*</span>
                </span>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {options.resource_types.map((rt) => {
                    const active = form.resource_type === rt.id
                    const meta = RESOURCE_META[rt.id] || { title: rt.name, desc: '云端计算实例' }
                    return (
                      <button
                        key={rt.id}
                        type="button"
                        disabled={!form.account_id}
                        onClick={() => handleResourceTypeChange(rt.id)}
                        className={[
                          'group flex cursor-pointer flex-col items-start rounded-xl border p-3.5 text-left transition-all disabled:cursor-not-allowed disabled:opacity-50',
                          active
                            ? 'border-brand-500 bg-brand-500/10 ring-2 ring-brand-500/20'
                            : 'border-panel-border bg-surface-2/60 hover:border-panel-border-strong hover:bg-surface-2',
                        ].join(' ')}
                      >
                        <div className="flex w-full items-center justify-between gap-2">
                          <span className="text-sm font-bold text-ink">{meta.title}</span>
                          <ResourceTypeBadge type={rt.id} />
                        </div>
                        <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">{meta.desc}</p>
                      </button>
                    )
                  })}
                </div>
              </div>

              {isLightsail && (
                <Field label="可用区 (Availability Zone)" required>
                  <Select
                    value={form.extra?.availability_zone || ''}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        extra: { ...prev.extra, availability_zone: e.target.value },
                      }))
                    }
                  >
                    <option value="">请选择可用区</option>
                    {options.availability_zones.map((zone) => (
                      <option key={zone.id} value={zone.id}>
                        {zone.name}
                      </option>
                    ))}
                  </Select>
                </Field>
              )}
            </CardContent>
          </Card>

          {/* Step 2: Image & Compute Spec */}
          <Card>
            <CardHeader>
              <div className="flex items-center gap-3">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-brand-500/15 font-mono text-xs font-bold text-brand-600 dark:text-brand-300">
                  02
                </span>
                <div>
                  <CardTitle>系统镜像与计算规格</CardTitle>
                  <CardDescription>支持直接下拉选择或输入关键字快速检索镜像与实例机型。</CardDescription>
                </div>
              </div>
              {optionsLoading ? (
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-brand-600 dark:text-brand-400">
                  <RefreshCw size={13} className="animate-spin" aria-hidden />
                  正在读取选项...
                </span>
              ) : null}
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <Field
                  label="操作系统镜像 (Image / Blueprint)"
                  required
                  hint={
                    !isLightsail && selectedImageObj && selectedImageObj.name !== selectedImageObj.id
                      ? `已匹配：${selectedImageObj.name}`
                      : undefined
                  }
                >
                  {isLightsail ? (
                    <Select value={form.image} onChange={(e) => setForm({ ...form, image: e.target.value })}>
                      <option value="">请选择镜像</option>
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
                        onBlur={(e) =>
                          setForm((prev) => ({ ...prev, image: resolveOptionId(options.images, e.target.value) }))
                        }
                        placeholder="输入或选择镜像名称 / AMI ID"
                      />
                      <datalist id="image-options">
                        {options.images.map((x) => (
                          <option key={x.id} value={x.id} label={x.name} />
                        ))}
                      </datalist>
                    </>
                  )}
                </Field>

                <Field label="实例规格 (Instance Size / Bundle)" required>
                  {isLightsail ? (
                    <Select value={form.size} onChange={(e) => setForm({ ...form, size: e.target.value })}>
                      <option value="">请选择套餐规格</option>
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
                        onBlur={(e) =>
                          setForm((prev) => ({ ...prev, size: resolveOptionId(options.sizes, e.target.value) }))
                        }
                        placeholder="例如 t3.micro / s-1vcpu-1gb"
                      />
                      <datalist id="size-options">
                        {options.sizes.map((x) => (
                          <option key={x.id} value={x.id} label={x.name} />
                        ))}
                      </datalist>
                    </>
                  )}
                </Field>
              </div>

              {/* Hardware Spec Strip */}
              {selectedSizeDetail ? (
                <div className="grid grid-cols-2 gap-2.5 rounded-xl border border-panel-border bg-surface-2/70 p-3 sm:grid-cols-4">
                  <div className="flex items-center gap-2.5">
                    <Cpu size={15} className="shrink-0 text-brand-500" aria-hidden />
                    <div>
                      <div className="text-[10px] uppercase tracking-wider text-ink-faint">处理器</div>
                      <div className="font-mono text-xs font-semibold text-ink">{selectedSizeDetail.cpu}</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <Database size={15} className="shrink-0 text-brand-500" aria-hidden />
                    <div>
                      <div className="text-[10px] uppercase tracking-wider text-ink-faint">内存</div>
                      <div className="font-mono text-xs font-semibold text-ink">{selectedSizeDetail.memory}</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <HardDrive size={15} className="shrink-0 text-brand-500" aria-hidden />
                    <div>
                      <div className="text-[10px] uppercase tracking-wider text-ink-faint">存储卷</div>
                      <div className="font-mono text-xs font-semibold text-ink">{selectedSizeDetail.disk}</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <Gauge size={15} className="shrink-0 text-brand-500" aria-hidden />
                    <div>
                      <div className="text-[10px] uppercase tracking-wider text-ink-faint">流量配额</div>
                      <div className="font-mono text-xs font-semibold text-ink">{selectedSizeDetail.transfer}</div>
                    </div>
                  </div>
                </div>
              ) : null}

              {isEc2 ? (
                <Field label="自定义根卷容量（GB）" hint="可选，留空则默认采用所选 AMI 镜像自带的磁盘容量。">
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
                    className="max-w-xs"
                  />
                </Field>
              ) : null}
            </CardContent>
          </Card>

          {/* Step 3: Identity, Count & SSH Key */}
          <Card>
            <CardHeader>
              <div className="flex items-center gap-3">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-brand-500/15 font-mono text-xs font-bold text-brand-600 dark:text-brand-300">
                  03
                </span>
                <div>
                  <CardTitle>访问凭证与实例命名</CardTitle>
                  <CardDescription>配置主机名称、批量开通台数与 SSH 登录密钥对。</CardDescription>
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                <Field label="实例名称" required className="md:col-span-2">
                  <Input
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder="例如 prod-web-node"
                  />
                </Field>

                <Field label="创建台数" required>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      aria-label="减少数量"
                      onClick={() =>
                        setForm((prev) => ({ ...prev, count: Math.max(1, Number(prev.count || 1) - 1) }))
                      }
                      className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-panel-border bg-surface-2 text-ink-secondary transition-colors hover:border-panel-border-strong hover:text-ink"
                    >
                      <Minus size={14} aria-hidden />
                    </button>
                    <Input
                      type="number"
                      min="1"
                      value={form.count}
                      onChange={(e) => setForm({ ...form, count: e.target.value })}
                      className="text-center font-mono"
                    />
                    <button
                      type="button"
                      aria-label="增加数量"
                      onClick={() => setForm((prev) => ({ ...prev, count: Number(prev.count || 1) + 1 }))}
                      className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-panel-border bg-surface-2 text-ink-secondary transition-colors hover:border-panel-border-strong hover:text-ink"
                    >
                      <Plus size={14} aria-hidden />
                    </button>
                  </div>
                </Field>
              </div>

              {(isEc2 || isLightsail) && (
                <div className="space-y-4 pt-1">
                  <Field
                    label="云端已有密钥对 (SSH Key Pair)"
                    hint={
                      form.region && !options.key_pairs.length
                        ? `当前账号在该区域暂无 ${isLightsail ? 'Lightsail' : 'EC2'} 密钥对，可在下方上传导入或前往「账号管理」生成。`
                        : undefined
                    }
                  >
                    <Select
                      value={form.key_name}
                      disabled={Boolean(keyUploadFile)}
                      onChange={(e) => setForm({ ...form, key_name: e.target.value })}
                    >
                      <option value="">请选择密钥对（可选）</option>
                      {options.key_pairs.map((x) => (
                        <option key={x.id} value={x.id}>
                          {x.name}
                        </option>
                      ))}
                    </Select>
                  </Field>

                  {/* Local Key Upload Sub-card */}
                  <div className="rounded-2xl border border-panel-border bg-surface-2/55 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-2.5">
                        <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-panel-border bg-surface text-brand-600 dark:text-brand-400">
                          <Upload size={15} aria-hidden />
                        </div>
                        <div>
                          <p className="text-xs font-bold text-ink">上传并导入本地密钥对（可选）</p>
                          <p className="mt-0.5 text-[11px] leading-relaxed text-ink-muted">
                            支持 OpenSSH <code className="font-mono">.pub</code> 公钥或未加密 <code className="font-mono">.pem</code> 私钥（私钥仅在后端内存临时提取公钥，绝不落盘存储）。
                          </p>
                        </div>
                      </div>
                      {keyUploadFile ? (
                        <button
                          type="button"
                          onClick={() => {
                            setKeyUploadFile(null)
                            setKeyUploadName('')
                            if (keyFileInputRef.current) keyFileInputRef.current.value = ''
                          }}
                          className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-panel-border bg-surface px-2 py-1 text-[11px] font-medium text-ink-muted hover:text-rose-500"
                        >
                          <X size={12} aria-hidden />
                          取消上传
                        </button>
                      ) : null}
                    </div>

                    <div className="mt-3.5 grid grid-cols-1 gap-3 md:grid-cols-2">
                      <Field label="选择密钥文件">
                        <Input
                          ref={keyFileInputRef}
                          type="file"
                          accept=".pub,.pem,.key"
                          onChange={(e) => {
                            const file = e.target.files?.[0] || null
                            setKeyUploadFile(file)
                            if (file) {
                              const base = file.name
                                .replace(/\.(pub|pem|key)$/i, '')
                                .replace(/[^A-Za-z0-9_-]/g, '-')
                                .replace(/^-+|-+$/g, '')
                              setKeyUploadName(base.length >= 2 ? base : 'imported-key')
                            } else {
                              setKeyUploadName('')
                            }
                          }}
                        />
                      </Field>
                      <Field label="导入后的 AWS 密钥名称">
                        <Input
                          value={keyUploadName}
                          onChange={(e) => setKeyUploadName(e.target.value)}
                          disabled={!keyUploadFile}
                          placeholder="选择文件后自动生成，可修改"
                        />
                      </Field>
                    </div>

                    {keyUploadFile ? (
                      <p className="mt-2.5 flex items-center gap-1.5 text-[11px] font-medium text-brand-600 dark:text-brand-300">
                        <KeyRound size={12} aria-hidden />
                        提交时将自动导入为「{keyUploadName || '...'}」并优先绑定至本次新实例。
                      </p>
                    ) : null}
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Right Sticky Deployment Summary */}
        <aside className="lg:sticky lg:top-20 lg:col-span-4">
          <Card className="overflow-hidden">
            <CardHeader className="bg-surface-2/50">
              <div className="flex items-center gap-2.5">
                <Server size={16} className="text-brand-500" aria-hidden />
                <div>
                  <CardTitle>部署配置清单</CardTitle>
                  <CardDescription>核对参数后下发异步创建任务</CardDescription>
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <dl className="divide-y divide-panel-border/70 text-xs">
                <div className="flex items-center justify-between gap-3 py-2.5">
                  <dt className="text-ink-muted">目标云账号</dt>
                  <dd className="truncate font-semibold text-ink">
                    {selectedAccount ? selectedAccount.name : <span className="text-ink-faint">未选择</span>}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-3 py-2.5">
                  <dt className="text-ink-muted">产品类型</dt>
                  <dd className="flex items-center gap-1.5">
                    {form.provider ? <ProviderBadge provider={form.provider} size="xs" /> : null}
                    {form.resource_type ? (
                      <ResourceTypeBadge type={form.resource_type} />
                    ) : (
                      <span className="text-ink-faint">未选择</span>
                    )}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-3 py-2.5">
                  <dt className="text-ink-muted">部署地域</dt>
                  <dd className="truncate font-mono text-ink">
                    {form.region ? formatRegionLabel(form.region, form.provider) : <span className="font-sans text-ink-faint">未选择</span>}
                  </dd>
                </div>
                {isLightsail ? (
                  <div className="flex items-center justify-between gap-3 py-2.5">
                    <dt className="text-ink-muted">可用区</dt>
                    <dd className="font-mono text-ink">{form.extra?.availability_zone || '-'}</dd>
                  </div>
                ) : null}
                <div className="flex items-center justify-between gap-3 py-2.5">
                  <dt className="shrink-0 text-ink-muted">系统镜像</dt>
                  <dd className="max-w-[180px] truncate font-mono text-ink" title={selectedImageObj?.name || form.image}>
                    {selectedImageObj?.name || form.image || <span className="font-sans text-ink-faint">未选择</span>}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-3 py-2.5">
                  <dt className="text-ink-muted">实例规格</dt>
                  <dd className="font-mono font-semibold text-ink">
                    {form.size || <span className="font-sans font-normal text-ink-faint">未选择</span>}
                  </dd>
                </div>
                {isEc2 && form.extra?.disk_size_gb ? (
                  <div className="flex items-center justify-between gap-3 py-2.5">
                    <dt className="text-ink-muted">自定义磁盘</dt>
                    <dd className="font-mono text-ink">{form.extra.disk_size_gb} GB</dd>
                  </div>
                ) : null}
                {(isEc2 || isLightsail) ? (
                  <div className="flex items-center justify-between gap-3 py-2.5">
                    <dt className="text-ink-muted">SSH 密钥</dt>
                    <dd className="max-w-[170px] truncate font-mono text-ink">
                      {keyUploadFile
                        ? `${keyUploadName || '待命名'} (上传)`
                        : form.key_name || <span className="font-sans text-ink-faint">未指定</span>}
                    </dd>
                  </div>
                ) : null}
                <div className="flex items-center justify-between gap-3 py-2.5">
                  <dt className="text-ink-muted">实例名称 × 数量</dt>
                  <dd className="truncate font-semibold text-ink">
                    {form.name || '-'} <span className="font-mono text-brand-600 dark:text-brand-400">× {form.count}</span>
                  </dd>
                </div>
              </dl>

              {missingFields.length > 0 ? (
                <div className="rounded-xl border border-amber-500/25 bg-amber-500/10 px-3 py-2.5 text-[11px] leading-relaxed text-amber-700 dark:text-amber-300">
                  待完善项：{missingFields.join('、')}
                </div>
              ) : (
                <div className="flex items-center gap-2 rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3 py-2.5 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                  <CheckCircle2 size={14} className="shrink-0" aria-hidden />
                  配置校验就绪，可立即提交创建
                </div>
              )}

              <Button
                type="submit"
                size="lg"
                loading={submitting}
                disabled={submitting}
                className="w-full shadow-glow"
              >
                <Rocket size={15} aria-hidden />
                提交创建任务
              </Button>

              {onNavigate ? (
                <button
                  type="button"
                  onClick={() => onNavigate('jobs')}
                  className="flex w-full cursor-pointer items-center justify-center gap-1 pt-1 text-xs font-medium text-ink-muted transition-colors hover:text-ink"
                >
                  <span>前往任务中心查看历史创建记录</span>
                  <ArrowRight size={12} aria-hidden />
                </button>
              ) : null}
            </CardContent>
          </Card>
        </aside>
      </form>
    </section>
  )
}
