# 服务器监控

在管理后台选择「服务器监控」，点指标卡切换 CPU、内存、系统盘或网络趋势。可查看最近 1 小时、24 小时和 7 天，时间按北京时间显示。折线图用鼠标、触摸或方向键读取具体采样值。

- 点「容器」按内存或 CPU 排序，查看 Hako、Playra 和监控自身的用量、各容器运行时长和重启次数。宿主机使用 systemd 管理的 cgroup v2。内存扣除非活跃文件缓存，CPU 以单核为 100%，新容器采满两次才显示 CPU。Playra TURN 没有健康探针，只报告运行状态。
- 点「系统服务」查看 8 个关键单元，云盾另查 AliYunDun 和 AliYunDunUpdate 两个进程。其他失败的系统服务按数量预警。
- 点「数据库备份」核对 Hako PostgreSQL 最近任务、下次计划和近 7 天的本地文件。巡检用 `pg_restore --list` 验证归档目录，按文件名、大小及写入时间匹配 OSS 回读日志。「未确认」表示没有匹配的回读证据。最新备份超过 26 小时、目录不可读、回读未确认或任务持续超过 1 小时会触发预警。完整恢复演练仍需在隔离库完成。
- 点「Docker 清理」看下次计划和 90 天内最近 12 次任务。按 systemd 任务 ID 汇总构建缓存与悬空镜像回收量。系统盘变化是任务前后可用空间之差，包含其他进程同期写入；没有采集的历史记录不补零。清理失败或未安排下次任务时预警。
- 主机每 30 秒巡检。超过 90 秒没有新结果时提示中断，已有告警不会因失联而自动恢复。主机事件和资源事件分别保留近 7 天最近 50 条及仍未恢复的告警。
- 每 10 秒采样。CPU 不计空闲与 I/O 等待；内存使用率按 MemAvailable 计算；磁盘按已用 /（已用 + 非特权可用）计算；eth0 包含内网流量。近一小时保留每分钟数据，较早记录合并至 10 分钟，磁盘取区间末值，其他指标取均值。历史峰值按图中采样点计算。
- CPU 达到 85% 或可用内存低于 300 MiB 持续 5 分钟时预警，系统盘达到 75% 立即预警。恢复后记录结束时间。采集器在页面关闭后仍运行，保留近 7 天最近 50 条记录及未恢复的预警。
- 桌面提醒须单独启用并保持后台标签页登录，浏览器限制后台计时器时可能延迟。在其他管理模块每 30 秒检查一次。采样过期 45 秒或请求失败时页面提示数据不可用。关闭浏览器后预警和恢复仍由采集器记录，在服务器监控目录运行 `docker compose logs --since 24h collector` 查看当前容器的日志。

## 部署

从仓库根目录使用 Node.js 24 和已有后端 TypeScript 工具：

```powershell
node --test ops/server-monitor/metrics.test.ts
backend/node_modules/.bin/tsc --target es2022 --module esnext --moduleResolution bundler --strict --skipLibCheck --outDir "$env:TEMP/hako-monitor" ops/server-monitor/panel.ts
```

1. 将编译的 panel.js、collector.ts、metrics.ts、health.ts、host-checks.py 和 compose.yaml 放到主机 /srv/services/hako-monitor。目录和脚本由 root 管理。在该目录执行 `install -d -m 0750 -o 10001 -g 33 data` 和 `install -d -m 0750 -o root -g 33 host`，确保 data 位于系统盘，GID 33 为 Nginx 工作组，网卡为 eth0。将两个 hako-*.timer 和配套 .service 安装到 /etc/systemd/system，执行 `systemctl daemon-reload` 和 `systemctl enable --now hako-host-checks.timer hako-docker-clean.timer`。先确认 host/checks.json 已更新。宿主机使用 Python 3、systemd、Docker CLI 与 pg_restore；容器复用 node:24-bookworm-slim，仅挂载只读巡检结果，无网络、无 Docker 套接字。
2. 首次部署可在 data/bootstrap.sar 放入本机 `sadf -d -U /var/log/sysstat/saDD -- -u -r -n DEV` 的输出，按日期拼接并授予采集器只读权限。启动后确认 history.json 正常，再移除导入文件。旧数据没有磁盘占用，图中留空。
3. 在独立目录执行 `docker compose up -d --wait`。更新挂载的 TypeScript 文件后仅重建本采集容器（加 `--force-recreate`）。保留 data 目录。
4. 首次部署将 [Nginx 示例](monitor.nginx.conf.example) 复制为主机监控目录下的 `monitor.nginx.conf`。将 `proxy_pass` 中的 `hako_admin_session` 换成现有管理员登录服务的内部上游名称或回环地址及端口，保留 `/login/status` 路径。确认已有 `hako_admin` 限流区，在后台 HTTPS server 内包含 `include /srv/services/hako-monitor/monitor.nginx.conf;`，执行 `nginx -t` 后平滑重载。页面需先加载已有的 admin.js 并保留 HTML 结束标签。监控只读接口校验管理员会话；未登录且携带 X-Hako-Admin: 1 的请求应返回 401。登录后打开 /#server 确认实时数值更新和历史折线。
5. 升级前保留现有脚本、采集器源码、Compose、panel.js 和 systemd 单元。先更新主机巡检和清理单元并确认 host/checks.json 包含 backup.history 和 cleanup，再单独重建 collector，待 data/live.json 出现新字段后原子替换 panel.js。回退时按相反顺序恢复，并在还原单元后执行 `systemctl daemon-reload`。保留 data 和原有鉴权配置。

## 主机运维

- Docker 每周日北京时间 04:30 清理超过 72 小时未用的构建缓存和创建超过 7 天的无标签悬空镜像。发版前请为回滚镜像打标签。清理保留所有标签，不操作容器、卷或网络。查看 `journalctl -u hako-docker-clean.service`；停用执行 `systemctl disable --now hako-docker-clean.timer`。
- Ubuntu 自动更新触发云盾单实例冲突时，将 hako-aegis.conf 安装到 /etc/needrestart/conf.d/，用 `needrestart -r l` 核对只延后该服务的自动重启。安排维护窗口重启主机以加载更新后的系统库。若核心进程缺失或云端离线，按阿里云云安全中心的客户端排查流程处理。
