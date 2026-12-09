<p align="left">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./frontend/public/logo-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="./frontend/public/logo-light.svg" />
    <img alt="SimplePanel" src="./frontend/public/logo-dark.svg" height="56" />
  </picture>
</p>

# SimplePanel

轻量级多云资源编排与运维控制台（**AWS** + **DigitalOcean**），内置 FastAPI 后端、进程内异步同步与对账引擎、审计日志系统以及支持深/浅双主题的现代化前端工作台。

---

## 功能特性

### AWS
- **EC2**：实例创建（支持自定义根卷大小）、启动、停止、终止、单实例实时刷新
- **Lightsail**：轻量实例创建（自动匹配区域可用区与套餐规格）、启动、停止、删除、单实例实时刷新
- **SSH 密钥对**：在线签发区域级 EC2 / Lightsail 密钥对并自动下载 `.pem` 私钥；创建实例时支持上传本地 `.pub` 公钥或未加密 `.pem` 私钥自动提取公钥导入
- **网络安全**：EC2 安全组（Security Group）与 Lightsail 实例防火墙入站规则实时查看、端口预设快捷下发、公网全放通（`0.0.0.0/0` / `::/0`）风险高亮与规则删除

### DigitalOcean
- **Droplet**：实例创建、启动、停止、终止、单实例实时刷新
- **网络增强**：一键为已有 Droplet 开启 IPv6

### 平台与控制台能力
- **读写分离的统一实例库**：列表查询纯读本地数据库秒开，支持按厂商、运行状态与关键字即时过滤，公网 IPv4 / IPv6 与实例 ID 一键复制
- **灵活异步同步与对账清理**：基于进程内后台任务（无需 Redis / Celery），支持**全量同步**、**按资源类型（EC2 / Lightsail）同步**、**指定单/多区域快速同步**，自动清理云端已销毁的本地残留记录
- **任务中心与安全审计**：完整追踪 `create` / `start` / `stop` / `terminate` / `sync` 任务状态、区域级异常诊断以及敏感变更审计轨迹
- **双主题现代 UI**：原生支持深色 / 浅色模式切换，内置全局非阻塞 Toast 通知与高危操作二次确认弹窗

---

## 项目结构

- `Dockerfile`：All-in-One 多阶段生产构建文件（Node 编译前端静态资源 + FastAPI 同源托管）
- `.github/workflows/docker.yml`：GitHub Actions 自动单元测试、前端构建校验与 GHCR 多架构镜像推送流水线
- `backend/`：FastAPI + SQLModel + Boto3 后端服务（SQLite 默认存储 + 进程内后台任务）
- `frontend/`：React 18 + Vite + Tailwind CSS 前端控制台
- `infra/`：Docker Compose 一键编排配置（带 `./data` 持久化数据卷）
- `docs/`：架构与同步机制设计文档
- `cloudpanel-api/`：历史参考代码（不参与当前项目运行）

---

## 快速开始

### 方式一：使用预构建 Docker 单镜像（推荐）

仓库通过 GitHub Actions 自动构建并推送 `linux/amd64` 与 `linux/arm64` 多架构 All-in-One 镜像至 GHCR（前后端合一，单端口同源访问，无需单独配置 `VITE_API_BASE`）：

**使用 Docker Compose 启动：**

```bash
cd infra
SECRET_KEY=replace-with-strong-key docker compose pull
SECRET_KEY=replace-with-strong-key docker compose up -d
```

> 若需基于本地源码现场构建，可执行 `docker compose up -d --build`；若曾部署过旧版多容器（含 `frontend` / `redis` / `worker`），请先执行 `docker compose down --remove-orphans` 清理旧容器。

**或使用单条 `docker run` 启动：**

```bash
docker run -d \
  --name simplepanel \
  --restart unless-stopped \
  -p 8000:8000 \
  -e SECRET_KEY=replace-with-strong-key \
  -v $(pwd)/data:/app/data \
  ghcr.io/notpeppa/simplepanel:latest
```

