# dsh-net-hosts

[![npm](https://img.shields.io/npm/v/dsh-net-hosts.svg)](https://www.npmjs.com/package/dsh-net-hosts)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![platform](https://img.shields.io/badge/platform-macOS-lightgrey.svg)](#安装)

查看本机网络连接与对端主机的 DSH 插件。

它把 `lsof -i` 的套接字表整理成两件事：一个随时可以点开的**实时面板**，和一个给 Agent 用的 **`net_connections` 工具**。整个插件只读——不建立连接、不修改配置、没有遥测。数据默认只留在本机内存里（唯一的例外是模型工具，见下面的「隐私」一节）。

面板在 DSH 左侧栏里（「上下文洞察」下面的一项「**网络连接**」），点进去就是一个完整主页面，默认打开「软件」视图，直接回答「**这台机器上哪个软件，在连哪些域名**」：

![软件视图](https://raw.githubusercontent.com/Arthas1in/dsh-net-hosts/main/docs/apps.png)

## 能做什么

- **软件**（默认）：每个 App 一行，在「域名」与「主机 / IP」两列分别列出它连过的域名和真实目的 IP（经本地代理的连接会还原出真实域名，单独高亮）；连接数、域名数、**最近活动（精确到秒）**、所在网络一目了然。Chrome / Electron / 钉钉这类会把网络交给 helper 进程的 App，会按进程路径归并回宿主 App（例如 `Google Chrome Helper` 归到 `Google Chrome`），无法归并的系统进程标为「系统组件」。点一行原地展开，能看到它连过的每个 host 第一次、最后一次出现的时刻，以及一条「查看全部连接」的入口。
- **时间线**：记录连接的建立与断开，精确到秒，回答「刚才那一秒，哪个 App 连了哪个 host」。每条连接带**持续时长**——还在连的实时累加，断开时定格（例如 `12 分 05 秒`）；顶部还有一条**最近 12 小时**的新建连接分布，一眼看出哪段时间连得最密。插件启动后的第一份快照只做基线，之后最多保留 400 条；点一条可以跳到对应的连接明细。顶部还有**导出 CSV / JSON**（时间、类型、软件、进程、PID、域名、远端地址与端口、是否走代理、持续秒数）和「复制 host」——只在点下去的那一刻在浏览器里生成文件，不写盘、不上传。

  ![时间线](https://raw.githubusercontent.com/Arthas1in/dsh-net-hosts/main/docs/timeline.png)
- **关注**：点软件名后面的 ☆ 关注某个 App；它出现新域名时，面板会弹提示（授权后也会发系统通知）。
- **连接明细**：每条 TCP/UDP 套接字一行，显示状态、进程/PID、本地 → 远端地址、主机名；经本地代理的连接会显示真实目标 IP:端口与域名，并带「代理」徽标。循环连接按 `pid + 四元组` 去重，重复的 fd 合并成 `fds`。展开一行可以看端口、代理规则/链路和该主机的首次/最近时间。
- **域名·IP**：按对端聚合——连接数、已建立数、远端端口、涉及进程、首次/最近出现时间；经代理的连接按**域名**聚合，IP 收在副标题里。这是回答「这台机器总共在跟谁通信」最快的入口。直连的连接如果对上了域名线索，会带上琥珀色「线索」徽章。
- **监听端口**：只列 LISTEN 状态的端口，方便排查谁占了端口。
- 每个视图上方都有一句话解释它和别的视图的区别，不用记概念。
- 搜索（软件、域名、地址、端口）、按网络范围筛选（公网 / 局域网 / 本机）、按 TCP/UDP 筛选、点表头排序、展开行看完整信息、一键复制地址。
- **暂停**：面板右上角的 ⏸（或按 `P`，或点底部「自动刷新 · 2s」）把数据定格，顶部出现「已暂停 · 数据停在 14:52:16」；暂停状态会记住，下次打开仍是暂停。刷新时滚动位置和展开的行都不会跳。

  ![已暂停](https://raw.githubusercontent.com/Arthas1in/dsh-net-hosts/main/docs/paused.png)
- **复制**：表格里的文字可以直接拖选（选中不会触发行点击），每行末尾也有复制按钮，复制 host、IP 或整条地址。想一次拿走某个软件的全部 host？点这一行域名后面的图标，或展开后点「复制全部 host（N）」——一行一个，直接粘到别处。
- **刚断开的不会立刻消失**：某个 App 下的 host 断开后会标「已断开」保留两分钟，配合暂停足够看清「它刚才在连什么」。
- 2 秒自动刷新；页面隐藏时自动暂停；也可以手动暂停/刷新。
- 入口只有**侧边栏**一个：DSH 左侧栏的「网络连接」，点开就是完整主页面。插件不往页面里注入任何浮动按钮，也不会挡到别的东西。
- 亮色/暗色跟随系统；界面用 Shadow DOM 隔离，不会和 DSH 的样式互相污染。

| 连接视图 | 主机视图 |
| --- | --- |
| ![连接](https://raw.githubusercontent.com/Arthas1in/dsh-net-hosts/main/docs/panel-light.png) | ![主机](https://raw.githubusercontent.com/Arthas1in/dsh-net-hosts/main/docs/hosts.png) |

暗色主题：[docs/panel-dark.png](https://raw.githubusercontent.com/Arthas1in/dsh-net-hosts/main/docs/panel-dark.png)。

## 安装

需要 DSH `>= 0.2.0`，macOS（依赖系统自带的 `lsof`）。

**从 npm 安装（推荐，国内走镜像，约半秒）：**

```bash
dsh plugin --profile web add dsh-net-hosts
```

也可以在 DSH 插件市场里搜索 `dsh-net-hosts` 直接点安装。

**本地开发安装（link）：**

```bash
dsh plugin --profile web add link:~/dsh-plugins/dsh-net-hosts
```

**在 desktop profile 里手动启用：** 把包加入 `~/.dsh/profiles/desktop/package.json` 的 `dependencies`，并把 `dsh-net-hosts` 追加到 `dsh.profile.bundles` 末尾，然后在 profile 的 `node_modules` 里放一个指向本目录的软链接。重启 DSH 后生效。

安装后，DSH 左侧栏「上下文洞察」下面会出现「**网络连接**」，点进去就是完整主页面。也可以直接访问 `http://127.0.0.1:<dsh 端口>/net-hosts/` 使用独立页面。

**改了界面代码怎么生效：** 宿主每次都从磁盘读 `ui.js` 并带文件指纹，改完只需在页面上按一次 `⌘R`（Windows/Linux 为 `Ctrl+R`）刷新；面板也会在 45 秒内自动检测指纹并重载。只有改到 `lib/collect.js` / `lib/index.js` 这类宿主层代码时，才需要完全退出并重新打开 DSH（DSH 的 HMR 不替换已加载的 host 模块）。

## 模型工具

插件会把同一份数据注册成 `net_connections` 工具，Agent 可以直接调用：

| 参数 | 类型 | 说明 |
| --- | --- | --- |
| `state` | string | `all`（默认）/ `established` / `listening` |
| `scope` | string | `all`（默认）/ `public` / `lan` / `loopback`，按远端地址归类 |
| `limit` | number | 最多返回多少条，默认 40，上限 200 |
| `redact` | boolean | `true` 时隐去进程名与 PID，只留地址与主机名（不想向模型暴露「本机装了哪些软件」时用） |

返回一段文本表（摘要 + 逐行 `状态 进程(PID) 协议 本地 -> 远端 主机名`）。工具定义是手写的（只依赖 `tools.register` 的公开契约），不依赖 `@deepseek-ai/dsh-tools` 的裸包名解析，所以装在任意目录都能注册；万一注册失败只写 debug 日志，面板不受影响。

## HTTP 接口

所有接口都是同源只读 GET：

| 路径 | 说明 |
| --- | --- |
| `/net-hosts/` | 独立页面（Shadow DOM 渲染） |
| `/net-hosts/ui.js` | 面板脚本 |
| `/net-hosts/api/snapshot` | 快照 JSON；`?fresh=1` 跳过 700ms 复用窗口 |
| `/net-hosts/api/health` | `{ ok, name, version, ui }`（`ui` 是 `ui.js` 的指纹，界面据此自动重载） |

鉴权由插件自己做：Host 必须是回环地址（或 `DSH_NET_HOSTS_TRUSTED_HOSTS` / `DSHW_TRUSTED_HOSTS` 里列出的主机）、拒绝 `Sec-Fetch-Site: cross-site`、Origin 必须与 Host 一致，异常一律按拒绝处理（fail-closed）；存在 `connection` 服务时再叠加它的 `requestRejection`。403 时不返回任何内容。

## 域名从哪来（本地代理）

开着系统代理时，应用连的是 `127.0.0.1:7897`，`lsof` 只能看到这层壳；真实域名（SNI / HTTP Host）只存在于代理进程里。插件读本地 Clash 系内核的 HTTP 控制接口，用 `metadata.sourcePort` 和 `lsof` 的本地端口配对，把「应用 → 127.0.0.1:7897」还原成「应用 → www.xueqiu.com:443」。

自动发现顺序：

1. 环境变量 `DSH_NET_HOSTS_PROXY_URL`（`host:port` / `http://…` / `unix:///…`）、`DSH_NET_HOSTS_PROXY_SOCKET`；
2. Clash Verge Rev / ClashX / mihomo 的配置文件（`external-controller`、`external-controller-unix`、`mixed-port` 等）；
3. Clash Verge Rev 服务模式的特权助手 socket：`/var/run/clash-verge-service/users/<uid>/verge-mihomo.sock`；
4. 常见控制器端口 `9097 / 9090 / 9091 / 6170`。

需要 `secret` 时读配置文件，或设 `DSH_NET_HOSTS_PROXY_SECRET`。发现结果成功缓存 60 秒、失败 8 秒；控制接口不可达是常态，所有失败都静默降级，不影响 lsof 主流程。

命中代理的连接：远端地址显示真实目标 IP:端口，主机名显示域名 +「代理」徽标；展开行可以看到命中的规则、链路和代理入口（`127.0.0.1:7897`）。主机视图按域名聚合，同一域名解析出的多个 IP 收在副标题里；没有域名时仍按 PTR 兜底。`/net-hosts/api/snapshot` 里的 `proxy` 字段会告诉你用的是哪个端点、拿到多少条代理连接。

### 直连连接的域名线索（自动，不用你输入）

没走本地代理的连接，`lsof` 只能看到 IP。插件会自动做一次「三样对上」的排查，和人工查 WorkBuddy 时的思路一样：

1. 从当前**真有直连**的 App 自己的配置目录里找候选域名——`~/.<app>`、`~/.config/<app>`、`~/Library/Application Support/<App>`、`~/Library/Preferences/*<app>*`（如 WorkBuddy 的 `~/.workbuddy/failover.json` 里就写着它的 `trustedOrigins`）。只读小文本文件（≤200KB），只提取 URL 的主机名，不保存原文。
2. 用系统 DNS 把这些名字解析成 IP。
3. 和 `lsof` 实测的对端 IP 对上：**同一个 App、同一个 IP** 才对得上，才给那条连接标一个琥珀色的「**线索**」徽章，悬停能看到来自哪个配置文件。

对不上就什么都不标（不会凭 PTR 或猜测乱扣帽子）。每 60 秒自动重扫一次，缓存旧线索；扫描失败静默降级，不影响主流程。线索是「猜的」——代理拿到的域名才算确认。

## 数据从哪来

1. 执行 `lsof -nP -i -F pcnPT`（5 秒超时），解析 `p/c/f/P/n/T` 字段。
2. 过滤掉 ICMP/ICMPv6 等无端口协议，只保留 TCP/UDP；还原 lsof 对非 ASCII 进程名做的 `\xNN` 转义。
3. 反向 DNS 解析对端地址：成功缓存 30 分钟、失败缓存 10 分钟，最多 6 个并发、单次 900ms 超时，**不阻塞快照**——第一次没解析出来就先显示地址，下一轮轮询补上主机名。
4. 进程归并：优先跑 `ps -axo pid=,ppid=,comm=` 沿父进程找到所属 `.app`；`ps` 不可用或找不到时，退化为按进程名归并（`X Helper` → `X`、`com.apple.*` → 系统组件），代理连接还会用 Clash 上报的 `processPath` 兜底。
5. 时间线：每轮快照按**连接键**（协议 + pid + 本地四元组 + 远端，刻意不含 `state`，避免 SYN_SENT → ESTABLISHED 被误判成新连接）对比，新建记 `open`、消失记 `close` 并带上 `durationMs`（跳过回环地址）；内存里最多 400 条，重启插件清零。界面用 `open` 的 `ts` 实时累加「进行中」的时长，`close` 直接显示定格时长，最近 12 小时按小时聚合。若宿主主进程仍在跑旧版数据层（DSH 未重启、HMR 不替换 host 模块），界面会自己在 `sessionStorage` 里维护同一份事件：按 id 差集推导、按进程名兜底归并，`⌘R` 刷新页面不会清空；等重启 DSH 加载新版数据层后自动切换回更精确的 `ps` 归并，无需改配置。
6. 时间：数据层维护一份 host 观察表，记录每个 host 第一次和最后一次出现的时刻（毫秒）；界面显示到秒，「软件」视图里展开一行就是一张 host × 时间的小表。这份时间从插件进程启动算起，重启 DSH 会重新计时。
7. 若发现本地代理控制接口，拉 `GET /connections` 并按 `sourcePort` 合并域名（见上一节）；快照不等待它，第一次没拿到就先显示 IP，下一轮补上。
8. 快照复用窗口 700ms，避免多个视图同时刷新时重复 fork `lsof`。

## 开发

```bash
cd dsh-net-hosts
npm test
```

- `lib/collect.js`：lsof 解析、地址分类、反向 DNS 缓存、快照组装、代理连接合并（纯数据层，可单独测试）。
- `lib/proxy.js`：本地代理（Clash / mihomo）控制接口发现、`/connections` 归一化；配置、unix socket、常见端口三种发现方式，失败静默。
- `lib/client.js`：client bundle，向 DSH 注册侧边栏项与主区域面板。
- `lib/ui.js`：零依赖的 Shadow DOM 界面（软件 / 时间线 / 连接明细 / 域名·IP / 监听端口 五个视图，其中「软件」按进程聚合），暴露 `window.__DSH_NET_HOSTS_UI__.mount(target, { standalone, embedded })`；内含兼容旧宿主的客户端事件推导与按名归并兜底。
- `lib/index.js`：宿主插件，注册 HTTP 路由、注册模型工具、把 client bundle 接进侧边栏。

## 最近更新

- **0.8.0**：直连的连接会自动去找域名线索（App 自己的配置里的候选域名 → DNS → 和实测 IP 对上），界面标「线索」徽章；不用再手动输入域名。
- **0.7.1**：时间线可以导出 CSV / JSON，也能一键复制全部 host；暂停后副标题立刻显示「数据停在 …」。
- **0.7.0**：去掉页面里的悬浮胶囊，入口只保留侧边栏；`net_connections` 增加 `redact`，可以只把地址交给模型；README 补「隐私」一节。
- **0.6.4**：一次复制某个软件下的全部 host；修掉行尾复制图标被压成 6px 的问题。
- **0.6.3**：内嵌在侧边栏时 `P` 键才真正生效（以前只有弹窗模式注册了键盘监听）。
- **0.6.2**：暂停可记住、表格文字可拖选、刚断开的 host 保留两分钟、刷新不再跳。
- **0.6.0**：时间线加「持续」时长与最近 12 小时分布。

## 上架 dsh-market

dsh-market 的列表来自 [awesome-dsh-plugin](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin)：发布到 npm、再给列表提一条 `data/plugins/<owner>__dsh-net-hosts.yml`，市场里就能搜到并一键安装/更新。完整步骤见 [PUBLISH.md](PUBLISH.md)，条目模板见 [market-entry.yml](market-entry.yml)。

## 隐私

这个插件能看到的东西相当敏感（你装了哪些 App、它们在连谁），所以把「读什么、写什么、往外发什么」讲清楚。

**读什么**

- `lsof -i` 的套接字表：状态、进程名与 PID、本地/远端地址。
- 本机 Clash/mihomo 的 HTTP 控制接口（`127.0.0.1` 或 unix socket），用来把「`127.0.0.1:7897`」还原成真实域名。
- 系统解析器做反向 DNS（`dns.reverse`），把 IP 换成主机名——走你自己的 DNS 配置。
- 为了给直连找域名线索，只读地看一眼当前有连接的 App 自己的配置目录（`~/.<app>`、`~/Library/Application Support/<App>`、`~/Library/Preferences/*<app>*`），只提取 URL 的主机名（不保存文件内容、不上传）。每 60 秒重扫一次。

**不做的**

- 没有遥测、没有统计上报、没有远程配置拉取。
- 不写日志、不落盘：连接事件只在内存里（最多 400 条，重启清零）。
- HTTP 接口只有同源只读 GET；Host 必须是回环地址、拒绝跨站请求；快照接口还被 DSH 自身的鉴权挡在前面。
- 插件不往页面里注入任何浮动元素，也不改 DSH 的其它配置。

**唯一离开本机的一条路径：模型工具**

会话里调用 `net_connections` 时，工具返回值（进程名、PID、地址、主机名）会交给**当前会话配置的模型**。这不是插件偷偷外传，但确实离开了本机。不想让模型看到「本机装了哪些软件」，就加 `redact: true`：进程名与 PID 会被隐去，只留地址与主机名。

**仓库里的截图**

`docs/` 下的示意图全部是合成数据：主机名 `demo-mac`、域名 `example.com`、地址用 `203.0.113.x` / `192.0.2.x` 这类 RFC 5737 文档保留段，应用名也是假的。截图不随 npm 包发布（`files` 白名单里没有 `docs`）。

## 限制

- 非 root 运行，只能看到当前用户的进程；其他用户的连接不可见（界面底部会标注）。
- `lsof` 是 fork 外部进程，刷新间隔 2 秒已经足够；不建议把间隔调到 1 秒以下。
- 反向 DNS 依赖本机 DNS 配置，没有 PTR 记录的地址会显示 `—`。
- 域名依赖本地代理（Clash / mihomo）的控制接口；没开代理、控制接口不可达，或使用的是其他代理软件时，只能看到 IP。
- 域名只覆盖「应用 → 本地代理」这一段能对上的连接；代理自身的出站连接、直连流量仍按 IP 展示。
- 进程归并依赖进程名与父进程路径。像 WebKit 的 `com.apple.WebKit.Networking` 这种系统网络进程，系统层面没有「它属于哪个 App」的信息，只能显示为「系统组件」——钉钉里打开的网页走的就是它。
