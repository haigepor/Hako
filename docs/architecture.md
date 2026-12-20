# Hako 架构与本地联调

## 运行边界

HBuilderX 从 `frontend/` 构建微信小程序。前后端各自管理依赖和发布周期，服务端代码无需进入小程序的编译目录。

**客户端：uni-app + Vue 3 + TypeScript + Pinia。** 由 `main.ts` 注册 Pinia。页面和组件使用 `<script setup lang="ts">`；页面局部状态留在页面，跨页状态放进 `stores/`。外观设置分包通过 `useAppearanceStore` 保存选择，首页和预览组件通过 `useTheme()` 读取同一份配色。

仅由单个分包使用的接口随分包放置，跨页面共享的请求按业务放在 `frontend/api/`，返回值在请求边界校验，类型放在 `frontend/types/`。低频页面在 `pages.json` 注册分包，资源跟随分包。在微信开发者工具核对主包体积。

**服务端：Node.js 24 + TypeScript + Fastify 5，单进程、单服务。** `backend/src/server.ts` 监听端口，收到 SIGINT 或 SIGTERM 后关闭服务、定时任务和数据库连接池。`backend/src/app.ts` 装配路由、错误处理和 Pino 日志。使用 `npm --prefix backend run typecheck` 做静态检查。镜像按锁文件安装 Linux 依赖。

**账号与业务路由**：`backend/src/modules/auth/http.ts` 只在认证插件内按字节读取请求体，交给 Better Auth 解析。其他业务模块使用 Fastify 的常规解析与路由 schema。排查接口错误时，用响应头 `x-request-id` 在日志中查找 `reqId`、路由、状态码和耗时。配置及认证回归见[账号接口联调](auth.md)。

**数据：PostgreSQL 16。** Better Auth 和 Drizzle ORM 复用 `backend/src/db.ts` 的同一个 pg 连接池，实例上限 5，多实例运行时按数据库连接限额分配预算。认证、身份、会话及验证码仍由 Better Auth 管理。资料模块只更新用户表的 `name`、`image` 和 `updatedAt`，与简介写入共用一个事务。未填写简介的旧账号无需回填。

**迁移**：业务表的 Drizzle 定义在 `backend/src/schema.ts`。修改表结构时同步新增 `backend/migrations/NNN_说明.sql`，编号接续现有文件。在目标库执行 `npm --prefix backend run migrate`，由同一事务中的迁移锁和 `hako_migrations` 记录控制执行。不要修改已执行的脚本或用 Drizzle 直接推送表结构：认证表仅映射了业务查询所需的部分列。

**家庭权限**：`families` 与创建人的 `owner` 记录同时提交。`family_members` 以家庭和用户作为联合主键，每个家庭最多一名所有者。查成员和改名时，查询本身必须限定当前用户在目标家庭的成员身份及权限。删除账号前须处理其成员关系，避免留下没有所有者的家庭。

**双人空间**：迁移 005 以 `is_couple` 区分普通家庭和情侣空间。配对时按用户 ID 顺序锁定双方，复核邀请、创建空间、写入两个成员并作废双方邀请都在同一事务完成。双人空间的两个成员权限相同。解除时归档空间并结束双方成员关系。后续共享业务查询必须同时限定目标空间、当前用户、`archived_at IS NULL` 和 `ended_at IS NULL`，仅有历史成员记录不能授权。详见[双人空间接口](couples.md)。

**双人厨房**：迁移 006 为有效空间创建四个初始分类。厨房读写与解除关联共用空间行锁，编辑还须匹配菜品版本。个人口味由用户持有，读取对方偏好检查对方在本空间的授权。厨房照片的共享由菜品引用决定，原图及私有衍生图不进入公开 CDN。见[厨房接口](kitchen.md)。

**共享菜单**：迁移 017 在 007 的 meals 表上升级未提交晚餐。双方按北京时间选日期，直接共用同一份菜单和清单。过去的非空共享菜单只读，已提交订单保留原数据。空间行锁串行化选菜与勾选，餐次 version 防止旧页面覆盖新值。一次提交只推进一次空间 meal_revision，进程内长轮询在事务提交后唤醒，等待期间不占数据库连接。多实例部署时需要跨实例通知，否则其他实例要等长轮询超时才会重读版本。见[共享菜单与订单](meals.md)。

**美食记录与双人回忆**：迁移 008 将一条记录、各自的视角、有序照片、回应和个人标记分开保存。写入与解除配对共用空间行锁，编辑校验版本。记录可关联同空间当天或过去的非空共享菜单及旧版已完成的一餐。迁移 017 增加记录菜单快照，后续改菜不改变记录。日历按记录汇总，相册按媒体引用展示。迁移 009 增加短片、订单封面引用、标签与地点、周年主记录和空间记录游标。长轮询与菜单共用等待机制，使用独立通道；写入提交后通知，等待期间不占用数据库连接。见[记录接口](records.md)。

**媒体**：`backend/src/modules/images/` 用 ECS 角色签发 OSS 表单，Sharp 处理图片，FFmpeg 在容器内单任务转码短片。记录图片和视频只保存在私有桶，受当前空间成员资格和已发布引用约束。原图不走 CDN。将头像写入资料和发起删除时锁定同一资源行，避免引用已删除的图片。删除账号前还需处理所属图片。见[上传协议与缓存策略](images.md)。