启动后直接访问（前端界面与后端 API 同源托管于同一端口）：
- 控制台首页：`http://localhost:8000`（远程部署替换为 `http://<服务器IP>:8000`）
- 健康检查：`http://localhost:8000/healthz`
- SQLite 数据持久化目录：`infra/data/simplepanel.db`（或 `-v` 挂载的宿主机 `./data` 目录，更新镜像不丢数据）

---

### 方式二：本地开发启动（不走 Docker）

> **环境要求**：
> - Python **3.11** 或 **3.12**（`sqlmodel` 暂不兼容 Python 3.14）
> - Node.js **18+**（推荐 20 LTS）
> - 同步任务运行在 API 进程内（`BackgroundTasks`），**无需安装 Redis 或 Celery**

#### 1. 启动后端 API

**macOS / Linux：**

```bash
cd backend
python3.12 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp env.example .env

uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

**Windows (PowerShell)：**

```powershell
# 若尚未安装 Python 3.12，可通过 winget 安装：
# winget install -e --id Python.Python.3.12

cd backend
& "$env:LOCALAPPDATA\Programs\Python\Python312\python.exe" -m venv .venv
.\.venv\Scripts\pip.exe install -r requirements.txt
copy env.example .env

.\.venv\Scripts\uvicorn.exe app.main:app --host 0.0.0.0 --port 8000 --reload
```

> 开发模式下 `uvicorn --reload` 在修改代码触发热重启时会中断正在执行的同步任务；服务重启时会自动将遗留任务标记为 `failed`，重新触发同步即可。

#### 2. 启动前端控制台

```bash
cd frontend
cp env.example .env   # Windows PowerShell 可用: copy env.example .env
npm install
npm run dev
```

#### 3. 运行后端单元测试（可选）

```bash
PYTHONPATH=backend python3.12 -m unittest discover -s backend/tests -v
```

---

## 环境变量说明

### 后端 `backend/.env`（可从 `backend/env.example` 复制）

| 变量名 | 默认值 | 说明 |
| --- | --- | --- |
| `APP_NAME` | `SimplePanel API` | 服务名称 |
| `APP_ENV` | `dev` | 运行环境标识 |
| `APP_HOST` | `0.0.0.0` | 监听地址 |
| `APP_PORT` | `8000` | 监听端口 |
| `SECRET_KEY` | `change-me` | 面板访问密钥（对应前端登录输入的 API Key，**上线前请务必修改**） |
| `DATABASE_URL` | `sqlite:///./simplepanel.db` | 数据库连接串（生产环境建议切换为 PostgreSQL） |
| `AWS_DEFAULT_REGION` | `us-east-1` | AWS 全局查询与默认引导区域 |

### 前端 `frontend/.env`（仅本地分离开发使用，可从 `frontend/env.example` 复制）

| 变量名 | 默认值 | 说明 |
| --- | --- | --- |
| `VITE_API_BASE` | 本地开发默认 `http://localhost:8000`；生产构建默认同源相对路径 `""` | 仅在本地前后端分端口开发或前后端跨域分离部署时配置；All-in-One Docker 镜像无需配置 |

> 所有 `/api/v1/*` 接口均校验请求头 `x-api-key: <SECRET_KEY>`。前端登录门户验证通过后会将该密钥保存在浏览器本地 `localStorage` 中。

---

## 云厂商凭证与 AWS IAM 权限配置

### 凭证格式（也可直接在前端「账号管理」页可视化录入）

**新增 AWS 账号（`POST /api/v1/accounts`）：**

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

**新增 DigitalOcean 账号（`POST /api/v1/accounts`）：**

```json
{
  "name": "do-main",
  "provider": "do",
  "credentials": {
    "token": "dop_v1_..."
  }
}
```

---

### AWS IAM 最小权限策略

