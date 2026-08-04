# 实例同步方案重构设计

> 状态：待评审
> 日期：2026-08-03
> 范围：`backend/app/services/instances.py`、`backend/app/api/instances.py`、`backend/app/tasks/`、`infra/`、`frontend/src/pages/instances/`

## 1. 背景与现状问题

当前同步方案由两部分组成：

- `POST /api/v1/instances/sync`：在 HTTP 请求线程内同步执行 `sync_account_instances` / `sync_all_instances`，对 AWS 账号枚举全部区域后逐区域串行拉取 EC2 + Lightsail 列表。
- `GET /api/v1/instances`：`list_instances` 在每次列表查询时对所有 AWS EC2 实例发起实时 describe 调用并写库（隐式刷新）。

存在的问题：

| # | 问题 | 位置 | 影响 |
|---|------|------|------|
| P1 | 同步在请求线程内串行跑全区域扫描（17+ 区域 × 2 类资源），耗时 30s+ | `services/instances.py:201-259` | 前端长时间阻塞、易超时 |
| P2 | 同步不创建 Job 记录，而 create/action 都有 | `api/instances.py:184-197` | 任务中心语义不一致，同步无进度、无历史 |
| P3 | GET 列表接口有副作用：实时调 AWS 并写库，且只刷新 EC2 | `services/instances.py:24-68` | 列表页越来越慢；Lightsail/DO 状态永远滞后；GET 不幂等 |
| P4 | 只有 upsert，没有对账：云端已删除的实例永远留在本地库 | `services/instances.py:158-198` | 需要手动"移除已终止 EC2 记录"接口擦屁股，且只覆盖 EC2 |
| P5 | 单区域报错直接中断整个同步，已同步结果之后的区域全部丢失 | `sync_account_instances` 无异常隔离 | 一个区域权限/网络问题拖垮整次同步 |
| P6 | `_upsert_instance` 只按 `(provider, external_id)` 匹配，缺 `account_id`、`resource_type` | `services/instances.py:160-162` | 多账号下记录可能被错误归属；`create_instances` 插入的空 `external_id` 记录可能被误匹配覆盖 |
| P7 | 每条记录单独 commit | `_upsert_instance` | 几十个实例 = 几十次事务，慢且无原子性 |
| P8 | 操作后状态（pending/stopping 等）是本地猜测值，无后续确认 | `apply_action` | 完全依赖 P3 的隐式刷新兜底 |
| P9 | Celery + Redis 在技术栈中但完全未使用（`tasks/workers.py` 只有 ping 任务），却是部署必装依赖 | `tasks/`、`infra/docker-compose.yml` | 白白增加运维负担；Windows 本地开发还需特殊处理 |

## 2. 目标

1. 同步异步化：走进程内后台任务（FastAPI `BackgroundTasks`），接入现有任务中心（OperationJob），前端轮询进度。
2. 读写分离：`GET /instances` 变成纯读库，无外部 API 调用、无写库副作用。
3. 完整对账：同步范围内"本地有、云端无"的记录自动清理，覆盖 EC2 / Lightsail / Droplet。
4. 失败隔离：单区域失败不中断整体，错误汇总进 Job 结果。
5. 修正 upsert 匹配键与提交粒度。
6. **移除 Celery + Redis 依赖**：后端收敛为 uvicorn 单进程部署。

选型说明：本项目是单实例部署、SQLite 存储的自托管面板，同步任务幂等（进程重启丢了重跑即可），Celery 独立 worker 提供的跨进程可靠性在此场景收益为零，而 Redis 服务 + worker 进程的运维成本是实打实的。故采用进程内方案；若将来出现多 worker / 任务隔离需求，再引入队列（§7）。

非目标（本次不做）：

- WebSocket / SSE 实时推送（继续用轮询）。
- 数据库迁移到 PostgreSQL。
- 操作后状态轮询确认（P8 列为后续可选项，见 §7）。

## 3. 总体设计

```
前端「同步」按钮
    │ POST /api/v1/instances/sync {account_id?}
    ▼
API：为每个目标账号 create_job(action="sync")
    │ background_tasks.add_task(run_sync_job, account_id, job_id)
    │ 立即返回 [{account_id, job_id}]
    ▼
线程池后台任务 run_sync_job（Starlette 对同步函数自动走线程池）
    ├─ update_job(running)
    ├─ 枚举区域（AWS）/ 直接列表（DO）
    ├─ 逐区域拉取，单区域 try/except 隔离，错误记入 errors[]
    ├─ 对账：成功列出的范围内，本地多余记录删除
    ├─ 每区域批量 commit
    └─ update_job(success / failed, result_payload=统计)
    ▲
前端轮询 GET /api/v1/jobs/{job_id} 直到终态，然后刷新列表

应用启动时（lifespan）：把遗留 status in (pending, running) 且 action="sync"
的 Job 标记为 failed（error_message="interrupted by restart"），防止僵尸任务。
```

## 4. 后端改动明细

### 4.1 后台任务执行器（`tasks/` 重构）