## 页面样式与图标

后续页面以设计稿为准，未标注处统一参考 [Hai-heroUI dev](https://github.com/haigepor/Hai-heroUI/tree/dev) 的 HeroUI 3 基础组件和 [语义色](https://heroui.com/en/docs/react/getting-started/colors)。用 uni-app 原生元素和自有 Vue 组件实现，不依赖 React 或第三方 UI 组件库。

- **配色**：`styles/tailwind.css` 定义页面背景、正文、白色表面、次级文字和主操作色。默认湖蓝；用户可选配色由 `styles/themes.ts` 管理。状态要同时用标记或文案表达，不能只靠颜色。
- **层次**：以 4px 为间距基准，常规内容区用 `p-4`。有独立含义的区块使用 `surface bg-surface rounded-surface`，用浅阴影分层。主操作使用圆角实色按钮、明确的选中状态和至少 44px 的目标高度。
- **样式编译**：Tailwind 4 扫描 pages、components、subpackages，使用完整类名。微信端由 weapp-tailwindcss 将 rem 转为 rpx，H5 使用 PostCSS。保留原生控件默认样式，不加载 Web Preflight。全局基础规则放在 `styles/base.css`。
- **图标**：统一用 [Heroicons](https://github.com/tailwindlabs/heroicons)。常规操作选 24/outline，紧凑状态选 20/solid。示例：`<hako-icon name="swatch" color="#fff" :size="20" />`。新增时在 `components/hako-icon/hako-icon.vue` 静态导入所需的 `.svg?raw` 并登记名称，保留 MIT 声明。与图标相邻的按钮文字负责说明用途。


### 首屏占位与下拉刷新

首次读取按内容使用 hako-skeleton 的双列卡片、图文详情、账本、纪念日或列表布局。切换首页主题时保留结果区最小高度；同一主题在缓存期内复用已加载内容和原创卡片的插入位置。

[读取缓存](../frontend/api/read-cache.ts)合并同一地址的并发读取。匿名公开列表可短暂落盘；账本、空间、收藏等账号数据仅保存在内存。写入成功、会话或空间切换、同步游标变化及下拉刷新会清理缓存，旧请求不能回填。认证、当前配对、邀请、媒体授权和长轮询直接走网络。页面滚动用原生下拉，独立滚动容器绑定 [usePullRefresh](../frontend/composables/usePullRefresh.ts) 的 refreshing 和 pull。

请求不显示全局进度条。页面按需展示骨架屏、空态和错误提示，提交按钮仍需防止重复点击。图片下载、媒体上传和字体加载保留各自的进度或占位状态。

按钮和导航使用 `hover-class="none"`，选中和禁用状态直接切换，不添加点击缩放或页面入场放大效果。

## 服务器与联调

本地启动步骤见[项目首页](../README.md#本地运行)。API 默认监听 `127.0.0.1:3100`。进程从环境变量读取配置，`npm run dev` 和 `npm run migrate` 还会加载 backend 目录下的 `.env`。不要把本机配置打进镜像。用[镜像构建文件](../backend/Dockerfile)构建时，构建上下文为 `backend/`，容器服务需按实际网络设置 `HOST`、认证回调地址和数据库连接。

- `GET /api/health` 只检查进程是否可访问。排查登录失败先看 `GET /api/ready`：未配置认证或缺少业务表时返回 503。
- 本地设置 `API_DOCS=1` 后重启，打开 [Scalar](http://127.0.0.1:3100/api/docs/) 或 [OpenAPI JSON](http://127.0.0.1:3100/api/docs/openapi.json)。只在开发环境开启。
- 小程序在编译时读取 `HAKO_LOCAL_API`，仅接受带端口的 HTTP 回环地址，测试会话与其他环境分开保存。模拟器本地调试需要允许本地请求，手机上的回环地址指向手机本身。自有环境还需配置 HTTPS 域名与微信的请求、上传、下载白名单。
- 可选字体：取得 [MiSans Regular](https://hyperos.mi.com/font/download) 使用许可后，将 WOFF 放到 `backend/src/assets/MiSans-Regular.woff`。缺少文件时接口返回 404，前端使用系统字体。替换版本时一并更新[文件长度与缓存版本](../frontend/utils/font.ts)。

## 菜谱缓存

不启用 Redis 时仍可运行。需要跨进程复用公开菜谱时，将 `HAKO_RECIPE_REDIS` 设为 Redis Unix 套接字绝对路径或本机回环端口号。连接失败时先检查服务进程的访问权限，不要把无密码的缓存端口暴露到公网。

[Redis 配置样例](../ops/redis/)使用独立实例、Unix 套接字、64 MB 内存上限与 LRU 淘汰。若在 Linux 上使用 Compose，将 `compose.cache.yaml` 叠加到自己定义了 `api` 服务的基础配置，设置宿主机 Redis 组的 `HAKO_REDIS_GID`。该覆盖文件会同时启用预热与公开数据缓存，启用前先阅读[预热频率和缓存范围](redis.md)。

## 可选扩展

个人与双人行程由核心服务处理。地点目录、跨站搜索和旅行发现依赖独立的数据源授权，公开版本不注册这三组扩展路由；相关前端入口不代表已有可用的数据服务。灵感笔记的外部服务和审阅数据也不随仓库分发。配置项见[环境变量样例](../backend/.env.example)。