请将以下 IAM 策略附加到「账号管理」中所填 Access Key 对应的 **IAM 用户**（每个接入面板的 AWS 账号均需配置）。该策略精确覆盖当前面板的 EC2、Lightsail、SSH 密钥对创建/导入、实例同步与入站防火墙规则管理，无需授予 AWS 管理员权限：

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "SimplePanelEC2",
      "Effect": "Allow",
      "Action": [
        "ec2:DescribeRegions",
        "ec2:DescribeImages",
        "ec2:DescribeInstanceTypes",
        "ec2:DescribeKeyPairs",
        "ec2:DescribeInstances",
        "ec2:DescribeSecurityGroups",
        "ec2:CreateKeyPair",
        "ec2:ImportKeyPair",
        "ec2:RunInstances",
        "ec2:StartInstances",
        "ec2:StopInstances",
        "ec2:TerminateInstances",
        "ec2:AuthorizeSecurityGroupIngress",
        "ec2:RevokeSecurityGroupIngress"
      ],
      "Resource": "*"
    },
    {
      "Sid": "TagEC2InstancesOnCreation",
      "Effect": "Allow",
      "Action": "ec2:CreateTags",
      "Resource": "*",
      "Condition": {
        "StringEquals": {
          "ec2:CreateAction": "RunInstances"
        }
      }
    },
    {
      "Sid": "SimplePanelLightsail",
      "Effect": "Allow",
      "Action": [
        "lightsail:GetRegions",
        "lightsail:GetBlueprints",
        "lightsail:GetBundles",
        "lightsail:GetKeyPairs",
        "lightsail:GetInstance",
        "lightsail:GetInstances",
        "lightsail:GetInstancePortStates",
        "lightsail:CreateKeyPair",
        "lightsail:ImportKeyPair",
        "lightsail:CreateInstances",
        "lightsail:StartInstance",
        "lightsail:StopInstance",
        "lightsail:DeleteInstance",
        "lightsail:OpenInstancePublicPorts",
        "lightsail:CloseInstancePublicPorts"
      ],
      "Resource": "*"
    }
  ]
}
```

#### 权限细节与常见问题排查

- **资源范围收敛**：`Resource: "*"` 允许面板跨多个区域纳管该账号下的资源；若仅允许操作特定区域或特定实例，可在写操作上叠加 `aws:RequestedRegion` 等条件键进一步收紧。
- **创建时打标签限制**：EC2 创建实例时会自动写入 `Name` 标签，因此需要 `ec2:CreateTags`；策略中的 `ec2:CreateAction: RunInstances` 条件将其严格限制在新建实例时生效，禁止修改存量资源标签。参见 [AWS 创建时标签权限说明](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/supported-iam-actions-tagging.html)。
- **密钥对上传与导入（`ImportKeyPair`）**：创建实例页支持上传 OpenSSH `.pub` 公钥或未加密 `.pem` 私钥（私钥仅在面板后端内存中临时提取公钥，不写入数据库或日志）。EC2 支持 `RSA` / `ED25519`（`ED25519` 仅适用于 Linux 实例），Lightsail 导入仅支持 `RSA`。若缺少 `ec2:ImportKeyPair` 或 `lightsail:ImportKeyPair`，上传本地密钥创建实例时会返回权限拒绝。
- **默认 VPC 与自定义 KMS 加密**：
  - EC2 创建实例在未显式指定子网时默认投放到目标区域的 **Default VPC**；若某区域的默认 VPC 已被删除，需先在 AWS 控制台恢复默认 VPC。
  - 若目标区域开启了「EBS 默认加密」且使用的是 AWS 托管默认密钥（`aws/ebs`），无需额外配置 KMS 权限；若您将其改为了**客户自主管理密钥（CMK）**，则需额外授予该 IAM 用户对该 KMS Key 的 `kms:CreateGrant`、`kms:Decrypt` 与 `kms:GenerateDataKeyWithoutPlaintext` 权限。
- **组织级 SCP 限制**：IAM 中的 `Allow` 无法覆盖 AWS Organizations 服务控制策略（SCP）中的显式 `Deny`。若错误提示涉及 SCP，请联系组织管理员核查策略（参见 [AWS SCP 说明](https://docs.aws.amazon.com/organizations/latest/userguide/orgs_manage_policies_scps.html)）。
- **Lightsail 区域鉴权诊断**：若 AWS 拒绝 Lightsail 请求，面板会直接透出实际请求区域、AWS 错误码与原始错误消息（请以错误码与具体被拒 Action 为准，不要仅凭报错文案中出现 KMS 字样误判缺少 KMS 权限）。

---

## 核心 API 接口速查

| 分类 | 方法与路径 | 说明 |
| --- | --- | --- |
| **账号管理** | `GET /api/v1/accounts` | 获取已绑定云厂商账号列表 |
| | `POST /api/v1/accounts` | 新增 AWS / DigitalOcean 账号凭证 |
| | `DELETE /api/v1/accounts/{id}` | 解绑本地账号并清理其本地缓存记录（不销毁云端真实资源） |
| **元数据配置** | `GET /api/v1/metadata/instance-options` | 获取区域、可用区、镜像、规格与密钥对（SQLite 持久化缓存，传 `refresh=true` 强制刷新） |
| **实例与同步** | `GET /api/v1/instances` | 查询本地缓存实例列表（支持 `provider`、`account_id` 过滤） |
| | `POST /api/v1/instances/create` | 提交创建 EC2 / Lightsail / Droplet 实例 |
| | `POST /api/v1/instances/action` | 执行实例动作（`start` / `stop` / `terminate` / `enable_ipv6`） |
| | `POST /api/v1/instances/sync` | 异步同步实例并对账（支持 `account_id`、`resource_type: all\|ec2\|lightsail` 及 `region` / `regions` 指定区域快速同步） |
| | `POST /api/v1/instances/{id}/refresh` | 单台实例实时从云端刷新状态与公网 IP（云端已释放则自动清理本地记录） |
| | `DELETE /api/v1/instances/{id}` | 手动移除已终止（`terminated`）的本地 EC2 历史记录 |
| **密钥对** | `POST /api/v1/keypairs/aws` | 在指定区域创建 AWS EC2 / Lightsail 密钥对并返回一次性 `.pem` 私钥 |
| | `POST /api/v1/keypairs/aws/import` | 导入公钥（或上传未加密 `.pem` 私钥由后端临时提取公钥导入） |
| **网络安全** | `GET /api/v1/instances/aws/security-group` | 实时读取指定 EC2 安全组入站规则 |
| | `POST /api/v1/instances/aws/security-group/rule/add` | 新增 EC2 安全组入站规则 |
| | `POST /api/v1/instances/aws/security-group/rule/remove` | 删除 EC2 安全组入站规则 |
| | `GET /api/v1/instances/aws/lightsail/firewall` | 实时读取指定 Lightsail 实例防火墙入站规则 |
| | `POST /api/v1/instances/aws/lightsail/firewall/rule/add` | 新增 Lightsail 实例防火墙规则 |
| | `POST /api/v1/instances/aws/lightsail/firewall/rule/remove` | 删除 Lightsail 实例防火墙规则 |
| **任务与审计** | `GET /api/v1/jobs` | 获取操作与同步任务列表 |
| | `GET /api/v1/jobs/{id}` | 查询单个任务实时状态与统计结果 |
| | `GET /api/v1/jobs/audits` | 获取关键变更与同步对账审计日志 |

---

## 注意事项

- **配置缓存机制**：创建实例页的区域、镜像、规格与密钥对首次拉取后会缓存至本地数据库，再次切换相同账号、资源类型和区域时毫秒级复用。面板内创建或导入密钥对会自动失效对应缓存；若在云厂商控制台自行新增了镜像或密钥对，点击页面右上角「强制刷新配置缓存」即可更新。
- **Lightsail 支持区域范围**：Lightsail 初始区域按 [AWS 官方支持区域列表](https://docs.aws.amazon.com/lightsail/latest/userguide/understanding-regions-and-availability-zones-in-amazon-lightsail.html) 提供；部分支持 EC2 的区域并不提供 Lightsail 服务（如大阪 `ap-northeast-3`）。在指定区域同步且选择「全部资源」时，系统会自动跳过不支持 Lightsail 的区域，仅同步该区域的 EC2。
- **生产部署建议**：
  - 当前默认采用 SQLite 以便开箱即用，多并发生产环境建议将 `DATABASE_URL` 切换为 PostgreSQL。
  - 前端已为终止实例、解绑账号、删除防火墙规则等高危动作内置二次确认弹窗；若将面板暴露在公网，请务必更换高强度 `SECRET_KEY`，并配合反向代理（HTTPS + 访问白名单 / SSO / RBAC）部署。
