# HakoApp 开发规范

适用于项目根目录及所有子目录。**微信小程序是主端，H5 用于辅助预览。** 页面以用户提供的设计稿和交互说明为准；未标注的细节遵循下方 HeroUI 规范。

## 技术栈与工程入口

- 前端：uni-app、Vue 3、严格模式 TypeScript、Pinia 2、Tailwind CSS 4、Heroicons 2。HBuilderX 打开 `frontend/`，编译器由 HBuilderX 提供。依赖版本以 `frontend/package.json` 和 `package-lock.json` 为准。
- 新增业务代码统一用 TypeScript，Vue 页面和组件用 `<script setup lang="ts">`。使用 uni-app 原生元素和 `uni.*` API；共享代码不依赖浏览器 DOM。
- 后端：Node.js 24、TypeScript、Fastify 5。进程入口为 `backend/src/server.ts`，应用装配在 `backend/src/app.ts`。修改认证或微信接入时按[账号接口联调](docs/auth.md)验证两个绑定方向；部署或接入 PostgreSQL 前先读[架构与联调说明](docs/architecture.md)。

## 前端目录与职责

以下路径相对 `frontend/`。以 `main.ts` 创建应用并注册 Pinia，`App.vue` 引入全局样式，`manifest.json` 管理平台配置。

| 位置 | 代码归属 |
| --- | --- |
| `pages/`、`subpackages/` | 主包页面和低频功能分包。新增路由在 `pages.json` 注册，分包专用资源随分包放置。 |
| `components/` | 跨页面自研组件，使用 `hako-名称/hako-名称.vue`。仅单页使用的组件跟随页面。 |
| `stores/`、`composables/` | Pinia 管理跨页状态；组合函数封装可复用的响应式逻辑。页面临时状态留在页面内。 |
| `api/`、`types/` | 按业务组织请求，在接口边界校验响应；共享类型和资源声明放入 `types/`。页面不硬编码服务器地址。 |
| `utils/` | 通用函数及本地存储读写。持久化偏好参考 `utils/preferences.ts` 和 `stores/appearance.ts`。 |
| `styles/`、`static/` | 主题、全局样式和本地静态资源。 |
| `scripts/`、`vite.config.ts` | 构建入口和平台适配。不要手改 `unpackage/` 编译产物。 |

## HeroUI 视觉规范

参考 [Hai-heroUI 的 dev 分支](https://github.com/haigepor/Hai-heroUI/tree/dev) 和 [HeroUI 语义色](https://heroui.com/en/docs/react/getting-started/colors)。只借鉴视觉与交互，用原生控件和自研 Vue 组件实现。不要引入 React、HeroUI 运行时、Wot Design Uni、uni-ui 或其他成套 UI 库。

- **颜色**：浅灰页面 `background #F5F5F5`，白色表面 `surface #FFFFFF`，正文 `foreground #18181B`，次要文字 `muted #71717A`，默认主色 `accent #006FEE`。页面优先用语义类；跟随用户配色的控件通过 `useTheme()` 读取 `theme.accent`，不要写死湖蓝。
- **布局**：以 4px 为间距基准。独立内容组使用 `surface bg-surface rounded-surface p-4`，对应浅阴影、白底、24px 基准圆角和 16px 基准内边距。普通列表优先用间距分层，避免每行套卡片。
- **交互**：主操作使用实色胶囊按钮、清晰文字和按压反馈，触控目标以至少 44px 为准。选中、错误等状态同时提供图标或文字，不只依赖颜色。底部操作区预留安全区。

## Tailwind CSS 4

- 在 `styles/tailwind.css` 的 `@theme static` 中维护语义色和圆角；可选配色放在 `styles/themes.ts`，全局基础规则放在 `styles/base.css`。布局优先用工具类，局部特殊效果用组件的 `<style scoped>`。
- 当前使用 `source(none)`，只显式扫描 `pages/`、`components/`、`subpackages/`。在其他目录新增类名来源时同步补充 `@source`。条件样式写完整类名，如 `:class="active ? 'text-accent' : 'text-muted'"`，不要拼接类名。运行时颜色用 `:style` 绑定。
- 微信端使用 `weapp-tailwindcss` 将 rem 转为 rpx；H5 使用 `@tailwindcss/postcss`。保持两条编译路径分离，不重复注册插件，不引入 Web Preflight 重置原生控件。

## Heroicons

统一使用 `components/hako-icon/hako-icon.vue`。常规操作选 `24/outline`，选中或紧凑状态选 `20/solid`，小型辅助标记选 `16/solid`。图标规格与显示尺寸分开；`size` 为像素数，默认 20。

```vue
<hako-icon name="swatch" :size="20" color="#fff" />
```

新增图标时，在 `hako-icon.vue` 中按需静态导入 `heroicons/24/outline/名称.svg?raw` 等资源，登记到 `icons` 映射，由映射推导名称类型。保留 `static/heroicons.LICENSE.txt`。不整库打包、不依赖在线图标服务。纯图标按钮由外层按钮提供可访问名称。

## 验证改动

在项目根目录执行。首次安装依赖、配置 HBuilderX 或导入微信开发者工具时参见 [README.md](README.md)。

- 前端逻辑、组件或构建配置变更：运行 `npm --prefix frontend run typecheck` 和 `npm --prefix frontend run build:mp-weixin`。
- 修改页面、样式或图标：检查微信开发者工具中的渲染、交互和分包加载；涉及跨端样式时再运行 `npm --prefix frontend run build:h5` 并查看实际页面。H5 预览不能替代微信端验证。
- 修改主题或持久化：从首页进入外观设置，切换主题，返回首页并重新打开，确认配色和选中状态一致。
- 修改后端：用 `npm --prefix backend run dev` 启动，验证受影响接口的正常和错误响应。健康检查仅证明 HTTP 服务可用。
