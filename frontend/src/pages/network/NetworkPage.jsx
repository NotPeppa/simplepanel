import {
  addLightsailRule,
  addSgRule,
  getAccounts,
  getInstances,
  getLightsailFirewall,
  getSecurityGroup,
  removeLightsailRule,
  removeSgRule,
} from '../../api'
import { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, Globe, Lock, Plus, RefreshCw, Shield, ShieldCheck, Trash2, Zap } from 'lucide-react'

import { ResourceTypeBadge } from '../../components/ProviderBadge'
import Button from '../../components/ui/Button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/Card'
import { useConfirm } from '../../components/ui/ConfirmDialog'
import CopyText from '../../components/ui/CopyText'
import EmptyState from '../../components/ui/EmptyState'
import { Field, Input, Select } from '../../components/ui/Field'
import PageHeader from '../../components/ui/PageHeader'
import { Table, TBody, Td, Th, THead, Tr } from '../../components/ui/Table'
import { useToast } from '../../components/ui/Toast'
import { formatRegionLabel } from '../../lib/regions'

const RULE_TYPES = [
  { id: 'custom-tcp', label: '自定义 TCP', protocol: 'tcp', from_port: 22, to_port: 22 },
  { id: 'custom-udp', label: '自定义 UDP', protocol: 'udp', from_port: 53, to_port: 53 },
  { id: 'custom-icmp4', label: '自定义 ICMP - IPv4', protocol: 'icmp', from_port: 8, to_port: 0 },
  { id: 'custom-icmp6', label: '自定义 ICMP - IPv6', protocol: '58', from_port: 128, to_port: 0 },
  { id: 'custom-protocol', label: '自定义协议', protocol: 'tcp', from_port: 0, to_port: 0 },
  { id: 'all-tcp', label: '所有 TCP', protocol: 'tcp', from_port: 0, to_port: 65535 },
  { id: 'all-udp', label: '所有 UDP', protocol: 'udp', from_port: 0, to_port: 65535 },
  { id: 'all-icmp4', label: '所有 ICMP - IPv4', protocol: 'icmp', from_port: -1, to_port: -1 },
  { id: 'all-icmp6', label: '所有 ICMP - IPv6', protocol: '58', from_port: -1, to_port: -1 },
  { id: 'all', label: '所有流量', protocol: '-1', from_port: 0, to_port: 65535 },
]

const QUICK_PRESETS = [
  { label: 'SSH · 22', type: 'custom-tcp', protocol: 'tcp', from_port: 22, to_port: 22 },
  { label: 'HTTP · 80', type: 'custom-tcp', protocol: 'tcp', from_port: 80, to_port: 80 },
  { label: 'HTTPS · 443', type: 'custom-tcp', protocol: 'tcp', from_port: 443, to_port: 443 },
  { label: 'MySQL · 3306', type: 'custom-tcp', protocol: 'tcp', from_port: 3306, to_port: 3306 },
  { label: 'RDP · 3389', type: 'custom-tcp', protocol: 'tcp', from_port: 3389, to_port: 3389 },
  { label: '全部流量', type: 'all', protocol: '-1', from_port: 0, to_port: 65535 },
]

const defaultRuleType = RULE_TYPES[0]

const emptyRuleForm = {
  type: defaultRuleType.id,
  protocol: defaultRuleType.protocol,
  from_port: defaultRuleType.from_port,
  to_port: defaultRuleType.to_port,
  cidr: '0.0.0.0/0',
  cidr_ipv6: '',
}

const extractSecurityGroups = (instance) => {
  const meta = instance?.metadata || {}
  const raw = meta.SecurityGroups || meta.security_groups || []
  if (!Array.isArray(raw)) return []
  return raw
    .map((item) => ({
      id: item.GroupId || item.group_id || item.id || '',
      name: item.GroupName || item.group_name || item.name || '',
    }))
    .filter((item) => item.id)
}