删除 `tasks/celery_app.py`、`tasks/workers.py`，新增 `tasks/sync_runner.py`：

```python
def run_sync_job(account_id: int, job_id: int) -> None:
    with Session(engine) as session:   # 自建 session，不用 FastAPI 依赖注入
        update_job(session, job_id, "running")
        try:
            stats = sync_account(session, account_id)   # services/sync.py
            status = "failed" if stats.all_failed else "success"
            update_job(session, job_id, status, stats.as_dict())
        except Exception as exc:
            update_job(session, job_id, "failed", {}, format_exception(exc))
```

- API 端点通过 `background_tasks.add_task(run_sync_job, ...)` 投递；`run_sync_job` 是同步函数，Starlette 会放进线程池执行，不阻塞事件循环。
- **并发控制**：模块级 `threading.Lock` + 运行中账号集合，同一账号同时只跑一个同步（配合 4.3 的投递前幂等检查，双保险）。SQLite 写并发有限，多账号同时同步时各任务写库天然被 SQLModel/SQLite 串行化，数据量小、无压力。
- **僵尸 Job 清理**：`main.py` 的 lifespan 启动钩子里，把所有 `action="sync"` 且 `status in ("pending", "running")` 的 Job 置为 `failed`（`error_message="interrupted by restart"`）。

`result_payload` 结构：

```json
{
  "account_id": 3,
  "synced": 12,
  "created": 2,
  "updated": 9,
  "removed": 1,
  "regions_ok": ["us-east-1", "ap-northeast-1"],
  "errors": [{"region": "eu-west-1", "error": "AuthFailure: ..."}]
}
```

判定规则：全部区域成功 → `success`；部分区域失败 → `success`（`errors` 非空，前端提示"部分区域失败"）；区域枚举本身失败或全部区域失败 → `failed`。

### 4.2 同步服务重构（新文件 `services/sync.py`，从 `services/instances.py` 拆出）

`sync_account_instances` 重写为 `sync_account`，要点：

1. **区域级异常隔离**：每个区域的拉取包在 `try/except (ClientError, SSLError, Exception)` 中，失败记入 `errors`，继续下一区域。
2. **批量提交**：一个区域的所有 upsert 累积后单次 `session.commit()`，不在 `_upsert_instance` 内 commit。
3. **对账逻辑**（关键新增）：
   - 对账范围 = `(provider, account_id, resource_type, region)` 且该区域**本次成功列出**。失败的区域不参与对账，防止把 API 瞬时故障当成"云端已删除"而误删本地记录。
   - 云端返回的 `external_id` 集合与本地记录比对，本地多余的记录直接 `session.delete()`，并写一条 AuditLog（`action="sync_remove"`，detail 记录 external_id 与原状态）。
   - `external_id` 为空的本地记录（创建时序问题产生的脏数据）不参与对账、不删除，仅在日志中警告。
   - DO 无区域概念差异：对账范围为 `(do, account_id, droplet)` 全量。
4. **upsert 匹配键修正**：`(provider, account_id, resource_type, external_id)` 四元组，并跳过 `external_id` 为空的匹配。
5. **Lightsail 区域 fallback 简化**：`list_lightsail_regions()` 为空时直接用 EC2 `opt-in-not-required` 区域列表，去掉现在两段重复的循环（合并为一次区域集合计算）。
6. 日志级别修正：常规流程日志从 `logging.warning` 降为 `logging.info`。

对应地，`remove_terminated_ec2_record` 及 `DELETE /instances/{id}` 接口**保留但降级为兜底**（对账已能自动清理，前端入口可后续移除）。

### 4.3 API 变更（`api/instances.py`）

**`POST /sync`** — 请求体不变（`{account_id?}`），行为改为：

```json
// 响应
{"code": 20000, "message": "accepted", "data": {"jobs": [{"account_id": 3, "job_id": 17}]}}
```

- 指定 `account_id`：创建 1 个 Job + 投递 1 个后台任务。
- 未指定：遍历所有账号，每账号一个 Job + 一个后台任务（线程池天然并行，替代现在的串行 `sync_all_instances`）。
- **幂等检查**：投递前查该账号是否已有 `action="sync"` 且 `status in (pending, running)` 的 Job，有则直接返回该 job_id，不重复投递。
- Job 字段：`provider=账号provider`、`action="sync"`、`target_type="account"`、`target_id=str(account_id)`。

**`GET /instances`** — 删除 `list_instances` 中第 24–68 行的实时刷新块，变成纯 DB 查询；响应每条记录增加 `updated_at` 字段（数据新鲜度由前端展示，模型已有该列，无需迁移）。

**`GET /jobs/{job_id}`** — 新增单个 Job 查询端点（现在只有列表），供前端轮询：

```json
{"code": 20000, "message": "ok", "data": {"id": 17, "status": "running", "result": {...}, "error_message": ""}}
```

### 4.4 数据模型

