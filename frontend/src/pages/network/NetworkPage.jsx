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
import { Plus, Trash2 } from 'lucide-react'

import Button from '../../components/ui/Button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/Card'
import EmptyState from '../../components/ui/EmptyState'
import { Field, Input, Select } from '../../components/ui/Field'
import PageHeader from '../../components/ui/PageHeader'
import { Table, TBody, Td, Th, THead, Tr } from '../../components/ui/Table'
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
  { id: 'all', label: '所有流量', protocol: '-1', from_port: null, to_port: null },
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

export default function NetworkPage() {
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

  const awsAccounts = useMemo(
    () => accounts.filter((item) => item.provider === 'aws'),
    [accounts],
  )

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
      setAccounts(Array.isArray(acc) ? acc : [])
      setSyncedInstances(Array.isArray(inst) ? inst : [])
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
  }, [selectedGroupId, selectedAccountId, selectedRegion, isLightsail])

  const handleRuleSubmit = async () => {
    if (!selectedAccountId || !selectedRegion || !selectedGroupId) {
      alert('请先选择账号、区域与安全组')
      return
    }
    if (!ruleForm.cidr && !ruleForm.cidr_ipv6) {
      alert('IPv4/IPv6 至少填写一个')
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
        })
        alert('Lightsail 防火墙规则已新增')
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
        alert('安全组规则已新增')
      }
      await loadSecurityGroup(selectedGroupId)
    } finally {
      setSubmitting(false)
    }
  }

  const ruleRows = useMemo(() => {
    const rows = []
    rules.forEach((rule, ruleIndex) => {
      const rawProtocol = rule?.protocol || '-1'
      const protocolLabel = rawProtocol === '-1' || rawProtocol === '' ? '全部' : rawProtocol
      const fromPort = rule?.from_port ?? null
      const toPort = rule?.to_port ?? null
      const portRange = fromPort == null && toPort == null ? '全部' : `${fromPort ?? '-'} - ${toPort ?? '-'}`
      const typeLabel = protocolLabel === '全部' && portRange === '全部' ? '所有流量' : '自定义'
      const base = { protocolLabel, rawProtocol, portRange, fromPort, toPort, typeLabel }

      ;(rule?.ipv4 || []).forEach((item, idx) => {
        const cidr = typeof item === 'string' ? item : item?.cidr || ''
        if (!cidr) return
        rows.push({
          ...base,
          id: `${ruleIndex}-v4-${idx}-${cidr}`,
          ipVersion: 'IPv4',
          source: cidr,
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
            ipVersion: '-',
            source: groupName ? `${groupName} (${groupId})` : groupId,
            description: '',
            deletePayload: { source_group_id: groupId },
          })
        })
      }
    })
    return rows
  }, [rules, isLightsail])

  const handleRowDelete = async (row) => {
    if (!row?.deletePayload) return
    if (!selectedAccountId || !selectedRegion || !selectedGroupId) {
      alert('请先选择账号、区域与安全组')
      return
    }
    const protocol = row.rawProtocol || 'tcp'
    if (isLightsail) {
      await removeLightsailRule({
        account_id: Number(selectedAccountId),
        region: selectedRegion,
        group_id: selectedGroupId,
        protocol,
        from_port: protocol === '-1' ? undefined : row.fromPort ?? 0,
        to_port: protocol === '-1' ? undefined : row.toPort ?? 0,
        cidr: row.deletePayload.cidr || undefined,
      })
      alert('Lightsail 防火墙规则已删除')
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
      alert('安全组规则已删除')
    }
    await loadSecurityGroup(selectedGroupId)
  }

  const emptyHint = !selectedAccountId
    ? '请选择 AWS 账号'
    : loadingSynced
      ? '加载已同步资源...'
      : accountInstances.length === 0
        ? '该账号暂无已同步的 AWS 实例，请先到「资源管理」同步'
        : typedInstances.length === 0
          ? `该账号暂无已同步的 ${resourceType.toUpperCase()} 资源`
          : regions.length === 0
            ? '暂无可用区域'
            : instances.length === 0
              ? '该区域暂无已同步实例'
              : securityGroups.length === 0
                ? isLightsail
                  ? '无法解析 Lightsail 实例'
                  : '该实例 metadata 中无安全组（可重新同步后重试）'
                : ''

  return (
    <section className="space-y-5">
      <PageHeader
        title="安全组"
        description="筛选条件来自已同步的本地资源。规则增删仍实时调用 AWS。"
        actions={
          <Button size="sm" variant="outline" onClick={loadSynced} disabled={loadingSynced}>
            {loadingSynced ? '刷新中...' : '刷新本地资源'}
          </Button>
        }
      />

      <Card>
        <CardHeader>
          <div>
            <CardTitle>筛选条件</CardTitle>
            <CardDescription>账号 / 类型 / 区域 / 实例均从已同步数据填充，无需实时拉云端列表。</CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-4">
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
                <option value="">请选择</option>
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
                    {type === 'ec2' ? 'EC2' : 'Lightsail'}
                  </option>
                ))}
              </Select>
            </Field>

            <Field label="区域">
              <Select
                value={selectedRegion}
                onChange={(e) => {
                  setSelectedRegion(e.target.value)
                  setSelectedInstanceId('')
                  setSelectedGroupId('')
                }}
                disabled={!selectedAccountId || regions.length === 0}
              >
                <option value="">{regions.length ? '请选择' : '无已同步区域'}</option>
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
                <option value="">{instances.length ? '请选择' : '无已同步实例'}</option>
                {instances.map((instance) => (
                  <option key={instance.id} value={instance.id}>
                    {instance.name || instance.external_id}
                  </option>
                ))}
              </Select>
            </Field>
          </div>

          <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
            <Field label={isLightsail ? '实例防火墙' : '安全组'}>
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

            {selectedGroup ? (
              <div className="text-sm">
                <span className="mb-1.5 block text-xs font-medium text-zinc-300">
                  当前{isLightsail ? '实例' : '安全组'}
                </span>
                <div className="rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2.5">
                  <div className="font-semibold text-zinc-100">{selectedGroup.name || selectedGroup.id}</div>
                  <div className="mt-0.5 font-mono text-[11px] text-zinc-500">{selectedGroup.id}</div>
                  {selectedInstance ? (
                    <div className="mt-1 text-[11px] text-zinc-500">
                      {selectedInstance.region} · {selectedInstance.external_id}
                    </div>
                  ) : null}
                </div>
              </div>
            ) : emptyHint ? (
              <div className="flex items-end">
                <p className="rounded-xl border border-dashed border-zinc-800 bg-zinc-950/40 px-3 py-2.5 text-xs text-zinc-500">
                  {emptyHint}
                </p>
              </div>
            ) : null}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div>
            <CardTitle>入站规则</CardTitle>
            <CardDescription>当前目标的入站访问控制列表（实时从 AWS 读取）。</CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          {loadingRules ? (
            <div className="py-8 text-center text-sm text-zinc-500">加载中...</div>
          ) : !selectedGroupId ? (
            <EmptyState title="请先完成上方筛选" description={emptyHint || '选择账号与实例后查看规则。'} />
          ) : ruleRows.length === 0 ? (
            <EmptyState title="暂无入站规则" description="可在下方新增规则。" />
          ) : (
            <Table>
              <THead>
                <tr>
                  <Th>IP 版本</Th>
                  <Th>类型</Th>
                  <Th>协议</Th>
                  <Th>端口范围</Th>
                  <Th>源</Th>
                  <Th>描述</Th>
                  <Th>操作</Th>
                </tr>
              </THead>
              <TBody>
                {ruleRows.map((row) => (
                  <Tr key={row.id}>
                    <Td className="text-xs">{row.ipVersion}</Td>
                    <Td className="text-xs">{row.typeLabel}</Td>
                    <Td className="font-mono text-xs">{row.protocolLabel}</Td>
                    <Td className="font-mono text-xs">{row.portRange}</Td>
                    <Td className="font-mono text-xs text-emerald-300/90">{row.source}</Td>
                    <Td className="max-w-[160px] truncate text-xs text-zinc-500">{row.description || '-'}</Td>
                    <Td>
                      {row.deletePayload ? (
                        <Button size="sm" variant="danger" onClick={() => handleRowDelete(row)}>
                          <Trash2 size={12} aria-hidden />
                          删除
                        </Button>
                      ) : (
                        <span className="text-zinc-600">-</span>
                      )}
                    </Td>
                  </Tr>
                ))}
              </TBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div>
            <CardTitle>新增规则</CardTitle>
            <CardDescription>IPv4 / IPv6 至少填写一个 CIDR。</CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
            <Field label="类型">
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

            <Field label="协议">
              <Input
                value={ruleForm.protocol}
                onChange={(e) => setRuleForm({ ...ruleForm, protocol: e.target.value })}
              />
            </Field>
            <Field label="起始端口">
              <Input
                value={ruleForm.from_port}
                onChange={(e) => setRuleForm({ ...ruleForm, from_port: e.target.value })}
              />
            </Field>
            <Field label="结束端口">
              <Input
                value={ruleForm.to_port}
                onChange={(e) => setRuleForm({ ...ruleForm, to_port: e.target.value })}
              />
            </Field>
            <Field label="IPv4 CIDR">
              <Input
                value={ruleForm.cidr}
                onChange={(e) => setRuleForm({ ...ruleForm, cidr: e.target.value })}
                placeholder="0.0.0.0/0"
              />
            </Field>
            <Field label="IPv6 CIDR">
              <Input
                value={ruleForm.cidr_ipv6}
                onChange={(e) => setRuleForm({ ...ruleForm, cidr_ipv6: e.target.value })}
                placeholder="::/0"
              />
            </Field>
          </div>

          <div className="mt-4">
            <Button
              onClick={handleRuleSubmit}
              variant="success"
              loading={submitting}
              disabled={submitting || !selectedGroupId}
            >
              <Plus size={14} aria-hidden />
              新增规则
            </Button>
          </div>
        </CardContent>
      </Card>
    </section>
  )
}
