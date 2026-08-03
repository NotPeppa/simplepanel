import {
  addLightsailRule,
  addSgRule,
  getAccounts,
  getInstanceOptions,
  getLightsailFirewall,
  getSecurityGroup,
  listAwsEc2Brief,
  listAwsLightsailBrief,
  removeLightsailRule,
  removeSgRule,
} from '../../api'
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

export default function NetworkPage() {
  const [accounts, setAccounts] = useState([])
  const [regions, setRegions] = useState([])
  const [instances, setInstances] = useState([])
  const [securityGroups, setSecurityGroups] = useState([])
  const [rules, setRules] = useState([])
  const [loadingInstances, setLoadingInstances] = useState(false)
  const [loadingRules, setLoadingRules] = useState(false)
  const [loadingRegions, setLoadingRegions] = useState(false)
  const [selectedAccountId, setSelectedAccountId] = useState('')
  const [selectedRegion, setSelectedRegion] = useState('')
  const [selectedInstanceId, setSelectedInstanceId] = useState('')
  const [selectedGroupId, setSelectedGroupId] = useState('')
  const [resourceType, setResourceType] = useState('ec2')
  const [ruleForm, setRuleForm] = useState(emptyRuleForm)

  const selectedInstance = useMemo(() => {
    return instances.find((item) => item.id === selectedInstanceId) || null
  }, [instances, selectedInstanceId])

  const selectedGroup = useMemo(() => {
    return securityGroups.find((item) => item.id === selectedGroupId) || null
  }, [securityGroups, selectedGroupId])

  const isLightsail = resourceType === 'lightsail'

  const loadAccounts = async () => {
    const data = await getAccounts()
    setAccounts(Array.isArray(data) ? data : [])
  }

  useEffect(() => {
    loadAccounts()
  }, [])

  useEffect(() => {
    if (!selectedAccountId) {
      setRegions([])
      setSelectedRegion('')
      setInstances([])
      setSelectedInstanceId('')
      return
    }
    setLoadingRegions(true)
    getInstanceOptions({ account_id: Number(selectedAccountId), provider: 'aws' })
      .then((data) => {
        const list = Array.isArray(data.regions) ? data.regions : []
        const normalized = list
          .map((region) => (typeof region === 'string' ? { id: region, name: region } : { id: region.id || region.value || '', name: region.name || region.label || region.id || region.value || '' }))
          .filter((item) => item.id)
        setRegions(normalized)
        if (!selectedRegion && normalized.length) {
          setSelectedRegion(normalized[0].id)
        }
      })
      .finally(() => setLoadingRegions(false))
  }, [selectedAccountId, resourceType])

  useEffect(() => {
    if (!selectedAccountId || !selectedRegion) {
      setInstances([])
      setSelectedInstanceId('')
      return
    }
    setLoadingInstances(true)
    const loader = isLightsail ? listAwsLightsailBrief : listAwsEc2Brief
    loader({ account_id: Number(selectedAccountId), region: selectedRegion })
      .then((data) => {
        const list = Array.isArray(data) ? data : []
        setInstances(list)
        if (list.length && !list.find((item) => item.id === selectedInstanceId)) {
          setSelectedInstanceId(list[0].id)
        }
      })
      .finally(() => setLoadingInstances(false))
  }, [selectedAccountId, selectedRegion, isLightsail])

  useEffect(() => {
    if (!selectedInstance) {
      setSecurityGroups([])
      setSelectedGroupId('')
      setRules([])
      return
    }
    if (isLightsail) {
      const normalized = [
        {
          id: selectedInstance.name || selectedInstance.id,
          name: selectedInstance.name || selectedInstance.id,
        },
      ].filter((item) => item.id)
      setSecurityGroups(normalized)
      if (normalized.length && !normalized.find((item) => item.id === selectedGroupId)) {
        setSelectedGroupId(normalized[0].id)
      }
      return
    }
    const groups = Array.isArray(selectedInstance.security_groups) ? selectedInstance.security_groups : []
    const normalized = groups
      .map((item) => ({
        id: item.id || item.GroupId || '',
        name: item.name || item.GroupName || item.id || item.GroupId || '',
      }))
      .filter((item) => item.id)
    setSecurityGroups(normalized)
    if (normalized.length && !normalized.find((item) => item.id === selectedGroupId)) {
      setSelectedGroupId(normalized[0].id)
    }
  }, [selectedInstance, isLightsail, selectedGroupId])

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
        const list = Array.isArray(detail.ingress) ? detail.ingress : []
        setRules(list)
        return
      }
      const detail = await getSecurityGroup({
        account_id: Number(selectedAccountId),
        region: selectedRegion,
        group_id: groupId,
      })
      const list = Array.isArray(detail.ingress) ? detail.ingress : []
      setRules(list)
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
  }, [selectedGroupId])

  const handleRuleSubmit = async (mode) => {
    if (!selectedAccountId || !selectedRegion || !selectedGroupId) {
      alert('请先选择账号、区域与安全组')
      return
    }
    if (!ruleForm.cidr && !ruleForm.cidr_ipv6) {
      alert('IPv4/IPv6 至少填写一个')
      return
    }
    const protocol = ruleForm.protocol || 'tcp'
    if (isLightsail) {
      const payload = {
        account_id: Number(selectedAccountId),
        region: selectedRegion,
        group_id: selectedGroupId,
        protocol,
        from_port: protocol === '-1' ? undefined : Number(ruleForm.from_port),
        to_port: protocol === '-1' ? undefined : Number(ruleForm.to_port),
        cidr: ruleForm.cidr || undefined,
      }
      if (mode === 'add') {
        await addLightsailRule(payload)
        alert('Lightsail 防火墙规则已新增')
      } else {
        await removeLightsailRule(payload)
        alert('Lightsail 防火墙规则已删除')
      }
      await loadSecurityGroup(selectedGroupId)
      return
    }
    const payload = {
      account_id: Number(selectedAccountId),
      region: selectedRegion,
      group_id: selectedGroupId,
      protocol,
      from_port: protocol === '-1' ? undefined : Number(ruleForm.from_port),
      to_port: protocol === '-1' ? undefined : Number(ruleForm.to_port),
      cidr: ruleForm.cidr || undefined,
      cidr_ipv6: ruleForm.cidr_ipv6 || undefined,
    }
    if (mode === 'add') {
      await addSgRule(payload)
      alert('安全组规则已新增')
    } else {
      await removeSgRule(payload)
      alert('安全组规则已删除')
    }
    await loadSecurityGroup(selectedGroupId)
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
      const base = {
        protocolLabel,
        rawProtocol,
        portRange,
        fromPort,
        toPort,
        typeLabel,
      }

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
  }, [rules])

  const handleRowDelete = async (row) => {
    if (!row?.deletePayload) return
    if (!selectedAccountId || !selectedRegion || !selectedGroupId) {
      alert('请先选择账号、区域与安全组')
      return
    }
    const protocol = row.rawProtocol || 'tcp'
    if (isLightsail) {
      const payload = {
        account_id: Number(selectedAccountId),
        region: selectedRegion,
        group_id: selectedGroupId,
        protocol,
        from_port: protocol === '-1' ? undefined : row.fromPort ?? 0,
        to_port: protocol === '-1' ? undefined : row.toPort ?? 0,
        cidr: row.deletePayload.cidr || undefined,
      }
      await removeLightsailRule(payload)
      alert('Lightsail 防火墙规则已删除')
      await loadSecurityGroup(selectedGroupId)
      return
    }
    const payload = {
      account_id: Number(selectedAccountId),
      region: selectedRegion,
      group_id: selectedGroupId,
      protocol,
      from_port: protocol === '-1' ? undefined : row.fromPort ?? 0,
      to_port: protocol === '-1' ? undefined : row.toPort ?? 0,
      cidr: row.deletePayload.cidr || undefined,
      cidr_ipv6: row.deletePayload.cidr_ipv6 || undefined,
      source_group_id: row.deletePayload.source_group_id || undefined,
    }
    await removeSgRule(payload)
    alert('安全组规则已删除')
    await loadSecurityGroup(selectedGroupId)
  }

  return (
    <section className="space-y-4">
      <div>
        <h2 className="text-lg font-bold">安全组</h2>
        <p className="text-sm text-zinc-400">按账号和区域筛选实例，支持 EC2 安全组与 Lightsail 防火墙入站规则。</p>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
        <label className="text-sm">
          <span className="mb-1 block text-zinc-300">AWS账号</span>
          <select
            value={selectedAccountId}
            onChange={(e) => setSelectedAccountId(e.target.value)}
            className="w-full rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2 outline-none transition-all hover:opacity-80"
          >
            <option value="">请选择</option>
            {accounts
              .filter((item) => item.provider === 'aws')
              .map((account) => (
                <option key={account.id} value={account.id}>
                  {account.name} (#{account.id})
                </option>
              ))}
          </select>
        </label>

        <label className="text-sm">
          <span className="mb-1 block text-zinc-300">资源类型</span>
          <select
            value={resourceType}
            onChange={(e) => {
              setResourceType(e.target.value)
              setSelectedRegion('')
              setSelectedInstanceId('')
              setSelectedGroupId('')
            }}
            disabled={!selectedAccountId}
            className="w-full rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2 outline-none transition-all hover:opacity-80"
          >
            <option value="ec2">EC2</option>
            <option value="lightsail">Lightsail</option>
          </select>
        </label>

        <label className="text-sm">
          <span className="mb-1 block text-zinc-300">区域</span>
          <select
            value={selectedRegion}
            onChange={(e) => setSelectedRegion(e.target.value)}
            disabled={!selectedAccountId || loadingRegions}
            className="w-full rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2 outline-none transition-all hover:opacity-80"
          >
            <option value="">{loadingRegions ? '加载中...' : '请选择'}</option>
            {regions.map((region) => (
              <option key={region.id} value={region.id}>
                {formatRegionLabel(region.id)}
              </option>
            ))}
          </select>
        </label>

        <label className="text-sm">
          <span className="mb-1 block text-zinc-300">{isLightsail ? 'Lightsail 实例' : 'EC2 实例'}</span>
          <select
            value={selectedInstanceId}
            onChange={(e) => setSelectedInstanceId(e.target.value)}
            disabled={!selectedRegion || loadingInstances}
            className="w-full rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2 outline-none transition-all hover:opacity-80"
          >
            <option value="">{loadingInstances ? '加载中...' : '请选择'}</option>
            {instances.map((instance) => (
              <option key={instance.id} value={instance.id}>
                {instance.name || instance.id}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <label className="text-sm">
          <span className="mb-1 block text-zinc-300">{isLightsail ? '实例' : '安全组'}</span>
          <select
            value={selectedGroupId}
            onChange={(e) => setSelectedGroupId(e.target.value)}
            disabled={!securityGroups.length}
            className="w-full rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2 outline-none transition-all hover:opacity-80"
          >
            <option value="">请选择</option>
            {securityGroups.map((group) => (
              <option key={group.id} value={group.id}>
                {group.name} ({group.id})
              </option>
            ))}
          </select>
        </label>

        {selectedGroup && (
          <div className="text-sm text-zinc-300">
            <span className="mb-1 block">当前{isLightsail ? '实例' : '安全组'}</span>
            <div className="rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2">
              <div className="font-semibold">{selectedGroup.name}</div>
              <div className="text-xs text-zinc-400">{selectedGroup.id}</div>
            </div>
          </div>
        )}
      </div>

      <div className="rounded-xl border border-zinc-800 bg-zinc-950 p-4">
        <h3 className="mb-3 text-sm font-semibold text-zinc-200">入站规则</h3>
        {loadingRules ? (
          <div className="text-sm text-zinc-400">加载中...</div>
        ) : ruleRows.length ? (
          <div className="overflow-auto rounded-xl border border-zinc-800">
            <table className="min-w-full text-left text-xs text-zinc-300">
              <thead className="bg-zinc-900 text-[11px] uppercase text-zinc-500">
                <tr>
                  <th className="px-3 py-2">Name</th>
                  <th className="px-3 py-2">安全组规则 ID</th>
                  <th className="px-3 py-2">IP 版本</th>
                  <th className="px-3 py-2">类型</th>
                  <th className="px-3 py-2">协议</th>
                  <th className="px-3 py-2">端口范围</th>
                  <th className="px-3 py-2">源</th>
                  <th className="px-3 py-2">描述</th>
                  <th className="px-3 py-2">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800">
                {ruleRows.map((row) => (
                  <tr key={row.id} className="bg-zinc-950/60">
                    <td className="px-3 py-2 text-zinc-500">-</td>
                    <td className="px-3 py-2 text-zinc-500">-</td>
                    <td className="px-3 py-2">{row.ipVersion}</td>
                    <td className="px-3 py-2">{row.typeLabel}</td>
                    <td className="px-3 py-2">{row.protocolLabel}</td>
                    <td className="px-3 py-2">{row.portRange}</td>
                    <td className="px-3 py-2 text-emerald-300/90">{row.source}</td>
                    <td className="px-3 py-2 text-zinc-500">{row.description || '-'}</td>
                    <td className="px-3 py-2">
                      {row.deletePayload ? (
                        <button
                          onClick={() => handleRowDelete(row)}
                          className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-2 py-1 text-[11px] font-semibold text-rose-200 transition-all hover:opacity-80"
                        >
                          删除
                        </button>
                      ) : (
                        <span className="text-zinc-600">-</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="text-sm text-zinc-400">暂无入站规则</div>
        )}
      </div>

      <div className="rounded-xl border border-zinc-800 bg-zinc-950 p-4">
        <h3 className="mb-3 text-sm font-semibold text-zinc-200">新增规则</h3>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <label className="text-sm">
            <span className="mb-1 block text-zinc-300">类型</span>
            <select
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
              className="w-full rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2 outline-none transition-all hover:opacity-80"
            >
              {RULE_TYPES.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>
          {[['protocol', '协议'], ['from_port', '起始端口'], ['to_port', '结束端口']].map(([key, label]) => (
            <label key={key} className="text-sm">
              <span className="mb-1 block text-zinc-300">{label}</span>
              <input
                value={ruleForm[key]}
                onChange={(e) => setRuleForm({ ...ruleForm, [key]: e.target.value })}
                className="w-full rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2 outline-none transition-all hover:opacity-80"
              />
            </label>
          ))}
          <label className="text-sm">
            <span className="mb-1 block text-zinc-300">IPv4 CIDR</span>
            <input
              value={ruleForm.cidr}
              onChange={(e) => setRuleForm({ ...ruleForm, cidr: e.target.value })}
              placeholder="0.0.0.0/0"
              className="w-full rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2 outline-none transition-all hover:opacity-80"
            />
          </label>
          <label className="text-sm">
            <span className="mb-1 block text-zinc-300">IPv6 CIDR</span>
            <input
              value={ruleForm.cidr_ipv6}
              onChange={(e) => setRuleForm({ ...ruleForm, cidr_ipv6: e.target.value })}
              placeholder="::/0"
              className="w-full rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2 outline-none transition-all hover:opacity-80"
            />
          </label>
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          <button onClick={() => handleRuleSubmit('add')} className="rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-4 py-2 text-sm font-semibold transition-all hover:scale-[1.02]">新增规则</button>
        </div>
      </div>
    </section>
  )
}