**无需 schema 迁移。** `Instance.updated_at` 已存在，直接复用作为"最后同步时间"。可选加固：为 `(provider, account_id, resource_type, external_id)` 建唯一索引防并发重复插入——SQLite 下需重建表，本期跳过，靠 4.1 的运行中账号集合 + 4.3 的投递前幂等检查规避。

### 4.5 依赖与部署清理

- `requirements.txt`：移除 `celery`、`redis`。
- `core/config.py`：移除 `redis_url` 配置项；`env.example`、README 同步更新。
- `infra/docker-compose.yml`：删除 redis 服务及 `REDIS_URL` 环境变量、`depends_on: redis`；删除 celery worker 服务（如有定义）。
- `scripts/dev-backend.ps1`：删除 REDIS_URL 替换逻辑。
- README：删除 Redis 安装/启动章节和 Celery `-P solo` 说明，启动流程简化为"后端 uvicorn + 前端 vite"。

## 5. 前端改动明细（`InstancesPage.jsx`、`api.js`）

1. `syncInstances()` 返回 `jobs` 列表后，进入轮询：每 2s 调 `getJob(jobId)`（新增 API 封装），全部终态后刷新已展开账号的列表。
2. 同步按钮状态细化：`同步中... (2/3 账号完成)`；有 `errors` 的 Job 用 toast/alert 提示"账号 X 部分区域同步失败"，点开可见区域与错误信息（复用任务中心详情即可，本页只做简单提示）。
3. 列表行显示 `updated_at`（相对时间，如"3 分钟前"），替代原来"打开列表即最新"的隐式假设。
4. 设置轮询上限（如 5 分钟）防止后端重启导致 Job 卡死时无限轮询，超时提示"请到任务中心查看"（配合 4.1 的僵尸清理，重启后 Job 会变 failed，轮询自然终止）。

## 6. 实施步骤

| 步骤 | 内容 | 交付物 |
|------|------|--------|
| 1 | 拆出 `services/sync.py`：重写 upsert（修匹配键、去内部 commit）、区域隔离、对账 | 后端可单测的纯同步逻辑 |
| 2 | `tasks/sync_runner.py`：后台任务函数、并发锁、lifespan 僵尸 Job 清理；删除 celery 相关文件 | 任务执行器 |
| 3 | 改 `POST /sync`（投递+幂等检查）、新增 `GET /jobs/{id}`、`GET /instances` 去副作用+加 `updated_at` | API 层 |
| 4 | 前端：轮询流程、按钮状态、`updated_at` 展示 | UI |
| 5 | 清理：`sync_all_instances` 删除、`list_instances` 刷新块删除、日志级别修正、依赖/compose/README 清理（§4.5） | 代码与部署清理 |
| 6 | 验证：单进程起后端，双账号（AWS + DO）实测同步、对账删除、单区域失败、同步中重启后端四个场景 | 验收 |

步骤 1–2 与 3–4 可并行；步骤 5 依赖 3。

## 7. 后续可选项（本期不做）

- **定时同步**：引入 APScheduler（进程内，`BackgroundScheduler`），每 N 分钟自动跑 `run_sync_job`（配置项 `SYNC_INTERVAL_MINUTES`，默认关闭）。做了这个之后手动同步按钮变成"立即刷新"的补充手段。
- **操作后状态确认（P8）**：`apply_action` 成功后投递一次延迟的单实例 describe 后台任务（如 15s 后），替代本地猜测状态。
- **活跃区域缓存**：把上次发现有资源的区域存入账号 metadata，同步时优先扫描活跃区域、低频全量扫描，减少空区域 API 调用。
- **区域内并行**：同步任务内用线程池并行拉多个区域（boto3 按 client 隔离线程安全），进一步压缩单账号同步时长。
- **重新引入任务队列**：仅当出现多实例部署或任务需要独立进程隔离时再考虑（届时优先评估轻量方案如 Huey + SQLite，而非直接上 Celery + Redis）。

## 8. 风险与兼容性

| 风险 | 说明 | 对策 |
|------|------|------|
| 对账误删 | API 瞬时故障导致云端列表不全 → 误删本地记录 | 只对"本次成功列出"的区域对账（§4.2.3）；删除写 AuditLog 可追溯 |
| 进程重启丢任务 | uvicorn 重启时进行中的同步中断，Job 卡在 running | lifespan 启动时统一置 failed（§4.1）；同步幂等，重新点一次即可 |
| 热重载干扰（开发环境） | `uvicorn --reload` 改代码触发重启会打断后台同步 | 开发环境已知行为，重跑即可；文档注明 |
| 行为变化 | `GET /instances` 不再实时刷新，用户可能觉得"数据旧了" | 展示 `updated_at` + 同步按钮引导；后续用定时同步彻底解决 |
| 同步接口响应结构变化 | `data` 从 `{count}` 变为 `{jobs}` | 前端同 PR 内同步修改，无第三方调用方 |
| 移除 Redis 后的部署变化 | 已有 compose 部署需要 `docker compose up` 时清掉旧 redis 容器 | README 增加一行升级说明 |
