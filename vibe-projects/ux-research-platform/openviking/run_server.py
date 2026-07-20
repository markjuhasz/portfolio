"""
Start OpenViking with a Windows-safe data-directory lock check.

Upstream openviking only catches ProcessLookupError from os.kill(pid, 0); on
Windows a stale/invalid PID often raises OSError (WinError 87), which aborts
startup. This patches _is_pid_alive to treat that as "not alive" so stale
.openviking.pid files are overwritten like on Unix.

Also seeds ``viking/default/resources/.watch_tasks.json`` with ``{"tasks": []}``
when missing so WatchManager does not log bogus "Failed to read task storage"
warnings (VikingFS uses a generic File-not-found error, not FileNotFoundError).

Usage (same as server_bootstrap):

  python openviking/run_server.py --host 127.0.0.1 --port 1933 --config openviking/ov.conf
"""

from __future__ import annotations

import json
import os
import runpy
import sys
from pathlib import Path

from openviking_cli.utils.config.config_loader import resolve_config_path
from openviking_cli.utils.config.consts import DEFAULT_OV_CONF, OPENVIKING_CONFIG_ENV


def _config_path_from_argv() -> str | None:
    for i, arg in enumerate(sys.argv):
        if arg == "--config" and i + 1 < len(sys.argv):
            return sys.argv[i + 1]
        if arg.startswith("--config="):
            return arg.split("=", 1)[1]
    return None


def _ensure_watch_tasks_storage() -> None:
    """Create empty WatchManager persistence if missing.

    Upstream WatchManager stores tasks at ``viking://resources/.watch_tasks.json``.
    VikingFS often reports a missing file as a generic Exception (message contains
    "File not found"), not ``FileNotFoundError``, so startup logs two WARNING lines
    on every cold workspace. Seeding ``{"tasks": []}`` avoids that noise.
    """
    explicit = _config_path_from_argv()
    cfg_path = resolve_config_path(explicit, OPENVIKING_CONFIG_ENV, DEFAULT_OV_CONF)
    if cfg_path is None:
        return
    try:
        with open(cfg_path, encoding="utf-8-sig") as f:
            data = json.load(f)
    except (OSError, ValueError, json.JSONDecodeError):
        return
    workspace = (data.get("storage") or {}).get("workspace")
    if not workspace or not isinstance(workspace, str):
        return
    ws = Path(workspace).expanduser()
    if not ws.is_absolute():
        ws = (Path.cwd() / ws).resolve()
    resources = ws / "viking" / "default" / "resources"
    resources.mkdir(parents=True, exist_ok=True)
    wt = resources / ".watch_tasks.json"
    try:
        if wt.exists():
            if wt.read_text(encoding="utf-8").strip():
                return
        wt.write_text('{"tasks": []}\n', encoding="utf-8")
    except OSError:
        return


def _normalize_legacy_config_fields() -> None:
    """Rewrite legacy config keys to the current OpenViking schema.

    Some installs still use old keys like ``base_url`` or ``dimensions``.
    OpenViking treats these as unknown and ignores them, which can break
    embedding/VLM setup in containerized environments.
    """
    explicit = _config_path_from_argv()
    cfg_path = resolve_config_path(explicit, OPENVIKING_CONFIG_ENV, DEFAULT_OV_CONF)
    if cfg_path is None:
        return

    try:
        with open(cfg_path, encoding="utf-8-sig") as f:
            data = json.load(f)
    except (OSError, ValueError, json.JSONDecodeError):
        return

    changed = False

    embedding_dense = ((data.get("embedding") or {}).get("dense") or {})
    if isinstance(embedding_dense, dict):
        if "base_url" in embedding_dense and "api_base" not in embedding_dense:
            embedding_dense["api_base"] = embedding_dense.pop("base_url")
            changed = True
        if "dimensions" in embedding_dense and "dimension" not in embedding_dense:
            embedding_dense["dimension"] = embedding_dense.pop("dimensions")
            changed = True

    vlm_cfg = data.get("vlm") or {}
    if isinstance(vlm_cfg, dict):
        if "base_url" in vlm_cfg and "api_base" not in vlm_cfg:
            vlm_cfg["api_base"] = vlm_cfg.pop("base_url")
            changed = True

    if not changed:
        return

    try:
        with open(cfg_path, "w", encoding="utf-8") as f:
            json.dump(data, f, indent=2)
            f.write("\n")
    except OSError:
        return


def _patch_pid_alive() -> None:
    import openviking.utils.process_lock as pl

    def _is_pid_alive(pid: int) -> bool:
        if pid <= 0:
            return False
        try:
            os.kill(pid, 0)
            return True
        except ProcessLookupError:
            return False
        except PermissionError:
            return True
        except OSError:
            # Windows: stale/invalid PID → WinError 87 etc.; treat as not running
            return False

    pl._is_pid_alive = _is_pid_alive  # type: ignore[misc]


def main() -> None:
    _patch_pid_alive()
    _normalize_legacy_config_fields()
    _ensure_watch_tasks_storage()
    runpy.run_module("openviking_cli.server_bootstrap", run_name="__main__")


if __name__ == "__main__":
    main()