export default function NetworkPage({ onNavigate }) {
  const toast = useToast()
  const confirm = useConfirm()

  const [accounts, setAccounts] = useState([])
  const [syncedInstances, setSyncedInstances] = useState([])
  const [loadingSynced, setLoadingSynced] = useState(false)
  const [rules, setRules] = useState([])
  const [loadingRules, setLoadingRules] = useState(false)
  const [selectedAccountId, setSelectedAccountId] = useState('')
  const [selectedRegion, setSelectedRegion] = useState('')
  const [selectedInstanceId, setSelectedInstanceId] = useState('')
  const [selectedGroupId, setSelectedGroupId] = useState('')
  const [resourceType, setResourceType] = useState('ec2')
  const [ruleForm, setRuleForm] = useState(emptyRuleForm)
  const [submitting, setSubmitting] = useState(false)
  const [deletingRowId, setDeletingRowId] = useState('')

  const awsAccounts = useMemo(() => accounts.filter((item) => item.provider === 'aws'), [accounts])

  const accountInstances = useMemo(() => {
    if (!selectedAccountId) return []
    return syncedInstances.filter(
      (item) =>
        item.provider === 'aws' &&
        String(item.account_id) === String(selectedAccountId) &&
        item.status !== 'terminated',
    )
  }, [syncedInstances, selectedAccountId])

  const availableResourceTypes = useMemo(() => {
    const types = new Set(accountInstances.map((item) => item.resource_type).filter(Boolean))
    const ordered = []
    if (types.has('ec2')) ordered.push('ec2')
    if (types.has('lightsail')) ordered.push('lightsail')
    return ordered
  }, [accountInstances])

  const isLightsail = resourceType === 'lightsail'

  const typedInstances = useMemo(
    () => accountInstances.filter((item) => item.resource_type === resourceType),
    [accountInstances, resourceType],
  )

  const regions = useMemo(() => {
    const map = new Map()
    typedInstances.forEach((item) => {
      if (item.region) map.set(item.region, item.region)
    })
    return Array.from(map.keys()).sort()
  }, [typedInstances])

  const instances = useMemo(
    () => typedInstances.filter((item) => !selectedRegion || item.region === selectedRegion),
    [typedInstances, selectedRegion],
  )

  const selectedInstance = useMemo(
    () => instances.find((item) => String(item.id) === String(selectedInstanceId)) || null,
    [instances, selectedInstanceId],
  )

  const securityGroups = useMemo(() => {
    if (!selectedInstance) return []
    if (isLightsail) {
      const name = selectedInstance.name || selectedInstance.external_id
      return name ? [{ id: name, name }] : []
    }
    return extractSecurityGroups(selectedInstance)
  }, [selectedInstance, isLightsail])

  const selectedGroup = useMemo(
    () => securityGroups.find((item) => item.id === selectedGroupId) || null,
    [securityGroups, selectedGroupId],
  )

  const loadSynced = async () => {
    setLoadingSynced(true)
    try {
      const [acc, inst] = await Promise.all([getAccounts(), getInstances({ provider: 'aws' })])
      const accList = Array.isArray(acc) ? acc : []
      setAccounts(accList)
      setSyncedInstances(Array.isArray(inst) ? inst : [])
      // 若尚未选账号且存在 AWS 账号，自动预选第一个提升易用性
      setSelectedAccountId((prev) => {
        if (prev) return prev
        const firstAws = accList.find((x) => x.provider === 'aws')
        return firstAws ? String(firstAws.id) : ''
      })
    } finally {
      setLoadingSynced(false)
    }
  }

  useEffect(() => {
    loadSynced()
  }, [])

  useEffect(() => {
    if (!selectedAccountId) {
      setResourceType('ec2')
      setSelectedRegion('')
      setSelectedInstanceId('')
      setSelectedGroupId('')
      return
    }
    if (availableResourceTypes.length && !availableResourceTypes.includes(resourceType)) {
      setResourceType(availableResourceTypes[0])
    }
  }, [selectedAccountId, availableResourceTypes, resourceType])

  useEffect(() => {
    if (!selectedRegion && regions.length) {
      setSelectedRegion(regions[0])
      return
    }
    if (selectedRegion && regions.length && !regions.includes(selectedRegion)) {
      setSelectedRegion(regions[0] || '')
    }
    if (!regions.length) {
      setSelectedRegion('')
    }
  }, [regions, selectedRegion])

  useEffect(() => {
    if (!instances.length) {
      setSelectedInstanceId('')
      return
    }
    if (!instances.find((item) => String(item.id) === String(selectedInstanceId))) {
      setSelectedInstanceId(String(instances[0].id))
    }
  }, [instances, selectedInstanceId])

  useEffect(() => {
    if (!securityGroups.length) {
      setSelectedGroupId('')
      return
    }
    if (!securityGroups.find((item) => item.id === selectedGroupId)) {
      setSelectedGroupId(securityGroups[0].id)
    }
  }, [securityGroups, selectedGroupId])

  const loadSecurityGroup = async (groupId) => {
    if (!selectedAccountId || !selectedRegion || !groupId) {
      setRules([])
      return
    }
    setLoadingRules(true)
    try {
      if (isLightsail) {
        const detail = await getLightsailFirewall({
          account_id: Number(selectedAccountId),
          region: selectedRegion,
          instance_name: groupId,
        })
        setRules(Array.isArray(detail.ingress) ? detail.ingress : [])
        return
      }
      const detail = await getSecurityGroup({
        account_id: Number(selectedAccountId),
        region: selectedRegion,
        group_id: groupId,
      })
      setRules(Array.isArray(detail.ingress) ? detail.ingress : [])
    } catch (error) {
      toast.error('读取入站规则失败', error.response?.data?.detail || error.message || '请求异常')
    } finally {
      setLoadingRules(false)
    }
  }

  useEffect(() => {
    if (!selectedGroupId) {
      setRules([])
      return
    }
    loadSecurityGroup(selectedGroupId)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedGroupId, selectedAccountId, selectedRegion, isLightsail])

  const handleRuleSubmit = async () => {
    if (!selectedAccountId || !selectedRegion || !selectedGroupId) {
      toast.warning('请先选择目标安全组', '需完成上方账号、区域与实例选择')
      return
    }
    if (!ruleForm.cidr && !ruleForm.cidr_ipv6) {
      toast.warning('请填写源地址段', 'IPv4 CIDR 与 IPv6 CIDR 至少需填写一项')
      return
    }
    const protocol = ruleForm.protocol || 'tcp'
    setSubmitting(true)
    try {
      if (isLightsail) {
        await addLightsailRule({
          account_id: Number(selectedAccountId),
          region: selectedRegion,
          group_id: selectedGroupId,
          protocol,
          from_port: protocol === '-1' ? undefined : Number(ruleForm.from_port),
          to_port: protocol === '-1' ? undefined : Number(ruleForm.to_port),
          cidr: ruleForm.cidr || undefined,
          cidr_ipv6: ruleForm.cidr_ipv6 || undefined,
        })
        toast.success('Lightsail 防火墙规则已新增')
      } else {
        await addSgRule({
          account_id: Number(selectedAccountId),
          region: selectedRegion,
          group_id: selectedGroupId,
          protocol,
          from_port: protocol === '-1' ? undefined : Number(ruleForm.from_port),
          to_port: protocol === '-1' ? undefined : Number(ruleForm.to_port),
          cidr: ruleForm.cidr || undefined,
          cidr_ipv6: ruleForm.cidr_ipv6 || undefined,
        })
        toast.success('EC2 安全组规则已新增')
      }
      await loadSecurityGroup(selectedGroupId)
    } catch (error) {
      toast.error('新增规则失败', error.response?.data?.detail || error.message || '请求异常')
    } finally {
      setSubmitting(false)
    }
  }

  const ruleRows = useMemo(() => {
    const rows = []
    rules.forEach((rule, ruleIndex) => {
      const rawProtocol = rule?.protocol || '-1'
      const protocolLabel = rawProtocol === '-1' || rawProtocol === '' ? 'ALL' : String(rawProtocol).toUpperCase()
      const fromPort = rule?.from_port ?? null
      const toPort = rule?.to_port ?? null
      const portRange =
        fromPort == null && toPort == null
          ? '全部端口'
          : fromPort === toPort
            ? `${fromPort}`
            : `${fromPort ?? '-'} - ${toPort ?? '-'}`
      const typeLabel = protocolLabel === 'ALL' && (portRange === '全部端口' || portRange === '0 - 65535') ? '所有流量' : '自定义'
      const base = { protocolLabel, rawProtocol, portRange, fromPort, toPort, typeLabel }

      ;(rule?.ipv4 || []).forEach((item, idx) => {
        const cidr = typeof item === 'string' ? item : item?.cidr || ''
        if (!cidr) return
        rows.push({
          ...base,
          id: `${ruleIndex}-v4-${idx}-${cidr}`,
          ipVersion: 'IPv4',
          source: cidr,
          isOpenWorld: cidr === '0.0.0.0/0',
          description: typeof item === 'string' ? '' : item?.description || '',
          deletePayload: { cidr },
        })
      })

      ;(rule?.ipv6 || []).forEach((item, idx) => {
        const cidr = typeof item === 'string' ? item : item?.cidr || ''
        if (!cidr) return
        rows.push({
          ...base,
          id: `${ruleIndex}-v6-${idx}-${cidr}`,
          ipVersion: 'IPv6',
          source: cidr,
          isOpenWorld: cidr === '::/0',
          description: typeof item === 'string' ? '' : item?.description || '',
          deletePayload: { cidr_ipv6: cidr },
        })
      })

      if (!isLightsail) {
        ;(rule?.source_groups || []).forEach((item, idx) => {
          const groupId = typeof item === 'string' ? item : item?.group_id || item?.id || ''
          if (!groupId) return
          const groupName = typeof item === 'string' ? '' : item?.group_name || item?.name || ''
          rows.push({
            ...base,
            id: `${ruleIndex}-sg-${idx}-${groupId}`,
            ipVersion: 'SG',
            source: groupName ? `${groupName} (${groupId})` : groupId,
            isOpenWorld: false,
            description: '',
            deletePayload: { source_group_id: groupId },
          })
        })
      }
    })
    return rows
  }, [rules, isLightsail])

  const openWorldCount = useMemo(() => ruleRows.filter((r) => r.isOpenWorld).length, [ruleRows])

  const handleRowDelete = async (row) => {
    if (!row?.deletePayload) return
    if (!selectedAccountId || !selectedRegion || !selectedGroupId) {
      toast.warning('请先选择账号、区域与安全组')
      return
    }
    const ok = await confirm({
      title: '确认删除该入站规则？',
      badge: `${row.protocolLabel} · 端口 ${row.portRange} · 源 ${row.source}`,
      description: '删除将立即同步至 AWS 云端生效，依赖此端口的客户端连接可能被阻断。',
      confirmText: '确认删除规则',
      variant: 'danger',
    })
    if (!ok) return

    const protocol = row.rawProtocol || 'tcp'
    setDeletingRowId(row.id)
    try {
      if (isLightsail) {
        await removeLightsailRule({
          account_id: Number(selectedAccountId),
          region: selectedRegion,
          group_id: selectedGroupId,
          protocol,
          from_port: protocol === '-1' ? undefined : row.fromPort ?? 0,
          to_port: protocol === '-1' ? undefined : row.toPort ?? 0,
          cidr: row.deletePayload.cidr || undefined,
          cidr_ipv6: row.deletePayload.cidr_ipv6 || undefined,
        })
        toast.success('Lightsail 防火墙规则已删除')
      } else {
        await removeSgRule({
          account_id: Number(selectedAccountId),
          region: selectedRegion,
          group_id: selectedGroupId,
          protocol,
          from_port: protocol === '-1' ? undefined : row.fromPort ?? 0,
          to_port: protocol === '-1' ? undefined : row.toPort ?? 0,
          cidr: row.deletePayload.cidr || undefined,
          cidr_ipv6: row.deletePayload.cidr_ipv6 || undefined,
          source_group_id: row.deletePayload.source_group_id || undefined,
        })
        toast.success('EC2 安全组规则已删除')
      }
      await loadSecurityGroup(selectedGroupId)
    } catch (error) {
      toast.error('删除规则失败', error.response?.data?.detail || error.message || '请求异常')
    } finally {
      setDeletingRowId('')
    }
  }

  const emptyHint = !selectedAccountId
    ? '请先选择 AWS 账号'
    : loadingSynced
      ? '正在加载本地已同步资源...'
      : accountInstances.length === 0
        ? '该账号暂无已同步的 AWS 实例，请先到「资源管理」执行同步'
        : typedInstances.length === 0
          ? `该账号暂无已同步的 ${resourceType.toUpperCase()} 资源`
          : regions.length === 0
            ? '暂无可用区域'
            : instances.length === 0
              ? '该区域暂无已同步实例'
              : securityGroups.length === 0
                ? isLightsail
                  ? '无法解析 Lightsail 实例名称'
                  : '该实例本地元数据中无安全组信息（建议重新同步账号后重试）'
                : ''

  return (
    <section className="space-y-6">
      <PageHeader
        eyebrow="Network & Firewall"
        title="网络安全"
        description="基于本地同步拓扑秒级定位 AWS EC2 安全组与 Lightsail 实例防火墙，入站策略增删实时直连云端。"
        actions={
          <Button size="sm" variant="secondary" onClick={loadSynced} disabled={loadingSynced}>
            <RefreshCw size={14} className={loadingSynced ? 'animate-spin' : ''} aria-hidden />
            {loadingSynced ? '刷新拓扑中...' : '刷新本地实例索引'}
          </Button>
        }
      />

      {/* Target Selector Bar */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2.5">
            <Shield size={16} className="text-brand-500" aria-hidden />
            <div>
              <CardTitle>目标策略域定位</CardTitle>
              <CardDescription>依次选定账号、类型、地域、实例及关联安全组。</CardDescription>
            </div>
          </div>
          {selectedGroup ? <ResourceTypeBadge type={resourceType} /> : null}
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 lg:grid-cols-5">
            <Field label="AWS 账号" required>
              <Select
                value={selectedAccountId}
                onChange={(e) => {
                  setSelectedAccountId(e.target.value)
                  setSelectedRegion('')
                  setSelectedInstanceId('')
                  setSelectedGroupId('')
                }}
              >
                <option value="">请选择账号</option>
                {awsAccounts.map((account) => (
                  <option key={account.id} value={account.id}>
                    {account.name} (#{account.id})
                  </option>
                ))}
              </Select>
            </Field>

            <Field label="资源类型">
              <Select
                value={resourceType}
                disabled={!selectedAccountId || availableResourceTypes.length === 0}
                onChange={(e) => {
                  setResourceType(e.target.value)
                  setSelectedRegion('')
                  setSelectedInstanceId('')
                  setSelectedGroupId('')
                }}
              >
                {(availableResourceTypes.length ? availableResourceTypes : ['ec2', 'lightsail']).map((type) => (
                  <option key={type} value={type}>
                    {type === 'ec2' ? 'EC2 安全组' : 'Lightsail 防火墙'}
                  </option>
                ))}
              </Select>
            </Field>

            <Field label="地域">
              <Select
                value={selectedRegion}
                onChange={(e) => {
                  setSelectedRegion(e.target.value)
                  setSelectedInstanceId('')
                  setSelectedGroupId('')
                }}
                disabled={!selectedAccountId || regions.length === 0}
              >
                <option value="">{regions.length ? '请选择地域' : '无已同步地域'}</option>
                {regions.map((region) => (
                  <option key={region} value={region}>
                    {formatRegionLabel(region, 'aws')}
                  </option>
                ))}
              </Select>
            </Field>

            <Field label={isLightsail ? 'Lightsail 实例' : 'EC2 实例'}>
              <Select
                value={selectedInstanceId}
                onChange={(e) => {
                  setSelectedInstanceId(e.target.value)
                  setSelectedGroupId('')
                }}
                disabled={!selectedRegion || instances.length === 0}
              >
                <option value="">{instances.length ? '请选择实例' : '无已同步实例'}</option>
                {instances.map((instance) => (
                  <option key={instance.id} value={instance.id}>
                    {instance.name || instance.external_id}
                  </option>
                ))}
              </Select>
            </Field>

            <Field label={isLightsail ? '实例防火墙' : '绑定安全组'}>
              <Select
                value={selectedGroupId}
                onChange={(e) => setSelectedGroupId(e.target.value)}
                disabled={!securityGroups.length}
              >
                <option value="">{securityGroups.length ? '请选择' : '无可用安全组'}</option>
                {securityGroups.map((group) => (
                  <option key={group.id} value={group.id}>
                    {group.name || group.id}
                    {group.name && group.id !== group.name ? ` (${group.id})` : ''}
                  </option>
                ))}
              </Select>
            </Field>
          </div>

          {selectedGroup ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-panel-border bg-surface-2/70 px-4 py-3 text-xs">
              <div className="flex flex-wrap items-center gap-3">
                <span className="inline-flex items-center gap-1.5 font-bold text-ink">
                  <ShieldCheck size={15} className="text-emerald-500" aria-hidden />
                  {selectedGroup.name || selectedGroup.id}
                </span>
                <span className="text-ink-muted">
                  ID: <CopyText value={selectedGroup.id} />
                </span>
                {selectedInstance ? (
                  <span className="text-ink-faint">
                    关联实例：{selectedInstance.name || selectedInstance.external_id} ({selectedInstance.region})
                  </span>
                ) : null}
              </div>

              <div className="flex items-center gap-2">
                <span className="rounded-full border border-panel-border bg-surface px-2.5 py-0.5 font-mono text-[11px] font-semibold text-ink-secondary">
                  共 {ruleRows.length} 条规则
                </span>
                {openWorldCount > 0 ? (
                  <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                    <AlertTriangle size={11} aria-hidden />
                    {openWorldCount} 条公网全放通
                  </span>
                ) : null}
              </div>
            </div>
          ) : emptyHint ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-panel-border bg-surface-2/40 px-4 py-3 text-xs text-ink-muted">
              <span>{emptyHint}</span>
              {accountInstances.length === 0 && selectedAccountId && onNavigate ? (
                <Button size="xs" variant="secondary" onClick={() => onNavigate('instances')}>
                  前往资源管理同步
                </Button>
              ) : null}
            </div>
          ) : null}
        </CardContent>
      </Card>

      {/* Main Split: Rules Table (Left) + Add Rule Form (Right) */}
      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-12">
        {/* Inbound Rules List */}
        <Card className="xl:col-span-8">
          <CardHeader>
            <div>
              <CardTitle>入站访问控制列表 (Inbound Rules)</CardTitle>
              <CardDescription>实时读取自 AWS 云端接口，公网全开放地址段将高亮提示风险。</CardDescription>
            </div>
            {selectedGroupId ? (
              <Button
                size="xs"
                variant="outline"
                disabled={loadingRules}
                onClick={() => loadSecurityGroup(selectedGroupId)}
              >
                <RefreshCw size={12} className={loadingRules ? 'animate-spin' : ''} aria-hidden />
                刷新规则
              </Button>
            ) : null}
          </CardHeader>
          <CardContent>
            {loadingRules ? (
              <div className="space-y-2.5 py-3">
                {[0, 1, 2, 3].map((i) => (
                  <div key={i} className="h-10 animate-pulse rounded-xl bg-surface-2" />
                ))}
              </div>
            ) : !selectedGroupId ? (
              <EmptyState
                icon={Shield}
                title="请先在上方选定目标安全组"
                description={emptyHint || '选定账号、实例与安全组后即可检视入站规则。'}
              />
            ) : ruleRows.length === 0 ? (
              <EmptyState
                icon={Lock}
                title="当前暂无入站规则"
                description="默认拒绝所有外部入站连接，可在右侧面板添加放行策略。"
              />
            ) : (
              <Table>
                <THead>
                  <tr>
                    <Th>地址族</Th>
                    <Th>协议</Th>
                    <Th>端口范围</Th>
                    <Th>允许源 (Source)</Th>
                    <Th>描述</Th>
                    <Th className="text-right">操作</Th>
                  </tr>
                </THead>
                <TBody>
                  {ruleRows.map((row) => (
                    <Tr key={row.id}>
                      <Td>
                        <span
                          className={[
                            'inline-flex rounded-md border px-1.5 py-0.5 font-mono text-[10px] font-semibold',
                            row.ipVersion === 'IPv4'
                              ? 'border-brand-500/25 bg-brand-500/10 text-brand-700 dark:text-brand-300'
                              : row.ipVersion === 'IPv6'
                                ? 'border-teal-500/25 bg-teal-500/10 text-teal-700 dark:text-teal-300'
                                : 'border-panel-border bg-surface-2 text-ink-muted',
                          ].join(' ')}
                        >
                          {row.ipVersion}
                        </span>
                      </Td>
                      <Td>
                        <span className="rounded-md border border-panel-border bg-surface-2 px-2 py-0.5 font-mono text-xs font-semibold text-ink-secondary">
                          {row.protocolLabel}
                        </span>
                      </Td>
                      <Td className="font-mono text-xs font-semibold text-ink">{row.portRange}</Td>
                      <Td>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <CopyText
                            value={row.source}
                            textClassName={
                              row.isOpenWorld
                                ? 'text-amber-700 dark:text-amber-300 font-semibold text-xs'
                                : 'text-emerald-700 dark:text-emerald-300 font-medium text-xs'
                            }
                          />
                          {row.isOpenWorld ? (
                            <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                              <Globe size={10} aria-hidden />
                              公网全放通
                            </span>
                          ) : null}
                        </div>
                      </Td>
                      <Td className="max-w-[160px] truncate text-xs text-ink-muted" title={row.description || ''}>
                        {row.description || '-'}
                      </Td>
                      <Td className="text-right">
                        {row.deletePayload ? (
                          <Button
                            size="xs"
                            variant="danger"
                            loading={deletingRowId === row.id}
                            disabled={Boolean(deletingRowId)}
                            onClick={() => handleRowDelete(row)}
                          >
                            <Trash2 size={11} aria-hidden />
                            删除
                          </Button>
                        ) : (
                          <span className="text-ink-faint">-</span>
                        )}
                      </Td>
                    </Tr>
                  ))}
                </TBody>
              </Table>
            )}
          </CardContent>
        </Card>

        {/* Add Rule Panel */}
        <Card className="xl:col-span-4">
          <CardHeader className="bg-surface-2/45">
            <div className="flex items-center gap-2">
              <Zap size={15} className="text-brand-500" aria-hidden />
              <div>
                <CardTitle>新增入站放行规则</CardTitle>
                <CardDescription>支持一键套用常用服务端口模板。</CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            {/* Quick Presets */}
            <div>
              <span className="mb-2 block text-xs font-semibold text-ink-secondary">常用端口预设</span>
              <div className="flex flex-wrap gap-1.5">
                {QUICK_PRESETS.map((preset) => {
                  const isActive =
                    ruleForm.type === preset.type &&
                    String(ruleForm.protocol) === String(preset.protocol) &&
                    String(ruleForm.from_port) === String(preset.from_port) &&
                    String(ruleForm.to_port) === String(preset.to_port)
                  return (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() =>
                        setRuleForm((prev) => ({
                          ...prev,
                          type: preset.type,
                          protocol: preset.protocol,
                          from_port: preset.from_port,
                          to_port: preset.to_port,
                        }))
                      }
                      className={[
                        'cursor-pointer rounded-lg border px-2.5 py-1 font-mono text-[11px] font-semibold transition-all',
                        isActive
                          ? 'border-brand-500/40 bg-brand-500/15 text-brand-700 dark:text-brand-300'
                          : 'border-panel-border bg-surface-2 text-ink-muted hover:border-panel-border-strong hover:text-ink',
                      ].join(' ')}
                    >
                      {preset.label}
                    </button>
                  )
                })}
              </div>
            </div>

            <Field label="规则类型">
              <Select
                value={ruleForm.type}
                onChange={(e) => {
                  const selected = RULE_TYPES.find((item) => item.id === e.target.value) || defaultRuleType
                  setRuleForm((prev) => ({
                    ...prev,
                    type: selected.id,
                    protocol: selected.protocol,
                    from_port: selected.from_port ?? '',
                    to_port: selected.to_port ?? '',
                    ...(isLightsail && selected.protocol === '58'
                      ? { cidr: '', cidr_ipv6: prev.cidr_ipv6 || '::/0' }
                      : {}),
                  }))
                }}
              >
                {RULE_TYPES.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.label}
                  </option>
                ))}
              </Select>
            </Field>

            <div className="grid grid-cols-3 gap-2.5">
              <Field label="协议">
                <Input
                  value={ruleForm.protocol}
                  onChange={(e) => setRuleForm({ ...ruleForm, protocol: e.target.value })}
                  className="font-mono"
                />
              </Field>
              <Field label="起始端口">
                <Input
                  value={ruleForm.from_port}
                  disabled={ruleForm.protocol === '-1'}
                  onChange={(e) => setRuleForm({ ...ruleForm, from_port: e.target.value })}
                  className="font-mono"
                />
              </Field>
              <Field label="结束端口">
                <Input
                  value={ruleForm.to_port}
                  disabled={ruleForm.protocol === '-1'}
                  onChange={(e) => setRuleForm({ ...ruleForm, to_port: e.target.value })}
                  className="font-mono"
                />
              </Field>
            </div>

            <Field
              label="IPv4 源 CIDR"
              extra={
                <button
                  type="button"
                  onClick={() => setRuleForm((prev) => ({ ...prev, cidr: '0.0.0.0/0' }))}
                  className="cursor-pointer font-mono text-[11px] text-brand-600 hover:underline dark:text-brand-400"
                >
                  填入 0.0.0.0/0
                </button>
              }
            >
              <Input
                value={ruleForm.cidr}
                onChange={(e) => setRuleForm({ ...ruleForm, cidr: e.target.value })}
                placeholder="例如 203.0.113.10/32 或 0.0.0.0/0"
                className="font-mono"
              />
            </Field>

            <Field
              label="IPv6 源 CIDR"
              extra={
                <button
                  type="button"
                  onClick={() => setRuleForm((prev) => ({ ...prev, cidr_ipv6: '::/0' }))}
                  className="cursor-pointer font-mono text-[11px] text-brand-600 hover:underline dark:text-brand-400"
                >
                  填入 ::/0
                </button>
              }
            >
              <Input
                value={ruleForm.cidr_ipv6}
                onChange={(e) => setRuleForm({ ...ruleForm, cidr_ipv6: e.target.value })}
                placeholder="可选，例如 ::/0"
                className="font-mono"
              />
            </Field>

            <Button
              onClick={handleRuleSubmit}
              variant="primary"
              size="lg"
              loading={submitting}
              disabled={submitting || !selectedGroupId}
              className="w-full shadow-glow"
            >
              <Plus size={15} aria-hidden />
              下发入站放行规则
            </Button>
          </CardContent>
        </Card>
      </div>
    </section>
  )
}
