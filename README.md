# TML-Linux — Time Mini Launcher

Minecraft launcher and instance manager for TMOS Linux.

## Overview

TML provides a Node.js backend and web UI for installing, managing and launching Minecraft Java instances. Its desktop window is opened by the shared TMA runtime fetched from the TMA-Linux release.

## Features

- Minecraft instance manager with bundled instances and import/export.
- Fabric installer, Fabric API and Modrinth mod installation.
- Java runtime detection/management and Minecraft installer.
- Microsoft/Entra authentication provider with token store.
- Game server management.
- Shared TMA UI shell.
- Runs on localhost port `8653` (`TML_PORT`).

## Requirements

- Linux with a Wayland session.
- Node.js 18.17 or newer.
- Java runtime for Minecraft instances.
- GitHub Actions runner for builds or the TMA-Linux release asset for local `./build.sh`.

## Run

```bash
./run-tml.sh
```

The launcher starts the Node server, waits for `/api/health`, then opens the shared TMA window with `--app-id TML --open-url`.

## Build on GitHub

The GitHub Actions workflow installs Node.js, fetches the latest TMA-Linux release asset automatically, packages TML around it, and publishes a release. No Chromium build runs in this repository.

- Repository: `https://github.com/TMOS-Ecosystem/TML-Linux`
- Workflow: `.github/workflows/build-release.yml`
- Trigger: `workflow_dispatch` or a `v*` tag push.
- Output asset: `tml-linux-<version>.tar.gz` (+ `.sha256`).

Local equivalent: `./build.sh` fetches TMA from the TMA-Linux release when no staged TMA binary is present.

## Release assets

`tml-linux-<version>.tar.gz` contains the runnable `tml-<version>/` bundle with TMA runtime, `src/`, `web/`, bundle metadata, launcher and desktop entry.

## Configuration

| Variable | Default | Description |
|---|---|---|
| `TML_PORT` | `8653` | HTTP port for the TML server. |
| `TML_LOG_LEVEL` | `warn` | Log level. |
| `TML_DATA_DIR` | `~/.tml-launcher` | Persistent TML data root. |
| `TML_MSA_CLIENT_ID` | unset | Microsoft Entra application client ID. |
| `TMA_BIN` | fetched release | Override the shared TMA binary path. |
| `TMA_RELEASE_TAG` | `latest` | TMA-Linux release tag to fetch. |

## Related repositories

- [TMA-Linux](https://github.com/TMOS-Ecosystem/TMA-Linux)
- [TMB-Linux](https://github.com/TMOS-Ecosystem/TMB-Linux)
- [TMG-Linux](https://github.com/TMOS-Ecosystem/TMG-Linux)
- [TMS-Linux](https://github.com/TMOS-Ecosystem/TMS-Linux)
- [TMSystem](https://github.com/TMOS-Ecosystem/TMSystem)

## License

GPL-3.0-or-later. See [LICENSE](LICENSE).
