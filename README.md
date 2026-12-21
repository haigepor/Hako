<div align="center">
  <h1>Hako · 双人生活</h1>
  <p><strong>从「今晚吃什么」到「还记得那天吗？」</strong></p>
  <p>两个人共用的微信小程序。一起选菜、买菜、记账，把吃过的饭和走过的路留在同一本日常里。</p>
  <p>
    <a href="#本地运行">本地运行</a> ·
    <a href="docs/README.md">目录与文档</a> ·
    <a href="docs/architecture.md">架构</a> ·
    <a href="docs/life-integration.md">双账号联调</a>
  </p>
</div>

| 百宝箱 | 按食材找菜 | 跟着步骤做 |
| :---: | :---: | :---: |
| <img src="docs/screenshots/toolbox.png" width="245" alt="百宝箱中的账本、纪念日和旅行入口"> | <img src="docs/screenshots/categories.png" width="245" alt="菜谱灵感的菜品和食材分类"> | <img src="docs/screenshots/recipe.png" width="245" alt="蒜蓉青菜的份量、用料和图文步骤"> |

## 一起过日子

- **[双人厨房](docs/meals.md)** · 点一下就加到今晚的菜单。两个人都选了可乐鸡翅，只记一道菜，份量单独调。相同食材按单位合并，买到一项就划掉一项。
- **[菜谱灵感](docs/kitchen.md)** · 按食材、分类或关键词找菜，查看用量和图文步骤，再收进自己的菜谱。
- **[日常与共同相册](docs/records.md)** · 给这顿饭配几张照片或一段短片，关联当时的菜单。以后改菜谱，不会改掉那天的记录。
- **[账本](docs/ledger.md)与[纪念日](docs/dates.md)** · 记一笔共同开销，看看这个月花了多少，也给重要日子设个提醒。
- **[旅行](docs/travel.md)** · 自己先排好行程，再分享为两人可编辑的副本。个人行程仍然独立。

## 本地运行

使用 **Node.js 24**。以下 PowerShell 命令均从项目根目录执行。小程序由 HBuilderX 编译，H5 仅用于辅助预览。

### 1. 启动 API

```powershell
git clone https://github.com/haigepor/Hako.git
cd Hako
npm --prefix backend ci
if (!(Test-Path backend/.env)) { Copy-Item backend/.env.example backend/.env }
npm --prefix backend run dev
```

另开终端访问 [进程检查](http://127.0.0.1:3100/api/health)，预期返回 `{"status":"ok"}`。此时不需要数据库，登录和共享功能还未启用。

要跑通双人流程，准备独立的 **PostgreSQL 16** 开发库。按[账号配置](docs/auth.md#本地准备)填写 `backend/.env` 中的 `DATABASE_URL`、`BETTER_AUTH_SECRET` 和所选登录方式的参数。确认目标库后停止开发进程，执行：

```powershell
npm --prefix backend run migrate
npm --prefix backend run dev
```

[就绪检查](http://127.0.0.1:3100/api/ready) 返回 `{"status":"ready"}` 后即可联调。将 `API_DOCS=1` 写入本机配置并重启，可查看 [API 文档](http://127.0.0.1:3100/api/docs/)。

### 2. 在微信开发者工具打开

用 HBuilderX 导入 **`frontend/`**，安装 uni-app Vue 3 编译器，并将 [manifest.json](frontend/manifest.json) 的 `mp-weixin.appid` 换成自己的微信小程序 AppID。命令行构建使用 HBuilderX 自带的 `uniapp-cli-vite`。

```powershell
npm --prefix frontend ci
$env:HBUILDERX_HOME = 'D:\软件\HBuilderX'  # 换成本机安装目录
$env:HAKO_LOCAL_API = 'http://127.0.0.1:3100'
npm --prefix frontend run build:mp-weixin
npm --prefix frontend run size:mp-weixin
```

在微信开发者工具导入 `frontend/unpackage/dist/build/mp-weixin/`，本机调试时允许模拟器访问回环地址。HBuilderX 菜单「运行到小程序模拟器」生成的目录则是 `frontend/unpackage/dist/dev/mp-weixin/`。

**本地接口地址在编译时写入。** 未传 `HAKO_LOCAL_API` 时，客户端使用[项目默认服务](frontend/api/request.ts)，请勿用它做写入测试。真机联调需使用自己的 HTTPS 服务和微信合法域名。

## 开发入口

| 目录 | 技术与职责 |
| --- | --- |
| [frontend](frontend/) | uni-app、Vue 3、TypeScript、Pinia、Tailwind CSS 4。主包入口和七个业务分包见 [pages.json](frontend/pages.json)。 |
| [backend](backend/) | Fastify 5、Better Auth、Drizzle ORM、PostgreSQL。由 [app.ts](backend/src/app.ts) 装配接口。 |
| [cloudfunctions/hakoAI](cloudfunctions/hakoAI/) | 可选的 CloudBase 云函数，使用前核对[额度及调用限制](docs/cloud-ai.md)。 |
| [图片与 CDN](docs/images.md) · [ops/redis](ops/redis/) | 公开插画、H5 画布素材与独立 Redis 缓存配置。私人照片不放在公开素材目录。 |

更多入口见 **[目录与文档索引](docs/README.md)**，包括修改一个功能要看哪些文件、各模块的联调方法，以及可选服务的配置。

## 代码与素材

仓库不包含个人配置、用户数据、生产部署文件、私有地点数据源和第三方内容采集服务。第三方菜谱数据与 MiSans 字体需按各自条款另行取得。图标和头像保留了 [Heroicons](frontend/static/heroicons.LICENSE.txt)、[Food Icons](frontend/subpackages/kitchen/static/food-icons.LICENSE.txt) 和 [Humation](frontend/subpackages/kitchen/static/authors/LICENSE.txt) 的许可说明；菜谱模块保留 [xiachufang-api 声明](backend/src/modules/recipes/LICENSE.xiachufang-api.txt)。这些许可仅适用于对应内容。
