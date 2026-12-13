/**
 * dsh-cy-boot — 宿主半体。
 *
 * 做两件事：
 *   1. 维护 Windows「启动」文件夹里的一个 .vbs 启动脚本：登录后先 Sleep 若干秒，
 *      再拉起 DeepSeek Harness 桌面版；关掉开关就删掉这个脚本。
 *   2. 给浏览器半体（./client）提供 /api/cy-boot/* 路由：读状态、改状态。
 *
 * 状态文件：<DSH home>/dsh-cy-boot/state.json，形如 { "enabled": true, "delaySeconds": 10 }。
 * 启动脚本：%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\DeepSeek-Harness-cy-boot.vbs
 *   —— 放在「启动」文件夹里由 Windows 登录时自动执行，不需要写注册表、不需要管理员权限。
 *
 * 仅支持 DSH 桌面版（Electron 宿主）；在 `dsh web` 的 Node 宿主下不注册任何启动项，
 * 路由如实返回 supported: false。
 */

import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync, renameSync, unlinkSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'

/** 插件日志前缀。 */
const LOG = '[dsh-cy-boot]'
/** 启动延迟的合法区间（秒）。 */
const MAX_DELAY_SECONDS = 600
/** 未配置时的默认延迟：开机 10 秒之后再启动。 */
const DEFAULT_DELAY_SECONDS = 10
/** 启动脚本文件名；同时作为「是否已启用」的判定依据。 */
const STARTUP_FILE_NAME = 'DeepSeek-Harness-cy-boot.vbs'
/** 旧版本（dsh-autostart）留下的启动脚本名：reconcile 时顺手清掉，避免重复拉起。 */
const LEGACY_STARTUP_FILE_NAME = 'DeepSeek-Harness-autostart.vbs'
/** 旧版本的状态目录名：新目录没有状态文件时读它做一次迁移。 */
const LEGACY_STATE_DIR = 'dsh-autostart'
/** 请求体上限。 */
const MAX_JSON_BODY_BYTES = 64 * 1024

/** DSH 主目录：DSH_HOME 优先，否则 ~/.dsh。 */
function dshHome() {
  const fromEnv = typeof process.env.DSH_HOME === 'string' ? process.env.DSH_HOME.trim() : ''
  return fromEnv === '' ? join(homedir(), '.dsh') : fromEnv
}

/** 状态目录与状态文件。 */
function stateFile() {
  return join(dshHome(), 'dsh-cy-boot', 'state.json')
}

