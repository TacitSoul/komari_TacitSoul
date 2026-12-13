# komari_TacitSoul

Tacit Soul 是 [Komari](https://github.com/komari-monitor/komari) 的第三方监控主题，提供节点资源监控、网络流量展示和节点上报历史，支持桌面与移动端访问。

当前正式版 [v1.0.7](https://github.com/TacitSoul/komari_TacitSoul/releases/tag/v1.0.7) · [MIT 许可证](LICENSE) · [版本说明](RELEASE-NOTES.md)

[在线演示](https://agent.tacitsoul.com/) · [下载主题](https://github.com/TacitSoul/komari_TacitSoul/releases/latest) · [界面预览](#效果展示)

![动森地球视图](docs/screenshots/island-globe.png)

*动森地球视图使用合成测试数据。点选地区标记后才显示对应节点。*

## 主要功能

- **节点视图**：地球、矩阵、卡片、表格和可用性五种展示方式。
- **资源监控**：CPU、内存、磁盘使用率及实时上下行速率。
- **网络统计**：延迟、丢包、流量统计，支持独立目标与多线路监测。
- 可用性页按历史采样展示节点上报情况，分开标注尚未接入、上报完整和记录不足。
- 节点列表支持管理员配置的分组、排序和大列表虚拟滚动。
- 「默认」和「动森」都沿用 Komari 后台设置的站点图标。
- **多语言**：简体中文、繁体中文和 English。

## 首页监测目标

先在 Komari 的 Ping 任务中指定执行节点。打开主题设置中的「多线路监测」，按顺序选好矩阵的三条默认线路。可按节点单独调整目标与顺序。

卡片与表格共用单独指定的目标。未指定时沿用矩阵第一条线路。指定目标没有样本时，保留目标并显示缺测状态。按延迟或丢包排序时，如果超过一半已配置节点使用同一目标，其他目标的节点排在后面。

## 主题和明暗

在右上角的「主题」菜单中选「默认」或「动森」，再从「明暗」中选择「日间」「夜间」或「按本地时间」。切换主题时保留明暗选择。点击太阳或月亮可直接切换日夜。按本地时间切换时，浏览器当地 06:00 起为日间，18:00 起为夜间。动森的灯塔场景也会随时间变化。

动森与默认主题使用相同的初始视角和矩形国旗。动态模式下地球打开即自转，航线中心只决定航线的汇聚点。地球页没有常驻列表或概览。可拖拽旋转，点选地区查看该处节点，按 Esc 关闭。两种主题使用相同的立体航线。正对中心节点时，部分航线看起来接近直线，转动地球即可从侧面看到弧度。航线仅表示地理位置关系，不代表实测网络路径。

矩阵、卡片和表格共用国旗筛选栏。点击国旗只看该地区的节点，再点一次恢复当前分组的全部节点。概览始终汇总全站数据，流量趋势用蓝色实线表示上行，橙色虚线表示下行。使用「恢复站点设置」可清除个人对主题和明暗的覆盖。

管理员可在 `/theme-settings` 选择默认主题、默认明暗、季节、装饰天气和场景动效。天气使用本地绘制的视觉效果，不访问定位或气象服务。自动季节按北半球月份切换。

![动森卡片视图](docs/screenshots/island-cards.png)

![动森群岛日志](docs/screenshots/island-uptime.png)

## 效果展示

以下截图使用合成的节点和监测数据，展示 v1.0.7 在桌面与移动端的布局。实时界面可访问[演示站点](https://agent.tacitsoul.com/)。

### 默认主题 · 夜间

| 矩阵视图 | 卡片视图 |
| --- | --- |
| ![矩阵视图](docs/screenshots/desktop-matrix-dark.png) | ![卡片视图](docs/screenshots/desktop-cards-dark.png) |
| **表格视图** | **可用性视图** |
| ![表格视图](docs/screenshots/desktop-table-dark.png) | ![可用性视图](docs/screenshots/desktop-uptime-dark.png) |

### 默认主题 · 日间

![默认主题的日间矩阵视图](docs/screenshots/desktop-matrix-light.png)

### 移动端

390 px 视口下的卡片视图，使用浏览器移动设备模拟。

<p align="center">
  <img src="docs/screenshots/mobile-cards-dark.png" alt="移动端卡片视图" width="320" />
</p>

[查看原图及截图说明](docs/screenshots/README.md)

## 安装

1. 下载 [TacitSoul-v1.0.7.zip](https://github.com/TacitSoul/komari_TacitSoul/releases/download/v1.0.7/TacitSoul-v1.0.7.zip)，可用 [SHA256SUMS.txt](https://github.com/TacitSoul/komari_TacitSoul/releases/download/v1.0.7/SHA256SUMS.txt) 核对文件。
2. 进入 Komari 后台的主题管理页面，上传安装包并启用。
3. 通过后台菜单中的 **Tacit Soul 主题设置** 调整视图、配色及显示选项。

请使用 Release 附件中的主题安装包，GitHub 自动生成的 Source code 压缩包不能直接安装。

升级时保持同一 `TacitSoul` 主题标识，可直接上传新版，无需先删除原主题。

## 使用说明

- 主题设置需要管理员登录，且当前启用的主题须为 Tacit Soul。
- 各视图默认沿用 Komari 后台的服务器顺序；表格排序等手动操作不受影响。
- 未配置监测线路时隐藏对应指标。ICMP 任务显示丢包率，TCP 和 HTTP 任务显示探测失败率。
- 浏览器标签图标和页面 Logo 使用 Komari 后台设置的站点图标。主屏幕图标由 `public/favicon.png` 生成。修改源图后运行 `pnpm run icons`。可在构建时通过 `VITE_PWA_NAME` 设置应用名称。
- 主题设置对访客公开可读，请勿在其中保存密钥或其他私密信息。
- 更新主题后，如页面仍显示旧内容，可刷新或重新打开标签页；已安装的 PWA 可在收到提示后点击「重新加载」。

## 本地开发

环境要求：Node.js 24、pnpm 10.18.0。

```bash
pnpm install --frozen-lockfile
cp .env.example .env.development.local
```

在 `.env.development.local` 中配置 `VITE_API_TARGET`。连接实际 Komari 实例时，建议使用项目提供的只读网关。

```bash
# 启动只读网关，默认上游为 http://127.0.0.1:25774
# 其他地址可通过 KOMARI_UPSTREAM 指定
pnpm run gateway

# 在另一个终端启动开发服务器，默认地址为 http://127.0.0.1:5174
pnpm run dev
```

只读网关默认监听 `127.0.0.1:25780`，过滤认证信息并限制可访问的接口。该网关不转发 WebSocket，主题在此模式下使用 HTTP 轮询。

```bash
pnpm run test       # 单元测试
pnpm run lint       # 代码检查
pnpm run typecheck  # TypeScript 检查
pnpm run package    # 构建并生成主题安装包
```

构建产物位于 `dist/`，安装包 `TacitSoul-v<版本>.zip` 生成在项目根目录。架构说明见 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)。

## 项目结构

| 路径 | 内容 |
| --- | --- |
| `src/` | React / TypeScript 源码 |
| `public/` | 国旗、系统图标及 PWA 资源 |
| `scripts/` | 打包、图标生成与开发网关脚本 |
| `docs/` | 架构文档与界面截图 |
| `komari-theme.json` | Komari 主题元数据 |
| `.github/workflows/` | 测试与发布工作流 |

## 许可证

本项目采用 [MIT License](LICENSE)。海图使用项目内置的 world-atlas 数据，[地图许可](public/world-atlas-LICENSE.txt)随安装包分发。动森的画面与控件独立实现，设计灵感来自 [Komari Animal Island](https://github.com/imbigbomb/komari-animal-island)。
