# 简页

前后端分离的中文简历编辑器。前端独立构建，后端是一个 Spring Boot 应用，简历和回收站共用一个版本管理流程。

| 路径 | 技术 | 职责 |
| --- | --- | --- |
| `frontend/` | React 19、Vite 7 | 简历管理、内容编辑、导入导出、A4 排版、离线重试 |
| `backend/` | Java 21、Spring Boot 4.1.4、Spring JDBC、Flyway | REST API、输入校验、工作区隔离、并发写入控制 |
| `compose.yaml` | MySQL 8.4、Redis 7.4 | 可选的本地开发依赖，端口只绑定回环地址 |

目前没有跨服务调用、服务发现或集中配置需求。先维护一个可独立部署的后端。等有多个独立服务和明确的治理需求后，再按需选用 [Spring Cloud](https://spring.io/projects/spring-cloud/) 的组件。

## 本地运行

准备 JDK 21、Maven 3.9+、Node.js 22.12+ 或 24。以下命令从仓库根目录执行，示例使用 PowerShell 7。

### 1. 准备数据库和缓存

已有 MySQL 8 和 Redis 时，准备一个空的 `utf8mb4` 数据库和可在其中建表、读写的应用用户。将下列参数设为当前终端的环境变量。不要把密码写进仓库。

| 变量 | 默认值 |
| --- | --- |
| `DB_URL` | `jdbc:mysql://127.0.0.1:3306/jianye?connectionTimeZone=UTC&characterEncoding=UTF-8` |
| `DB_USER`、`DB_PASSWORD` | `jianye`、空 |
| `REDIS_HOST`、`REDIS_PORT`、`REDIS_PASSWORD` | `127.0.0.1`、`6379`、空 |
| `SERVER_ADDRESS`、`SERVER_PORT` | `127.0.0.1`、`8080` |
| `JIANYE_CACHE_TTL` | `10m`，设置为 `0s` 可停用缓存 |

也可使用 Docker Compose 启动独立实例，避开已安装服务的默认端口。需先运行 Docker Desktop。首次启动时自行指定开发库密码。数据卷再次使用时应输入相同密码。

```powershell
$env:DB_PASSWORD = Read-Host 'MySQL application password' -MaskInput
$env:DB_USER = 'jianye'
$env:DB_URL = 'jdbc:mysql://127.0.0.1:13306/jianye?connectionTimeZone=UTC&characterEncoding=UTF-8'
$env:REDIS_PORT = '16379'
docker compose up -d --wait
```

### 2. 启动后端

在设置变量的同一终端运行。Flyway 会自动执行 `backend/src/main/resources/db/migration/` 中的脚本，MySQL 需要先可用。

```powershell
mvn -f backend/pom.xml spring-boot:run
```

### 3. 启动前端

另开终端运行。开发服务器将 `/api` 代理到 `http://127.0.0.1:8080`。可通过 `API_TARGET` 修改目标地址。

```powershell
npm --prefix frontend ci
npm --prefix frontend run dev
```

打开 [简页](http://127.0.0.1:5173/)。空工作区首次进入会显示虚构示例，证件照由 AI 生成。可从「我的简历」新建、搜索、复制、备注和恢复简历。使用 Compose 时，开发结束可用 `docker compose stop` 停止依赖。

## 数据与接口

目前用 HttpOnly、SameSite=Strict 的 Cookie 标识浏览器工作区，有效期一年。首次请求列表时分配，详情与保存请求需携带同一 Cookie。不同浏览器没有账号互通能力。此版本用于本机开发，开放公网前需补充正式身份认证、权限管理、请求大小限制和 HTTPS。独立部署前端时将同源 `/api` 反向代理到后端。

| 方法 | 路径 | 行为 |
| --- | --- | --- |
| GET | `/api/resumes` | 返回当前工作区的 `[{id, revision}]`，含回收站 |
| GET | `/api/resumes/{id}` | 返回 `{revision, document}`，不存在或不属于当前工作区返回 404 |
| PUT | `/api/resumes/{id}` | 请求体为 `{baseRevision, document}`。新建传 0，更新传上次版本，成功返回 `{revision}` |

- 简历 ID 使用 UUID。文档含 `id`、`title`、`note`、`basic`、`sections`、`style`、`updated` 和 `trash`。示例见 [数据模型](frontend/src/data.js)。回收站切换 `trash`，不物理删除。服务端序列化后的单份文档上限为 2,000,000 字节。
- MySQL 保存完整 JSON，按工作区、简历 ID 和版本条件更新。重复发送相同内容可安全重试。不同内容版本冲突返回 409，前端另存冲突副本。Redis 缓存详情，按工作区、简历 ID 和版本区分。新版本不再读取旧缓存，旧键到期失效。Redis 失败时回源 MySQL。
- 浏览器保存离线副本，编辑停顿 550 毫秒后自动保存。网络错误会定时重试，也可以点击页面提示立即重试。浏览器存储有容量限制，建议定期导出备份。
- 旧版数据保留在 `jianye.library.v1`。用原来的浏览器和地址打开，确认后端地址可信后，点击「同步到后端」迁移当前简历库（含回收站）。新版本使用 `jianye.library.v2`。换域名或端口后看不到旧数据时，可在原地址导出 JSON 再导入。

## 编辑与导出

- 点击预览里的段落定位编辑表单，拖动模块手柄排序。切换模板保留内容。
- 支持从 DOCX、文字版 PDF 和 UTF-8 TXT 提取文字。导入后请核对分段与联系方式，暂不支持扫描件 OCR 或还原原始版式。
- 点击「导出 PDF」后在浏览器打印窗口选择「另存为 PDF」，使用 A4 纸张、100% 缩放，关闭页眉和页脚。如缺少颜色，请开启背景图形。
- 清理浏览器数据前请逐份下载 JSON 备份。清除 Cookie 和本地存储后将无法访问原工作区。备份含完整个人信息，请妥善保管。

## 测试与打包

```powershell
npm --prefix frontend test
npm --prefix frontend run build
mvn -f backend/pom.xml package
```

前端产物在 `frontend/dist/`，后端可执行 JAR 在 `backend/target/`。后端测试默认使用 H2 的 MySQL 兼容模式和随机 HTTP 端口，无需外部数据库。

真实联调时请先将后端连接到独立测试库并启动两端，再运行 `node frontend/scripts/smoke.mjs http://127.0.0.1:5173`。脚本会创建两个临时工作区和示例数据，验证新建、保存、回收站、恢复、读回和工作区隔离，不使用浏览器已有的 Cookie。
