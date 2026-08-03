# SimplePanel

一个可操作的云资源管理面板（AWS + DigitalOcean），包含后端 API、任务系统与前端 UI。

## 项目结构

- `backend/`：FastAPI + SQLModel + Celery + Redis
- `frontend/`：React + Vite + Tailwind（暗色优先管理界面）
- `infra/`：Docker Compose 一键启动
- `cloudpanel-api/`：仅参考代码（不参与当前项目运行）

## 已实现功能

### AWS
- EC2：创建 / 启动 / 停止 / 终止
- Lightsail：创建 / 启动 / 停止 / 终止
- Security Group：入站规则新增 / 删除

### DigitalOcean
- Droplet：创建 / 启动 / 停止 / 终止
- IPv6：实例动作开启 IPv6

### 平台能力
- 统一实例列表 API
- 统一任务中心 API（操作任务状态）
- 审计日志 API
- 前端页面：资源管理 / 创建实例 / 网络安全 / 任务中心

## 环境变量

### 后端 `backend/.env`（可从 `backend/.env.example` 复制）

- `APP_NAME=SimplePanel API`
- `APP_ENV=dev`
- `APP_HOST=0.0.0.0`
- `APP_PORT=8000`
- `SECRET_KEY=change-me`
- `DATABASE_URL=sqlite:///./simplepanel.db`
- `REDIS_URL=redis://redis:6379/0`
- `AWS_DEFAULT_REGION=us-east-1`

### 前端 `frontend/.env`（可从 `frontend/.env.example` 复制）

- `VITE_API_BASE=http://localhost:8000`

## 本地开发启动

> Python 版本要求：建议 `3.11` 或 `3.12`（`sqlmodel` 在 `3.14` 下会出现模型注解异常）

### 1) 后端

```bash
cd backend
# 建议先创建 Python 3.11/3.12 虚拟环境
pip install -r requirements.txt
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

### 2) Celery Worker

```bash
cd backend
celery -A app.tasks.celery_app.celery_app worker -l info
```

### 3) 前端

```bash
cd frontend
npm install
npm run dev
```

访问：
- 前端：`http://localhost:5173`
- 后端健康检查：`http://localhost:8000/healthz`

> 调用 API 时需要请求头：`x-api-key: <SECRET_KEY>`

## Docker 一键启动

```bash
cd infra
docker compose up --build
```

服务端口：
- frontend: `5173`
- backend: `8000`
- redis: `6379`

## 关键接口

- `GET /api/v1/accounts`
- `POST /api/v1/accounts`
- `GET /api/v1/instances`
- `POST /api/v1/instances/create`
- `POST /api/v1/instances/action`
- `POST /api/v1/instances/aws/security-group/rule/add`
- `POST /api/v1/instances/aws/security-group/rule/remove`
- `GET /api/v1/jobs`
- `GET /api/v1/jobs/audits`

## 凭证格式说明

### 创建 AWS 账号
`POST /api/v1/accounts`

```json
{
  "name": "aws-main",
  "provider": "aws",
  "credentials": {
    "access_key_id": "AKIA...",
    "secret_access_key": "..."
  }
}
```

### 创建 DO 账号
`POST /api/v1/accounts`

```json
{
  "name": "do-main",
  "provider": "do",
  "credentials": {
    "token": "dop_v1_..."
  }
}
```

## 注意事项

- 当前后端使用 SQLite 便于快速启动，生产建议切换 PostgreSQL。
- 云厂商 API 调用请确保账号具备最小但足够的权限。
- 终止实例属于高风险操作，建议上线前在前端增加二次确认与 RBAC。
