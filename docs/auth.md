# 账号接口联调

直接请求 Node.js API 即可。Node 24、PostgreSQL 16，认证框架为 [Better Auth](https://github.com/better-auth/better-auth)。迁移 001 建立认证表，002 添加身份唯一约束和邮件限流，003 新增资料、家庭和成员表，004 新增图片资源表，005 增加双人空间和邀请。已有库直接执行增量迁移，不要覆盖已执行的 SQL。

## 小程序调用

在页面的 `<script setup lang="ts">` 中引入 `useAuthStore`。小程序启动时已调用 `restore()`，用线上 `GET /api/users/me` 校验本机会话。用 `auth.busy` 禁止重复提交，`auth.signedIn` 判断资料是否加载成功，`auth.user` 取得当前用户。

```ts
import { useAuthStore } from '@/stores/auth'
import { ApiError } from '@/api/request'

const auth = useAuthStore()

async function signInWithWechat() {
	try {
		return await auth.loginWechat()
	} catch (error) {
		if (error instanceof ApiError && error.code === 'WECHAT_NOT_BOUND') {
			// 让用户选择登录已有账号，或确认创建新账号。
			return null
		}
		throw error
	}
}
```

每次调用都要等待上一步完成。验证码通过邮件发送，密码和验证码只在提交时传入，不写入本地缓存。

| 用户操作 | 调用顺序 |
| --- | --- |
| 邮箱注册 | `registerEmail({ username, email, password })` → `verifyEmail(email, otp)` → `loginPassword(email, password)`。重发调用 `resendVerification(email)` |
| 账号登录 | `loginPassword(account, password)`，account 可填用户名或邮箱 |
| 已有账号绑定微信 | 验证邮箱并登录后调用 `bindWechat()` |
| 微信新用户绑定邮箱 | 用户确认新建后调用 `loginWechat(true)` → `requestEmailBinding(email)` → `bindEmail({ email, username, password, otp })` |
| 退出 | `logout()`，即使服务端请求失败也清除本机登录状态 |

两种绑定都会重新读取资料，确认 `userId` 未变。用 `emailVerified`、`hasPassword`、`wechatBound` 判断绑定状态。出现 `SESSION_NOT_FRESH` 时用原方式重新登录；账号已被占用时不要自动合并。

业务请求由 `frontend/api/request.ts` 统一处理，传入相对 `/api` 的路径和响应解析函数。默认携带签名 Bearer；登录和公开请求不发送旧凭证。只有 `set-auth-token` 响应头可更新凭证。受保护接口确认会话失效时清除本机状态。网络错误保留凭证，可用 `auth.hasSession` 判断是否可以重试 `restore()`。遇到 `DOMAIN_NOT_ALLOWED` 时检查[微信合法域名](architecture.md#服务器与联调)。

## 本地准备

1. 在项目根目录执行 `npm ci --prefix backend`。从 `backend/.env.example` 新建本机 `backend/.env`。不要提交或发送该文件。
2. `DATABASE_URL` 指向独立 PostgreSQL 库；`BETTER_AUTH_SECRET` 用密码管理器生成至少 32 字节的随机值，固定保存。开发时将 `BETTER_AUTH_URL` 设为 `http://127.0.0.1:3100`，线上使用 `https://api.haioup.top`。直连保持 `TRUST_PROXY=0`。
3. 邮箱使用隐式 TLS SMTP，默认 465 端口。填写 `SMTP_HOST`、`SMTP_USER`、`SMTP_PASSWORD` 和已验证的 `SMTP_FROM`。微信登录独立使用 `WECHAT_APP_ID`、`WECHAT_APP_SECRET`。
4. 执行 `npm --prefix backend run migrate`，再执行 `npm --prefix backend run dev`。访问 `GET /api/ready` 确认认证表与业务表已就绪。该检查不会调用微信或发送邮件。
5. 本地调试可设 `API_DOCS=1`，重启后访问 `/api/docs/`。登录后在 Bearer 认证框填写 `set-auth-token` 的值。

## 测试

有本地 PostgreSQL 和 OpenSSL 时，设置 `TEST_DATABASE_URL` 指向允许建 schema 的本地测试库，运行 `npm --prefix backend test`。测试自行启动 HTTP 服务和本地 TLS SMTP 收件服务，用独立 schema 测试注册、登录、验证码、重置、撤权、禁用。不会向真实邮箱发信。

要同时验证两个绑定方向，用微信开发者工具打开对应 AppID 的小程序并开启自动化端口。配置 `backend/.env` 的微信参数，设置 `TEST_WECHAT_PORT` 为该端口，确保 Node 可加载 `miniprogram-automator`（本次使用 0.13.0，独立安装时将 `NODE_PATH` 指向其所在的 `node_modules`）。再执行同一测试命令。两组测试各用一个独立 schema，调用真实的 `wx.login` 和后端接口，退出后重新登录并比对用户 ID。未设置端口时跳过这两组。

下面的路径均相对 `/api/auth`，除 GET 外使用 POST JSON。命令行请求带与 BETTER_AUTH_URL 一致的 Origin；小程序由微信设置 Referer。登录后读取响应头 `set-auth-token`，原样放入后续请求的 `Authorization: Bearer <签名令牌>`，响应中如有新令牌则替换。不要把响应里的裸 token 当签名令牌。

| 操作 | 路径 | 字段 |
| --- | --- | --- |
| 注册并发码 | /sign-up/email | name、username、email、password（12–128 位） |
| 验证注册邮箱 | /email-otp/verify-email | email、otp |
| 密码登录 | /sign-in/username 或 /sign-in/email | username 或 email，及 password |
| 发送验证码 | /email-otp/send-verification-otp | email、type（sign-in 或 email-verification） |
| 已有账号验证码登录 | /sign-in/email-otp | email、otp |
| 请求重置、确认重置 | /email-otp/request-password-reset、/email-otp/reset-password | 前者 email；后者 email、otp、password |
| 当前用户、退出 | GET /get-session、/sign-out | 退出传空对象；匿名会话返回 null |

用户名、密码和邮箱属于同一个账号。用户名为 3–32 位英文字母、数字、下划线或点，登录不区分大小写。注册发码后需验证邮箱才能使用密码登录；邮箱验证码登录不会单独创建用户。验证码有效期 5 分钟，最多尝试 5 次。同一邮箱每分钟最多一次、每小时最多六次。重置密码后重新登录。

## 小程序微信快捷登录

每次调用前重新执行 [wx.login](https://developers.weixin.qq.com/miniprogram/dev/api/open-api/login/wx.login.html)，只将一次性 code 发给后端。后端通过 [code2Session](https://developers.weixin.qq.com/miniprogram/dev/server/API/user-login/api_code2session.html) 获取当前 AppID 下的 OpenID，不接收客户端指定的身份，不向客户端返回微信 session_key。

1. `/wechat/login` 传 `{ "code": "本次凭证" }`。已绑定则建立会话；首次返回 401、WECHAT_NOT_BOUND。
2. 已有账号：完成邮箱验证并登录后，10 分钟内带上会话向 `/wechat/bind` 提交新 code。不要先用微信另建用户；微信已绑定其他用户时返回 409，不自动合并。
3. 新用户：确认新建后重新取 code，向 `/wechat/login` 传 code 和 `register: true`。微信账号使用随机的 @wechat.invalid 内部标识，不可收信。emailVerified 为 false 时不展示此地址。
4. 微信先注册：登录后 10 分钟内，带上会话向 `/email-otp/request-email-change` 提交 `newEmail` 申请验证码，再向 `/email-otp/change-email` 一次提交 `newEmail`、`otp`、`username`、`password`。使用尚未注册的邮箱。验证通过后在原微信用户上添加账号密码，任一写入失败会整体回滚。

登录设备页先读 `GET /get-session`，再用 `GET /list-sessions` 区分当前设备和其他设备。返回 403 `SESSION_NOT_FRESH` 时，用户确认退出并重新登录后再查看设备；不要反复重试原会话。

绑定成功后，分别使用用户名密码、邮箱密码、微信登录。每次通过 `GET /get-session` 读取 `user.id`，应与绑定前的 ID 相同。

## 更换登录方式

已验证邮箱并设置密码的用户在「账号安全」操作。以下均为登录后 10 分钟内的 POST 请求，路径相对 `/api/auth`。更换成功后所有会话失效，重新登录并核对用户 ID、空间和资料。

- 更换邮箱：向 `/email-otp/request-email-change` 提交 `newEmail`，收到新邮箱验证码后向 `/email-otp/replace-email` 提交 `newEmail`、`otp`、当前 `password`。用户名和密码不变。
- 更换微信：在新微信中用原账号密码登录，向 `/wechat/replace` 提交本次微信登录的 `code` 和当前 `password`。新微信已绑定其他用户时返回 409。更换后清除原微信尚未完成的提醒任务，需要在新微信重新订阅。

## 意见反馈

登录后 POST `/api/users/me/feedback`，传 `clientId`（每次新提交生成 UUID）和 `content`（非空，最多 500 字）。反馈归提交人，不在双人空间共享。首次提交返回 201 和 `id`，断网重试使用相同的标识及内容，返回 200 和原编号。同一标识更改内容返回 409；每个用户一小时最多新增 5 条，超限返回 429。数据库需先应用迁移 `016_user_feedback.sql`。

## 个人资料与家庭

以下是完整路径，使用登录响应头中的签名令牌发送 `Authorization: Bearer <签名令牌>`。未登录、已退出或被禁用返回 401。用户身份取自会话，不接受客户端在正文中指定用户或角色。

| 请求 | 用途 |
| --- | --- |
| GET `/api/users/me` | 获取本人资料、平台角色、邮箱验证状态及登录方式 |
| PATCH `/api/users/me` | 更新昵称、生日、头像或简介，返回更新后的完整资料 |
| GET `/api/families` | 列出我所在的家庭及各自的角色 |
| POST `/api/families` | 提交 `{"name":"周末厨房"}`，返回 201 和创建人的家庭角色 `owner` |
| PATCH `/api/families/{familyId}` | 提交新 `name`，仅限该家庭的 `owner` 或 `admin` |
| GET `/api/families/{familyId}/members` | 仅家庭成员可读，返回用户 ID、昵称、头像和家庭角色 |

修改本人资料时至少提交一项。下面的请求保留原头像：

```json
{
  "nickname": "阿海",
  "bio": "周末学做饭"
}
```

生日 `birthday` 使用 `YYYY-MM-DD`，不能晚于北京时间今天；传 null 清空。生日只返回给本人。口味、忌口和授权见[双人厨房](kitchen.md)。

昵称最多 32 个字符且不能全为空白，简介最多 200 个字符。传 `bio: null` 或 `avatarImageId: null` 可清空对应字段。注册时不传图片，登录后按[头像直传流程](images.md)提交本人已处理完成的 `avatarImageId`。旧的 `avatarUrl` 参数仍可用于同一资源的主图地址或清空，不能与 ID 同传。历史头像可继续读取，任意拼接的 CDN 地址不能再写入。用户名、邮箱、密码和角色不能通过资料接口修改。

资料中的 `userId` 对应会话的 `user.id`。`hasPassword` 和 `wechatBound` 表示已设置的登录方式。微信用户未绑定真实邮箱时，`email` 返回 `null`。

家庭名称最多 40 个字符。家庭角色和平台角色独立。家庭不存在或当前用户无对应权限时均返回 404。上述接口只管理普通家庭。情侣配对、纪念日和解除关联使用[双人空间接口](couples.md)。

## 角色

默认 member，operator 增加图片审核权限，admin 可管理账号。图片权限是供后续接口使用的声明，仍需在图片接口检查归属。首个管理员须由数据库管理员核实已验证用户后按唯一 ID 更改 `"user".role`，不可从注册接口指定。

管理员通过 GET `/admin/list-users` 查询；`/admin/set-role` 接收 userId 和 role（member 或 operator）；`/admin/ban-user`、`/admin/unban-user`、`/admin/revoke-user-sessions` 接收 userId。禁用后现有会话失效。
