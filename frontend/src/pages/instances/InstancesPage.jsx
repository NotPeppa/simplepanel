import { actionInstance, getAccounts, getInstances, getJob, refreshInstance, removeInstanceRecord, syncInstances } from '../../api'
import { useEffect, useMemo, useState } from 'react'
import { ChevronDown, ChevronRight, RefreshCw } from 'lucide-react'

import StatusBadge from '../../components/StatusBadge'
import Button from '../../components/ui/Button'
import { Card, CardContent, CardHeader } from '../../components/ui/Card'
import EmptyState from '../../components/ui/EmptyState'
import { Select } from '../../components/ui/Field'
import PageHeader from '../../components/ui/PageHeader'
import { Table, TBody, Td, Th, THead, Tr } from '../../components/ui/Table'
import { formatRegionLabel, formatRelativeTime } from '../../lib/regions'

const TERMINAL_JOB_STATUSES = new Set(['success', 'failed'])
const SYNC_POLL_INTERVAL_MS = 2000
const SYNC_POLL_TIMEOUT_MS = 5 * 60 * 1000

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

const pollSyncJobs = async (jobs, onProgress) => {
  const pending = new Map(jobs.map((job) => [job.job_id, job]))
  const finished = []
  const startedAt = Date.now()

  while (pending.size > 0) {
    if (Date.now() - startedAt > SYNC_POLL_TIMEOUT_MS) {
      Array.from(pending.values()).forEach((job) => {
        finished.push({ ...job, status: 'timeout', result: {}, error_message: 'poll timeout' })
      })
      break
    }

    await Promise.all(
      Array.from(pending.keys()).map(async (jobId) => {
        try {
          const detail = await getJob(jobId)
          if (TERMINAL_JOB_STATUSES.has(detail.status)) {
            finished.push({
              account_id: pending.get(jobId)?.account_id,
              job_id: jobId,
              status: detail.status,
              result: detail.result || {},
              error_message: detail.error_message || '',
            })
            pending.delete(jobId)
          }
        } catch {
          // keep polling
        }
      }),
    )

    onProgress?.({ total: jobs.length, done: finished.length, running: pending.size })
    if (pending.size > 0) await sleep(SYNC_POLL_INTERVAL_MS)
  }

  return finished
}

