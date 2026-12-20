# V5 双人厨房 · 共享菜单与买菜清单

点「＋」就将菜品加入当天菜单。对方看到「我也想吃」，点一下，两个人的意愿合在同一行，份量保持不变。菜单无需提交、接单或标记完成。

## 打开和同步

先取 `GET /api/couples/current`。下文 S 是 `/api/couples/{spaceId}`，M 是 `S/menus/{mealId}`。操作使用本人签名 Bearer。未配对只显示本机菜单，不复用旧空间 ID。

1. 页面可见时先取 `GET S/meal-sync` 的 revision，再 `POST S/menus`，传 `{"mealDate":"2030-01-05","slot":"dinner","shared":true}`。默认北京时间今天，两人用餐。切换日期打开对应菜单，不挪动原菜单。保存返回的 id、version。
2. 用 `GET S/meal-sync?after=12` 等待下一次变更（最长 10 秒）。收到不同 revision 后按当前页面重读菜谱和 `GET M`。断线保留上次成功的游标，5 秒后重连。首次获取游标失败也尝试读取快照，并提示重连。空间 revision 与单份菜单 version 不通用。页面隐藏停止监听，解除配对清除旧数据。
3. 相同日期和餐次只有一份可编辑菜单。共享菜单返回 shared=true，存储状态沿用 draft。跨过北京时间零点后自动只读，非空菜单进入历史；旧页面继续写入返回 409 `menu_closed`。无需定时任务。
4. 除首次加入外，编辑使用 version；版本冲突重读菜单。份量、口味和留言只提交改过的字段；如果变动与本次编辑无关，按最新版本重试一次。未登录返回 401，非成员、已解除或跨空间 ID 返回 404。

## 选菜和留言

| 操作 | 请求与行为 |
| --- | --- |
| ＋ 或我也想吃 | `PUT M/items/{dishId}` 默认传 `{}`。重复点或超时重试不加份。双方同时添加同一道菜返回 person=both。每餐最多 30 道菜。 |
| 份量与本次口味 | `POST M/items/{dishId}`，例如 `{"version":3,"portions":2,"tags":["少油"],"note":"不放葱"}`。份量为 1–99，口味只允许修改自己的。标签最多 8 项、每项 12 字，「原味」与其他标签互斥，备注最多 40 字。 |
| 记住偏好 | 首次加入或调整时可传 tags、note、remember。明确的本次口味优先，否则加入时继承本人的菜品记忆。remember 为 true 保存、false 清除、省略不改变。「记为我的下次口味」默认关闭，临时调整不会替换偏好。可在菜品详情的「修改」里清除偏好，已加入菜单的口味不随之清空。本人通过 tags/note，另一方通过 partnerTaste 展示。个人资料和旧私人备菜笔记不自动共享。 |
| 取消想吃 | `DELETE M/items/{dishId}?version=4` 仅取消本人的选择。最后一人取消才移除整行并重算食材。 |
| 留一句话 | `POST M/message`，传 version、message（最多 100 字，空串清除）。每份菜单共享一条留言。同页切换日期保留各自未提交的内容；双方同时修改时需明确选择「保留我的」或「采用新版」。 |

## 买菜清单

双方默认读写同一份 groceries。食材按名称及归一化单位合并，千克换算为 g、升换算为 ml，「个」和「克」分开。每行保留来源 sources、总需求 amount、本餐增减量 extra、已备数量 prepared、勾选状态 bought 及用量变化 needsReview。

`POST M/groceries` 带当前 version 和 action：

| action | 字段 | 规则 |
| --- | --- | --- |
| add | `ingredient:{name,amount,unit}`、`merge:true` | 底部直接输入，仅与可见的同名同单位食材累加。移除后重新输入按新数量计算，只有撤销才恢复旧用量和采购进度；省略 merge 的旧调用仍会收到合并确认错误。 |
| edit | id、ingredient | 原位改本次总需求，不改菜谱。extra 可为负数，当需求被完全抵消时显示「本次不用买」。 |
| check | id、bought、expectedAmount | 目标存在且总需求与看到的数量相同，才允许跨版本勾选。不同食材可以并发操作。已备 8 个改为共需 12 个时只差 4 个，其他行勾选不变。 |
| remove、restore | id | 左滑移除本餐食材，可撤销。菜谱行和手动行均可操作。 |

`GET M/groceries?view=pending` 返回实际缺额，view=all 返回总需求。progress 按种类计数；空清单或 missingRecipes 非空不显示已备齐。