/** Windows「启动」文件夹。 */
function startupDir() {
  const appData = typeof process.env.APPDATA === 'string' && process.env.APPDATA.trim() !== ''
    ? process.env.APPDATA.trim()
    : join(homedir(), 'AppData', 'Roaming')
  return join(appData, 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup')
}

/** 启动脚本的完整路径。 */
function startupFile() {
  return join(startupDir(), STARTUP_FILE_NAME)
}

/**
 * 当前宿主能否管理自启动：必须是 Windows 上打包后的 DSH 桌面版。
 * @returns 可执行文件路径；不支持时返回 undefined
 */
function desktopExecutable() {
  if (process.platform !== 'win32') return undefined
  if (process.versions.electron === undefined) return undefined
  const exe = process.execPath
  // 开发态跑的是 electron.exe，指过去没有意义。
  if (typeof exe !== 'string' || !/DeepSeek Harness\.exe$/iu.test(exe)) return undefined
  return exe
}

/**
 * 不支持的原因（只在 supported 为 false 时有意义）。
 * @returns 面向用户的一句话
 */
function unsupportedReason() {
  if (process.platform !== 'win32') return 'only Windows supports the startup entry'
  if (process.versions.electron === undefined) return 'the desktop app is required'
  return 'development electron executable'
}

/**
 * 解析一个状态文件。
 * @param {string} file - 状态文件路径
 * @returns {{ enabled: boolean, delaySeconds: number }}
 */
function parseStateFile(file) {
  const parsed = JSON.parse(readFileSync(file, 'utf8'))
  const enabled = parsed !== null && typeof parsed === 'object' && parsed.enabled === true
  const delay = parsed !== null && typeof parsed === 'object' && Number.isInteger(parsed.delaySeconds)
    ? parsed.delaySeconds
    : DEFAULT_DELAY_SECONDS
  return {
    enabled,
    delaySeconds: delay >= 0 && delay <= MAX_DELAY_SECONDS ? delay : DEFAULT_DELAY_SECONDS,
  }
}

/**
 * 读状态文件；新目录没有时回退到旧版本目录（dsh-autostart）读一次。
 * @returns {{ enabled: boolean, delaySeconds: number }}
 */
function readState() {
  try {
    return parseStateFile(stateFile())
  } catch {
    try {
      return parseStateFile(join(dshHome(), LEGACY_STATE_DIR, 'state.json'))
    } catch {
      return { enabled: false, delaySeconds: DEFAULT_DELAY_SECONDS }
    }
  }
}

/**
 * 写状态文件（临时文件 + rename，避免读到半截 JSON）。
 * @param {{ enabled: boolean, delaySeconds: number }} state - 目标状态
 */
function writeState(state) {
  const file = stateFile()
  mkdirSync(dirname(file), { recursive: true })
  const temp = file + '.tmp-' + String(process.pid)
  writeFileSync(temp, JSON.stringify(state, null, 2) + '\n', 'utf8')
  try {
    renameSync(temp, file)
  } catch (error) {
    try {
      unlinkSync(temp)
    } catch {
      /* 临时文件清理失败不影响主流程 */
    }
    throw error
  }
}

/**
 * 生成启动脚本内容：登录后 Sleep，再以独立进程拉起桌面版。
 * @param {string} exe - DeepSeek Harness 可执行文件路径
 * @param {number} delaySeconds - 延迟秒数
 * @returns VBS 源码
 */
function launcherSource(exe, delaySeconds) {
  const command = '"""' + exe + '"""'
  return [
    "' DeepSeek Harness autostart launcher - written by the DSH dsh-cy-boot plugin.",
    "' Delete this file, or turn the switch off in Settings, to stop it.",
    'WScript.Sleep ' + String(delaySeconds * 1000),
    'CreateObject("WScript.Shell").Run ' + command + ', 1, False',
    '',
  ].join('\r\n')
}

/**
 * 按状态落地：启用则写启动脚本（内容幂等），停用则删掉。
 * @param {{ enabled: boolean, delaySeconds: number }} state - 目标状态
 * @returns 实际写出的启动脚本路径
 */
function reconcile(state) {
  const exe = desktopExecutable()
  if (exe === undefined) throw new Error('unsupported host: ' + unsupportedReason())
  // 旧版本（dsh-autostart）的启动脚本先清掉，避免新旧两个脚本同时拉起应用。
  rmSync(join(startupDir(), LEGACY_STARTUP_FILE_NAME), { force: true })
  if (!state.enabled) {
    rmSync(startupFile(), { force: true })
    return startupFile()
  }
  mkdirSync(startupDir(), { recursive: true })
  writeFileSync(startupFile(), launcherSource(exe, state.delaySeconds), 'utf8')
  return startupFile()
}

/**
 * 对外暴露的状态快照。
 * @returns 状态对象
 */
function publicState() {
  const exe = desktopExecutable()
  const state = readState()
  const file = startupFile()
  const exists = existsSync(file)
  return {
    supported: exe !== undefined,
    ...(exe === undefined ? { reason: unsupportedReason() } : {}),
    enabled: state.enabled,
    delaySeconds: state.delaySeconds,
    ...(exe === undefined ? {} : { appPath: exe }),
    startupFile: file,
    startupEntryExists: exists,
    platform: process.platform,
  }
}

/**
 * 只放行本机回环请求：桌面壳的转发与浏览器里的页面都来自 127.0.0.1 / ::1。
 * @param {import('node:http').IncomingMessage} req - 请求
 * @returns 是否放行
 */
function isLoopbackRequest(req) {
  const address = typeof req.socket?.remoteAddress === 'string' ? req.socket.remoteAddress.toLowerCase() : ''
  return address === '::1' || address.startsWith('127.') || address.startsWith('::ffff:127.')
}

/**
 * 写 JSON 响应。
 * @param {import('node:http').ServerResponse} res - 响应
 * @param {number} status - HTTP 状态码
 * @param {unknown} body - 响应体
 */
function writeJson(res, status, body) {
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'referrer-policy': 'no-referrer',
    'x-content-type-options': 'nosniff',
  })
  res.end(JSON.stringify(body))
}

