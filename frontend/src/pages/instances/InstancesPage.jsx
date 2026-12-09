import {
  actionInstance,
  getAccounts,
  getInstances,
  getJob,
  refreshInstance,
  removeInstanceRecord,
  syncInstances,
} from '../../api'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Activity,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Cloud,
  Globe,
  Layers,
  Play,
  Plus,
  PowerOff,
  RefreshCw,
  Search,
  Server,
  ServerOff,
  Square,
  Trash2,
  X,
} from 'lucide-react'

import { ProviderBadge, ResourceTypeBadge } from '../../components/ProviderBadge'
import StatusBadge from '../../components/StatusBadge'
import Button from '../../components/ui/Button'
import { Card, CardContent, StatCard } from '../../components/ui/Card'
import { useConfirm } from '../../components/ui/ConfirmDialog'
import CopyText from '../../components/ui/CopyText'
import EmptyState from '../../components/ui/EmptyState'
import { Select } from '../../components/ui/Field'
import PageHeader from '../../components/ui/PageHeader'
import { Table, TBody, Td, Th, THead, Tr } from '../../components/ui/Table'
import { useToast } from '../../components/ui/Toast'
import {
  AWS_REGION_LABELS,
  DO_REGION_LABELS,
  LIGHTSAIL_SUPPORTED_REGIONS,
  formatLocalDateTime,
  formatRelativeTime,
} from '../../lib/regions'
import RegionSyncPicker from './RegionSyncPicker'

const SYNC_PREFS_STORAGE_KEY = 'sp_aws_sync_prefs'
const LIGHTSAIL_REGION_SET = new Set(LIGHTSAIL_SUPPORTED_REGIONS)

function loadSavedSyncPrefs() {
  try {
    const raw = localStorage.getItem(SYNC_PREFS_STORAGE_KEY)
    if (!raw) return { scopes: {}, regions: {} }
    const parsed = JSON.parse(raw)
    return {
      scopes: parsed?.scopes && typeof parsed.scopes === 'object' ? parsed.scopes : {},
      regions: parsed?.regions && typeof parsed.regions === 'object' ? parsed.regions : {},
    }
  } catch {
    return { scopes: {}, regions: {} }
  }
}

const TERMINAL_JOB_STATUSES = new Set(['success', 'failed'])
const SYNC_POLL_INTERVAL_MS = 2000
const SYNC_POLL_TIMEOUT_MS = 5 * 60 * 1000

const PROVIDER_TABS = [
  { key: '', label: '全部厂商' },
  { key: 'aws', label: 'AWS' },
  { key: 'do', label: 'DigitalOcean' },
]

const STATUS_FILTERS = [
  { key: 'all', label: '全部状态' },
  { key: 'running', label: '运行中' },
  { key: 'stopped', label: '已停止' },
  { key: 'other', label: '其他 / 已终止' },
]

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

function getRegionName(region, provider) {
  if (!region) return '-'
  if (provider === 'aws') return AWS_REGION_LABELS[region] || ''
  if (provider === 'do') return DO_REGION_LABELS[region] || ''
  return ''
}

function matchStatusBucket(status, bucket) {
  if (bucket === 'all') return true
  const s = (status || '').toLowerCase()
  const isRunning = s === 'running' || s === 'active'
  const isStopped = s === 'stopped' || s === 'off' || s === 'stopping'
  if (bucket === 'running') return isRunning
  if (bucket === 'stopped') return isStopped
  return !isRunning && !isStopped
}

