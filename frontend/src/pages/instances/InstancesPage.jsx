import { actionInstance, getAccounts, getInstances, removeInstanceRecord, syncInstances } from '../../api'
import { useEffect, useMemo, useState } from 'react'

import StatusBadge from '../../components/StatusBadge'

const AWS_REGION_LABELS = {
  'us-east-1': '弗吉尼亚',
  'us-east-2': '俄亥俄',
  'us-west-1': '加州北部',
  'us-west-2': '俄勒冈',
  'ap-northeast-1': '东京',
  'ap-northeast-2': '首尔',
  'ap-northeast-3': '大阪',
  'ap-southeast-1': '新加坡',
  'ap-southeast-2': '悉尼',
  'ap-southeast-3': '雅加达',
  'ap-southeast-4': '墨尔本',
  'ap-southeast-5': '马来西亚',
  'ap-south-1': '孟买',
  'ap-south-2': '海得拉巴',
  'ca-central-1': '加拿大中部',
  'eu-central-1': '法兰克福',
  'eu-central-2': '苏黎世',
  'eu-west-1': '爱尔兰',
  'eu-west-2': '伦敦',
  'eu-west-3': '巴黎',
  'eu-north-1': '斯德哥尔摩',
  'eu-south-1': '米兰',
  'eu-south-2': '西班牙',
  'sa-east-1': '圣保罗',
  'me-south-1': '巴林',
  'me-central-1': '阿联酋',
  'af-south-1': '开普敦',
  'il-central-1': '特拉维夫',
}

const DO_REGION_LABELS = {
  nyc1: '纽约',
  nyc3: '纽约',
  sfo2: '旧金山',
  sfo3: '旧金山',
  ams3: '阿姆斯特丹',
  sgp1: '新加坡',
  lon1: '伦敦',
  fra1: '法兰克福',
  tor1: '多伦多',
  blr1: '班加罗尔',
}

const formatRegionLabel = (region, provider) => {
  if (provider === 'aws') {
    const label = AWS_REGION_LABELS[region]
    if (label) {
      return `${label}\n${region}`
    }
  }
  if (provider === 'do') {
    const label = DO_REGION_LABELS[region]
    if (label) {
      return `${label}\n${region}`
    }
  }
  return region
}