/**
 * 读 JSON 请求体。
 * @param {AsyncIterable<Uint8Array>} req - 请求流
 * @returns 解析后的对象，非法时返回 undefined
 */
async function readJsonBody(req) {
  const chunks = []
  let size = 0
  try {
    for await (const chunk of req) {
      size += chunk.length
      if (size > MAX_JSON_BODY_BYTES) return undefined
      chunks.push(chunk)
    }
  } catch {
    return undefined
  }
  try {
    const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed) ? parsed : undefined
  } catch {
    return undefined
  }
}

/** 路由表：读状态与改状态。 */
function makeRoutes() {
  /**
   * 围栏：本机 + 方法。
   * @returns 是否继续处理
   */
  const guard = (req, res, method) => {
    if (!isLoopbackRequest(req)) {
      writeJson(res, 403, { error: 'forbidden: loopback-only' })
      return false
    }
    if (req.method !== method) {
      writeJson(res, 405, { error: 'method not allowed: ' + String(req.method) })
      return false
    }
    return true
  }

  return [
    {
      kind: 'exact',
      path: '/api/cy-boot/state',
      handler: async (req, res) => {
        if (!guard(req, res, 'GET')) return
        writeJson(res, 200, { ok: true, ...publicState() })
      },
    },
    {
      kind: 'exact',
      path: '/api/cy-boot/config',
      handler: async (req, res) => {
        if (!guard(req, res, 'POST')) return
        const body = await readJsonBody(req)
        if (body === undefined) {
          writeJson(res, 400, { error: 'invalid JSON body' })
          return
        }
        if (typeof body.enabled !== 'boolean') {
          writeJson(res, 400, { error: '"enabled" must be a boolean' })
          return
        }
        const current = readState()
        let delaySeconds = current.delaySeconds
        if (body.delaySeconds !== undefined) {
          if (!Number.isInteger(body.delaySeconds) || body.delaySeconds < 0 || body.delaySeconds > MAX_DELAY_SECONDS) {
            writeJson(res, 400, { error: '"delaySeconds" must be an integer between 0 and ' + String(MAX_DELAY_SECONDS) })
            return
          }
          delaySeconds = body.delaySeconds
        }
        if (body.enabled && desktopExecutable() === undefined) {
          writeJson(res, 400, { error: 'unsupported host: ' + unsupportedReason() })
          return
        }
        const next = { enabled: body.enabled, delaySeconds }
        try {
          reconcile(next)
          writeState(next)
        } catch (error) {
          writeJson(res, 500, { error: error instanceof Error ? error.message : String(error) })
          return
        }
        console.log(LOG + ' enabled=' + String(next.enabled) + ' delay=' + String(next.delaySeconds) + 's file=' + startupFile())
        writeJson(res, 200, { ok: true, ...publicState() })
      },
    },
  ]
}

/**
 * 插件挂载。
 * @param {import('@deepseek-ai/cordis').Context} ctx - 宿主上下文
 */
export function apply(ctx) {
  // 启动时对齐一次盘上状态：用户删过启动脚本、或改了延迟，这里都会补齐/清理。
  try {
    const state = readState()
    if (state.enabled || existsSync(startupFile())) {
      const file = reconcile(state)
      console.log(LOG + ' reconciled enabled=' + String(state.enabled) + ' delay=' + String(state.delaySeconds) + 's file=' + file)
    }
  } catch (error) {
    console.error(LOG + ' reconcile failed: ' + (error instanceof Error ? error.message : String(error)))
  }

  const routes = makeRoutes()
  ctx.inject(['webServer'], (webCtx) => {
    webCtx.effect(() => {
      const server = webCtx.webServer
      const disposers = routes.map((route) => server.register(route))
      return () => {
        for (const dispose of disposers) {
          try {
            dispose()
          } catch {
            /* 释放失败不阻塞 */
          }
        }
      }
    }, 'dsh-cy-boot: routes')
  })
}
