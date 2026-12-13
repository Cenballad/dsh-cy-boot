# dsh-cy-boot

DeepSeek Harness（桌面版）的**开机自启动开关**：在 **设置 → 通用设置** 里加一行开关，打开后登录 Windows 时自动启动 DSH；开关下方还能选启动延迟。

[English](./README.md) | 中文

> ✅ **已在 DSH 0.3.0-rc.1 上做过冒烟测试。** 在隔离的 0.3 web 实例里，设置页那一行正常渲染、宿主路由正常响应。但 Windows **桌面版**写启动项的行为目前只在 0.2.2-rc.5 上验证过。

## 功能

- **开机自启动开关**：注册进宿主官方槽位 `settings.general.item`，位置在「快捷键」之后
- **可选启动延迟**：直接启动 / 5 秒 / 10 秒 / 20 秒 / 30 秒，点一下立即生效，启动脚本按新延迟重写
- **关掉即收起**：开关关闭时延迟档位自动隐藏，不留占位
- **不写注册表、不需要管理员权限**：开机启动项是 Windows「启动」文件夹里的一个 `.vbs`
- **只对本机开放**：插件路由仅接受回环地址（`127.0.0.1` / `::1`）的请求，不对外网暴露

## 安装

### 从 GitHub 安装

```bash
dsh plugin --profile web add github:<你的用户名>/dsh-cy-boot
```

### 本地目录（开发调试）

```bash
dsh plugin --profile web add link:/path/to/dsh-cy-boot
```

安装后重启 `dsh web`（或重启桌面版）使插件挂载。本包没有构建步骤、没有 devDependencies，GitHub 直装不会触发 `prepare` 编译。

### 手动安装

把目录放进 profile 的 `node_modules`，并在 profile 的 `cordis.patch.yml` 里追加：

```yaml
- insert:
    - id: autostart
      name: 'dsh-cy-boot'
```

## 使用

1. 打开 **设置 → 通用设置**
2. 找到「开机自启动」，打开右侧开关
3. 开关下方选择启动延迟：`直接启动` / `5 秒` / `10 秒` / `20 秒` / `30 秒`

说明文案会跟着档位变化（如「登录 Windows 后约 10 秒自动启动 DeepSeek Harness」，选直接启动则变成「立即启动」）。

## 它改了什么

只在两处落东西，都可逆：

| 位置 | 内容 |
|---|---|
| `%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\DeepSeek-Harness-autostart.vbs` | 启动脚本，内容如下 |
| `<DSH_HOME>/dsh-cy-boot/state.json` | 开关与延迟（`{"enabled":true,"delaySeconds":10}`） |

启动脚本全文（延迟 10 秒时）：

```vbscript
' DeepSeek Harness autostart launcher - written by the DSH dsh-cy-boot plugin.
' Delete this file, or turn the switch off in Settings, to stop it.
WScript.Sleep 10000
CreateObject("WScript.Shell").Run """C:\APP\DeepSeek Harness\DeepSeek Harness.exe""", 1, False
```

开关关闭时会删除该脚本；宿主启动时也会按 `state.json` 补齐或清理，保持盘上状态一致。

## 兼容性

- **仅 Windows 桌面版**（Electron 宿主）；`dsh web` 的 Node 宿主下开关会显示「当前宿主不支持」，不写任何启动项
- Node.js `>=22.19.0`
- 声明适配 DSH `>=0.2.2-rc.5 <0.4.0`（0.3.0-rc.1 已在 web 宿主上做过冒烟测试；Windows 桌面版行为基于 0.2.2-rc.5 验证）

## 安全说明

- 路由围栏：仅回环地址（`127.0.0.1` / `::1`）可调用 `/api/cy-boot/*`
- 不联网、不上报、不读任何凭据
- 启动脚本没有隐藏窗口、没有提权、没有常驻进程

## 开发

```bash
node --check index.js
node --check client.js
```

目录结构：

| 文件 | 作用 |
|---|---|
| `index.js` | 宿主半体：维护 `.vbs`、提供 `/api/cy-boot/*` 路由 |
| `client.js` | 浏览器半体：注册 `settings.general.item` 行（开关 + 延迟档位） |
| `cordis.patch.yml` | bundle patch，插入 `autostart` 行 |
| `locale/*.json` | 插件页标题与描述 |
| `docs/DETAIL.md` | 插件详情页长文 |
| `icon.svg` | 插件图标 |

## License

[MIT](./LICENSE)