export default function InstancesPage() {
  const [accounts, setAccounts] = useState([])
  const [provider, setProvider] = useState('')
  const [syncing, setSyncing] = useState(false)
  const [expandedAccountIds, setExpandedAccountIds] = useState([])
  const [accountItems, setAccountItems] = useState({})
  const [loadingAccounts, setLoadingAccounts] = useState({})
  const [removingIds, setRemovingIds] = useState([])

  const loadAccountItems = async (accountId) => {
    setLoadingAccounts((prev) => ({ ...prev, [accountId]: true }))
    try {
      const data = await getInstances({ provider: provider || undefined, account_id: accountId })
      setAccountItems((prev) => ({ ...prev, [accountId]: data }))
    } finally {
      setLoadingAccounts((prev) => ({ ...prev, [accountId]: false }))
    }
  }

  useEffect(() => {
    getAccounts().then(setAccounts)
  }, [])

  useEffect(() => {
    setExpandedAccountIds([])
    setAccountItems({})
    setLoadingAccounts({})
  }, [provider])

  const visibleAccounts = useMemo(() => {
    if (!provider) return accounts
    return accounts.filter((account) => account.provider === provider)
  }, [accounts, provider])

  const groupedItems = useMemo(() => {
    return visibleAccounts.map((account) => ({
      account,
      items: accountItems[account.id] || [],
      loading: loadingAccounts[account.id] || false,
      expanded: expandedAccountIds.includes(account.id),
    }))
  }, [visibleAccounts, accountItems, loadingAccounts, expandedAccountIds])

  const doAction = async (instanceId, action, accountId) => {
    await actionInstance({ instance_id: instanceId, action })
    if (accountId && expandedAccountIds.includes(accountId)) {
      await loadAccountItems(accountId)
    }
  }

  const removeTerminatedRecord = async (instance) => {
    const confirmed = window.confirm(
      `确认从 SimplePanel 移除 ${instance.name || instance.external_id}？\n\n此操作只删除面板中的历史记录，不会调用 AWS，也不会删除 EBS、EIP 或其他独立资源。`,
    )
    if (!confirmed) return

    setRemovingIds((prev) => [...prev, instance.id])
    try {
      await removeInstanceRecord(instance.id)
      setAccountItems((prev) => ({
        ...prev,
        [instance.account_id]: (prev[instance.account_id] || []).filter((item) => item.id !== instance.id),
      }))
    } catch (error) {
      window.alert(error.response?.data?.detail || '移除失败，请稍后重试')
    } finally {
      setRemovingIds((prev) => prev.filter((id) => id !== instance.id))
    }
  }

  const doSync = async (accountId) => {
    setSyncing(true)
    try {
      await syncInstances(accountId)
      if (accountId) {
        if (expandedAccountIds.includes(accountId)) {
          await loadAccountItems(accountId)
        }
        return
      }
      for (const id of expandedAccountIds) {
        await loadAccountItems(id)
      }
    } finally {
      setSyncing(false)
    }
  }

  const toggleAccount = async (accountId) => {
    if (expandedAccountIds.includes(accountId)) {
      setExpandedAccountIds((prev) => prev.filter((id) => id !== accountId))
      return
    }
    setExpandedAccountIds((prev) => [...prev, accountId])
    if (!accountItems[accountId]) {
      await loadAccountItems(accountId)
    }
  }

  return (
    <section className="space-y-4">
      <div className="flex flex-col items-start justify-between gap-3 md:flex-row md:items-center">
        <h2 className="text-lg font-bold text-zinc-100">资源管理</h2>
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => doSync()}
            disabled={syncing}
            className="rounded-xl border border-violet-500/40 bg-violet-600/20 px-3 py-2 text-sm font-semibold transition-all hover:opacity-80 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {syncing ? '同步中...' : '同步全部账号'}
          </button>
          <select
            value={provider}
            onChange={(e) => setProvider(e.target.value)}
            className="rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm outline-none transition-all hover:opacity-80"
          >
            <option value="">全部厂商</option>
            <option value="aws">AWS</option>
            <option value="do">DigitalOcean</option>
          </select>
        </div>
      </div>

      <div className="space-y-4">
        {groupedItems.map(({ account, items: accountItems, loading, expanded }) => (
          <div key={account.id} className="rounded-xl border border-zinc-800 bg-zinc-950/40 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 pb-2">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={() => toggleAccount(account.id)}
                  className="rounded-lg border border-zinc-700 px-2 py-1 text-xs text-zinc-200 transition-all hover:border-zinc-500"
                >
                  {expanded ? '收起' : '展开'}
                </button>
                <div className="text-sm font-semibold text-zinc-100">
                  {account.name} <span className="text-zinc-500">({account.provider.toUpperCase()})</span>
                </div>
              </div>
              <button
                onClick={() => doSync(account.id)}
                disabled={syncing}
                className="rounded-lg border border-sky-500/40 bg-sky-500/15 px-2 py-1 text-xs transition-all hover:opacity-80 disabled:cursor-not-allowed disabled:opacity-50"
              >
                同步账号资源
              </button>
            </div>
            {expanded && (
              <div className="overflow-x-auto">
                <table className="min-w-full text-sm">
                  <thead className="bg-zinc-900/80 text-zinc-300">
                    <tr>
                      <th className="px-3 py-2 text-left">名称</th>
                      <th className="px-3 py-2 text-left">类型</th>
                      <th className="px-3 py-2 text-left">区域</th>
                      <th className="px-3 py-2 text-left">状态</th>
                      <th className="px-3 py-2 text-left">IP</th>
                      <th className="px-3 py-2 text-left">操作</th>
                    </tr>
                  </thead>
                  <tbody>
                    {accountItems.map((x) => (
                      <tr key={x.id} className="border-t border-zinc-800 hover:bg-zinc-800/40">
                        <td className="px-3 py-2">
                          <span
                            className="block max-w-[220px] truncate"
                            title={x.name}
                          >
                            {x.name}
                          </span>
                        </td>
                        <td className="px-3 py-2">{x.resource_type}</td>
                        <td className="px-3 py-2">
                          <div className="flex flex-col text-xs text-zinc-200 whitespace-pre-line">
                            {formatRegionLabel(x.region, x.provider)}
                          </div>
                        </td>
                        <td className="px-3 py-2"><StatusBadge status={x.status} /></td>
                        <td className="px-3 py-2">
                          <div className="flex flex-col text-xs text-zinc-200">
                            <span>{x.public_ipv4 || '-'}</span>
                            <span className="text-zinc-500">{x.public_ipv6 || '-'}</span>
                          </div>
                        </td>
                        <td className="px-3 py-2">
                          <div className="flex flex-wrap gap-2">
                            {x.status !== 'terminated' && (
                              <>
                                <button onClick={() => doAction(x.id, 'start', account.id)} className="rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2 py-1 text-xs transition-all hover:scale-[1.02]">启动</button>
                                <button onClick={() => doAction(x.id, 'stop', account.id)} className="rounded-lg border border-amber-500/40 bg-amber-500/15 px-2 py-1 text-xs transition-all hover:scale-[1.02]">停止</button>
                                <button onClick={() => doAction(x.id, 'terminate', account.id)} className="rounded-lg border border-rose-500/40 bg-rose-500/15 px-2 py-1 text-xs transition-all hover:scale-[1.02]">终止</button>
                              </>
                            )}
                            {x.status === 'terminated' && x.provider === 'aws' && x.resource_type === 'ec2' && (
                              <button
                                type="button"
                                onClick={() => removeTerminatedRecord(x)}
                                disabled={removingIds.includes(x.id)}
                                className="min-h-9 rounded-lg border border-rose-500/50 bg-rose-500/15 px-3 py-1 text-xs font-semibold text-rose-200 transition-all hover:bg-rose-500/25 focus:outline-none focus:ring-2 focus:ring-rose-400/70 disabled:cursor-not-allowed disabled:opacity-50"
                              >
                                {removingIds.includes(x.id) ? '移除中...' : '移除记录'}
                              </button>
                            )}
                            {x.status !== 'terminated' && x.provider === 'do' && !x.ipv6_enabled && (
                              <button onClick={() => doAction(x.id, 'enable_ipv6', account.id)} className="rounded-lg border border-violet-500/40 bg-violet-500/15 px-2 py-1 text-xs transition-all hover:scale-[1.02]">开启IPv6</button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                    {!loading && accountItems.length === 0 && (
                      <tr><td colSpan={7} className="px-3 py-6 text-center text-zinc-500">暂无资源</td></tr>
                    )}
                    {loading && (
                      <tr><td colSpan={7} className="px-3 py-6 text-center text-zinc-500">加载中...</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ))}
        {groupedItems.length === 0 && (
          <div className="rounded-xl border border-zinc-800 px-3 py-6 text-center text-zinc-400">暂无账号</div>
        )}
      </div>
    </section>
  )
}
