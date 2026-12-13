# 开机自启动

在 DeepSeek Harness 的 **设置 → 通用设置** 里加一行「开机自启动」开关（排在「快捷键」之后），开关下方是启动延迟档位。打开后，登录 Windows 时会按所选延迟自动启动 DeepSeek Harness 桌面版。

## 怎么用

1. 打开 设置 → 通用设置。
2. 找到「开机自启动」这一行，打开右侧开关即可（默认延迟 10 秒）。
3. 开关下方的「启动延迟」提供五档：**直接启动 / 5 秒 / 10 秒 / 20 秒 / 30 秒**，点一下即生效，启动脚本会立刻按新延迟重写。这排档位只在开关**打开时**显示，关掉开关就自动收起（之前的档位仍记在 `state.json`，下次打开沿用）。
4. 关掉开关即从登录项里移除，不会留下残留。

延迟写进 `<DSH home>/dsh-autostart/state.json` 的 `delaySeconds`；也可以在设置页直接点档位切换，不需要重启应用。

## 它改了什么

- 在 `%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\` 下写一个
  `DeepSeek-Harness-autostart.vbs`：
  `WScript.Sleep <延迟毫秒>` 后再用独立进程拉起 `DeepSeek Harness.exe`。
  删掉这个文件等于关闭（设置页的开关也做同样的事）。
- 在 `<DSH home>/dsh-autostart/state.json` 里记住开关与延迟，宿主启动时会按它补齐或清理。

不写注册表、不需要管理员权限；想彻底停用还可以在「任务管理器 → 启动」里禁用这一项。

## 限制

- 只在 **Windows 桌面版**（Electron 宿主）可用；`dsh web` 的 Node 宿主下开关会显示「当前宿主不支持」。
- 启动后窗口会正常出现；关掉窗口按桌面版既有行为收进托盘继续跑任务。
- 如果系统策略禁用了 Windows Script Host，这个启动脚本不会执行——此时可在「任务管理器 → 启动」或系统策略里另行处理。
