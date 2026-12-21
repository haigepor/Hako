# 图片、视频上传与缓存

## 小程序各页面的图片来源

| 页面 | 图片来源 | 读取方式 |
| --- | --- | --- |
| 首页、记录页空状态 | 共用透明插画 `static/life/diary.png` | 仅在没有记录时显示；加载中和失败时分别显示进度、重试入口 |
| 个人资料 | 用户选择的头像，未设置时用本地默认头像 | 绑定 `avatarImageId` 后使用公开头像 URL |
| 微信邀请卡 | [一起买菜](../frontend/subpackages/account/static/invite-market.jpg) | 微信分享、邀请登录和接收页共用账号分包内的 5:4 插画。分享路径携带邀请码，点击卡片可查看邀请；发起邀请与等待加入仍使用 CDN 上的蓝屋顶小屋 |
| 邀请海报 | [绘制模板](../frontend/subpackages/account/poster.ts) | 用买菜插画、信封和当次邀请码在本地合成 750 × 1000 JPEG。弹窗预览与保存到相册使用同一份临时文件。对方收到图片后，在 Hako 的「邀请另一半 → 输入对方的邀请码」中填写六位数字。海报含有效邀请码，不上传到公共素材库 |
| 配对成功、我们的空间 | [一起做饭](../frontend/subpackages/account/static/paired-dinner.jpg) | 账号分包内的 2:1 手绘横幅，头像、称呼和在一起的天数由页面单独展示 |
| 菜品列表、详情与步骤 | 空间成员上传的封面和步骤照片 | 菜品和步骤列表使用缩略图，详情大图和跟做使用私有主图 |
| 我们的日常 | 成员发布的记录照片 | 首屏至多 2 条，记录页按 20 条分页；纯文字记录显示书本图标 |
| 菜品分类、买菜清单 | CDN 上的 16 个透明食物图标 | 按分类标识读取 kitchen/category-*.png |
| 菜谱灵感的食材和用量 | CDN 上的 89 个食物图标 | 按食材名称匹配 kitchen/food-icons/*.png |
| 公开装饰图和自有菜谱示例 | [版本目录](../artwork/cdn/v2/) | 通过 `https://img.haioup.top/hako/ui/v2/` 访问，和登录态无关 |

操作按钮使用 `hako-icon`。示例菜谱和日常照片仅用于交互预览，不会写入用户空间。更换账号或空间时清空私有图下载任务的共享引用，过期响应不再显示。头像地址或昵称变更后，当前双人空间的日常和菜单同步游标各推进一次；接收端从 `GET /api/couples/current` 重读资料，优先显示自己设置的对方称呼。跟做页更新当前步骤配图，记录大图跟随原记录更新；原记录不再含照片时关闭预览。微信开发者工具的交互预览用于检查界面，验证直传需登录启用了 OSS 的测试环境。

## 静态图放在哪里

首页的天空、云、[邀请状态插画](../artwork/source/invitation-kitchen.md)、快捷入口、日记插画、默认头像与空态锅具保留在主包，使用 PNG 和 JPEG；厨房示例裁剪用的三张 JPEG 和地图定位锚点保留在各自分包。首屏这些图片缺失时，先检查编译包内路径、文件格式和预览版本。下载公开插画时检查微信的 `downloadFile` 域名是否包含 `https://img.haioup.top`。

[公开素材目录](../artwork/cdn/v2/)与 OSS 的 hako-images-assets/hako/ui/v2/ 一一对应。客户端入口为 [artwork.ts](../frontend/utils/artwork.ts)，例如[账本插画](https://img.haioup.top/hako/ui/v2/ledger/book.png)。v2 共 203 个文件，其中 `account/share.jpg` 保留给旧版邀请卡，`travel/anchor.png` 为本地地图锚点的同版副本。源图在 [artwork/source](../artwork/source/) 或 v1 目录中。

| 目录 | 数量 | 用途 |
| --- | ---: | --- |
| kitchen | 168 | 菜谱封面、步骤、作者插画、分类、食材和空状态 |
| life | 12 | 工具箱、个人页背景和示例日常 |
| account | 10 | 登录、注册、配对、隐私说明 |
| travel | 6 | 旅行横幅、提示插图和锚点 |
| ideas | 4 | 手记贴纸、野餐篮和头像占位图 |
| dates、ledger、settings | 各 1 | 日历、账本、收藏空状态 |

v1 的 34 个文件保持原路径。v2 中原有的厨房 JPG 继续使用相同文件名；手记贴纸改用 PNG，旧版其他 WebP 采用同名 JPG。缓存一年且不可变。换图时建立新的完整版本目录，用 ECS 角色禁止覆盖上传，按相对路径逐项通过 CDN GET 检查内容、类型与解码，最后修改客户端版本。旧版客户端仍需读取旧路径。这里只放自有或获许可的公开素材，不放用户照片、票据、私人头像或抓取内容。

列表中的私有照片进入视口附近才发起鉴权下载。相册、菜谱、笔记预览仅挂载当前和相邻大图，私有图片缩略栏请求 thumbnail。首屏用 `eager` 跳过等待，切换账号或空间时原下载结果失效。上线前在微信开发者工具中滚动相册，确认远端缩略图未提前下载，切换空间后旧图不再可见。

## 从登录到换头像

在小程序「编辑资料」点击头像，选择「使用微信头像」或从相册选图。点昵称输入框，可在键盘上方选用微信昵称，也可以自己输入。点页面底部「保存」后才上传新头像并更新资料。[微信头像昵称填写](https://developers.weixin.qq.com/miniprogram/dev/framework/open-ability/userProfile.html)返回临时文件路径，不能直接把它写成账号头像。

先按[账号联调](auth.md)登录。所有 `/api/` 请求带签名 Bearer 令牌，JSON 请求发送 `Content-Type: application/json`。直传 OSS 和读取公开 CDN 图片时不要携带登录令牌。

1. 向 `POST /api/images/uploads` 提交图片用途、实际 MIME 和文件字节数，例如：

   ```json
   { "purpose": "avatar", "mime": "image/png", "bytes": 2364329 }
   ```

2. 从 201 响应取出 `id`、`uploadUrl`、`fields`、`expiresAt`。3 分钟内向 `uploadUrl` 发起 multipart/form-data POST。完整保留表单字段，不记录签名和临时凭据，最后附上名为 `file` 的文件。小程序使用 `wx.uploadFile`，分别设置 `url: uploadUrl`、`formData: fields`、`name: 'file'` 和 `filePath`。不要自行设置 multipart 边界。上传域名为 `https://upload.haioup.top`。
3. OSS 返回 200 后，在 10 分钟内请求 `POST /api/images/{id}/complete`，正文为 `{}`。返回 `state: ready` 后使用 `url` 和 `thumbnailUrl`。同一 ID 完成后可以重复确认，不会重复转码。若 OSS 已禁止覆盖并返回 409，可先确认现有文件。
4. 小程序向 `POST /api/users/me`（同样支持 `PATCH`）提交 `{"avatarImageId":"上一步的资源 UUID"}`。返回的 `avatarUrl` 是新头像，后续 `GET /api/auth/get-session` 中的 `user.image` 与其一致。换图请用新 ID，不要给旧 URL 添加随机参数。

`GET /api/images/{id}` 查询资源状态和处理结果。未登录返回 401，访问未授权的资源返回 404。未上传返回 409 `original_missing`，正在处理返回 409 `image_busy`，稍后再确认。422 表示文件未通过校验，请更换文件并重新申请。429 表示个人额度已满。

## 文件和可见性

| purpose | 默认可见性 | WebP 主图 | WebP 缩略图 |
| --- | --- | --- | --- |
| avatar | 公开，不支持私有 | 正方形，最大 512 px | 最大 128 px |
| cover | 私有 | 保持比例，长边不超过 1600 px | 长边不超过 320 px |
| step | 私有 | 同封面 | 同封面 |
| record（图片） | 仅私有，必传 spaceId | 同封面 | 同封面 |

- 支持静态 JPEG、PNG、WebP，单张最多 8 MiB、解码不超过 2,000 万像素。按实际类型解码、纠正方向、移除元数据，不放大小图。每名用户每小时最多申请 30 次，未删除的原图及预留容量合计最多 200 MiB。
- 双人厨房申请直传时另传 `spaceId`，必须是当前有效空间。仅支持私有封面和步骤图。图片保存到菜品后，当前另一半可读取元数据、主图与缩略图，不能代替上传者确认或删除文件。见[厨房换图流程](kitchen.md#上传换图和取消)。
- [双人回忆](records.md)逐个申请记录媒体，上传者可使用自己的文件。另一人可以复用当前空间已发布的照片和短片。草稿本身不授予读取权限。删除前先移除全部记录及草稿中的引用。
- 不传 `spaceId` 时，封面和步骤图只有显式传 `visibility: "public"` 才会进入公开桶。公开 URL 可以被转发。私有 URL 是相对 API 路径，使用签名令牌请求 `GET /api/images/{id}/content/main` 或 `.../thumbnail`，仅上传者能读。私有响应为 `private, no-store`，不会因为同属一个家庭而共享。

## 短片播放和高清下载

1. 仅在双人记录中使用视频。复用 `POST /api/images/uploads`，传 purpose=record、spaceId、mime（video/mp4 或 video/quicktime）、bytes。MP4/MOV 支持 H.264、HEVC 视频轨，最长 60 秒，最大 32 MiB，像素数不超过 4096 × 2160。视频原文件和预留合计上限 128 MiB，计入现有个人总额度。表单和直传方式同图片。
2. 上传成功后向 `POST /api/images/:id/complete` 提交空对象。视频首次确认返回 202 processing，轮询 `GET /api/images/:id`，直到 ready 才能写入记录。重复确认已完成项返回 200。若另一文件正在处理，409 image_busy 时稍后重试；pending 可在期限内再次确认，deleting 或 404 需更换文件重新申请。
3. 视频的 kind 为 video，durationMs 单位为毫秒。主文件 url 是 H.264 MP4，保留首个音轨并转 AAC，长边不超过 1280、短边不超过 720；thumbnailUrl 是 WebP 封面。播放支持单个 HTTP Range，例如 `bytes=0-65535`，返回 206 和 Content-Range，越界返回 416。
4. 保存媒体时带 Bearer 令牌读取 downloadUrl，即 `GET /api/images/:id/download`。视频返回转码后的 MP4；图片从私有原图重新按原分辨率生成 JPEG，校正方向并去掉 EXIF，不返回原文件。播放、封面、下载均不走公开 CDN，不要把令牌拼进 URL。若播放器不能传请求头，先用带鉴权的下载请求取得本地临时文件。
5. Docker 镜像包含 FFmpeg 和 ffprobe。非容器开发需把两个可执行程序放进 PATH，设置 TEST_VIDEO=1 后在 backend 目录运行 `node --test test/video.test.ts` 检查实际转码、音轨、竖屏和时长限制。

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
