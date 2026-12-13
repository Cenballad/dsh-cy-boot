/* eslint-disable */
/**
 * @local/dsh-autostart — 浏览器半体：设置 →「通用设置」里的一行「开机自启动」开关 + 延迟档位。
 *
 * 这一行注册进 `settings.general.item`（通用设置里的偏好行）。开关与延迟都写宿主
 * `/api/dsh-autostart/config`，宿主在 Windows「启动」文件夹里落地/删除 .vbs：
 *   登录 → WScript.Sleep N 秒 → 启动 DeepSeek Harness 桌面版。
 *
 * 延迟提供四档预设（5s / 10s / 20s / 30s）加一个「直接启动」（0s）。
 *
 * 本文件是手写浏览器模块（无构建步骤），由宿主的模块加载器按 package.json
 * 的 dsh.client 声明加载。
 */

window.__ModuleLoader__.load({
  id: 'dsh-autostart',
  factory: (require) => {
    const exports = {}

    const React = require('react')
    const { jsx, jsxs } = require('react/jsx-runtime')

    /* ============================ 延迟档位 ============================ */

    /** 可选的启动延迟（秒）：0 = 登录后直接启动。 */
    const DELAY_PRESETS = [0, 5, 10, 20, 30]

    /* ================================ CSS ================================ */

    const CSS = [
      // 行版式照官方行（DeveloperToolsRow）：14/20 标题、12/18 说明、16px 上下留白。
      // GeneralSection 会去掉末尾那条分隔线。
      '.as_block{display:flex;flex-direction:column;gap:10px;padding:16px 0;border-bottom:.5px solid var(--dsw-alias-border-l2)}',
      '.as_genRow{display:flex;align-items:center;justify-content:space-between;gap:24px}',
      '.as_genText{min-width:0}',
      '.as_genTitle{font-size:14px;line-height:20px}',
      '.as_genDesc{margin-top:4px;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px}',
      '.as_genError{margin-top:4px;color:var(--dsw-alias-state-error-primary);font-size:12px;line-height:18px;overflow-wrap:anywhere}',
      // 开关：逐字照官方 Switch（dsh-web-frontend/dist 里的 ._switch_ / ._thumb_ 规则），
      // 36×20、pill、corner-shape:round、拇指 16px；开=brand-primary（浅色主题下就是黑色），
      // 关=border-l3；拇指开态是 label-primary-foreground（白），关态是 switch-thumb。
      '.as_switch{box-sizing:border-box;position:relative;flex:0 0 auto;width:36px;height:20px;padding:2px;border:0;border-radius:999px;corner-shape:round;background:var(--dsw-alias-border-l3);cursor:pointer;display:block}',
      '.as_switch[aria-checked=true]{background:var(--dsw-alias-brand-primary)}',
      '.as_switch:disabled{cursor:default;opacity:.5}',
      '.as_switch:focus-visible{outline:var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:2px}',
      '.as_thumb{display:block;width:16px;height:16px;border-radius:50%;corner-shape:round;background:var(--dsw-alias-label-primary-foreground);transition:transform .12s ease}',
      '.as_switch[aria-checked=false] .as_thumb{background:var(--dsw-alias-switch-thumb)}',
      '.as_switch[aria-checked=true] .as_thumb{transform:translate(16px)}',
      // 延迟档位：分段按钮，左对齐到说明文字。选中档用品牌色底 + 前景色文字，跟开关同源。
      '.as_delayRow{display:flex;align-items:center;gap:8px;flex-wrap:wrap}',
      '.as_seg{display:inline-flex;flex-wrap:wrap;gap:4px}',
      '.as_segBtn{appearance:none;box-sizing:border-box;height:24px;padding:0 10px;border:.5px solid var(--dsw-alias-border-l2);border-radius:6px;background:transparent;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:22px;cursor:pointer;transition:background .12s ease,color .12s ease,border-color .12s ease}',
      '.as_segBtn:hover:not(:disabled){border-color:var(--dsw-alias-border-l3);color:var(--dsw-alias-label-primary)}',
      '.as_segBtn[aria-pressed=true]{border-color:transparent;background:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-primary-foreground)}',
      '.as_segBtn:disabled{opacity:.5;cursor:default}',
      '.as_segBtn:focus-visible{outline:var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:2px}',
    ]

    let styleEl

    function ensureStyle() {
      if (styleEl !== undefined && styleEl.isConnected) return
      styleEl = document.createElement('style')
      styleEl.textContent = CSS.join('\n')
      document.head.appendChild(styleEl)
    }

    /* ================================ 国际化 ================================ */

    const I18N_NS = 'dsh-autostart'

    const I18N_ZH = {
      'row.title': '开机自启动',
      'row.generalDesc': '登录 Windows 后约 {delay} 秒自动启动 DeepSeek Harness。',
      'row.generalDescImmediate': '登录 Windows 后立即启动 DeepSeek Harness。',
      'delay.label': '启动延迟',
      'delay.immediate': '直接启动',
      'delay.seconds': '{n} 秒',
      'status.loading': '正在读取启动项…',
      'status.reason': '当前宿主不支持：{reason}',
      'error.prefix': '操作失败：',
      'error.network': '无法连接宿主接口。',
    }

    const I18N_EN = {
      'row.title': 'Start at login',
      'row.generalDesc': 'Starts DeepSeek Harness about {delay} seconds after you sign in to Windows.',
      'row.generalDescImmediate': 'Starts DeepSeek Harness as soon as you sign in to Windows.',
      'delay.label': 'Start delay',
      'delay.immediate': 'Immediately',
      'delay.seconds': '{n}s',
      'status.loading': 'Reading the startup entry…',
      'status.reason': 'This host cannot manage it: {reason}',
      'error.prefix': 'Failed: ',
      'error.network': 'Cannot reach the host API.',
    }

    function i18nFormat(text, params) {
      if (params === undefined) return text
      return String(text).replace(/\{(\w+)\}/g, (_match, name) => (params[name] === undefined ? '' : String(params[name])))
    }

    function i18nFallback(key, params) {
      return i18nFormat(I18N_ZH[key] !== undefined ? I18N_ZH[key] : key, params)
    }

    let t = i18nFallback

    function installI18n(ctx) {
      ctx.inject(['locale'], (i18nCtx) => {
        const disposeZh = i18nCtx.locale.register(I18N_NS, 'zh', I18N_ZH)
        const disposeEn = i18nCtx.locale.register(I18N_NS, 'en', I18N_EN)
        t = i18nCtx.locale.bind(I18N_NS)
        return () => {
          disposeEn()
          disposeZh()
          t = i18nFallback
        }
      })
    }

    /* ================================ 接口 ================================ */

    const API = {
      state: '/api/dsh-autostart/state',
      config: '/api/dsh-autostart/config',
    }

    async function request(path, options) {
      let res
      try {
        res = await fetch(path, options)
      } catch {
        throw new Error(t('error.network'))
      }
      let body = null
      try {
        body = await res.json()
      } catch {
        body = null
      }
      if (!res.ok) throw new Error(body !== null && typeof body.error === 'string' ? body.error : 'HTTP ' + String(res.status))
      return body
    }

    function loadState() {
      return request(API.state, { method: 'GET', headers: { accept: 'application/json' } })
    }

    function saveState(enabled, delaySeconds) {
      return request(API.config, {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ enabled, delaySeconds }),
      })
    }

    /* ============================ 通用设置里的一行 ============================ */

    /**
     * 「通用设置」里的一整块：标题 + 说明 + 右侧开关，下面一行延迟档位。
     * @returns React 元素
     */
    function GeneralAutostartRow() {
      const [state, setState] = React.useState(null)
      const [busy, setBusy] = React.useState(false)
      const [error, setError] = React.useState(null)

      React.useEffect(() => {
        let cancelled = false
        loadState()
          .then((next) => {
            if (!cancelled) setState(next)
          })
          .catch((failure) => {
            if (!cancelled) setError(t('error.prefix') + String(failure && failure.message ? failure.message : failure))
          })
        return () => {
          cancelled = true
        }
      }, [])

      const enabled = state !== null && state.enabled === true
      const supported = state !== null && state.supported === true
      const locked = !supported || busy || state === null

      const commit = (enabledNext, delayNext) => {
        setBusy(true)
        setError(null)
        saveState(enabledNext, delayNext)
          .then((saved) => setState(saved))
          .catch((failure) => {
            setError(t('error.prefix') + String(failure && failure.message ? failure.message : failure))
          })
          .finally(() => setBusy(false))
      }

      const onToggle = () => {
        if (state === null || busy) return
        commit(!enabled, state.delaySeconds)
      }

      const onDelay = (seconds) => {
        if (state === null || busy) return
        if (state.delaySeconds === seconds) return
        commit(enabled, seconds)
      }

      const description = state === null
        ? t('status.loading')
        : supported
          ? (state.delaySeconds === 0
            ? t('row.generalDescImmediate')
            : t('row.generalDesc', { delay: state.delaySeconds }))
          : t('status.reason', { reason: state.reason ?? 'unsupported' })

      return jsxs('div', {
        className: 'as_block',
        children: [
          jsxs('div', {
            className: 'as_genRow',
            children: [
              jsxs('div', {
                className: 'as_genText',
                children: [
                  jsx('div', { className: 'as_genTitle', children: t('row.title') }),
                  jsx('div', { className: 'as_genDesc', children: description }),
                ],
              }),
              jsx('button', {
                type: 'button',
                role: 'switch',
                'aria-checked': enabled,
                'aria-label': t('row.title'),
                className: 'as_switch',
                disabled: locked,
                onClick: onToggle,
                children: jsx('span', { className: 'as_thumb' }),
              }),
            ],
          }),
          // 开关关掉时把延迟档位收起来：没开启就不必露面，避免整块显得杂。
          enabled
            ? jsx('div', {
              className: 'as_delayRow',
              children: [
                jsx('div', {
                  className: 'as_seg',
                  role: 'group',
                  'aria-label': t('delay.label'),
                  children: DELAY_PRESETS.map((seconds) => jsx('button', {
                    type: 'button',
                    className: 'as_segBtn',
                    'aria-pressed': state !== null && state.delaySeconds === seconds,
                    disabled: locked,
                    onClick: () => onDelay(seconds),
                    children: seconds === 0 ? t('delay.immediate') : t('delay.seconds', { n: seconds }),
                  }, String(seconds))),
                }),
              ],
            })
            : null,
          error !== null ? jsx('div', { className: 'as_genError', role: 'alert', children: error }) : null,
        ],
      })
    }

    /* ================================ 插件入口 ================================ */

    exports.inject = ['slots']

    exports.apply = (ctx) => {
      installI18n(ctx)
      ctx.effect(() => {
        ensureStyle()
        return () => {
          styleEl?.remove()
          styleEl = undefined
        }
      })
      // 「通用设置」里的一行：权限(-20)、语言、外观…快捷键(16) 之后就是这个开关（18）。
      ctx.slots.inject('settings.general.item', () => ctx.slots.register({
        name: 'settings.general.item',
        id: 'autostart',
        order: 18,
      }, GeneralAutostartRow))
    }

    return exports
  },
})
