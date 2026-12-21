# Hako 开发导航

[本地运行](../README.md#本地运行) · [架构与权限](architecture.md) · [双账号联调](life-integration.md) · [开发约定](../AGENTS.md)

## 从功能找到代码

以「两个人同时加一道菜」为例：在 [choose.vue](../frontend/subpackages/kitchen/choose.vue) 定位交互，在 [dinner.ts](../frontend/stores/dinner.ts) 查看前端菜单状态，再到 [meals](../backend/src/modules/meals/) 核对合并规则。用 [菜单测试](../backend/test/meals.test.ts) 和 [买菜清单测试](../backend/test/shopping.test.ts) 验证两人看到的份量与勾选状态。

| 想改什么 | 小程序 | API 与业务说明 |
| --- | --- | --- |
| 登录、资料、配对 | [账号](../frontend/subpackages/account/) · [个人设置](../frontend/subpackages/settings/) | [认证](auth.md) · [双人空间](couples.md) |
| 菜品编辑、菜谱搜索、跟做 | [厨房分包](../frontend/subpackages/kitchen/) | [厨房与菜谱](kitchen.md) · [菜谱服务](../backend/src/modules/recipes/) |
| 今晚菜单、买菜、历史菜单 | [菜单](../frontend/subpackages/kitchen/menu.vue) · [买菜](../frontend/subpackages/kitchen/shopping.vue) | [同步、口味与历史兼容](meals.md) |
| 记录、相册、短片 | [记录](../frontend/subpackages/kitchen/record.vue) · [相册](../frontend/subpackages/kitchen/archive.vue) | [记录](records.md) · [上传与权限](images.md) |
| 首页灵感、笔记与收藏 | [首页](../frontend/pages/index/) · [灵感分包](../frontend/subpackages/ideas/) · [评论表情代码](comment-emoji.md) | [内容与接口](../backend/src/modules/ideas/) |
| 账本、识别、留言 | [账本](../frontend/subpackages/ledger/) | [账本](ledger.md) · [云函数](cloud-ai.md) |
| 纪念日、行程、订阅消息 | [纪念日](../frontend/subpackages/dates/) · [旅行](../frontend/subpackages/travel/) | [日期](dates.md) · [行程](travel.md) · [提醒与跳转](life-integration.md) |

## 目录职责

```text
Hako/
├── frontend/                 HBuilderX 工程
│   ├── pages/index/          主包入口，包含首页各栏
│   ├── subpackages/          account、settings、kitchen、ideas、ledger、dates、travel
│   ├── components/           跨页 Vue 组件与图标
│   ├── api/、types/          请求、响应校验与类型
│   ├── stores/、composables/ 跨页状态和可复用交互
│   ├── styles/、static/      主题、样式与主包本地资源
│   ├── utils/、scripts/      通用工具、构建与体积统计
│   └── pages.json            主包路由与分包注册
├── backend/
│   ├── src/                  server.ts 启停进程，app.ts 装配路由
│   │   └── modules/          按业务划分的服务、协议与权限处理
│   ├── migrations/           按编号顺序执行的 PostgreSQL 增量脚本
│   └── test/                 接口、集成和业务规则测试
├── cloudfunctions/hakoAI/    CloudBase 云函数 TypeScript 源码
├── artwork/cdn/v3/           H5 画布必需的四张图片，其余由 CDN 提供
├── ops/redis/                可选的 Redis 与 Compose 配置样例
└── docs/                     模块说明、联调指南及页面截图
```

## 按需启用的能力

| 需求 | 准备工作 |
| --- | --- |
| 联调注册、配对与共享数据 | 使用独立开发库并执行迁移，按[账号说明](auth.md#本地准备)配置 SMTP 或微信登录。 |
| 补充离线菜谱 | 实时源异常时可检索自带菜谱。若要增加 Vibe Cook 数据，先核对[上游使用条件](https://github.com/zkeq/vibe-cook-backend)并预留数 GB 空间，运行 `npm --prefix backend run sync:recipes` 并重启 API。数据保存在 `backend/data/recipes/`。 |
| 降低菜谱冷启动耗时 | 先配[独立缓存](architecture.md#菜谱缓存)，再按[预热规则](redis.md)启用。Redis 不保存双人空间的私有数据。 |
| 上传照片与视频 | 配置[OSS、CDN 与媒体处理](images.md)，视频处理需 FFmpeg。仅公开装饰图使用 [artwork.ts](../frontend/utils/artwork.ts) 中的版本路径。 |
| 自行部署微信服务 | 绑定自己的 AppID、云开发环境和订阅模板，核对[云函数](../cloudfunctions/hakoAI/index.ts)、[前端调用](../frontend/api/request.ts)和[消息模板](../backend/src/modules/notifications/service.ts)中的应用标识。 |
| 外部内容与地点数据 | 先核对[可选扩展](architecture.md#可选扩展)的可用范围。公开仓库不附带外部账号、会话或授权数据。 |

## 提交前验证

在根目录运行前后端类型检查；变更页面后重新构建，导入微信开发者工具检查实际渲染。体积脚本按文件统计未压缩大小，最终上传体积以开发者工具为准。

```powershell
npm --prefix backend run typecheck
npm --prefix frontend run typecheck
npm --prefix frontend run build:mp-weixin
npm --prefix frontend run size:mp-weixin
```

后端集成测试需要 [本机测试库和 OpenSSL](auth.md#测试)。涉及共享数据的改动，用两个独立账号分别核对写入、同步、解除配对后的读取权限。授权、订阅消息送达和短片剪辑还要在真机上验证。