export default function InstancesPage({ onNavigate }) {
  const toast = useToast()
  const confirm = useConfirm()

  const [accounts, setAccounts] = useState([])
  const [provider, setProvider] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [keyword, setKeyword] = useState('')
  const [syncingIds, setSyncingIds] = useState([])
  const [syncProgress, setSyncProgress] = useState(null)
  const [syncScopes, setSyncScopes] = useState(() => loadSavedSyncPrefs().scopes)
  const [syncRegions, setSyncRegions] = useState(() => loadSavedSyncPrefs().regions)
  const [expandedAccountIds, setExpandedAccountIds] = useState([])
  const [accountItems, setAccountItems] = useState({})
  const [loadingAccounts, setLoadingAccounts] = useState({})
  const [removingIds, setRemovingIds] = useState([])
  const [refreshingIds, setRefreshingIds] = useState([])
  const [actingKeys, setActingKeys] = useState([])
  const [nowMs, setNowMs] = useState(() => Date.now())
  const autoExpandedProviderRef = useRef(null)

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 30000)
    return () => window.clearInterval(timer)
  }, [])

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
    try {
      localStorage.setItem(SYNC_PREFS_STORAGE_KEY, JSON.stringify({ scopes: syncScopes, regions: syncRegions }))
    } catch {
      // ignore storage quota errors
    }
  }, [syncScopes, syncRegions])

  const handleScopeChange = (accountId, nextScope) => {
    setSyncScopes((prev) => ({ ...prev, [accountId]: nextScope }))
    if (nextScope === 'lightsail') {
      setSyncRegions((prev) => {
        const current = prev[accountId] || []
        const filtered = current.filter((code) => LIGHTSAIL_REGION_SET.has(code))
        if (filtered.length === current.length) return prev
        return { ...prev, [accountId]: filtered }
      })
    }
  }

  const handleRegionsChange = (accountId, nextRegions) => {
    setSyncRegions((prev) => ({ ...prev, [accountId]: nextRegions }))
  }

  useEffect(() => {
    getAccounts().then(setAccounts)
  }, [])

  useEffect(() => {
    autoExpandedProviderRef.current = null
    setExpandedAccountIds([])
    setAccountItems({})
    setLoadingAccounts({})
  }, [provider])

  const visibleAccounts = useMemo(() => {
    if (!provider) return accounts
    return accounts.filter((account) => account.provider === provider)
  }, [accounts, provider])

  // 默认自动展开当前可见账号，方便直观浏览
  useEffect(() => {
    if (visibleAccounts.length > 0 && autoExpandedProviderRef.current !== provider) {
      autoExpandedProviderRef.current = provider
      setExpandedAccountIds(visibleAccounts.map((acc) => acc.id))
    }
  }, [visibleAccounts, provider])

  // 预取各账号实例
  useEffect(() => {
    visibleAccounts.forEach((account) => {
      if (!(account.id in accountItems) && !loadingAccounts[account.id]) {
        loadAccountItems(account.id)
      }
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visibleAccounts])

  const normalizedKeyword = keyword.trim().toLowerCase()

  const groupedItems = useMemo(() => {
    return visibleAccounts.map((account) => {
      const rawItems = accountItems[account.id] || []
      const filteredItems = rawItems.filter((item) => {
        if (!matchStatusBucket(item.status, statusFilter)) return false
        if (!normalizedKeyword) return true
        const regionCn = getRegionName(item.region, item.provider)
        const haystack = [
          item.name,
          item.external_id,
          item.public_ipv4,
          item.public_ipv6,
          item.region,
          regionCn,
          item.resource_type,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
        return haystack.includes(normalizedKeyword)
      })
      const runningCount = rawItems.filter((x) => ['running', 'active'].includes((x.status || '').toLowerCase())).length
      const regionCounts = {}
      rawItems.forEach((item) => {
        if (item.region) {
          regionCounts[item.region] = (regionCounts[item.region] || 0) + 1
        }
      })

      return {
        account,
        rawItems,
        items: filteredItems,
        runningCount,
        regionCounts,
        loading: loadingAccounts[account.id] || false,
        expanded: expandedAccountIds.includes(account.id),
        accountSyncing: syncingIds.includes(account.id),
      }
    })
  }, [visibleAccounts, accountItems, loadingAccounts, expandedAccountIds, syncingIds, statusFilter, normalizedKeyword])

  const fleetStats = useMemo(() => {
    let total = 0
    let running = 0
    let stopped = 0
    let terminated = 0
    let loadedAccounts = 0

    visibleAccounts.forEach((acc) => {
      if (acc.id in accountItems) loadedAccounts += 1
      const list = accountItems[acc.id] || []
      total += list.length
      list.forEach((item) => {
        const s = (item.status || '').toLowerCase()
        if (s === 'running' || s === 'active') running += 1
        else if (s === 'stopped' || s === 'off' || s === 'stopping') stopped += 1
        else if (s === 'terminated') terminated += 1
      })
    })

    const awsCount = visibleAccounts.filter((a) => a.provider === 'aws').length
    const doCount = visibleAccounts.filter((a) => a.provider === 'do').length

    return {
      total,
      running,
      stopped,
      terminated,
      other: Math.max(0, total - running),
      loadedAccounts,
      awsCount,
      doCount,
    }
  }, [visibleAccounts, accountItems])

  const doAction = async (instance, action, accountId) => {
    const labelMap = {
      start: '启动',
      stop: '停止',
      terminate: '终止',
      enable_ipv6: '开启 IPv6',
    }
    const actionLabel = labelMap[action] || action

    if (action === 'terminate') {
      const ok = await confirm({
        title: '确认终止云实例？',
        badge: `${instance.name || '未命名'} (${instance.external_id})`,
        description: '终止后实例与关联数据将无法恢复，完全释放前仍可能产生少量云端计费。',
        confirmText: '确认终止实例',
        variant: 'danger',
      })
      if (!ok) return
    }

    const key = `${instance.id}:${action}`
    setActingKeys((prev) => [...prev, key])
    try {
      await actionInstance({ instance_id: instance.id, action })
      toast.success(`已发送「${actionLabel}」指令`, `${instance.name || instance.external_id}`)
      if (accountId) {
        await loadAccountItems(accountId)
      }
    } catch (error) {
      toast.error(`${actionLabel}失败`, error.response?.data?.detail || error.message || '请求异常')
    } finally {
      setActingKeys((prev) => prev.filter((k) => k !== key))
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
        toast.info('实例已从云端释放', `已自动清理本地记录：${instance.name || instance.external_id}`)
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
        toast.success('实例状态已刷新', `${next.name || next.external_id} · ${next.status}`)
      }
    } catch (error) {
      toast.error('刷新实例失败', error.response?.data?.detail || error.message || '请求异常')
    } finally {
      setRefreshingIds((prev) => prev.filter((id) => id !== instance.id))
    }
  }

  const removeTerminatedRecord = async (instance) => {
    const ok = await confirm({
      title: '移除已终止实例记录？',
      badge: `${instance.name || instance.external_id}`,
      description: '此操作仅删除 SimplePanel 面板中的本地历史记录，不会调用 AWS 接口。',
      confirmText: '移除本地记录',
      variant: 'danger',
    })
    if (!ok) return

    setRemovingIds((prev) => [...prev, instance.id])
    try {
      await removeInstanceRecord(instance.id)
      setAccountItems((prev) => ({
        ...prev,
        [instance.account_id]: (prev[instance.account_id] || []).filter((item) => item.id !== instance.id),
      }))
      toast.success('本地记录已移除', instance.name || instance.external_id)
    } catch (error) {
      toast.error('移除记录失败', error.response?.data?.detail || '请稍后重试')
    } finally {
      setRemovingIds((prev) => prev.filter((id) => id !== instance.id))
    }
  }

  const doSync = async (accountId, resourceType = 'all', regions = []) => {
    const ids = accountId ? [accountId] : visibleAccounts.map((account) => account.id)
    if (!ids.length) {
      toast.warning('暂无可同步账号', '请先前往账号管理添加云厂商凭证')
      return
    }
    const targetRegions = accountId && Array.isArray(regions) ? regions : []
    setSyncingIds((prev) => [...new Set([...prev, ...ids])])
    setSyncProgress(null)
    try {
      const data = await syncInstances(accountId, resourceType, targetRegions)
      const jobs = data?.jobs || []
      if (!jobs.length) {
        toast.warning('未创建同步任务')
        return
      }

      setSyncProgress({ total: jobs.length, done: 0, running: jobs.length })
      const results = await pollSyncJobs(jobs, setSyncProgress)

      const partial = results.filter(
        (item) => item.status === 'success' && Array.isArray(item.result?.errors) && item.result.errors.length > 0,
      )
      const failed = results.filter((item) => item.status === 'failed')
      const timedOut = results.filter((item) => item.status === 'timeout')

      if (timedOut.length) {
        toast.warning('同步任务轮询超时', '后台仍在执行，可前往「任务中心」查看最新进度')
      } else if (failed.length) {
        const lines = failed.map((item) => {
          const name = accounts.find((a) => a.id === item.account_id)?.name || `账号 ${item.account_id}`
          return `${name}: ${item.error_message || '同步失败'}`
        })
        toast.error('同步任务执行失败', lines.join('\n'))
      } else if (partial.length) {
        const lines = partial.map((item) => {
          const name = accounts.find((a) => a.id === item.account_id)?.name || `账号 ${item.account_id}`
          const errRegions = (item.result?.errors || []).map((e) => e.region).join(', ')
          return `${name}: 部分区域失败 (${errRegions})`
        })
        toast.warning('部分区域同步存在异常', lines.join('\n'))
      } else if (results.length === 1 && results[0]?.result) {
        const r = results[0].result
        const scopeTitle = targetRegions.length > 0 ? '指定区域同步完成' : '账号实例同步完成'
        const regionNote = targetRegions.length > 0 ? `${targetRegions.join(', ')} · ` : ''
        toast.success(
          scopeTitle,
          `${regionNote}同步 ${r.synced ?? 0} 台（新增 ${r.created ?? 0} / 更新 ${r.updated ?? 0} / 清理 ${r.removed ?? 0}）`,
        )
      } else {
        toast.success('云端实例同步完成', `已完成 ${results.length} 个同步与对账任务`)
      }

      const refreshIds = accountId ? [accountId] : Object.keys(accountItems)
      for (const id of refreshIds) {
        await loadAccountItems(id)
      }
    } catch (error) {
      toast.error('发起同步失败', error.response?.data?.detail || error.message || '同步请求异常')
    } finally {
      setSyncingIds((prev) => prev.filter((id) => !ids.includes(id)))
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

  const allExpanded = visibleAccounts.length > 0 && visibleAccounts.every((acc) => expandedAccountIds.includes(acc.id))

  const toggleExpandAll = () => {
    if (allExpanded) {
      setExpandedAccountIds([])
    } else {
      setExpandedAccountIds(visibleAccounts.map((acc) => acc.id))
    }
  }

  const syncing = syncingIds.length > 0
  const hasFilter = statusFilter !== 'all' || Boolean(normalizedKeyword)

  const syncButtonLabel = () => {
    if (!syncing) return '同步全部账号'
    if (syncProgress?.total > 1) return `同步中 (${syncProgress.done}/${syncProgress.total})`
    return '同步中...'
  }

  const progressPct = syncProgress?.total
    ? Math.min(100, Math.max(12, Math.round((syncProgress.done / syncProgress.total) * 100)))
    : 35

  return (
    <section className="space-y-6">
      <PageHeader
        eyebrow="Compute Inventory"
        title="资源管理"
        description="按云账号统一检视与操控实例生命周期。列表基于本地缓存秒开，通过异步同步任务与云端对账刷新。"
        actions={
          <>
            {onNavigate ? (
              <Button variant="secondary" size="sm" onClick={() => onNavigate('create')}>
                <Plus size={14} aria-hidden />
                创建实例
              </Button>
            ) : null}
            <Button onClick={() => doSync()} disabled={syncing} variant="primary" size="sm" className="shadow-glow">
              <RefreshCw size={14} className={syncing ? 'animate-spin' : ''} aria-hidden />
              {syncButtonLabel()}
            </Button>
          </>
        }
      />

      {/* Fleet KPI Summary */}
      <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
        <StatCard
          label="纳管云账号"
          value={visibleAccounts.length}
          meta={`AWS ${fleetStats.awsCount} · DigitalOcean ${fleetStats.doCount}`}
          icon={Layers}
          tone="brand"
        />
        <StatCard
          label="缓存实例总数"
          value={fleetStats.total}
          meta={`已读取 ${fleetStats.loadedAccounts}/${visibleAccounts.length} 个账号`}
          icon={Server}
          tone="neutral"
        />
        <StatCard
          label="运行中实例"
          value={fleetStats.running}
          meta={fleetStats.total ? `在线率 ${Math.round((fleetStats.running / fleetStats.total) * 100)}%` : '暂无在线节点'}
          icon={Activity}
          tone="emerald"
          pulse={fleetStats.running > 0}
        />
        <StatCard
          label="已停止 / 其他"
          value={fleetStats.other}
          meta={`已停止 ${fleetStats.stopped} · 已终止 ${fleetStats.terminated}`}
          icon={PowerOff}
          tone="amber"
        />
      </div>

      {/* Sync Progress Banner */}
      {syncing ? (
        <div className="overflow-hidden rounded-2xl border border-brand-500/35 bg-brand-500/10 p-4 shadow-card animate-fade-up">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 font-semibold text-brand-700 dark:text-brand-300">
              <RefreshCw size={14} className="animate-spin" aria-hidden />
              <span>正在拉取云端实例列表并执行本地对账...</span>
            </div>
            {syncProgress ? (
              <span className="font-mono text-[11px] text-brand-700 dark:text-brand-300">
                已完成 {syncProgress.done} / {syncProgress.total} 个任务
              </span>
            ) : null}
          </div>
          <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-brand-500/20">
            <div
              className="h-full rounded-full bg-brand-500 transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      ) : null}

      {/* Filter & Search Toolbar */}
      <div className="flex flex-col gap-3 rounded-2xl border border-panel-border bg-surface/85 p-3.5 shadow-card lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          {/* Provider Segmented Tabs */}
          <div
            className="inline-flex rounded-xl border border-panel-border bg-surface-2 p-1"
            role="tablist"
            aria-label="按云厂商筛选"
          >
            {PROVIDER_TABS.map((tab) => {
              const active = provider === tab.key
              return (
                <button
                  key={tab.key || 'all'}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setProvider(tab.key)}
                  className={[
                    'cursor-pointer rounded-lg px-3 py-1.5 text-xs font-semibold transition-all',
                    active
                      ? 'bg-surface text-ink shadow-card'
                      : 'text-ink-muted hover:text-ink',
                  ].join(' ')}
                >
                  {tab.label}
                </button>
              )
            })}
          </div>

          {/* Status Filter Pills */}
          <div className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-panel-border bg-surface-2 p-1">
            {STATUS_FILTERS.map((st) => {
              const active = statusFilter === st.key
              return (
                <button
                  key={st.key}
                  type="button"
                  onClick={() => setStatusFilter(st.key)}
                  className={[
                    'cursor-pointer rounded-lg px-2.5 py-1.5 text-xs font-medium transition-all',
                    active
                      ? 'bg-brand-500/15 font-semibold text-brand-700 dark:text-brand-300'
                      : 'text-ink-muted hover:text-ink',
                  ].join(' ')}
                >
                  {st.label}
                </button>
              )
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[220px] flex-1 sm:w-64 sm:flex-initial">
            <Search
              size={14}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-faint"
              aria-hidden
            />
            <input
              type="text"
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="搜索名称、实例 ID、IP、区域..."
              aria-label="搜索实例"
              className="h-9 w-full rounded-xl border border-panel-border bg-surface-2/80 pl-9 pr-8 text-xs text-ink outline-none transition-colors placeholder:text-ink-faint hover:border-panel-border-strong focus:border-brand-500 focus:bg-surface"
            />
            {keyword ? (
              <button
                type="button"
                onClick={() => setKeyword('')}
                aria-label="清除搜索"
                className="absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer rounded p-0.5 text-ink-faint hover:text-ink"
              >
                <X size={13} aria-hidden />
              </button>
            ) : null}
          </div>

          {visibleAccounts.length > 0 ? (
            <Button variant="outline" size="sm" onClick={toggleExpandAll}>
              {allExpanded ? <ChevronsDownUp size={13} aria-hidden /> : <ChevronsUpDown size={13} aria-hidden />}
              {allExpanded ? '全部收起' : '全部展开'}
            </Button>
          ) : null}
        </div>
      </div>

      {/* Account Groups */}
      <div className="space-y-3.5">
        {groupedItems.map(({ account, rawItems, items, runningCount, regionCounts, loading, expanded, accountSyncing }) => {
          const accScope = account.provider === 'aws' ? syncScopes[account.id] || 'all' : 'all'
          const accRegions = account.provider === 'aws' ? syncRegions[account.id] || [] : []
          const syncLabel = accountSyncing
            ? '同步中...'
            : accRegions.length === 1
              ? '同步该区域'
              : accRegions.length > 1
                ? `同步 ${accRegions.length} 区域`
                : '同步账号'

          return (
          <Card key={account.id} className="transition-colors hover:border-panel-border-strong">
            <div
              className={[
                'flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-5',
                expanded
                  ? 'rounded-t-2xl border-b border-panel-border/80 bg-surface-2/45'
                  : 'rounded-2xl bg-surface/40',
              ].join(' ')}
            >
              <button
                type="button"
                onClick={() => toggleAccount(account.id)}
                aria-expanded={expanded}
                className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 rounded-lg py-0.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/50"
              >
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-panel-border bg-surface-2 text-ink-muted">
                  {expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                </span>
                <span className="truncate text-[15px] font-bold tracking-tight text-ink">{account.name}</span>
                <ProviderBadge provider={account.provider} />
                {account.id in accountItems && !loading ? (
                  <div className="flex items-center gap-1.5">
                    <span className="shrink-0 rounded-full border border-panel-border bg-surface-2 px-2.5 py-0.5 text-[11px] font-semibold tabular-nums text-ink-secondary">
                      {hasFilter && items.length !== rawItems.length
                        ? `${items.length} / ${rawItems.length} 台`
                        : `${rawItems.length} 台`}
                    </span>
                    {runningCount > 0 ? (
                      <span className="hidden shrink-0 items-center gap-1 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium tabular-nums text-emerald-700 dark:text-emerald-300 sm:inline-flex">
                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden />
                        {runningCount} 在线
                      </span>
                    ) : null}
                  </div>
                ) : null}
              </button>

              <div className="flex flex-wrap items-center gap-2">
                {account.provider === 'aws' ? (
                  <>
                    <Select
                      value={accScope}
                      onChange={(e) => handleScopeChange(account.id, e.target.value)}
                      disabled={accountSyncing}
                      aria-label={`${account.name} 同步类型`}
                      className="!min-h-[34px] !w-auto min-w-[116px] !rounded-lg !py-1 text-xs"
                    >
                      <option value="all">全部资源</option>
                      <option value="ec2">仅 EC2</option>
                      <option value="lightsail">仅 Lightsail</option>
                    </Select>

                    <RegionSyncPicker
                      accountName={account.name}
                      resourceType={accScope}
                      selectedRegions={accRegions}
                      activeRegionCounts={regionCounts}
                      disabled={accountSyncing}
                      onChange={(next) => handleRegionsChange(account.id, next)}
                      onSyncNow={(regionsToSync) => doSync(account.id, accScope, regionsToSync)}
                    />
                  </>
                ) : null}
                <Button
                  onClick={() => doSync(account.id, accScope, accRegions)}
                  disabled={accountSyncing}
                  variant="info"
                  size="sm"
                >
                  <RefreshCw size={13} className={accountSyncing ? 'animate-spin' : ''} aria-hidden />
                  {syncLabel}
                </Button>
              </div>
            </div>

            {expanded && (
              <CardContent className="p-4 sm:p-5">
                {loading ? (
                  <div className="space-y-2.5 py-2">
                    {[0, 1, 2].map((i) => (
                      <div key={i} className="h-11 animate-pulse rounded-xl bg-surface-2" />
                    ))}
                  </div>
                ) : rawItems.length === 0 ? (
                  <EmptyState
                    compact
                    icon={ServerOff}
                    title="该账号暂无本地缓存实例"
                    description={
                      accRegions.length > 0
                        ? `可点击「${syncLabel}」仅拉取所选区域 (${accRegions.join(', ')})，或切换为全部区域。`
                        : '可先在右上角指定常用区域后快速同步，或全量同步账号。'
                    }
                    action={
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={accountSyncing}
                        onClick={() => doSync(account.id, accScope, accRegions)}
                      >
                        <RefreshCw size={13} aria-hidden />
                        {accRegions.length > 0 ? `立即${syncLabel}` : '立即同步此账号'}
                      </Button>
                    }
                  />
                ) : items.length === 0 ? (
                  <EmptyState
                    compact
                    icon={Search}
                    title="未匹配到符合筛选条件的实例"
                    description="当前账号下有实例，但被上方的状态筛选或搜索关键字过滤。"
                    action={
                      <Button
                        size="xs"
                        variant="secondary"
                        onClick={() => {
                          setStatusFilter('all')
                          setKeyword('')
                        }}
                      >
                        重置筛选条件
                      </Button>
                    }
                  />
                ) : (
                  <Table>
                    <THead>
                      <tr>
                        <Th>实例名称 / ID</Th>
                        <Th>产品类型</Th>
                        <Th>地域</Th>
                        <Th>运行状态</Th>
                        <Th>公网地址 (点击复制)</Th>
                        <Th>最近同步</Th>
                        <Th className="text-right">生命周期操作</Th>
                      </tr>
                    </THead>
                    <TBody>
                      {items.map((x) => {
                        const regionCn = getRegionName(x.region, x.provider)
                        const isRefreshing = refreshingIds.includes(x.id)
                        const isStarting = actingKeys.includes(`${x.id}:start`)
                        const isStopping = actingKeys.includes(`${x.id}:stop`)
                        const isTerminating = actingKeys.includes(`${x.id}:terminate`)
                        const isEnablingV6 = actingKeys.includes(`${x.id}:enable_ipv6`)

                        return (
                          <Tr key={x.id}>
                            <Td>
                              <div className="max-w-[220px]">
                                <div className="truncate font-semibold text-ink" title={x.name}>
                                  {x.name || '未命名实例'}
                                </div>
                                <div className="mt-0.5 text-[11px] text-ink-faint">
                                  <CopyText value={x.external_id} textClassName="max-w-[190px]" />
                                </div>
                              </div>
                            </Td>
                            <Td>
                              <ResourceTypeBadge type={x.resource_type} />
                            </Td>
                            <Td>
                              <div className="leading-snug">
                                {regionCn ? (
                                  <>
                                    <div className="text-xs font-medium text-ink">{regionCn}</div>
                                    <div className="font-mono text-[11px] text-ink-faint">{x.region}</div>
                                  </>
                                ) : (
                                  <div className="font-mono text-xs text-ink-secondary">{x.region || '-'}</div>
                                )}
                              </div>
                            </Td>
                            <Td>
                              <StatusBadge status={x.status} />
                            </Td>
                            <Td>
                              <div className="flex flex-col gap-1 text-xs">
                                <div className="flex items-center gap-1.5">
                                  <span className="w-7 shrink-0 rounded bg-surface-2 px-1 py-0.5 text-center font-mono text-[10px] text-ink-faint">
                                    v4
                                  </span>
                                  <CopyText value={x.public_ipv4} textClassName="text-ink font-medium" />
                                </div>
                                {x.public_ipv6 ? (
                                  <div className="flex items-center gap-1.5">
                                    <span className="w-7 shrink-0 rounded bg-surface-2 px-1 py-0.5 text-center font-mono text-[10px] text-ink-faint">
                                      v6
                                    </span>
                                    <CopyText
                                      value={x.public_ipv6}
                                      textClassName="max-w-[165px] text-ink-muted"
                                    />
                                  </div>
                                ) : null}
                              </div>
                            </Td>
                            <Td
                              className="whitespace-nowrap text-xs text-ink-muted"
                              title={x.updated_at ? `本地时间：${formatLocalDateTime(x.updated_at)}` : ''}
                            >
                              {formatRelativeTime(x.updated_at, nowMs)}
                            </Td>
                            <Td>
                              <div className="flex flex-wrap items-center justify-end gap-1.5">
                                <Button
                                  size="xs"
                                  variant="outline"
                                  disabled={isRefreshing}
                                  loading={isRefreshing}
                                  onClick={() => refreshOne(x)}
                                  title="从云端刷新该实例"
                                >
                                  <RefreshCw size={12} className={isRefreshing ? 'animate-spin' : ''} aria-hidden />
                                  刷新
                                </Button>

                                {x.status !== 'terminated' && (
                                  <>
                                    <Button
                                      size="xs"
                                      variant="success"
                                      disabled={isStarting}
                                      loading={isStarting}
                                      onClick={() => doAction(x, 'start', account.id)}
                                    >
                                      <Play size={11} aria-hidden />
                                      启动
                                    </Button>
                                    <Button
                                      size="xs"
                                      variant="warning"
                                      disabled={isStopping}
                                      loading={isStopping}
                                      onClick={() => doAction(x, 'stop', account.id)}
                                    >
                                      <Square size={11} aria-hidden />
                                      停止
                                    </Button>
                                    {x.provider === 'do' && !x.ipv6_enabled && (
                                      <Button
                                        size="xs"
                                        variant="outline"
                                        disabled={isEnablingV6}
                                        loading={isEnablingV6}
                                        onClick={() => doAction(x, 'enable_ipv6', account.id)}
                                      >
                                        <Globe size={11} aria-hidden />
                                        IPv6
                                      </Button>
                                    )}
                                    <Button
                                      size="xs"
                                      variant="danger"
                                      disabled={isTerminating}
                                      loading={isTerminating}
                                      onClick={() => doAction(x, 'terminate', account.id)}
                                    >
                                      <Trash2 size={11} aria-hidden />
                                      终止
                                    </Button>
                                  </>
                                )}

                                {x.status === 'terminated' && x.provider === 'aws' && x.resource_type === 'ec2' && (
                                  <Button
                                    size="xs"
                                    variant="danger"
                                    disabled={removingIds.includes(x.id)}
                                    loading={removingIds.includes(x.id)}
                                    onClick={() => removeTerminatedRecord(x)}
                                  >
                                    <Trash2 size={11} aria-hidden />
                                    移除记录
                                  </Button>
                                )}
                              </div>
                            </Td>
                          </Tr>
                        )
                      })}
                    </TBody>
                  </Table>
                )}
              </CardContent>
            )}
          </Card>
          )
        })}

        {groupedItems.length === 0 && (
          <EmptyState
            icon={Cloud}
            title="尚未绑定云厂商账号"
            description="请先前往「账号管理」录入 AWS Access Key 或 DigitalOcean Token。"
            action={
              onNavigate ? (
                <Button size="sm" variant="primary" onClick={() => onNavigate('accounts')}>
                  前往账号管理
                </Button>
              ) : null
            }
          />
        )}
      </div>
    </section>
  )
}