export default function InstancesPage() {
  const [accounts, setAccounts] = useState([])
  const [provider, setProvider] = useState('')
  const [syncing, setSyncing] = useState(false)
  const [syncProgress, setSyncProgress] = useState(null)
  const [expandedAccountIds, setExpandedAccountIds] = useState([])
  const [accountItems, setAccountItems] = useState({})
  const [loadingAccounts, setLoadingAccounts] = useState({})
  const [removingIds, setRemovingIds] = useState([])
  const [refreshingIds, setRefreshingIds] = useState([])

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

  const refreshOne = async (instance) => {
    setRefreshingIds((prev) => [...prev, instance.id])
    try {
      const result = await refreshInstance(instance.id)
      if (result?.action === 'removed') {
        setAccountItems((prev) => ({
          ...prev,
          [instance.account_id]: (prev[instance.account_id] || []).filter((item) => item.id !== instance.id),
        }))
        return
      }
      const next = result?.instance
      if (next) {
        setAccountItems((prev) => ({
          ...prev,
          [instance.account_id]: (prev[instance.account_id] || []).map((item) =>
            item.id === instance.id ? { ...item, ...next } : item,
          ),
        }))
      }
    } catch (error) {
      window.alert(error.response?.data?.detail || error.message || '刷新失败')
    } finally {
      setRefreshingIds((prev) => prev.filter((id) => id !== instance.id))
    }
  }

  const removeTerminatedRecord = async (instance) => {
    const confirmed = window.confirm(
      `确认从 SimplePanel 移除 ${instance.name || instance.external_id}？\n\n此操作只删除面板中的历史记录，不会调用 AWS。`,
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
    setSyncProgress(null)
    try {
      const data = await syncInstances(accountId)
      const jobs = data?.jobs || []
      if (!jobs.length) {
        window.alert('未创建同步任务')
        return
      }

      setSyncProgress({ total: jobs.length, done: 0, running: jobs.length })
      const results = await pollSyncJobs(jobs, setSyncProgress)

      const partial = results.filter((item) => item.status === 'success' && Array.isArray(item.result?.errors) && item.result.errors.length > 0)
      const failed = results.filter((item) => item.status === 'failed')
      const timedOut = results.filter((item) => item.status === 'timeout')

      if (timedOut.length) {
        window.alert('同步超时，请到任务中心查看进度')
      } else if (failed.length) {
        const lines = failed.map((item) => {
          const name = accounts.find((a) => a.id === item.account_id)?.name || `账号 ${item.account_id}`
          return `${name}: ${item.error_message || '同步失败'}`
        })
        window.alert(`部分账号同步失败:\n${lines.join('\n')}`)
      } else if (partial.length) {
        const lines = partial.map((item) => {
          const name = accounts.find((a) => a.id === item.account_id)?.name || `账号 ${item.account_id}`
          const regions = (item.result?.errors || []).map((e) => e.region).join(', ')
          return `${name}: 部分区域失败 (${regions})`
        })
        window.alert(`账号部分区域同步失败:\n${lines.join('\n')}`)
      }

      const refreshIds = accountId
        ? (expandedAccountIds.includes(accountId) ? [accountId] : [])
        : expandedAccountIds
      for (const id of refreshIds) {
        await loadAccountItems(id)
      }
    } catch (error) {
      window.alert(error.response?.data?.detail || error.message || '同步失败')
    } finally {
      setSyncing(false)
      setSyncProgress(null)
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

  const syncButtonLabel = () => {
    if (!syncing) return '同步全部账号'
    if (syncProgress?.total > 1) return `同步中... (${syncProgress.done}/${syncProgress.total})`
    return '同步中...'
  }

  return (
    <section className="space-y-5">
      <PageHeader
        title="资源管理"
        description="按账号查看云实例。列表为本地缓存，通过同步任务刷新状态与对账清理。"
        actions={
          <>
            <Select
              value={provider}
              onChange={(e) => setProvider(e.target.value)}
              aria-label="按厂商筛选"
              className="w-auto min-w-[140px]"
            >
              <option value="">全部厂商</option>
              <option value="aws">AWS</option>
              <option value="do">DigitalOcean</option>
            </Select>
            <Button onClick={() => doSync()} disabled={syncing} variant="primary" size="sm">
              <RefreshCw size={14} className={syncing ? 'animate-spin' : ''} aria-hidden />
              {syncButtonLabel()}
            </Button>
          </>
        }
      />

      <div className="space-y-3">
        {groupedItems.map(({ account, items, loading, expanded }) => (
          <Card key={account.id}>
            <CardHeader className="items-center">
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => toggleAccount(account.id)}
                  aria-expanded={expanded}
                  className="min-h-9 px-2"
                >
                  {expanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                  <span className="sr-only">{expanded ? '收起' : '展开'}</span>
                </Button>
                <div className="min-w-0">
                  <div className="truncate text-sm font-semibold text-zinc-100">{account.name}</div>
                  <div className="text-[11px] uppercase tracking-wide text-zinc-500">{account.provider}</div>
                </div>
                {expanded && !loading ? (
                  <span className="rounded-full border border-zinc-700 bg-zinc-900 px-2 py-0.5 text-[11px] text-zinc-400">
                    {items.length} 台
                  </span>
                ) : null}
              </div>
              <Button onClick={() => doSync(account.id)} disabled={syncing} variant="info" size="sm">
                {syncing ? '同步中...' : '同步账号'}
              </Button>
            </CardHeader>

            {expanded && (
              <CardContent className="pt-0">
                {loading ? (
                  <div className="py-8 text-center text-sm text-zinc-500">加载中...</div>
                ) : items.length === 0 ? (
                  <EmptyState title="暂无资源" description="可点击「同步账号」从云端拉取实例。" />
                ) : (
                  <Table>
                    <THead>
                      <tr>
                        <Th>名称</Th>
                        <Th>类型</Th>
                        <Th>区域</Th>
                        <Th>状态</Th>
                        <Th>IP</Th>
                        <Th>同步</Th>
                        <Th>操作</Th>
                      </tr>
                    </THead>
                    <TBody>
                      {items.map((x) => (
                        <Tr key={x.id}>
                          <Td>
                            <span className="block max-w-[200px] truncate font-medium" title={x.name}>
                              {x.name}
                            </span>
                            <span className="mt-0.5 block max-w-[200px] truncate font-mono text-[10px] text-zinc-500" title={x.external_id}>
                              {x.external_id}
                            </span>
                          </Td>
                          <Td>
                            <span className="rounded-md border border-zinc-700 bg-zinc-900 px-1.5 py-0.5 text-[11px] text-zinc-300">
                              {x.resource_type}
                            </span>
                          </Td>
                          <Td>
                            <div className="whitespace-pre-line text-xs text-zinc-300">
                              {formatRegionLabel(x.region, x.provider, true)}
                            </div>
                          </Td>
                          <Td>
                            <StatusBadge status={x.status} />
                          </Td>
                          <Td>
                            <div className="flex flex-col font-mono text-xs">
                              <span>{x.public_ipv4 || '-'}</span>
                              <span className="text-zinc-500">{x.public_ipv6 || '-'}</span>
                            </div>
                          </Td>
                          <Td className="text-xs text-zinc-400" title={x.updated_at || ''}>
                            {formatRelativeTime(x.updated_at)}
                          </Td>
                          <Td>
                            <div className="flex flex-wrap gap-1.5">
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={refreshingIds.includes(x.id)}
                                loading={refreshingIds.includes(x.id)}
                                onClick={() => refreshOne(x)}
                                title="从云端刷新该实例"
                              >
                                <RefreshCw size={12} className={refreshingIds.includes(x.id) ? 'animate-spin' : ''} aria-hidden />
                                刷新
                              </Button>
                              {x.status !== 'terminated' && (
                                <>
                                  <Button size="sm" variant="success" onClick={() => doAction(x.id, 'start', account.id)}>
                                    启动
                                  </Button>
                                  <Button size="sm" variant="warning" onClick={() => doAction(x.id, 'stop', account.id)}>
                                    停止
                                  </Button>
                                  <Button size="sm" variant="danger" onClick={() => doAction(x.id, 'terminate', account.id)}>
                                    终止
                                  </Button>
                                </>
                              )}
                              {x.status === 'terminated' && x.provider === 'aws' && x.resource_type === 'ec2' && (
                                <Button
                                  size="sm"
                                  variant="danger"
                                  disabled={removingIds.includes(x.id)}
                                  loading={removingIds.includes(x.id)}
                                  onClick={() => removeTerminatedRecord(x)}
                                >
                                  移除记录
                                </Button>
                              )}
                              {x.status !== 'terminated' && x.provider === 'do' && !x.ipv6_enabled && (
                                <Button size="sm" variant="outline" onClick={() => doAction(x.id, 'enable_ipv6', account.id)}>
                                  开启 IPv6
                                </Button>
                              )}
                            </div>
                          </Td>
                        </Tr>
                      ))}
                    </TBody>
                  </Table>
                )}
              </CardContent>
            )}
          </Card>
        ))}

        {groupedItems.length === 0 && (
          <EmptyState title="暂无账号" description="请先到「账号管理」添加云厂商凭证。" />
        )}
      </div>
    </section>
  )
}
