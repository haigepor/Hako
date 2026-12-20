# 纪念日

从「百宝箱」进入「纪念日」。在「第一个重要的日子」页面，点「设置恋爱日期」或「添加生日或纪念日」。已有日子时，点列表右上角「＋」继续添加纪念日、生日或倒数日。

在「地点」中选择微信地图上的点，保存后两人在详情中都能打开该地点。只有点击选点时才调用 `uni.chooseLocation`，不读取通讯地址或持续定位；取消选点不改原值。上传的封面通过 `purpose=date` 绑定本空间私有图片。

- 「在一起的日子」来自情侣空间，不必另建。当天为第 1 天。点击恋爱周年详情中的「恋爱里程碑」设置 520、1000、1314 天的展示；首页只列出最近一个已开启且未过去的里程碑。
- 公历日期按北京时间计算。每月、每年重复都从起始日推算，目标月没有这一天时取月末，例如 1 月 31 日之后是 2 月末，再下一次是 3 月 31 日。不重复且已过期的日子可在「已过去的日子」中查看。
- 纪念日、生日、倒数日分别使用纪念日、生日、日程模板。选择提醒时间后，点「去授权」接收本次微信提醒。提醒只发给本人，下一次重复需重新授权。未授权或模板不可用时，日子仍然保留。更改类型、日期、重复规则，关闭里程碑或归档日子会取消双方原有的待发提醒；恢复日子时可以重新设置个人提醒。
- 可关联同一空间的行程。行程改期不影响纪念日；删除行程只解除关联。当天在详情点击「记录这一天」，记录发布到「我们的日常」。删除纪念日不删除已发布的日常或旅行。

## 接口联调

先按项目流程执行迁移（`013_dates.sql` 依赖行程表，提醒依赖 `014_reminders.sql`）。以下接口以 `/api/couples/:id/dates` 为前缀，使用登录凭证。空间成员共享日期和行程，只有本人可读取或更新自己的提醒。

| 方法与相对路径 | 用途 |
| --- | --- |
| GET 根路径 | 返回 `today`、置顶优先的 `items`、`past`、`archived`、`milestones`；`eventDate` 是本次日期，`days` 为与今天相差的天数，`dueAt` 是本人待发提醒的时间或 null。 |
| POST 根路径 | 创建日子，返回 201 和新条目。 |
| POST `/:dateId` | 提交 `version` 和变化字段。用 `archived` 归档或恢复，`tripId` 关联旅行或传 null 解除，`enabled` 切换里程碑。版本冲突返回 409。 |
| PUT `/:dateId/reminder` | 提交 `version`、`eventDate`、`advance`（提前 0–365 天，null 取消）、`time`（北京时间 HH:mm）。过期时间返回 400。 |
| GET `/:dateId/records` | 查询关联的公开日常。创建记录时在原记录请求体附上 `dateLink: {dateId, day}`，限制为当天，校验失败整个发布回滚。 |
| DELETE `/:dateId?version=1&confirm=true` | 删除自建日子。恋爱周年和里程碑由空间日期维护，不能在这里删除。 |

新建示例：

```json
{
  "title": "海边看日落", "kind": "countdown", "startDate": "2027-05-20",
  "cadence": "once", "cover": "map", "coverImageId": null, "pinned": false,
  "location": { "name": "深圳湾公园", "address": "滨海大道", "latitude": 22.52, "longitude": 113.98 }
}
```

`location` 可为 null，选点使用 GCJ-02 经纬度。自动生成的 `dateId` 为 `love`、`mile-520`、`mile-1000`、`mile-1314`，自建日子使用 UUID。小程序消息可打开 `/subpackages/dates/index?dateId=...`。

在 `backend/` 下执行 `node --test test/dates-calendar.test.ts test/dates.test.ts`。接口用例需要本地 PostgreSQL 测试库、`TEST_DATABASE_URL` 和 OpenSSL；真实微信授权与送达须在已绑定微信、已配置对应模板的小程序中核对。
