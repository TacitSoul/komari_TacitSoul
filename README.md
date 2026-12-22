# Tacit Soul

Tacit Soul 是 [Komari](https://github.com/komari-monitor/komari) 的第三方监控主题。打开概览看全站状态，切到矩阵对比各节点的资源和网络指标，点节点名查看详情。

[下载四列版 ZIP](https://github.com/TacitSoul/komari_TacitSoul/releases/download/1.3.0-moonrail.9/TacitSoulMoonrail9-v1.3.0-moonrail.9.zip) · [SHA-256 校验文件](https://github.com/TacitSoul/komari_TacitSoul/releases/download/1.3.0-moonrail.9/SHA256SUMS.txt) · [更新说明](https://github.com/TacitSoul/komari_TacitSoul/releases/tag/1.3.0-moonrail.9) · [安装与回退](#安装与回退)

**浏览器窗口宽度达到 1280 CSS 像素时，矩阵和卡片每行显示 4 个节点。** 缩小窗口后，列数随可用空间调整。手机竖屏仍按单列显示。四种外观都支持这一布局。

在线演示：[概览](https://agent.tacitsoul.com/) · [矩阵](https://agent.tacitsoul.com/?view=matrix) · [卡片](https://agent.tacitsoul.com/?view=grid)

## 七个视图

- **概览**显示在线节点数、覆盖地区、实时速率和累计流量。切到**流量**查看上下行趋势，或在**地球**上点选地区查找节点。
- **矩阵**把 CPU、内存、磁盘、流量和多线路探测放在一起。点标题旁的「网络」可以查看该节点的其他探测目标。
- **卡片**用进度条和小图展示资源占用与网络变化。需要按指标排序时，可以切到**表格**。
- **可用**按时间展示节点的上报记录。采样缺口不能直接等同于业务中断。

界面支持简体中文、繁体中文和英语。节点默认按 Komari 后台的顺序排列，你也可以在表格里手动排序。

## 安装与回退

要安装和演示站相同的版本，请用上方的四列版 ZIP。GitHub 标为 Latest 的 [v1.0.8](https://github.com/TacitSoul/komari_TacitSoul/releases/tag/v1.0.8) 对应 `main` 分支，和四列版是两个不同的安装包。

1. 下载 ZIP 和 `SHA256SUMS.txt`，放在同一目录，运行 `sha256sum -c SHA256SUMS.txt` 核对文件。请勿上传 GitHub 自动生成的 **Source code** 压缩包。
2. 备份当前主题设置。在 Komari 后台打开「主题管理」，直接上传 ZIP，启用刚安装的 Tacit Soul 主题。
3. 四列版使用独立的主题 ID，不会自动继承其他版本的设置。在「Tacit Soul 主题设置」中核对默认外观和探测任务。保留原主题，需要回退时在后台切回即可。

已在 Komari 1.6.2 上验证安装、切换和回退。更新后若仍显示旧界面，请刷新页面；已安装的网页应用可以按更新提示重新加载。

## 配置网络监测

先在 Komari 的 Ping 任务中指定执行节点，再到主题设置的「多线路监测」里选择矩阵默认显示的三条线路。可以为单个节点调整目标和顺序。

卡片和表格共用一个监测目标。未单独指定时，使用矩阵的第一条线路。指定目标暂时没有样本时，界面会保留该目标并显示缺测状态。ICMP 任务显示丢包率，TCP 和 HTTP 任务显示探测失败率。

主题设置对访客公开可读，请勿在其中保存密钥或其他私密信息。

## 主分支版本

`main` 保留 v1.0.8 的源码和构建方式。如果你使用的是 `TacitSoul` 主题 ID，想在同一 ID 下升级，请下载 [v1.0.8 安装包](https://github.com/TacitSoul/komari_TacitSoul/releases/download/v1.0.8/TacitSoul-v1.0.8.zip) 和[对应的校验文件](https://github.com/TacitSoul/komari_TacitSoul/releases/download/v1.0.8/SHA256SUMS.txt)。[查看 v1.0.8 版本说明](RELEASE-NOTES.md)。

<details>
<summary>主分支的外观设置与历史截图</summary>

下面的截图使用合成测试数据，展示 v1.0.7 的桌面和移动端界面。四列版的实际布局请看上方在线演示。

### 主题和明暗

在右上角的「主题」菜单中选「默认」或「动森」，再从「明暗」中选择「日间」「夜间」或「按本地时间」。切换主题时保留明暗选择。点击太阳或月亮可直接切换日夜。按本地时间切换时，浏览器当地 06:00 起为日间，18:00 起为夜间。动森的灯塔场景也会随时间变化。

动森与默认主题使用相同的初始视角和矩形国旗。动态模式下地球打开即自转，航线中心只决定航线的汇聚点。地球页没有常驻列表或概览。可拖拽旋转，点选地区查看该处节点，按 Esc 关闭。两种主题使用相同的立体航线。正对中心节点时，部分航线看起来接近直线，转动地球即可从侧面看到弧度。航线仅表示地理位置关系，不代表实测网络路径。

矩阵、卡片和表格共用国旗筛选栏。点击国旗只看该地区的节点，再点一次恢复当前分组的全部节点。概览始终汇总全站数据，流量趋势用蓝色实线表示上行，橙色虚线表示下行。使用「恢复站点设置」可清除个人对主题和明暗的覆盖。

管理员可在 `/theme-settings` 选择默认主题、默认明暗、季节、装饰天气和场景动效。天气使用本地绘制的视觉效果，不访问定位或气象服务。自动季节按北半球月份切换。

![动森地球视图](docs/screenshots/island-globe.png)

![动森卡片视图](docs/screenshots/island-cards.png)

![动森群岛日志](docs/screenshots/island-uptime.png)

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

</details>

浏览器标签图标和页面 Logo 使用 Komari 后台设置的站点图标。主屏幕图标由 `public/favicon.png` 生成。修改源图后运行 `pnpm run icons`。可在构建时通过 `VITE_PWA_NAME` 设置应用名称。

## 本地开发

以下命令构建 `main` 分支的主题，不会生成上方的四列版。开发环境使用 Node.js 24 和 pnpm 10.18.0。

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
