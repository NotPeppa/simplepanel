import { useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  ListChecks,
  RefreshCw,
  ScrollText,
  Search,
  X,
} from 'lucide-react'
import { getAudits, getJobs } from '../../api'
import { ProviderBadge } from '../../components/ProviderBadge'
import StatusBadge from '../../components/StatusBadge'
import Button from '../../components/ui/Button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle, StatCard } from '../../components/ui/Card'
import EmptyState from '../../components/ui/EmptyState'
import PageHeader from '../../components/ui/PageHeader'
import { Table, TBody, Td, Th, THead, Tr } from '../../components/ui/Table'
import { useToast } from '../../components/ui/Toast'
import { formatLocalDateTime } from '../../lib/regions'

const VIEW_TABS = [
  { key: 'all', label: '全览视图' },
  { key: 'jobs', label: '操作任务' },
  { key: 'audits', label: '审计日志' },
]

const STATUS_TABS = [
  { key: 'all', label: '全部状态' },
  { key: 'success', label: '成功' },
  { key: 'running', label: '进行中' },
  { key: 'failed', label: '失败' },
]

export default function JobsPage() {
  const toast = useToast()
  const [jobs, setJobs] = useState([])
  const [audits, setAudits] = useState([])
  const [loading, setLoading] = useState(false)
  const [view, setView] = useState('all')
  const [statusFilter, setStatusFilter] = useState('all')
  const [keyword, setKeyword] = useState('')

  const load = async (notify = false) => {
    setLoading(true)
    try {
      const [j, a] = await Promise.all([getJobs(), getAudits()])
      setJobs(Array.isArray(j) ? j : [])
      setAudits(Array.isArray(a) ? a : [])
      if (notify) toast.success('任务与审计日志已刷新')
    } catch (error) {
      toast.error('加载任务记录失败', error.response?.data?.detail || error.message || '请求异常')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const stats = useMemo(() => {
    let success = 0
    let running = 0
    let failed = 0
    jobs.forEach((j) => {
      const s = (j.status || '').toLowerCase()
      if (s === 'success') success += 1
      else if (s === 'failed') failed += 1
      else running += 1
    })
    return { total: jobs.length, success, running, failed, audits: audits.length }
  }, [jobs, audits])

  const kw = keyword.trim().toLowerCase()

  const filteredJobs = useMemo(() => {
    return jobs.filter((j) => {
      const s = (j.status || '').toLowerCase()
      if (statusFilter === 'success' && s !== 'success') return false
      if (statusFilter === 'failed' && s !== 'failed') return false
      if (statusFilter === 'running' && (s === 'success' || s === 'failed')) return false
      if (!kw) return true
      const reqRegions = (j.request?.regions || j.result?.requested_regions || []).join(' ')
      const reqScope = j.request?.resource_type || j.result?.resource_type || ''
      return [j.id, j.provider, j.action, j.target_type, j.target_id, j.status, j.error_message, reqRegions, reqScope]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(kw)
    })
  }, [jobs, statusFilter, kw])

  const filteredAudits = useMemo(() => {
    return audits.filter((a) => {
      if (statusFilter === 'success' && !a.success) return false
      if (statusFilter === 'failed' && a.success) return false
      if (statusFilter === 'running') return false
      if (!kw) return true
      return [a.created_at, a.operator, a.action, a.detail]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(kw)
    })
  }, [audits, statusFilter, kw])

  return (
    <section className="space-y-6">
      <PageHeader
        eyebrow="Operations & Audit Trail"
        title="任务中心"
        description="追踪实例创建、生命周期控制、异步同步任务以及关键操作审计轨迹。"
        actions={
          <Button onClick={() => load(true)} variant="secondary" size="sm" disabled={loading}>
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} aria-hidden />
            刷新数据
          </Button>
        }
      />

      {/* Metrics Strip */}
      <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
        <StatCard
          label="操作任务总数"
          value={stats.total}
          meta={`审计事件 ${stats.audits} 条`}
          icon={ListChecks}
          tone="brand"
        />
        <StatCard
          label="执行成功"
          value={stats.success}
          meta={stats.total ? `成功率 ${Math.round((stats.success / stats.total) * 100)}%` : '暂无记录'}
          icon={CheckCircle2}
          tone="emerald"
        />
        <StatCard
          label="进行中 / 排队"
          value={stats.running}
          meta={stats.running > 0 ? '后台作业正在运行' : '当前无排队任务'}
          icon={Clock}
          tone="neutral"
          pulse={stats.running > 0}
        />
        <StatCard
          label="失败任务"
          value={stats.failed}
          meta={stats.failed > 0 ? '可在下方列表查看错误原因' : '运行状态健康'}
          icon={AlertTriangle}
          tone={stats.failed > 0 ? 'rose' : 'neutral'}
        />
      </div>

      {/* View Switcher & Filter Toolbar */}
      <div className="flex flex-col gap-3 rounded-2xl border border-panel-border bg-surface/85 p-3.5 shadow-card lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-panel-border bg-surface-2 p-1" role="tablist">
            {VIEW_TABS.map((t) => {
              const active = view === t.key
              const count = t.key === 'jobs' ? jobs.length : t.key === 'audits' ? audits.length : null
              return (
                <button
                  key={t.key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setView(t.key)}
                  className={[
                    'inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all',
                    active ? 'bg-surface text-ink shadow-card' : 'text-ink-muted hover:text-ink',
                  ].join(' ')}
                >
                  <span>{t.label}</span>
                  {count != null ? (
                    <span className="rounded-full bg-surface-2 px-1.5 py-0.5 font-mono text-[10px] text-ink-faint">
                      {count}
                    </span>
                  ) : null}
                </button>
              )
            })}
          </div>

          <div className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-panel-border bg-surface-2 p-1">
            {STATUS_TABS.map((st) => {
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

        <div className="relative min-w-[220px] sm:w-72">
          <Search
            size={14}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-faint"
            aria-hidden
          />
          <input
            type="text"
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            placeholder="搜索任务 ID、动作、目标或错误信息..."
            aria-label="搜索任务与审计"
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
      </div>

      {/* Jobs Card */}
      {(view === 'all' || view === 'jobs') && (
        <Card>
          <CardHeader>
            <div>
              <CardTitle>操作任务队列</CardTitle>
              <CardDescription>记录 create / start / stop / terminate / sync 等任务执行状态与异常诊断。</CardDescription>
            </div>
            <span className="rounded-full border border-panel-border bg-surface-2 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-ink-muted">
              {filteredJobs.length} 条记录
            </span>
          </CardHeader>
          <CardContent>
            {jobs.length === 0 ? (
              <EmptyState
                icon={ListChecks}
                title="暂无操作任务"
                description="执行创建实例、同步账号或实例开关机操作后，任务记录将展示在此处。"
              />
            ) : filteredJobs.length === 0 ? (
              <EmptyState compact icon={Search} title="没有匹配筛选条件的任务" />
            ) : (
              <Table>
                <THead>
                  <tr>
                    <Th>任务 ID</Th>
                    <Th>云厂商</Th>
                    <Th>执行动作</Th>
                    <Th>作用目标</Th>
                    <Th>当前状态</Th>
                    <Th>错误与诊断详情</Th>
                  </tr>
                </THead>
                <TBody>
                  {filteredJobs.map((j) => {
                    const syncRegions = j.request?.regions || j.result?.requested_regions || []
                    const syncScope = j.request?.resource_type || j.result?.resource_type || ''
                    return (
                    <Tr key={j.id}>
                      <Td className="font-mono text-xs font-semibold text-ink-muted">#{j.id}</Td>
                      <Td>
                        {j.provider ? (
                          <ProviderBadge provider={j.provider} size="xs" />
                        ) : (
                          <span className="text-xs text-ink-faint">-</span>
                        )}
                      </Td>
                      <Td>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="rounded-md border border-panel-border bg-surface-2 px-2 py-0.5 font-mono text-[11px] font-semibold text-ink-secondary">
                            {j.action}
                          </span>
                          {j.action === 'sync' && syncScope && syncScope !== 'all' ? (
                            <span className="rounded border border-amber-500/25 bg-amber-500/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-amber-700 dark:text-amber-300">
                              {syncScope}
                            </span>
                          ) : null}
                          {j.action === 'sync' && Array.isArray(syncRegions) && syncRegions.length > 0 ? (
                            <span
                              title={syncRegions.join(', ')}
                              className="rounded border border-brand-500/30 bg-brand-500/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-brand-700 dark:text-brand-300"
                            >
                              {syncRegions.length === 1 ? syncRegions[0] : `${syncRegions.length} 个区域`}
                            </span>
                          ) : null}
                        </div>
                      </Td>
                      <Td className="font-mono text-xs text-ink-muted">
                        <span className="text-ink-faint">{j.target_type}:</span>
                        <span className="text-ink">{j.target_id}</span>
                      </Td>
                      <Td>
                        <StatusBadge status={j.status} showRaw={false} />
                      </Td>
                      <Td className="max-w-[340px]">
                        {j.error_message ? (
                          <p
                            className="truncate rounded-lg border border-rose-500/25 bg-rose-500/10 px-2.5 py-1 text-xs text-rose-700 dark:text-rose-300"
                            title={j.error_message}
                          >
                            {j.error_message}
                          </p>
                        ) : (
                          <span className="text-xs text-ink-faint">-</span>
                        )}
                      </Td>
                    </Tr>
                    )
                  })}
                </TBody>
              </Table>
            )}
          </CardContent>
        </Card>
      )}

      {/* Audits Card */}
      {(view === 'all' || view === 'audits') && (
        <Card>
          <CardHeader>
            <div>
              <CardTitle>安全审计日志</CardTitle>
              <CardDescription>记录敏感变更、账号增删与同步对账清理等可追溯审计事件。</CardDescription>
            </div>
            <span className="rounded-full border border-panel-border bg-surface-2 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-ink-muted">
              {filteredAudits.length} 条记录
            </span>
          </CardHeader>
          <CardContent>
            {audits.length === 0 ? (
              <EmptyState icon={ScrollText} title="暂无审计日志记录" />
            ) : filteredAudits.length === 0 ? (
              <EmptyState compact icon={Search} title="没有匹配筛选条件的审计日志" />
            ) : (
              <Table>
                <THead>
                  <tr>
                    <Th>发生时间</Th>
                    <Th>操作主体</Th>
                    <Th>审计动作</Th>
                    <Th>执行结果</Th>
                    <Th>上下文详情</Th>
                  </tr>
                </THead>
                <TBody>
                  {filteredAudits.map((a) => (
                    <Tr key={a.id}>
                      <Td className="whitespace-nowrap font-mono text-xs text-ink-muted">
                        {formatLocalDateTime(a.created_at)}
                      </Td>
                      <Td>
                        <span className="rounded-md bg-surface-2 px-2 py-0.5 font-mono text-xs text-ink-secondary">
                          {a.operator}
                        </span>
                      </Td>
                      <Td className="font-mono text-xs font-semibold text-ink">{a.action}</Td>
                      <Td>
                        <StatusBadge status={a.success ? 'success' : 'failed'} showRaw={false} />
                      </Td>
                      <Td className="max-w-[400px] truncate text-xs text-ink-muted" title={a.detail || ''}>
                        {a.detail || '-'}
                      </Td>
                    </Tr>
                  ))}
                </TBody>
              </Table>
            )}
          </CardContent>
        </Card>
      )}
    </section>
  )
}
