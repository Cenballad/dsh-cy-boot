# dsh-cy-boot

A **start-at-login switch** for the DeepSeek Harness desktop app. It adds one row to **Settings → General**; turn it on and DSH starts when you sign in to Windows — with an optional start delay.

[中文](./README.zh.md) | English

> ✅ **Smoke-tested on DSH 0.3.0-rc.1.** On an isolated 0.3 web instance the settings row renders and the host route answers. Windows **desktop** behavior (writing the startup entry) has only been verified on 0.2.2-rc.5 so far.

## Features

- **Start at login switch** — registered through the official `settings.general.item` slot, right after “Keyboard shortcuts”
- **Optional start delay** — Immediately / 5s / 10s / 20s / 30s; one click applies it and rewrites the launcher
- **Collapses when off** — the delay picker only shows while the switch is on
- **No registry, no admin rights** — the startup entry is a `.vbs` file in the Windows Startup folder
- **Loopback-only API** — `/api/cy-boot/*` accepts `127.0.0.1` / `::1` requests only

## Install

### From GitHub

```bash
dsh plugin --profile web add github:<your-name>/dsh-cy-boot
```

### From a local directory (development)

```bash
dsh plugin --profile web add link:/path/to/dsh-cy-boot
```

Restart `dsh web` (or the desktop app) after installing. The package has no build step and no devDependencies, so a GitHub install never triggers a `prepare` build.

### Manual

Copy the folder into the profile's `node_modules` and append to the profile's `cordis.patch.yml`:

```yaml
- insert:
    - id: autostart
      name: 'dsh-cy-boot'
```

## Usage

1. Open **Settings → General**
2. Find “Start at login” and flip the switch
3. Pick a start delay below it: `Immediately` / `5s` / `10s` / `20s` / `30s`

The description follows the selected delay (“Starts DeepSeek Harness about 10 seconds after you sign in to Windows”, or “as soon as you sign in” for Immediately).

## What it changes

Only two things, both reversible:

| Path | Content |
|---|---|
| `%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\DeepSeek-Harness-autostart.vbs` | launcher script |
| `<DSH_HOME>/dsh-cy-boot/state.json` | switch + delay, e.g. `{"enabled":true,"delaySeconds":10}` |

Launcher script (10-second delay):

```vbscript
' DeepSeek Harness autostart launcher - written by the DSH dsh-cy-boot plugin.
' Delete this file, or turn the switch off in Settings, to stop it.
WScript.Sleep 10000
CreateObject("WScript.Shell").Run """C:\APP\DeepSeek Harness\DeepSeek Harness.exe""", 1, False
```

Turning the switch off deletes the script; the host also reconciles disk state from `state.json` on startup.

## Compatibility

- **Windows desktop (Electron host) only**; under a `dsh web` Node host the row reports “This host cannot manage it” and writes nothing
- Node.js `>=22.19.0`
- Declares DSH `>=0.2.2-rc.5 <0.4.0` (0.3.0-rc.1 smoke-tested on a web host; Windows desktop behavior verified on 0.2.2-rc.5)

## Security

- Loopback-only guard on every route (`127.0.0.1` / `::1`)
- No network calls, no telemetry, no credential access
- The launcher has no hidden window, no elevation, no resident process

## Development

```bash
node --check index.js
node --check client.js
```

| File | Role |
|---|---|
| `index.js` | host half: maintains the `.vbs`, serves `/api/cy-boot/*` |
| `client.js` | browser half: registers the `settings.general.item` row (switch + delay picker) |
| `cordis.patch.yml` | bundle patch inserting the `autostart` row |
| `locale/*.json` | plugin page title and description |
| `docs/DETAIL.md` | long-form detail document |
| `icon.svg` | plugin icon |

## License

[MIT](./LICENSE)
