# 简页

前后端分离的中文简历编辑器。前端独立构建，后端是一个 Spring Boot 应用，简历和回收站共用一个版本管理流程。

| 路径 | 技术 | 职责 |
| --- | --- | --- |
| `frontend/` | React 19、Vite 7 | 简历管理、内容编辑、导入导出、A4 排版、离线重试 |
| `backend/` | Java 21、Spring Boot 4.1.4、Spring Security、MyBatis、MyBatis-Plus、Flyway | 注册登录、简历归属校验、并发写入控制 |
| `compose.yaml` | MySQL 8.4、Redis 7.4 | 可选的本地开发依赖，端口只绑定回环地址 |

目前没有跨服务调用、服务发现或集中配置需求。先维护一个可独立部署的后端。等有多个独立服务和明确的治理需求后，再按需选用 [Spring Cloud](https://spring.io/projects/spring-cloud/) 的组件。

## 后端代码导航

Java 根包为 [com.jianye.resume](backend/src/main/java/com/jianye/resume)，启动类保留在根包。以保存简历为例，从上到下可以按以下顺序阅读。

| 位置 | 职责 |
| --- | --- |
| [controller/ResumeController](backend/src/main/java/com/jianye/resume/controller/ResumeController.java) | 接收请求，校验路径和正文中的简历标识，从登录会话获取账号 |
| [service/ResumeService](backend/src/main/java/com/jianye/resume/service/ResumeService.java) | 定义业务接口，说明参数、返回值、失败条件 |
| [service/impl/ResumeServiceImpl](backend/src/main/java/com/jianye/resume/service/impl/ResumeServiceImpl.java) | 检查正文大小，处理保存重试、版本冲突和缓存读取 |
| [mapper/ResumeMapper](backend/src/main/java/com/jianye/resume/mapper/ResumeMapper.java) | 声明带账号条件的数据库操作 |
| [resources/mapper/ResumeMapper.xml](backend/src/main/resources/mapper/ResumeMapper.xml) | 用账号、简历标识和原版本号限定更新范围 |

账号注册和登录查询使用 [AccountMapper](backend/src/main/java/com/jianye/resume/mapper/AccountMapper.java) 的 MyBatis-Plus 通用方法。简历和旧版工作区使用 [MyBatis XML](backend/src/main/resources/mapper)，让归属条件、版本校验和批量迁移 SQL 集中可查。旧版领取和复制由 `LegacyImportServiceImpl` 在同一事务中完成。

请求和跨层传输对象放在 `dto`，接口展示对象放在 `vo`，数据库实体放在 `entity`。登录主体、访问策略、缓存和业务异常分别放在 `security`、`config`、`cache`、`exception`。新增接口使用中文 Javadoc，说明业务含义、参数、返回值和异常条件。

## 本地运行

准备 JDK 21、Maven 3.9+、Node.js 22.12+ 或 24。以下命令从仓库根目录执行，示例使用 PowerShell 7。

### 1. 准备数据库和缓存

已有 MySQL 8 和 Redis 时，准备一个 `utf8mb4` 数据库和可在其中建表、读写的应用用户。`mvn spring-boot:run` 默认使用 `local` 开发配置。下表列出本机开发默认值，可用当前终端的环境变量覆盖。仅在隔离的本地开发和测试环境使用 `123456`，不要把实际部署密码写进仓库。

| 变量 | 默认值 |
| --- | --- |
| `DB_URL` | `jdbc:mysql://127.0.0.1:3306/jianye?connectionTimeZone=UTC&characterEncoding=UTF-8` |
| `DB_USER`、`DB_PASSWORD` | `jianye`、`123456` |
| `REDIS_HOST`、`REDIS_PORT`、`REDIS_PASSWORD` | `127.0.0.1`、`6379`、空 |
| `SERVER_ADDRESS`、`SERVER_PORT` | `127.0.0.1`、`8080` |
| `JIANYE_CACHE_TTL` | `10m`，设置为 `0s` 可停用缓存 |

使用 Docker Desktop 时，也可在同一终端选择 `compose` 配置，连接独立的 MySQL（13306）和 Redis（16379）。Compose 新建的 MySQL 应用用户、MySQL root 和 Redis 默认密码均为 `123456`，分别通过 `DB_PASSWORD`、`MYSQL_ROOT_PASSWORD`、`REDIS_PASSWORD` 覆盖。修改默认值不会重置已有 MySQL 数据卷或本机服务的密码，复用数据卷时请设置原密码。

```powershell
$env:SPRING_PROFILES_ACTIVE = 'compose'
docker compose up -d --wait
```

### 2. 启动后端

在设置变量的同一终端运行。启动时 Flyway 自动执行 SQL 脚本和 Java 迁移，MySQL 需要先可用。

```powershell
mvn -f backend/pom.xml spring-boot:run
```

通过 IDE 或 `java -jar` 启动时，本机开发请显式设置 `SPRING_PROFILES_ACTIVE=local`。不启用 `local` 或 `compose` 时，后端不提供开发密码，关闭本地模拟短信，已有账号仍可使用密码登录，修改密码时新密码需为 10 至 128 位。

### 3. 启动前端

另开终端运行。开发服务器将 `/api` 代理到 `http://127.0.0.1:8080`。可通过 `API_TARGET` 修改目标地址。

```powershell
npm --prefix frontend ci
npm --prefix frontend run dev
```

打开 [简页](http://127.0.0.1:5173/)。已有账号默认使用「密码登录」，也可以切换到「验证码登录」。新用户点击「注册账号」，输入尚未注册的 11 位中国大陆手机号，点击「获取验证码」。注册、验证码登录、换号、找回密码和注销账号均使用本地模拟短信，不会向手机发送真实短信。使用 `local` 或 `compose` 配置，并保持后端和 Redis 监听在本机回环地址。

在终端运行对应命令，将示例手机号换成刚才填写的号码。仅未注册的号码会收到注册验证码。

```powershell
# 本机 Redis
redis-cli HGET jianye:local:register:13800000000 code

# Docker Compose 启动的 Redis
docker compose exec redis redis-cli HGET jianye:local:register:13800000000 code
```

填写 6 位注册验证码，设置并确认密码，点击「注册并登录」。本地开发允许 6 至 128 位密码，可用 `123456` 测试。验证码按字符串输入，保留开头的零。

注册成功后自动登录。新账号的简历库为空。可以新建空白简历、导入文件或选择虚构示例，示例证件照由 AI 生成。使用 Compose 时，开发结束可用 `docker compose stop` 停止依赖。

#### 编辑头像、昵称和联系邮箱

打开右上角账号菜单，选择「个人信息 → 基本资料」。修改后点击「保存」，账号菜单会显示新头像、昵称和脱敏手机号。「取消」会放弃本次修改。

- 头像支持 5 MB 以内的 JPG、PNG 或 WebP 图片。浏览器居中裁剪并预览，保存时只上传 256 × 256 的 JPEG 缩略图。点击「移除头像」并保存即可清除。
- 昵称选填，最多 24 个字符，允许重名。没有头像时显示昵称首字，昵称也为空时显示默认图标。
- 联系邮箱只用于联系。账号头像和昵称不会替换简历中的证件照和姓名，修改资料也不会改变登录凭据。

[Flyway V4](backend/src/main/resources/db/migration/V4__account_profile.sql) 为 `accounts` 表增加可空的 `nickname` 和 `avatar` 字段。头像由后端校验尺寸并重新编码，随账号存储，注销时一起删除。

#### 异地登录提醒

密码登录或验证码登录成功后，如果本次和上一次成功登录都能定位到城市，且两个城市不同，当前登录页会弹出「异地登录提醒」。弹窗按浏览器本地时间显示两次登录的时间和归属地。点击「查看登录记录」可核对设备和 IP，点击「我知道了」或按 Esc 关闭。提醒不会阻止登录，也不会发送短信。

- 只比较同一账号相邻的两次成功登录。首次登录、同城更换网络、任一次仅能定位到省份或无法定位时不提醒。若上次登录来自内网，也不会跳过它去比较更早的记录。
- 仅发起本次登录的页面接收提醒。刷新页面、切回标签页、打开登录记录均不重复弹窗。前端不把提醒写入本地存储。
- 本机开发环境通常只记录回环地址，正常登录不会触发异地提醒。可运行后端测试 `ResumeApiTest` 验证异地、同城和未知地址等场景，无需修改代理配置或历史数据。

#### 查看登录记录

打开右上角账号菜单，选择「个人信息 → 登录记录」。页面按登录顺序从新到旧展示，时间使用当前浏览器的本地时区。每页 4 条，点击「刷新」可重新获取最新记录。

- 密码登录和验证码登录成功后各记录一次。注册后自动登录也计入，登录失败、页面刷新和查询记录不计入。
- 登录 IP 取自服务端接收请求的连接地址。服务端不直接读取客户端提供的 `X-Forwarded-For`。若有反向代理且未配置可信的来源地址转发，记录的是代理地址。
- 「IP 归属地」根据登录时的网络出口估算。公网地址尽量显示省、市，例如「广东省 · 深圳市」。直辖市只显示一次，缺少城市时仅显示能确认的地区。本机通过 Vite 访问通常显示 `127.0.0.1` 和「本机」，私有地址显示「内网」，保留地址或查询失败显示「未知」。移动网络、代理和 VPN 可能使结果与实际位置不同。
- 两个列表查询时都使用同一份离线库。旧记录无需迁移，更新地址库后结果可能变化。服务端不向第三方发送登录 IP，不保存额外的定位数据。
- 登录设备根据浏览器的 User-Agent 判断系统与浏览器，无法识别时显示「未知设备」。设备名称仅供参考，不保存原始请求头、会话标识或验证码。
- [Flyway V5](backend/src/main/resources/db/migration/V5__login_records.sql) 新建 `login_records` 表。从升级后的首次登录开始，每个账号仅保留最近 50 条成功记录。换绑手机号后保留原账号记录，注销账号时一并删除。

#### 管理登录设备

打开右上角账号菜单，选择「个人信息 → 登录设备」。当前设备显示在首位，其余设备按最近活动时间倒序排列。可查看系统和浏览器、登录 IP、IP 归属地、登录时间与最近活动时间。点击「刷新」可重新查询。单台设备的退出确认框也会显示登录时的 IP 和归属地。

- 在线设备按仍有效的登录会话统计。同一浏览器共享登录状态的多个标签页只显示一次。不同浏览器或无痕窗口即使名称和 IP 相同，也能分别管理。最近活动时间取自服务端收到的请求。
- 点击某台设备旁的「退出登录」，核对设备和登录时间后点击「确认退出」。也可以选择「退出所有其他设备」并确认。这两种操作均保留当前会话。如需退出当前设备，请使用右上角账号菜单。
- 确认后服务端将目标会话标记为失效。对方下次访问接口、切回页面或刷新时需要重新登录。离线页面无法收到即时通知。已保存的简历和历史登录记录不受影响。
- 密码登录和验证码登录共用单实例 Spring Security 会话注册表。每次登录生成独立的随机设备标识，不向浏览器返回其他设备的会话 ID。设备列表随登录、退出和会话超时变化，后端重启后需要重新登录，无需新增数据库表。

#### 更新离线 IP 库

后端使用 [ip2region Java 客户端](https://github.com/lionsoul2014/ip2region/tree/e31db9f94e883f7c3e6bfa1da5215a7e002d0704/binding/java) 和[同一项目的 IPv4、IPv6 数据](https://github.com/lionsoul2014/ip2region/tree/e31db9f94e883f7c3e6bfa1da5215a7e002d0704/data)。[资源目录](backend/src/main/resources/ip2region) 包含原始 XDB 文件的 gzip 压缩包和[上游许可](backend/src/main/resources/ip2region/LICENSE.md)。两份数据共约 11.2 MiB，启动时解压到共享内存中，运行时无需网络或额外服务。

更新时选择上游固定版本，核对字段顺序为国家、省、市、运营商、国家代码。将 `ip2region_v4.xdb` 和 `ip2region_v6.xdb` 各自用 `gzip -n -6` 压缩，替换资源目录中的同名 `.gz` 文件，同步更新来源链接及许可，运行后端测试并重新打包。若样例 IP 的归属地发生变化，需按新数据核实测试预期。

### 4. 验证码登录（本地模拟短信）

在登录页点击「验证码登录」，填写已注册的手机号并点击「获取验证码」。选择与当前环境对应的命令，将示例号码换成登录手机号。

```powershell
# 本机 Redis
redis-cli HGET jianye:local:login:13800000000 code

# Docker Compose 启动的 Redis
docker compose exec redis redis-cli HGET jianye:local:login:13800000000 code
```

输入 6 位登录验证码，点击「登录」。未注册的手机号不会收到登录验证码，也不会创建账号。切换登录方式时保留手机号，清空已输入的密码或验证码。两种方式登录后都进入同一账号的简历库，修改密码时仍需提供原密码。

### 5. 修改登录密码

打开右上角头像菜单，选择「个人信息」→「修改密码」。输入原密码、新密码和确认新密码，点击「确认修改」。新密码须与原密码不同，长度要求与当前环境的注册规则一致。密码和联系邮箱分开保存。

修改成功后当前会话保持登录，其他登录会话在下次请求时失效。现有简历、邮箱和账号归属不变。

### 6. 更换登录手机号（本地模拟短信）

1. 登录后打开右上角头像菜单，进入「个人信息」→「更换手机号」。原手机号由服务端读取，只能更换为尚未注册的其他手机号。
2. 填写新手机号后，分别点击「原手机号验证码」和「新手机号验证码」旁的「获取验证码」。在同一登录会话中完成操作。更改目标号码或重新登录后，需要为本次换号重新取码。
3. 在终端执行对应环境下的两条命令。将 `13800000000` 换成原手机号，将 `13900000000` 换成新手机号。

```powershell
# 本机 Redis
redis-cli HGET jianye:local:change:old:13800000000 code
redis-cli HGET jianye:local:change:new:13900000000 code

# Docker Compose 启动的 Redis
docker compose exec redis redis-cli HGET jianye:local:change:old:13800000000 code
docker compose exec redis redis-cli HGET jianye:local:change:new:13900000000 code
```

按对应顺序填入两条 6 位验证码并点击「确认更换」。只有两条验证码同时正确才能换号，输错一条不会消耗另一条正确的验证码。提交前页面会同步当前简历草稿。

换号成功后，当前设备会返回登录页并预填新手机号，其他设备的旧会话也会失效。使用新手机号与原密码或新手机号的登录验证码重新登录。账号标识、密码、头像、昵称、联系邮箱和全部简历保持不变，简历内的联系方式不会自动改写。

### 7. 忘记密码（本地模拟短信）

使用 `local` 或 `compose` 配置，保持后端和 Redis 监听在本机回环地址。登录页点击「忘记密码？」，填写注册手机号并点击「获取验证码」。模拟收件箱只向已注册的手机号投递验证码，不会发送真实短信。接口对已注册和未注册手机号返回相同提示。

在本机终端查询模拟短信，将示例手机号换成测试账号的登录手机号。选择与当前开发环境对应的一条命令即可。

```powershell
# 本机 Redis，默认端口 6379
redis-cli HGET jianye:local:reset:13800000000 code

# Docker Compose 启动的 Redis
docker compose exec redis redis-cli HGET jianye:local:reset:13800000000 code
```

输入 6 位验证码、新密码和确认新密码，点击「重置密码」。重置成功后原有登录会话失效，使用新密码重新登录即可。简历、联系邮箱及账号归属不变。

### 8. 注销账号（本地模拟短信）

在右上角账号菜单打开「个人信息 → 基本资料 → 注销账号」。注销无法撤销，请先导出需要保留的简历。点击「获取验证码」，在本机终端将示例号码替换为当前账号的登录手机号。

```powershell
# 本机 Redis
redis-cli HGET jianye:local:cancel:13800000000 code

# Docker Compose 启动的 Redis
docker compose exec redis redis-cli HGET jianye:local:cancel:13800000000 code
```

在申请验证码的同一登录会话里填入 6 位数字，勾选永久删除确认，点击「确认注销」。点击「暂不注销」可返回基本资料。用于登录、注册、换号或找回密码的验证码不能用于注销。

注销会在同一事务中永久删除当前账号、登录记录、全部简历（含回收站）及该账号已迁入的旧版记录，不影响其他账号和未领取的旧版简历。数据库操作失败时会回滚，已核销的验证码需重新获取。成功后所有登录会话失效，服务端清理该账号的简历缓存，清理失败时缓存按原有效期过期。当前标签页和收到通知的同源标签页会清理该账号的本地草稿。其他设备上的本地副本和已导出的文件无法远程清除。

原手机号可按注册流程重新获取验证码并创建新账号。发送频率限制仍有效，新账号不会继承旧账号的数据。

### 9. 本地模拟短信规则

- 注册、登录、换号的原号和新号、找回密码和注销账号各自记录验证码、发送频率和输错次数。验证码仅适用于申请时的手机号和用途，5 分钟内有效，只能使用一次。重发或连续输错 5 次后失效。修改或重置密码后，旧的登录、换号、找回密码和注销验证码也会失效。
- 每种用途下，同一手机号间隔 60 秒才能重发，每小时最多 5 次。每个来源地址 10 分钟内最多受理 20 次。
- 模拟收件箱在 Redis 中临时保存明文验证码，仅适用于隔离的开发环境。请勿将开发服务或 Redis 暴露到公网。非开发环境只显示密码登录。Redis 不可用时无法注册、使用验证码登录、更换手机号、找回密码或注销账号，已有账号仍可使用密码登录。

## 从邮箱登录升级到手机号登录

[Flyway V3](backend/src/main/java/db/migration/V3__phone_login.java) 将手机号设为唯一登录标识。旧账号的标识、密码摘要、邮箱、简历及归属保持不变。邮箱降为可选联系字段，允许多个账号使用同一邮箱。

升级前备份数据库，停止旧后端并确认旧用户要绑定的手机号。V3 允许尚未完成绑定的旧账号暂时保留空手机号。请在开放注册前，由管理员核实归属并按账号 UUID 补齐手机号。未绑定的旧账号暂时不能登录。不得根据简历上的联系方式自动绑定或创建新账号替代原账号。

```sql
-- 绑定前确认手机号未占用，执行后核对受影响行数为 1。两个问号分别为已核实的手机号和账号 UUID。
UPDATE accounts SET phone = ? WHERE id = ? AND phone IS NULL;
```

## 旧版匿名简历升级

1. 升级前备份数据库，确认旧版简历已同步。仅存在浏览器里的资料请先用旧版逐份导出 JSON。新版本保留旧的 `jianye.library.v1` 和 `jianye.library.v2` 数据，登录时不会读取或上传这些共享缓存。
2. 停止旧版后端再启动新版。Flyway V2 将原简历表保留为 `legacy_resumes`，新建账号表和带归属约束的简历表。旧后端与新版表结构不兼容。
3. 使用原浏览器和原站点登录。保留原匿名 Cookie 且存在可迁入的简历时，头像菜单会显示「迁入旧版简历」。请确保匿名工作区的所有简历都属于本人，包括回收站里的内容。确认后整个工作区一次性迁入当前账号，不可再次领取。公用设备上请勿领取他人的资料。
4. 如果匿名 Cookie 已丢失，可从「我的简历」导入之前保存的 JSON。登录后在其他设备上用同一账号访问同一个后端，即可读取已同步的简历。

## 数据与接口

Spring Security 使用服务端会话和 HttpOnly、SameSite=Strict 的 Cookie。闲置 30 分钟或重启后端后需要重新登录。密码使用带随机盐的 PBKDF2-HMAC-SHA256 存储。账号只具有管理自己简历的权限，没有跨用户管理员入口。账号支持密码登录和本地模拟短信验证码登录。手机号按 `1[3-9][0-9]{9}` 校验格式，注册、验证码登录、换号、找回密码和注销账号必须校验各自的模拟短信验证码。模拟短信无法证明真实手机号归属。

前端与后端通过同源 `/api` 通信。调用写接口前，先请求会话接口，保留 Cookie 并将返回的 `csrfToken` 放在 `X-CSRF-TOKEN` 请求头中。登录和退出会改变会话，后续写请求前需重新获取。前端还带上 `X-Jianye-Account` 校验旧标签页是否已切换账号，服务端只从当前认证身份获取简历所有者。

| 方法 | 路径 | 行为 |
| --- | --- | --- |
| GET | `/api/auth/session` | 返回 `{user, csrfToken, legacyCount, passwordMinLength, localSmsEnabled}`，登录后 `user` 包含 `id` 和 `phone`，未登录时为空。`localSmsEnabled` 控制本地模拟短信入口 |
| POST | `/api/auth/register/code` | 匿名会话提交 `{phone}`，受理 204，无验证码响应，超出频率 429，服务不可用 503 |
| POST | `/api/auth/register` | 匿名会话提交 `{phone, code, password}`，成功 201，输入无效 400，手机号重复 409，验证码错误或失效 422，服务不可用 503 |
| POST | `/api/auth/login` | 密码登录，表单提交 `phone` 和 `password`。成功且无提醒返回 204，有异地提醒返回 200 和 `{accountId, currentLocation, currentLoginTime, previousLocation, previousLoginTime}`，时间单位为 Unix 毫秒。认证失败 401 |
| POST | `/api/auth/login/code` | 匿名会话提交 `{phone}` 申请登录验证码，受理 204，不返回验证码或账号状态，超出频率 429，服务不可用 503 |
| POST | `/api/auth/login/sms` | 匿名会话提交 `{phone, code}`。成功响应与密码登录一致，无提醒 204，有异地提醒 200。输入无效 400，验证码错误或失效 422，服务不可用 503 |
| POST | `/api/auth/password-reset/code` | 匿名会话提交 `{phone}`，受理 204，无验证码响应，超出频率 429，服务不可用 503 |
| POST | `/api/auth/password-reset` | 匿名会话提交 `{phone, code, newPassword, confirmPassword}`。成功 204，输入无效 400，验证码错误或失效 422，并发更新冲突 409，服务不可用 503 |
| GET | `/api/account/profile` | 传入 `X-Jianye-Account`，读取本人的 `email`、`nickname` 和 `avatar`，未设置的昵称和头像省略 |
| PUT | `/api/account/profile` | 携带账号标识和防跨站请求令牌，提交 `{email, nickname?, avatar?}`。昵称和头像省略时保留原值，空字符串表示清除。头像须为正方形 JPEG 数据地址，边长不超过 256 像素，解码前的 JPEG 文件不超过 128 KiB。成功 204，参数无效 400 |
| GET | `/api/account/login-records` | 传入 `X-Jianye-Account` 核对当前登录身份，返回本人最近 50 次成功登录的数组。每项包含 `loginTime`（Unix 毫秒）、`ip`、`ipLocation`（归属地文本）、`device`。未登录 401，账号不匹配 403 |
| GET | `/api/account/devices` | 携带 `X-Jianye-Account` 查询本账号有效会话，返回 `deviceId`、`current`、`device`、`ip`、`ipLocation`（归属地文本）、`loginTime` 和 `lastActiveTime`，时间单位为 Unix 毫秒 |
| POST | `/api/account/devices/{deviceId}/logout` | 携带账号标识和防跨站请求令牌，退出指定的其他设备。成功 204，目标是当前会话或标识格式错误 400，设备不存在、已退出或属于其他账号 404 |
| POST | `/api/account/devices/logout-others` | 携带账号标识和防跨站请求令牌，保留当前设备并退出本账号所有其他设备。成功 204 |
| POST | `/api/account/phone/code` | 已登录会话提交 `{newPhone, target}`，`OLD` 发给当前账号的原手机号，`NEW` 发给待绑定号码。受理 204，格式错误或与原号相同 400，号码已占用 409，超出频率 429，服务不可用 503 |
| PUT | `/api/account/phone` | 已登录会话提交 `{newPhone, oldCode, newCode}`。两条验证码绑定账号、当前会话、密码版本和新旧号码。成功 204 并退出登录，输入无效 400，绑定已失效 401，号码已占用 409，验证码错误或失效 422，服务不可用 503 |
| POST | `/api/account/cancel/code` | 当前登录会话申请注销验证码，无需传手机号。受理 204，超出频率 429，服务不可用 503 |
| POST | `/api/account/cancel` | 提交 `{code, confirmed: true}`，验证码绑定账号、登录会话、手机号和密码版本。注销成功 204，格式错误或未确认 400，绑定已失效 401，验证码错误或失效 422，服务不可用 503 |
| PUT | `/api/account/password` | 传入 `X-Jianye-Account` 和防跨站请求令牌，JSON 提交 `{currentPassword, newPassword, confirmPassword}`。成功 204，输入不符合要求 400，原密码错误 422，并发更新冲突 409 |
| POST | `/api/auth/logout` | 退出当前登录会话，保留账号与简历，成功 204 |
| POST | `/api/auth/legacy` | 凭原匿名工作区 Cookie 迁入当前账号，返回 `{count}` |
| GET | `/api/resumes` | 返回当前用户的 `[{id, revision}]`，含回收站 |
| GET | `/api/resumes?view=summary` | 返回当前用户的列表摘要，包含 `id`、`revision`、`title`、`note`、`name`、`phone`、`email`、`updated`、`trash`，不含照片、经历和排版数据 |
| GET | `/api/resumes/{id}` | 返回 `{revision, document}`，不存在或不属于当前用户返回 404 |
| PUT | `/api/resumes/{id}` | 请求体为 `{baseRevision, document}`。新建传 0，更新传上次版本，成功返回 `{revision}` |

- 简历 ID 使用 UUID。文档含 `id`、`title`、`note`、`basic`、`sections`、`style`、`updated` 和 `trash`。示例见 [数据模型](frontend/src/data.js)。回收站切换 `trash`，不物理删除。服务端序列化后的单份文档上限为 2,000,000 字节。
- MySQL 保存完整 JSON，按用户、简历 ID 和版本条件更新。重复发送相同内容可安全重试。不同内容版本冲突返回 409，前端另存冲突副本。读取详情先校验用户归属，再按用户、简历 ID 和版本读取 Redis。Redis 不可用时回源 MySQL。
- 每份简历独立计时，编辑停顿 550 毫秒后自动保存。同一份简历按版本依次提交，不同简历互不等待。上传遇到网络错误时，30 秒后单独重试。格式或容量异常的草稿需要修改后再保存。
- 切回页面、恢复网络或点击顶部同步状态时检查其他设备的更新。前台每 60 秒刷新摘要，只有正在编辑、修改备注或重试的简历才需要补读新版本正文。连接只返回版本索引的旧后端时，仍以最多 4 路并发读取有变化的正文。
- 本地有待上传草稿时，远端刷新不会覆盖草稿或改变其基准版本。遇到版本冲突时继续在副本上编辑。其他设备替换当前已同步的正文后，编辑器会清空这份简历的旧撤销记录。
- 只有未同步的简历内容会暂存在当前标签页的 `sessionStorage`，按账号分开。登录失效时停止上传，保留标签页并重新登录原账号可以继续同步。关闭标签页前请确认已同步或下载备份。
- 本地开发使用单实例会话。部署前请配置 HTTPS、Secure Cookie、同源 API 代理、请求大小和认证频率限制。多实例环境需支持共享会话或会话保持。

### 简历列表与详情

- 没有上次编辑记录时进入列表，搜索、排序和切换回收站直接使用摘要。恢复编辑页时只加载当前简历。编辑、复制、下载、修改备注、移入回收站和恢复前会先取得完整正文，同一版本在当前页面复用。
- [V6 迁移](backend/src/main/java/db/migration/V6__resume_summaries.java)在 MySQL 中为 `resumes` 增加存储生成列。已有数据、后续修改和旧工作区迁入时，摘要都从同一份正文生成。列表按账号和保存时间使用 `idx_resume_owner_saved` 索引，一次查询即可取得摘要，无需逐份访问正文缓存。
- 新版后端首次启动时 Flyway 自动执行迁移。MySQL 添加存储生成列会重建表，大表升级前应安排维护窗口，预留磁盘空间并备份数据库。

## 编辑与导出

- 点击预览里的段落定位编辑表单，拖动模块手柄排序。切换模板保留内容。
- A4 预览和打印共用分页结果。标题尽量与下方正文同页，三行以内的段落尽量不拆分，长段落按整行跨页，分页处两侧尽量各保留两行。缩放只改变预览大小。
- 在「我的简历」点击「导入简历」，选择 Word（DOCX）、文字版 PDF 或 UTF-8 TXT。浏览器在本地解析文件，创建一份新简历，解析后的内容按当前账号正常同步。旧版 DOC 请先另存为 DOCX。
- Word 支持常见表格、制表符和手动换行。PDF 按文字坐标还原行序，识别部分双栏排版，过滤页边页码和重复页眉、页脚。纯图片扫描件请先做文字识别。混合文档中没有提取到文字的页面会提示数量。
- 导入会尝试填写个人资料，按常见中英文标题分段，并将带日期范围的经历拆成独立条目。未匹配的资料保留为正文。请核对联系方式、跨栏顺序、起止时间和职位。文字导入上限为 6 万字符，不还原原文件的照片和版式。
- 点击「导出 PDF」后在浏览器打印窗口选择「另存为 PDF」，使用 A4 纸张、100% 缩放，关闭页眉和页脚。如缺少颜色，请开启背景图形。
- 可在「我的简历」中逐份下载 JSON 备份。备份含完整个人信息，请妥善保管。导入文件上限为 12 MB。恢复 JSON 时还会按重建后的简历正文检查 2,000,000 字节的存储上限，超限时请先精简文字或压缩照片。

## 前端代码规范

前端采用[阿里巴巴前端规约](https://github.com/alibaba/f2e-spec)的 React、Stylelint 和 Prettier 配置。保留 JavaScript 和 JSX，使用中文 JSDoc 说明组件参数、数据边界和异常处理。React 19 组件的参数由 `tsc` 结合 [共享类型](frontend/src/types.d.ts) 静态检查。

- [应用入口](frontend/src/main.jsx)挂载登录流程和[工作区](frontend/src/App.jsx)。账号切换时释放旧的同步实例。
- [内容编辑](frontend/src/Editor.jsx)、[模板与样式](frontend/src/Appearance.jsx)、[撤销与重做](frontend/src/use-edit-history.js)分别维护各自的操作。
- [预览画布](frontend/src/ResumeCanvas.jsx)控制缩放，[纸张组件](frontend/src/Paper.jsx)在绘制前按 A4 宽度测量内容。[预览布局](frontend/src/preview-layout.js)只保留上一次测量结果，等高编辑可复用[分页片段](frontend/src/pagination.js)。修改模板、字体、字号、有效行高或间距时重新测量，调整主题色和缩放时沿用原有版面。
- [请求封装](frontend/src/api.js)处理会话与超时，[简历同步](frontend/src/resumes.js)处理草稿、重试和版本冲突，[远端刷新](frontend/src/resume-refresh.js)按版本读取并合并更新，[正文校验](frontend/src/resume-payload.js)统一导入和保存的容量限制。

修改前端后运行 `npm --prefix frontend run check`，依次检查格式、代码风格、类型和单元测试。需要统一排版时运行 `npm --prefix frontend run format`。新增注释优先说明业务约束和处理原因，导出函数使用 JSDoc 标明参数、返回值及必要的异常条件。

## 测试与打包

```powershell
npm --prefix frontend test
npm --prefix frontend run build
mvn -f backend/pom.xml package
```

前端产物在 `frontend/dist/`，后端可执行 JAR 在 `backend/target/`。后端测试默认使用 H2 的 MySQL 兼容模式和随机 HTTP 端口，无需外部数据库。

真实联调时请先用 `local` 或 `compose` 配置连接独立测试库并启动两端。确保终端可调用 `redis-cli`，也可通过 `REDIS_CLI` 指定可执行文件路径。脚本从 `127.0.0.1` 读取注册、登录、换号和注销模拟短信，默认端口为 `6379`。使用 Compose 时，在运行脚本的终端将 `REDIS_PORT` 设为 `16379`，并通过 `REDIS_PASSWORD` 或 `REDISCLI_AUTH` 提供该实例的密码。

运行 `node frontend/scripts/smoke.mjs http://127.0.0.1:5173`。脚本使用模拟手机号和测试密码 `123456` 创建两个账号和示例数据，验证错误验证码被拒绝、正确验证码注册、密码登录、验证码登录及防重复使用、登录记录、在线设备与当前会话保护、昵称与联系邮箱保存、修改密码、双码换号、换号后账号与简历归属、读写、回收站、退出、重新登录及跨账号访问拒绝。改密验证结束后恢复测试密码。脚本不使用浏览器已有的 Cookie，测试数据保留在独立测试库中。

在独立测试库执行 `node frontend/scripts/smoke.mjs http://127.0.0.1:5173 --test-cancellation` 可额外验证注销。脚本会注销本轮新建并换号的第一个测试账号，验证未确认和错误验证码均会被拒绝，成功注销后原凭据失效且第二个测试账号仍能登录。
