# 图片、视频上传与缓存

## 小程序各页面的图片来源

| 页面 | 图片来源 | 读取方式 |
| --- | --- | --- |
| 首页、记录页空状态 | 共用透明插画 `life/diary.webp` | 仅在没有记录时显示；加载中和失败时分别显示进度、重试入口 |
| 个人资料 | 用户选择的头像，未设置时用本地默认头像 | 绑定 `avatarImageId` 后使用公开头像 URL |
| 微信邀请卡 | [一起买菜](../artwork/cdn/v3/account/invite-market.jpg) | 微信分享、邀请登录和接收页共用 CDN 上的 1402 × 1122 插画。分享路径携带邀请码，点击卡片可查看邀请；发起邀请与等待加入仍使用 CDN 上的蓝屋顶小屋 |
| 邀请海报 | [绘制模板](../frontend/subpackages/account/poster.ts) | 先用 getImageInfo 获取买菜插画的本地路径，再用插画、信封和当次邀请码在本地合成 750 × 1000 JPEG。弹窗预览与保存到相册使用同一份临时文件。对方收到图片后，在 Hako 的「邀请另一半 → 输入对方的邀请码」中填写六位数字。海报含有效邀请码，不上传到公共素材库 |
| 配对成功、我们的空间 | [一起做饭](../artwork/source/account/paired-dinner.webp) | CDN 上的 1774 × 887 手绘横幅，头像、称呼和在一起的天数由页面单独展示 |
| 菜品列表、详情与步骤 | 空间成员上传的封面和步骤照片 | 菜品和步骤列表使用缩略图，详情大图和跟做使用私有主图 |
| 我们的日常 | 成员发布的记录照片 | 首屏至多 2 条，记录页按 20 条分页；纯文字记录显示书本图标 |
| 菜品分类、买菜清单 | CDN 上的 16 个透明食物图标 | 按分类标识读取 kitchen/category-*.png |
| 菜谱灵感的食材和用量 | CDN 上的 89 个食物图标 | 按食材名称匹配 kitchen/food-icons/*.png |
| 公开装饰图和自有菜谱示例 | CDN v3 | 通过 `https://img.haioup.top/hako/ui/v3/` 访问，和登录态无关 |

操作按钮使用 `hako-icon`。示例菜谱和日常照片仅用于交互预览，不会写入用户空间。更换账号或空间时清空私有图下载任务的共享引用，过期响应不再显示。头像地址或昵称变更后，当前双人空间的日常和菜单同步游标各推进一次；接收端从 `GET /api/couples/current` 重读资料，优先显示自己设置的对方称呼。跟做页更新当前步骤配图，记录大图跟随原记录更新；原记录不再含照片时关闭预览。微信开发者工具的交互预览用于检查界面，验证直传需登录启用了 OSS 的测试环境。

## 静态图放在哪里

主包只保留默认头像、微信标志、双燕和海报信封。厨房分包保留厨师帽，旅行分包保留透明锚点、地图圆点和 6 个由 Heroicons 栅格化的分类标记，供原生地图直接加载。首页天空、快捷入口、记录页插画、邀请卡、双人空间横幅和厨房示例照片使用 CDN。微信需要把 `https://img.haioup.top` 加到 downloadFile 合法域名。海报与裁剪先取本地图片路径，不把网络 URL 直接交给微信画布。

公开素材位于 OSS 的 `hako-images-assets/hako/ui/v3/`。微信端由 [artwork.ts](../frontend/utils/artwork.ts) 指向 CDN，例如[账本插画](https://img.haioup.top/hako/ui/v3/ledger/book.png)。

旅行模块通过 [breeze.ts](../frontend/subpackages/travel/breeze.ts) 加载 [travel/breeze-v1/](https://img.haioup.top/hako/ui/v3/travel/breeze-v1/discover.webp) 下的 10 张 WebP（4 张页头、2 张手写标题、4 张行程插画）。[travel/breeze-v2/](https://img.haioup.top/hako/ui/v3/travel/breeze-v2/harbor.webp) 另含 15 张方形主题图、3 张大图和动态标题所用的 Ma Shan Zheng 字体子集（[OFL 许可](https://img.haioup.top/hako/ui/v3/travel/breeze-v2/OFL.txt)）。缺图时统一显示 [breeze-v3/plane.webp](https://img.haioup.top/hako/ui/v3/travel/breeze-v3/plane.webp)，不再按地点名套用主题照片。这些文件从 CDN 加载，不放进小程序包。资源使用一年不可变缓存，换图时新建版本目录并更新引用。

[仓库中的 v3 目录](../artwork/cdn/v3/)只保留 H5 画布构建所需的 `account/invite-market.jpg` 和 `kitchen/{cover,closeup,table}.jpg`。无需下载整套素材即可构建。[H5 预览服务](../frontend/scripts/preview-h5.mts) 优先读取本地同版文件，缺少时向 CDN 请求。切换版本时同步修改客户端、预览服务及邀请海报和裁剪示例的画布路径。

源图优先取自 [artwork/source](../artwork/source/) 和 v1 目录。记录页三张入口插画保留 724 × 724 的透明 WebP；工具箱图集使用 1254 × 1254 的原图。食材 SVG 栅格化到 144 × 144，不放大位图。示例日常中的花、咖啡和灯会在列表使用小图，点开后加载 `life/full/` 下按设计图原尺寸导出的 WebP。

| 目录 | 数量 | 用途 |
| --- | ---: | --- |
| kitchen | 188 | 菜谱封面、步骤、作者插画、分类、食材和空状态，以及 `menu-v1/{supper,recipes}` 的 16 张点餐和菜谱插画 |
| life | 29 | 天空、工具箱、记录页插画、示例日常及大图 |
| account | 12 | 登录、注册、配对、隐私说明 |
| travel | 37 | 原有 6 个文件、三套 breeze 资源（29 张 WebP、字体和许可） |
| ideas | 4 | 手记贴纸、野餐篮和头像占位图 |
| dates、ledger、settings、根目录 | 各 1 | 日历、账本、收藏空状态、微信标志 |

v1 的 34 个文件和 v2 的 203 个文件保持原路径。版本化素材缓存一年且不可变。换图时建立新的完整版本目录，用 ECS 角色禁止覆盖上传，按相对路径逐项通过 CDN GET 检查内容、类型与解码，最后修改客户端版本。旧版客户端仍需读取旧路径。这里只放自有或获许可的公开素材，不放用户照片、票据、私人头像或抓取内容。

列表中的私有照片进入视口附近才发起鉴权下载。相册、菜谱、笔记预览仅挂载当前和相邻大图，私有图片缩略栏请求 thumbnail。首屏用 `eager` 跳过等待，切换账号或空间时原下载结果失效。上线前在微信开发者工具中滚动相册，确认远端缩略图未提前下载，切换空间后旧图不再可见。

## 从登录到换头像

在小程序「编辑资料」点击头像，选择「使用微信头像」或从相册选图。点昵称输入框，可在键盘上方选用微信昵称，也可以自己输入。点页面底部「保存」后才上传新头像并更新资料。[微信头像昵称填写](https://developers.weixin.qq.com/miniprogram/dev/framework/open-ability/userProfile.html)返回临时文件路径，不能直接把它写成账号头像。

先按[账号联调](auth.md)登录。所有 `/api/` 请求带签名 Bearer 令牌，JSON 请求发送 `Content-Type: application/json`。直传 OSS 和读取公开 CDN 图片时不要携带登录令牌。

1. 向 `POST /api/images/uploads` 提交图片用途、实际 MIME 和文件字节数，例如：

   ```json
   { "purpose": "avatar", "mime": "image/png", "bytes": 2364329 }
   ```

2. 从 201 响应取出 `id`、`uploadUrl`、`fields`、`expiresAt`。照片在 3 分钟内、视频在 10 分钟内向 `uploadUrl` 发起 multipart/form-data POST。完整保留表单字段，不记录签名和临时凭据，最后附上名为 `file` 的文件。小程序使用 `wx.uploadFile`，分别设置 `url: uploadUrl`、`formData: fields`、`name: 'file'` 和 `filePath`。不要自行设置 multipart 边界。上传域名为 `https://upload.haioup.top`。
3. OSS 返回 200 后，在 10 分钟内请求 `POST /api/images/{id}/complete`，正文为 `{}`。返回 `state: ready` 后使用 `url` 和 `thumbnailUrl`。同一 ID 完成后可以重复确认，不会重复转码。若 OSS 已禁止覆盖并返回 409，可先确认现有文件。
4. 小程序向 `POST /api/users/me`（同样支持 `PATCH`）提交 `{"avatarImageId":"上一步的资源 UUID"}`。返回的 `avatarUrl` 是新头像，后续 `GET /api/auth/get-session` 中的 `user.image` 与其一致。换图请用新 ID，不要给旧 URL 添加随机参数。

`GET /api/images/{id}` 查询资源状态和处理结果。未登录返回 401，访问未授权的资源返回 404。未上传返回 409 `original_missing`，正在处理返回 409 `image_busy`，稍后再确认。422 表示文件未通过校验，请更换文件并重新申请。429 表示个人额度已满。

## 文件和可见性

| purpose | 默认可见性 | WebP 主图 | WebP 缩略图 |
| --- | --- | --- | --- |
| avatar | 公开，不支持私有 | 正方形，最大 512 px | 最大 128 px |
| cover | 私有 | 保持比例，长边不超过 1600 px | 长边不超过 320 px |
| step | 私有 | 同封面 | 同封面 |
| record（图片） | 仅私有，必传 spaceId | 长边不超过 2560 px，质量 90 | 长边不超过 640 px，质量 82 |

- 支持静态 JPEG、PNG、WebP，单张最多 16 MiB、解码不超过 2,500 万像素。按实际类型解码、纠正方向、移除元数据，不放大小图。每名用户每小时最多申请 30 次，未删除的图片原图及预留容量合计最多 200 MiB。归档空间不占用图片和视频容量额度；每小时申请次数仍按用户统计。
- 双人厨房申请直传时另传 `spaceId`，必须是当前有效空间。仅支持私有封面和步骤图。图片保存到菜品后，当前另一半可读取元数据、主图与缩略图，不能代替上传者确认或删除文件。见[厨房换图流程](kitchen.md#上传换图和取消)。
- [双人回忆](records.md)逐个申请记录媒体，上传者可使用自己的文件。另一人可以复用当前空间已发布的照片和短片。草稿本身不授予读取权限。删除前先移除全部记录及草稿中的引用。
- 不传 `spaceId` 时，封面和步骤图只有显式传 `visibility: "public"` 才会进入公开桶。公开 URL 可以被转发。私有 URL 是相对 API 路径，使用签名令牌请求 `GET /api/images/{id}/content/main` 或 `.../thumbnail`，仅上传者能读。私有响应为 `private, no-store`，不会因为同属一个家庭而共享。

## 短片播放和高清下载

1. 仅在双人记录中使用视频。复用 `POST /api/images/uploads`，传 purpose=record、spaceId、mime（video/mp4 或 video/quicktime）、bytes。MP4/MOV 支持 H.264、HEVC 视频轨，最长 60 秒，最大 200 MiB，像素数不超过 4096 × 2160。视频原文件和预留合计上限 512 MiB，和照片的 200 MiB 分开计算。表单和直传方式同图片。
2. 上传成功后向 `POST /api/images/:id/complete` 提交空对象。视频首次确认返回 202 processing，轮询 `GET /api/images/:id`，直到 ready 才能写入记录。重复确认已完成项返回 200。若另一文件正在处理，409 image_busy 时稍后重试；pending 可在期限内再次确认，deleting 或 404 需更换文件重新申请。
3. 视频的 kind 为 video，durationMs 单位为毫秒。主文件 url 是 H.264 MP4，保留首个音轨并转 AAC，长边不超过 1920、短边不超过 1080，不放大小视频。最高 30 fps，CRF 20，视频码率上限 6 Mbps，音频 128 kbps；thumbnailUrl 是 WebP 封面。播放支持单个 HTTP Range，例如 `bytes=0-65535`，返回 206 和 Content-Range，越界返回 416。
4. 点「查看原图」可缩放查看上传分辨率的照片，「高清保存」使用同一份去元数据的 JPEG。取原图和保存媒体时带 Bearer 令牌读取 downloadUrl，即 `GET /api/images/:id/download`。视频返回转码后的 MP4；图片从私有原图重新按原分辨率生成 JPEG，校正方向并去掉 EXIF，不返回原文件。播放、封面、下载均不走公开 CDN，不要把令牌拼进 URL。若播放器不能传请求头，先用带鉴权的下载请求取得本地临时文件。
5. Docker 镜像包含 FFmpeg 和 ffprobe。非容器开发需把两个可执行程序放进 PATH，设置 TEST_VIDEO=1 后在 backend 目录运行 `node --test test/video.test.ts` 检查实际转码、音轨、竖屏和时长限制。

微信从手机相册选择日常照片和视频时请求原始文件。相册网格使用缩略图，滑动预览只加载当前照片的大图；点播放才下载视频。保存时如当前预览已有高清文件，先复核资源访问权限，再复用临时文件。旧记录可按上传分辨率查看照片；旧视频不会自动重新转码。

在「记录 → ＋记录 → 添加照片或视频」点「从微信聊天选择」，通过 [wx.chooseMessageFile](https://developers.weixin.qq.com/miniprogram/dev/api/media/image/wx.chooseMessageFile.html) 接收用户选中的照片与视频，合计最多 9 项。其他文件跳过并提示。聊天文字、会话列表和合并转发的对话不在导入范围内。提审前核对小程序后台的用户隐私保护指引，选中文件的用途为「添加用户从微信聊天中选择的照片和视频，用于保存日常草稿或发布双人记录」。

上线前先运行迁移 `027_hd_media.sql`，再部署后端和小程序。视频转码单任务、单线程运行，原视频和播放文件经过临时目录中转，结束后清理。部署时保留足够的临时磁盘空间，避免使用内存盘存放这两份文件。

## 日常原件的分层存储

小程序仍向 OSS 直传，确认、缩略图和视频播放接口不变。只有在开启同步后新申请的私有日常照片、视频才登记到 `record_mirrors`。迁移 [028](../backend/migrations/028_record_mirrors.sql) 只建空表和索引，不回填历史资源。部署前依次运行 028 和 [029](../backend/migrations/029_record_tiers.sql)。029 默认关闭已有记录的分层资格，只有在分层开启期间签发的新上传申请才会标记为可释放。历史单份或双份原件不自动迁移，也不因重新引用而进入释放队列。

原件路径为 `private/spaces/{spaceId}/records/{uploaderId}/{photos|videos}/{年}/{月}/{mediaId}/original.{扩展名}`。年月取上传申请的北京时间。每个媒体 ID 对应一个路径，引用同一张照片不会重复存储。原件可能包含定位等元数据，禁止直接公开。

- OSS 处理完成后即可发布。后台每 15 秒挑选一条已就绪、空间未归档的到期任务，串行检查配额、验证私有路径、传输并读回校验。失败时保留 OSS 原件；传输失败从 1 分钟开始退避，最长 1 小时，其他失败 15 分钟后重试。
- 校验通过后，分层原件在 OSS 继续保留至少 168 小时。到期任务和同步任务交替执行，跳过已归档空间。复查容量、公开和私有访问策略、R2 对象大小及完整内容校验值，全部通过后只删除 OSS 的 `originals/{mediaId}`。保留缩略图、预览图、转码 MP4 和封面。不会删除日常或相册记录。
- 在启动删除前发现 R2 丢失或损坏，保留 OSS 原件，修复后重新计时。删除前先持久化开始时间；删除结果不明确时重新验读 R2 并重试，不从可能已经不存在的 OSS 原件重建。仅在删除确认后扣减 OSS 用量。访问或容量检查失败会推迟释放。
- 高清照片仍经成员与引用鉴权并去除 EXIF。OSS 原件仍在的阶段，R2 不可用时回退 OSS；已释放后重试 R2，仍不可用时返回 503 `original_unavailable` 并在管理后台标出，下次读取成功解除提示。预览图不冒充原图。视频播放与下载继续使用 OSS 中的转码 MP4。
- 删除沿用引用检查。清除 R2 副本失败时保留任务并进入原有删除重试流程，不提前标记删除成功。关闭新增同步前后都需保留清理已有副本所需的桶凭据。

### 开启前验证

1. 使用独立的 `hako` 桶。关闭桶直连公共域名和 `r2.dev`，核对旧项目令牌与生命周期。仅将 `r2-hako.haioup.top` 交给[公开资源 Worker](../ops/r2-public/worker.ts)，只允许 GET、HEAD 读取 `public/assets/`、`public/avatars/`、`public/share/` 下的文件。域名切换前核对现有访问方；公开素材仍走原 CDN。禁止为 `private/` 设置按天清理。
2. 按 [.env.example](../backend/.env.example) 在 API 服务侧提供 R2 账号、桶名、仅该桶的 S3 对象读写凭据，以及独立的账号 Analytics 只读令牌。三个开关先保持 0。存储管理通过 `HAKO_STORAGE_SOCKET` 指定的本机套接字接入，不对外开放端口。
3. 在「存储管理」点「检查访问与容量」。随机公开对象必须能精确读回、已通过 S3 确认存在的私有测试对象匿名访问必须返回 403。两项均清理测试对象。还要确认没有绕过 Worker 的其他公共入口。每次正式同步前都会重新检查。
4. 账号预算按最近一小时各桶上报峰值估算，Hako 取上报峰值和当前对象清单字节数的较大者。统计缺失时暂停写入；8 GB 预警，包含本次文件达到 9 GB 时保留在 OSS。此预算不是账单或账号硬限额，其他项目的并发写入和指标延迟仍会影响总量。
5. 确认权限及个人信息处理要求、更新隐私说明后，才能把 `R2_PRIVATE_CONFIRMED` 和 `R2_RECORDS_ENABLED` 设为 1 并重启 API。
6. 通过验证后设置 `R2_TIERED_ENABLED=1`，重新创建 API 容器。关闭此开关只暂停自动释放和后续分层登记，不会恢复已释放原件。关闭 `R2_RECORDS_ENABLED` 会同时暂停新登记和后台任务。已有 R2 单份原件仍需保留读权限、私有访问确认和凭据，禁止直接移除或改桶。

Worker 的 R2 绑定名为 `HAKO`。仅启用指定自定义域名，关闭 workers.dev 和预览地址。绑定、路由与密钥在各自的部署环境配置。

本地回归：配置本机 `TEST_DATABASE_URL`、OpenSSL，在 backend 目录运行 `node --test test/record-mirrors.test.ts`。测试使用临时数据库 schema 和回环 S3 协议服务，无需云密钥。

### 接入存储管理面板

管理服务和 API 通过 `HAKO_STORAGE_SOCKET` 连接。套接字放在仅服务用户可访问的目录中，云凭据仅提供给 API。管理服务对 `/admin/storage` 及其子路径先校验管理员会话、请求来源和防跨站请求标头，再调用 [storageAdmin(req, res, url, sendJson)](../ops/storage-admin/proxy.mjs)。其中 `url` 是解析后的 URL，`sendJson(res, status, body)` 写入不缓存的 JSON 响应。

在已鉴权的后台页面中嵌入 [面板](../ops/storage-admin/panel.html)，加载[样式](../ops/storage-admin/panel.css)，并从 [panel.mjs](../ops/storage-admin/panel.mjs) 导入 `mountStorage`。执行一次 `const showStorage = mountStorage(api)`，其中 `api(path, method = 'GET')` 携带管理员会话并返回解析后的 JSON，请求失败时抛出错误。进入时调用 `showStorage(true)`；切换页面或退出时调用 `showStorage(false)` 停止刷新。

面板按就绪的日常媒体计算 OSS 原件和衍生文件估算。已释放量只计入确认删除且仍在库的原件。用户与空间排行按原件逻辑大小计算，释放 OSS 不改变上传配额。R2 整桶用量另查对象清单；同步或移除后，下次打开面板会刷新用量。

## 删除与缓存

下单时保存封面引用，换菜品图不会影响历史订单。撤回或婉拒会释放订单引用，仍有订单使用的封面不能直接删除。先换掉或清空正在使用的头像，否则删除返回 409。向 `DELETE /api/images/{id}` 发空请求，不附 JSON 内容类型。服务端删除原图和两个衍生文件。私有图成功返回 200；公开图返回 202，`cache: submitted` 和 `refreshTaskId` 表示已提交两条精确 URL 的刷新任务。边缘节点生效前、客户端缓存到期前，仍可能读到旧内容。无需清空整个域名。

公开文件使用独立 UUID 路径，源站响应设置客户端有效期 1 小时，建议共享缓存头像 30 天、封面及步骤图 90 天、缩略图 365 天。实际边缘有效期以阿里云 CDN 域名规则为准。失败时 `cache: pending` 表示后台将重试，`deleting` 表示 OSS 删除尚未完成，`purging` 表示 CDN 刷新尚未提交成功。

后台每 10 分钟最多处理 25 条：回收过期且超出确认宽限期的上传、处理超时的图片、生成超过 24 小时且未被使用的头像，并重试未完成的删除与刷新。删除记录保留一天，处理签名有效期内可能出现的重复上传。带 `spaceId` 的厨房图与记录图在处理完成或解除引用 24 小时后仍无引用才回收。未指定空间的封面与步骤图仍按资源 ID 主动删除。

## ECS 配置和验证

1. 执行 `npm ci --prefix backend` 和 `npm --prefix backend run migrate`。需要 Node 24 和 Linux 对应的 Sharp 原生依赖，不能直接复制 Windows 的 node_modules。
2. 运行环境设 `OSS_ENABLED=1`。其余配置见 [backend/.env.example](../backend/.env.example)。应用使用 ECS RAM 角色和 IMDSv2 获取临时身份，服务端通过深圳 OSS 内网访问。部署到容器时确认容器能使用角色凭据及内网域名。不需要长期 AccessKey。
3. 在 `hako-images-original` 的 `originals/*`、`private/*` 和 `hako-images-assets` 的 `hako/*` 授予 `oss:PutObject`、`oss:GetObject`、`oss:DeleteObject`。两个桶保持私有，仅 assets 桶供 `img.haioup.top` 私有回源。为该域名授权 `cdn:RefreshObjectCaches`。
4. 小程序真机联调前将 API、上传和图片域名分别加入对应的 request、uploadFile 和 downloadFile 合法域名。私有图下载使用 API 域名。
5. 执行 `npm --prefix backend run dev`。未启用 OSS 时，已登录用户调用图片接口返回 503。`/api/ready` 只检查本地配置和数据库，不会消耗云请求。
6. 常规 `npm --prefix backend test` 需配置本机 `TEST_DATABASE_URL` 和 OpenSSL。仅在已授权的 ECS 测试环境设置 `TEST_OSS=1` 并在 backend 目录执行 `node --test test/images.test.ts`，这会真实写入、读取、删除少量 OSS 测试文件并调用 CDN 刷新，产生相应请求与流量。
