# 《五更镇魂录》桌面构建

使用 Node.js 22.12 或更新版本。首次准备依赖需要联网，安装后的游戏可离线运行。

```sh
npm ci
npm run desktop:test
npm run desktop:build
npm run desktop:smoke
```

双端构建在 macOS 上执行。单独制作 Windows x64 安装包用 `npm run desktop:build -- --win`，单独制作 Mac arm64 本地试玩版用 `npm run desktop:build -- --mac`。构建直接读取当前源码和 public 资源，Web 版 dist 目录保持原样。两端的资源、许可证和运行环境随包交付。

- `release/五更镇魂录-Windows-x64-版本.exe` 是仅为当前用户安装的 NSIS 离线安装程序，未配置商业签名。安装器采用 32 位引导程序，游戏本体为 x64。
- `release/mac-arm64/五更镇魂录.app` 与对应 ZIP 采用本地临时签名，未公证。
- `release/SHA256SUMS` 记录双端安装文件的校验值。单平台构建会生成带平台后缀的清单。

`desktop:smoke` 在临时用户目录启动本机对应的打包程序并测试设置保存、菜单、图鉴、开局、移动、暂停、恢复及重启。截图保存在 `release/.smoke`。构建时对 Windows 包内应用的架构、版本、图标和 ASAR 完整性做静态检查。Windows 上的安装、升级、卸载及实机游戏验证仍需 Windows 环境。

正式运行时，Windows 用户数据位于 `%APPDATA%\WugengZhenhunLu`，Mac 用户数据位于 `~/Library/Application Support/WugengZhenhunLu`。安装路径、显示名和版本号变更不会改变桌面存档来源 `wugeng://game`。保留此来源和用户目录以便升级读取已保存进度。

## 1.1.3 升级与桌面验证

- `node scripts/auto-check.mjs` 用独立浏览器存档验证自动强化开关、重启后保留偏好、屏幕提示、回到手动选择和结算统计。该检查会在测试档预置装备，不计入真人局或长测。
- `node desktop/endurance.mjs --version 1.1.3` 在 Apple Silicon 上启动已打包的 Mac 游戏。先选天师，随后换剑仙，通过暂停菜单开启自动强化。用正常速度和独立存档进行实战，核对结算、道观升级和每次回到主菜单后的存档。默认从 `release/mac-arm64` 读应用，报告存到 `verification/1.1.3/desktop-endurance/`。再次运行时用 `--out` 指定新目录。
- `node desktop/smoke.mjs --windows --verify-only` 检查 Windows x64 游戏程序和本地资源。选项 `--app` 接受解包后的游戏主程序路径。Windows 上省略 `--verify-only` 即可验证三次独立启动、两名角色、主动结算与读档。该自测不操作安装器或卸载器。
- `node --test desktop/protocol-check.cjs desktop/windows-smoke-check.mjs` 覆盖本地资源协议、启动目标和存档断言。
- 启动参数 `--background-check` 只在同时提供临时用户目录绝对路径、随机调试端口和静音开关时生效。游戏窗口留在后台。桌面脚本记录的 rAF 是页面刷新回调频率，不能当作玩家屏幕的实际帧率。
