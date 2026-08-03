import { useEffect, useState } from 'react'
import { getAudits, getJobs } from '../../api'
import StatusBadge from '../../components/StatusBadge'

export default function JobsPage() {
  const [jobs, setJobs] = useState([])
  const [audits, setAudits] = useState([])

  const load = async () => {
    const [j, a] = await Promise.all([getJobs(), getAudits()])
    setJobs(j)
    setAudits(a)
  }

  useEffect(() => {
    load()
  }, [])

  return (
    <section className="space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold">任务中心</h2>
        <button onClick={load} className="rounded-xl border border-violet-500/40 bg-violet-500/15 px-3 py-1.5 text-xs font-semibold transition-all hover:opacity-80">刷新</button>
      </div>

      <div className="overflow-x-auto rounded-xl border border-zinc-800">
        <table className="min-w-full text-sm">
          <thead className="bg-zinc-900/80 text-zinc-300">
            <tr>
              <th className="px-3 py-2 text-left">ID</th>
              <th className="px-3 py-2 text-left">厂商</th>
              <th className="px-3 py-2 text-left">动作</th>
              <th className="px-3 py-2 text-left">目标</th>
              <th className="px-3 py-2 text-left">状态</th>
              <th className="px-3 py-2 text-left">错误</th>
            </tr>
          </thead>
          <tbody>
            {jobs.map((j) => (
              <tr key={j.id} className="border-t border-zinc-800 hover:bg-zinc-800/40">
                <td className="px-3 py-2">{j.id}</td>
                <td className="px-3 py-2">{j.provider}</td>
                <td className="px-3 py-2">{j.action}</td>
                <td className="px-3 py-2">{j.target_type}:{j.target_id}</td>
                <td className="px-3 py-2"><StatusBadge status={j.status} /></td>
                <td className="px-3 py-2 text-rose-300">{j.error_message || '-'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div>
        <h3 className="mb-2 text-base font-semibold">审计日志</h3>
        <div className="overflow-x-auto rounded-xl border border-zinc-800">
          <table className="min-w-full text-sm">
            <thead className="bg-zinc-900/80 text-zinc-300">
              <tr>
                <th className="px-3 py-2 text-left">时间</th>
                <th className="px-3 py-2 text-left">操作者</th>
                <th className="px-3 py-2 text-left">动作</th>
                <th className="px-3 py-2 text-left">结果</th>
                <th className="px-3 py-2 text-left">详情</th>
              </tr>
            </thead>
            <tbody>
              {audits.map((a) => (
                <tr key={a.id} className="border-t border-zinc-800 hover:bg-zinc-800/40">
                  <td className="px-3 py-2">{String(a.created_at).replace('T', ' ').slice(0, 19)}</td>
                  <td className="px-3 py-2">{a.operator}</td>
                  <td className="px-3 py-2">{a.action}</td>
                  <td className="px-3 py-2">{a.success ? '成功' : '失败'}</td>
                  <td className="px-3 py-2">{a.detail || '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  )
}