## 历史和美食记录

- `GET S/menus/history?offset=0&limit=20` 按日期倒序返回非空的过日共享菜单和旧版已完成、待确认、已接单菜单。每餐返回餐次 slot，每道菜返回份量 portions。旧版未完成仅回看。菜谱后续改名或删除不改写历史。
- 「再吃一次」调用 `POST M/repeat`，传目标版本 version 和来源 orderId。使用当前配方、原份量和本人适用的口味，保留目标手动食材，不复制留言、分工或采购进度。目标已有菜返回 409，来源菜品隐藏或删除返回 404，整次不写入。
- 「记录这顿饭」用 orderId 关联当天或过去的非空共享菜单、旧版已完成的一餐。从历史菜单补记会带入用餐日期。关联时传 orderSelection 核对菜品；发生变化返回 409 `menu_selection_changed`，保留内容并重新选择。首次保存即保留菜单快照，后续改菜不改变原记录。计划本身不算吃过。详见[美食记录](records.md)。

## 从旧版升级

迁移 `017_shared_menus.sql` 在原表上升级未提交的晚餐，保留 ID、选菜、用量与勾选，清理这些草稿未触发的菜谱确认授权。旧订单、历史记录及原关联保持原状。新客户端不再订阅 71610，已发出的旧链接可按 mealId 打开。共享菜单不能提交或通过旧版排期接口修改。

旧版非共享菜单仍保留以下 HTTP 契约，以便旧客户端处理原有订单（O 为 `S/orders/{mealId}`）。不带 shared 的请求打开同日已升级菜单时仍返回共享菜单。

确认时只发送所选模式的字段。以下都是 `POST M/submit`：

| 选择 | 示例 | 结果 |
| --- | --- | --- |
| 我自己做 | `{"version":6,"mode":"self","privateNote":"提前泡豆子"}` | 直接 accepted。对方能看菜和进度，看不到私人笔记 |
| 请对方做 | `{"version":6,"mode":"partner","message":"今晚我洗碗"}` | pending，等对方接单 |
| 一起做 | `{"version":6,"mode":"together","tasks":{"initiator":"切菜","partner":"炒菜"}}` | pending，等对方接受邀请，可另传 message |

留言和私人笔记上限各 100 字，分工每人 40 字。客户端不传发起人、主厨用户 ID。原发起人用完全相同的提交正文重试只返回原订单；不同提交返回 409 `menu_submitted`。订单号就是菜单 ID。已提交的菜名、食材、烹饪步骤、份数和备注固定；厨房中改配方只更新草稿，隐藏或删除菜品会从草稿移除。历史封面 ID 不授予额外图片读取权，图片失效时显示占位图。

完成后可以从[美食记录](records.md)关联这顿饭，使用订单 ID 回看双方写下的记录。记录与订单独立，删除记录不影响点菜历史。

### 如何响应订单

`GET O` 返回本人可用的 `actions`。用 `POST O/actions` 提交，例如 `{"version":7,"action":"accept"}`。不要根据菜品创建人或空间 owner 身份推断权限。

| 当前状态 | 谁可以操作 | 结果 |
| --- | --- | --- |
| pending | 发起人 withdraw | withdrawn，撤回 |
| pending | 收件人 accept 或 decline | accepted 或 declined |
| 请对方做，待接单 | 主厨 propose，另传 `"time":"19:15"` | 仅填写 proposedTime；原 serveTime 不变 |
| 时间协商中 | 发起人 agree、keep 或 withdraw | 同意新时间、保留原时间或撤回；时间定下后仍需主厨接单 |
| accepted | 主厨 complete，一起做时双方均可 | completed |

不能用一个版本同时接单和撤回。先成功的操作生效，另一端重读详情。无权执行的动作返回 403。已完成、撤回、婉拒的清单只读。

`GET S/orders` 返回 total 和 items，按提交时间倒序。支持 `group=pending|active|ended`、mealDate、slot、`initiator=me|partner`、`chef=me|partner|together`、offset 和 limit（默认 20，上限 50）。待处理以详情 actions 区分轮到谁，时间协商看 proposedTime。

## 本地验证

按[账号接口联调](auth.md#测试)配置隔离测试库，在 backend 下运行 `node --test test/meals.test.ts test/shopping.test.ts test/records.test.ts`。用微信开发者工具核对一键添加、双方意愿、取消、跨日切换、差额、移除撤销、历史复点和草稿发布。
