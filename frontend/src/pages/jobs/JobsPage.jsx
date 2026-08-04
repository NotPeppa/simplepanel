import { useEffect, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { getAudits, getJobs } from '../../api'
import StatusBadge from '../../components/StatusBadge'
import Button from '../../components/ui/Button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/Card'
import EmptyState from '../../components/ui/EmptyState'
import PageHeader from '../../components/ui/PageHeader'
import { Table, TBody, Td, Th, THead, Tr } from '../../components/ui/Table'

export default function JobsPage() {
  const [jobs, setJobs] = useState([])
  const [audits, setAudits] = useState([])
  const [loading, setLoading] = useState(false)

  const load = async () => {
    setLoading(true)
    try {
      const [j, a] = await Promise.all([getJobs(), getAudits()])
      setJobs(j)
      setAudits(a)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
  }, [])

  return (
    <section className="space-y-5">
      <PageHeader
        title="任务中心"
        description="操作任务与审计日志。同步任务完成后可在此查看区域错误与结果统计。"
        actions={
          <Button onClick={load} variant="outline" size="sm" disabled={loading}>
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} aria-hidden />
            刷新
          </Button>
        }
      />

      <Card>
        <CardHeader>
          <div>
            <CardTitle>操作任务</CardTitle>
            <CardDescription>create / action / sync 等异步与同步任务记录</CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          {jobs.length === 0 ? (
            <EmptyState title="暂无任务" description="执行创建、同步或实例操作后会出现在这里。" />
          ) : (
            <Table>
              <THead>
                <tr>
                  <Th>ID</Th>
                  <Th>厂商</Th>
                  <Th>动作</Th>
                  <Th>目标</Th>
                  <Th>状态</Th>
                  <Th>错误</Th>
                </tr>
              </THead>
              <TBody>
                {jobs.map((j) => (
                  <Tr key={j.id}>
                    <Td className="font-mono text-xs text-zinc-400">#{j.id}</Td>
                    <Td className="uppercase text-xs text-zinc-300">{j.provider}</Td>
                    <Td>
                      <span className="rounded-md border border-zinc-700 bg-zinc-900 px-1.5 py-0.5 text-[11px]">
                        {j.action}
                      </span>
                    </Td>
                    <Td className="font-mono text-xs text-zinc-400">
                      {j.target_type}:{j.target_id}
                    </Td>
                    <Td>
                      <StatusBadge status={j.status} />
                    </Td>
                    <Td className="max-w-[280px] truncate text-xs text-rose-300" title={j.error_message || ''}>
                      {j.error_message || '-'}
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
            <CardTitle>审计日志</CardTitle>
            <CardDescription>关键操作与同步对账删除等可追溯记录</CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          {audits.length === 0 ? (
            <EmptyState title="暂无审计记录" />
          ) : (
            <Table>
              <THead>
                <tr>
                  <Th>时间</Th>
                  <Th>操作者</Th>
                  <Th>动作</Th>
                  <Th>结果</Th>
                  <Th>详情</Th>
                </tr>
              </THead>
              <TBody>
                {audits.map((a) => (
                  <Tr key={a.id}>
                    <Td className="font-mono text-xs text-zinc-400">
                      {String(a.created_at).replace('T', ' ').slice(0, 19)}
                    </Td>
                    <Td className="text-xs">{a.operator}</Td>
                    <Td className="text-xs">{a.action}</Td>
                    <Td>
                      <StatusBadge status={a.success ? 'success' : 'failed'} />
                    </Td>
                    <Td className="max-w-[360px] truncate text-xs text-zinc-400" title={a.detail || ''}>
                      {a.detail || '-'}
                    </Td>
                  </Tr>
                ))}
              </TBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </section>
  )
}
