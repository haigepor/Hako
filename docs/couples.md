# 双人空间接口

小程序登录后，先请求 `GET /api/couples/current`。未配对时返回 `{"space":null}`；已配对时返回 `{"space":{...}}`。仅当 HTTP 请求成功且 `space` 为 null 时展示未配对页面。

所有路径以下均相对 `/api/couples`，使用各自登录得到的签名 Bearer 凭证，发送 JSON 请求体。未登录、会话失效或账号被禁用返回 401。

## 邀请另一半

1. A 调用 `POST /invitations`，提交 `{}`。201 返回 `invitationId`、六位字符串 `code` 和 `expiresAt`。邀请码有效期 24 小时，保留前导零，只在生成时返回。重新生成会立即替换原码，页面刷新不要自动换码。
2. B 输入邀请码，调用 `POST /invitations/preview`，提交 `{ code }`。200 返回 `invitationId`、`expiresAt` 和 `inviter: { nickname, avatarUrl }`。预览不建立关系。
3. B 核对邀请人后，调用 `POST /invitations/accept`，提交 `{ code, invitationId }`。使用刚才预览得到的 ID，避免在换码后接受另一份邀请。201 直接返回新空间。双方发出的邀请同时作废。提交结果不确定时先查询 `/current`。
4. A 可在对方接受前调用 `DELETE /invitations/{invitationId}` 撤销，无请求体。成功返回 `{"revoked":true}`。

每个账号每分钟最多 10 次生成、预览或接受请求，三者共用额度。不要在日志中记录邀请码或会话凭证。

## 读取与修改

`GET /{id}` 返回本人当前的双人空间。双方看到同一纪念日和配对时间，各自只看到对方的公开资料与自己的设置。示例：

```json
{
  "id": "b7435482-16a2-42b3-84dc-9f57c87a31cb",
  "pairedAt": "2026-12-19T10:00:00.000Z",
  "anniversary": null,
  "daysTogether": null,
  "partner": { "userId": "partner-id", "nickname": "小满", "avatarUrl": null },
  "settings": { "partnerAlias": null, "notifyMenu": true, "shareTaste": false }
}
```

| 操作 | 请求 | 规则 |
| --- | --- | --- |
| 修改共同纪念日 | `PUT /{id}/anniversary`，`{"anniversary":"2025-06-01"}` | 双方均可修改。按北京时间计算，纪念日当天为第 1 天；传 null 清空。 |
| 修改本人设置 | `POST /{id}/settings`，例如 `{"partnerAlias":"阿屿","shareTaste":true}` | 只提交变化项。称呼限 1–32 字，null 清空。旧版订单提醒 `notifyMenu` 默认开，口味共享 `shareTaste` 默认关。 |
| 解除关联 | `POST /{id}/unlink`，`{"confirm":true}` | 任一方确认后返回 `{"unlinked":true}`。两个账号仍可使用，双方立即失去旧空间的读写权限。 |

纪念日和个人设置修改后返回完整空间。`shareTaste` 控制另一半通过 `GET /{id}/partner/taste` 读取我的[口味、忌口和备注](kitchen.md)。`notifyMenu` 仅供旧版订单使用，V5 共享菜单不订阅菜谱确认提醒。操作必须携带页面加载时的空间 ID，避免旧页面误改新关系。重新配对生成新 ID，不继承旧空间的纪念日或个人设置。

## 异常处理

| HTTP | error | 处理 |
| --- | --- | --- |
| 400 | invalid_request / future_anniversary | 校验字段、日期和操作确认 |
| 404 | invitation_invalid | 邀请无效、已过期、已被使用或已撤销，请对方重新发起 |
| 404 | couple_not_found | 无权访问或已解除，重新查询当前关系 |
| 409 | self_invitation / already_paired | 不能自己邀请自己，每个用户只能加入一个有效双人空间 |
| 429 | invitation_rate_limited | 等待当前限流窗口结束再试 |
| 503 | invitation_unavailable | 暂时无法分配邀请码，稍后重试 |

## 本地回归

按[账号接口联调](auth.md#测试)设置本机测试库与 OpenSSL 后，在 `backend/` 运行 `node --test test/couples.test.ts`。测试使用隔离的 PostgreSQL schema 和本地 TLS 邮件收件服务，分别注册并验证账号，通过 HTTP 请求实际服务。
