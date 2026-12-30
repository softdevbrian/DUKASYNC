#!/usr/bin/env python3
"""
DUKASYNC — Unified Full-Stack Development Launcher (Django 5 + Next.js 15)
Run with:
    python dukasync.py

Features:
- Detects occupied TCP ports (IPv4 & IPv6, including Windows exclusive bind check)
  so it never collides with or reuses an already-occupied port.
- Dynamically wires NEXT_PUBLIC_API_URL, FRONTEND_BASE_URL (for Brevo emails),
  and CORS_ALLOWED_ORIGINS to the assigned ports.
- Prints a formatted Neo-Brutalist terminal dashboard with all Web & API routes.
- Gracefully stops both Backend & Frontend process trees on Ctrl + C.
"""

from __future__ import annotations

import argparse
import os
import platform
import shutil
import signal
import socket
import subprocess
import sys
import threading
import time
from pathlib import Path
from typing import TextIO

ROOT_DIR = Path(__file__).resolve().parent
BACKEND_DIR = ROOT_DIR / "backend"
WEB_DIR = ROOT_DIR / "web"

DEFAULT_BACKEND_PORT = 8000
DEFAULT_FRONTEND_PORT = 3000


def enable_windows_ansi() -> None:
    """Enable VT100 ANSI escape sequences on Windows consoles."""
    if os.name == "nt":
        os.system("")


class Ansi:
    RESET = "\033[0m"
    BOLD = "\033[1m"
    DIM = "\033[2m"
    AMBER = "\033[38;5;214m"
    GREEN = "\033[38;5;41m"
    CYAN = "\033[38;5;45m"
    BLUE = "\033[38;5;75m"
    RED = "\033[38;5;196m"
    SLATE = "\033[38;5;245m"
    WHITE = "\033[97m"


def read_demo_flag_from_env_file() -> str:
    """Inspect backend/.env or environment for ENABLE_DEMO_LOGIN status display."""
    if "ENABLE_DEMO_LOGIN" in os.environ:
        return os.environ["ENABLE_DEMO_LOGIN"]
    env_file = BACKEND_DIR / ".env"
    if env_file.exists():
        for line in env_file.read_text(encoding="utf-8", errors="ignore").splitlines():
            stripped = line.strip()
            if stripped.startswith("ENABLE_DEMO_LOGIN="):
                return stripped.split("=", 1)[1].strip()
    return "True"


def is_port_occupied(port: int) -> bool:
    """
    Return True if `port` is already in use on localhost (IPv4 or IPv6).
    Uses active socket connect probes plus an exclusive bind probe on Windows
    so existing listeners are never shared or reused.
    """
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as probe_v4:
        probe_v4.settimeout(0.25)
        if probe_v4.connect_ex(("127.0.0.1", port)) == 0:
            return True

    if socket.has_ipv6:
        try:
            with socket.socket(socket.AF_INET6, socket.SOCK_STREAM) as probe_v6:
                probe_v6.settimeout(0.25)
                if probe_v6.connect_ex(("::1", port, 0, 0)) == 0:
                    return True
        except OSError:
            pass

    for host in ("127.0.0.1", "0.0.0.0"):
        try:
            with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as bind_sock:
                if hasattr(socket, "SO_EXCLUSIVEADDRUSE"):
                    bind_sock.setsockopt(
                        socket.SOL_SOCKET,
                        socket.SO_EXCLUSIVEADDRUSE,
                        1,
                    )
                bind_sock.bind((host, port))
        except OSError:
            return True

    return False


def find_available_port(
    preferred_port: int,
    exclude_ports: set[int] | None = None,
    max_scan: int = 100,
) -> tuple[int, list[int]]:
    """Find the first available port starting at `preferred_port`."""
    excluded = exclude_ports or set()
    skipped: list[int] = []

    for candidate in range(preferred_port, preferred_port + max_scan):
        if candidate in excluded:
            continue
        if is_port_occupied(candidate):
            skipped.append(candidate)
            continue
        return candidate, skipped

    raise RuntimeError(
        f"Could not find an open port in range {preferred_port}..{preferred_port + max_scan}."
    )


def resolve_backend_python() -> str:
    """Prefer the project's virtualenv Python inside backend/venv if present."""
    if os.name == "nt":
        candidates = [
            BACKEND_DIR / "venv" / "Scripts" / "python.exe",
            ROOT_DIR / "venv" / "Scripts" / "python.exe",
        ]
    else:
        candidates = [
            BACKEND_DIR / "venv" / "bin" / "python",
            ROOT_DIR / "venv" / "bin" / "python",
        ]

    for candidate in candidates:
        if candidate.exists():
            return str(candidate)

    return sys.executable


def resolve_npm_executable() -> str:
    """Resolve npm/npm.cmd across Windows, macOS, and Linux."""
    npm_cmd = "npm.cmd" if os.name == "nt" else "npm"
    resolved = shutil.which(npm_cmd) or shutil.which("npm")
    if not resolved:
        raise FileNotFoundError(
            "Could not find 'npm' in PATH. Please install Node.js 18+ to run the Next.js frontend."
        )
    return resolved


def stream_output(
    pipe: TextIO | None,
    prefix: str,
    color: str,
    stop_event: threading.Event,
) -> None:
    """Forward subprocess stdout/stderr lines with a colorized service tag."""
    if pipe is None:
        return
    try:
        for raw_line in iter(pipe.readline, ""):
            if stop_event.is_set():
                break
            line = raw_line.rstrip("\r\n")
            if not line:
                continue
            sys.stdout.write(f"{color}{Ansi.BOLD}{prefix}{Ansi.RESET} {line}\n")
            sys.stdout.flush()
    except (ValueError, OSError):
        pass


def terminate_process_tree(proc: subprocess.Popen[str] | None, label: str) -> None:
    """Cleanly stop a server process and all of its child processes."""
    if proc is None or proc.poll() is not None:
        return

    sys.stdout.write(f"{Ansi.AMBER}  -> Stopping {label} (PID {proc.pid})...{Ansi.RESET}\n")
    sys.stdout.flush()

    try:
        if os.name == "nt":
            subprocess.run(
                ["taskkill", "/F", "/T", "/PID", str(proc.pid)],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                check=False,
            )
        else:
            try:
                os.killpg(os.getpgid(proc.pid), signal.SIGTERM)
            except ProcessLookupError:
                pass
            try:
                proc.wait(timeout=4)
            except subprocess.TimeoutExpired:
                try:
                    os.killpg(os.getpgid(proc.pid), signal.SIGKILL)
                except ProcessLookupError:
                    pass
    except Exception:
        try:
            proc.kill()
        except Exception:
            pass


def print_dashboard(
    backend_port: int,
    backend_skipped: list[int],
    frontend_port: int,
    frontend_skipped: list[int],
    python_bin: str,
    demo_flag: str,
) -> None:
    fe_base = f"http://localhost:{frontend_port}"
    be_base = f"http://127.0.0.1:{backend_port}"

    border = f"{Ansi.AMBER}{Ansi.BOLD}{'═' * 78}{Ansi.RESET}"
    thin_div = f"{Ansi.SLATE}{'─' * 78}{Ansi.RESET}"

    print(f"\n{border}")
    print(
        f"{Ansi.AMBER}{Ansi.BOLD}  DUKASYNC {Ansi.WHITE}• MULTI-TENANT OFFLINE POS, VAN-SALES & KRA eTIMS PLATFORM{Ansi.RESET}"
    )
    print(
        f"{Ansi.SLATE}  Neo-Brutalist Industrial Launcher  |  OS: {platform.system()} {platform.release()}  |  ENABLE_DEMO_LOGIN={demo_flag}{Ansi.RESET}"
    )
    print(border)

    print(f"\n{Ansi.BOLD}{Ansi.WHITE}  [PORT ALLOCATION & COLLISION GUARD]{Ansi.RESET}")
    if backend_skipped:
        skipped_str = ", ".join(str(p) for p in backend_skipped)
        print(
            f"  {Ansi.AMBER}• Backend Port Shift :{Ansi.RESET} Port(s) {skipped_str} occupied -> Assigned {Ansi.GREEN}{Ansi.BOLD}{backend_port}{Ansi.RESET}"
        )
    else:
        print(
            f"  {Ansi.GREEN}• Backend Port       :{Ansi.RESET} {Ansi.GREEN}{Ansi.BOLD}{backend_port}{Ansi.RESET} (Default free)"
        )

    if frontend_skipped:
        skipped_str = ", ".join(str(p) for p in frontend_skipped)
        print(
            f"  {Ansi.AMBER}• Frontend Port Shift:{Ansi.RESET} Port(s) {skipped_str} occupied -> Assigned {Ansi.CYAN}{Ansi.BOLD}{frontend_port}{Ansi.RESET}"
        )
    else:
        print(
            f"  {Ansi.GREEN}• Frontend Port      :{Ansi.RESET} {Ansi.CYAN}{Ansi.BOLD}{frontend_port}{Ansi.RESET} (Default free)"
        )

    print(f"\n{thin_div}")
    print(f"{Ansi.CYAN}{Ansi.BOLD}  [FRONTEND — NEXT.js 15 LANDING, AUTH & POS WORKSPACES]{Ansi.RESET}")
    print(f"  {Ansi.WHITE}• Product Landing Page        :{Ansi.RESET}  {Ansi.CYAN}{Ansi.BOLD}{fe_base}{Ansi.RESET}")
    print(f"  {Ansi.WHITE}• Login (+ Conditional Demo)  :{Ansi.RESET}  {Ansi.CYAN}{Ansi.BOLD}{fe_base}/login{Ansi.RESET}")
    print(f"  {Ansi.WHITE}• Create Business Account     :{Ansi.RESET}  {Ansi.CYAN}{fe_base}/signup{Ansi.RESET}")
    print(f"  {Ansi.WHITE}• POS Register Workspace      :{Ansi.RESET}  {Ansi.CYAN}{fe_base}/pos{Ansi.RESET}")
    print(f"  {Ansi.WHITE}• Inventory & GRN Builder     :{Ansi.RESET}  {Ansi.CYAN}{fe_base}/inventory{Ansi.RESET}")
    print(f"  {Ansi.WHITE}• Conflict Resolution Bench   :{Ansi.RESET}  {Ansi.CYAN}{fe_base}/conflicts{Ansi.RESET}")
    print(f"  {Ansi.WHITE}• KRA eTIMS OSCU & VAT 16%    :{Ansi.RESET}  {Ansi.CYAN}{fe_base}/etims{Ansi.RESET}")
    print(f"  {Ansi.WHITE}• Team, Branches & Catalog    :{Ansi.RESET}  {Ansi.CYAN}{fe_base}/team{Ansi.RESET}")

    print(f"\n{thin_div}")
    print(f"{Ansi.GREEN}{Ansi.BOLD}  [BACKEND — DJANGO 5 + DRF JWT & BREVO SMTP API]{Ansi.RESET}")
    print(f"  {Ansi.WHITE}• Interactive Swagger UI Docs :{Ansi.RESET}  {Ansi.GREEN}{Ansi.BOLD}{be_base}/api/docs/{Ansi.RESET}")
    print(f"  {Ansi.WHITE}• OpenAPI 3.0 Schema JSON     :{Ansi.RESET}  {Ansi.GREEN}{be_base}/api/schema/{Ansi.RESET}")
    print(f"  {Ansi.WHITE}• Auth Config & Demo Flag     :{Ansi.RESET}  {Ansi.GREEN}{be_base}/api/v1/auth/config/{Ansi.RESET}")
    print(f"  {Ansi.WHITE}• Django Admin Console        :{Ansi.RESET}  {Ansi.GREEN}{be_base}/admin/{Ansi.RESET}")
    print(f"  {Ansi.WHITE}• Flutter Emulator Command    :{Ansi.RESET}  {Ansi.AMBER}cd mobile && flutter run --dart-define=API_BASE_URL=http://10.0.2.2:{backend_port}/api/v1{Ansi.RESET}")

    print(f"\n{thin_div}")
    print(f"  {Ansi.SLATE}Python Interpreter : {python_bin}{Ansi.RESET}")
    print(
        f"  {Ansi.AMBER}{Ansi.BOLD}Press Ctrl + C at any time to cleanly stop both servers.{Ansi.RESET}"
    )
    print(f"{border}\n")
    sys.stdout.flush()


def main() -> int:
    enable_windows_ansi()

    parser = argparse.ArgumentParser(
        description="Run DukaSync Django backend and Next.js frontend concurrently with automatic port collision avoidance."
    )
    parser.add_argument(
        "--backend-port",
        type=int,
        default=DEFAULT_BACKEND_PORT,
        help=f"Preferred starting port for Django backend (default: {DEFAULT_BACKEND_PORT})",
    )
    parser.add_argument(
        "--frontend-port",
        type=int,
        default=DEFAULT_FRONTEND_PORT,
        help=f"Preferred starting port for Next.js frontend (default: {DEFAULT_FRONTEND_PORT})",
    )
    parser.add_argument(
        "--check-only",
        action="store_true",
        help="Probe available ports, display the link dashboard, and exit immediately.",
    )
    args = parser.parse_args()

    if not BACKEND_DIR.exists():
        print(f"{Ansi.RED}Error: Backend directory not found at {BACKEND_DIR}{Ansi.RESET}")
        return 1
    if not WEB_DIR.exists():
        print(f"{Ansi.RED}Error: Frontend directory not found at {WEB_DIR}{Ansi.RESET}")
        return 1

    python_bin = resolve_backend_python()
    npm_bin = resolve_npm_executable()
    demo_flag = read_demo_flag_from_env_file()

    backend_port, backend_skipped = find_available_port(args.backend_port)
    frontend_port, frontend_skipped = find_available_port(
        args.frontend_port,
        exclude_ports={backend_port},
    )

    print_dashboard(
        backend_port=backend_port,
        backend_skipped=backend_skipped,
        frontend_port=frontend_port,
        frontend_skipped=frontend_skipped,
        python_bin=python_bin,
        demo_flag=demo_flag,
    )

    if args.check_only:
        return 0

    sqlite_db = BACKEND_DIR / "db.sqlite3"
    if not sqlite_db.exists():
        print(
            f"{Ansi.AMBER}[BOOTSTRAP] No db.sqlite3 found — running initial migrations & seed_dukasync...{Ansi.RESET}"
        )
        subprocess.run([python_bin, "manage.py", "migrate", "--noinput"], cwd=str(BACKEND_DIR), check=True)
        subprocess.run([python_bin, "manage.py", "seed_dukasync"], cwd=str(BACKEND_DIR), check=True)

    backend_env = os.environ.copy()
    backend_env["PYTHONUNBUFFERED"] = "1"
    backend_env["FRONTEND_BASE_URL"] = f"http://localhost:{frontend_port}"
    existing_cors = backend_env.get(
        "CORS_ALLOWED_ORIGINS",
        "http://127.0.0.1:3000,http://localhost:3000,http://127.0.0.1:3003",
    )
    dynamic_origins = f"http://localhost:{frontend_port},http://127.0.0.1:{frontend_port}"
    backend_env["CORS_ALLOWED_ORIGINS"] = f"{existing_cors},{dynamic_origins}"

    frontend_env = os.environ.copy()
    frontend_env["PORT"] = str(frontend_port)
    frontend_env["NEXT_PUBLIC_API_URL"] = f"http://127.0.0.1:{backend_port}/api/v1"

    popen_kwargs: dict[str, object] = {}
    if os.name == "nt":
        popen_kwargs["creationflags"] = subprocess.CREATE_NEW_PROCESS_GROUP
    else:
        popen_kwargs["start_new_session"] = True

    backend_proc: subprocess.Popen[str] | None = None
    frontend_proc: subprocess.Popen[str] | None = None
    stop_event = threading.Event()

    try:
        backend_cmd = [
            python_bin,
            "manage.py",
            "runserver",
            f"0.0.0.0:{backend_port}",
            "--noreload",
        ]
        backend_proc = subprocess.Popen(
            backend_cmd,
            cwd=str(BACKEND_DIR),
            env=backend_env,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
            encoding="utf-8",
            errors="replace",
            bufsize=1,
            **popen_kwargs,
        )

        frontend_cmd = [
            npm_bin,
            "run",
            "dev",
            "--",
            "--port",
            str(frontend_port),
        ]
        frontend_proc = subprocess.Popen(
            frontend_cmd,
            cwd=str(WEB_DIR),
            env=frontend_env,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
            encoding="utf-8",
            errors="replace",
            bufsize=1,
            **popen_kwargs,
        )

        t_back = threading.Thread(
            target=stream_output,
            args=(backend_proc.stdout, f"[DJANGO :{backend_port}]", Ansi.GREEN, stop_event),
            daemon=True,
        )
        t_front = threading.Thread(
            target=stream_output,
            args=(frontend_proc.stdout, f"[NEXTJS :{frontend_port}]", Ansi.CYAN, stop_event),
            daemon=True,
        )
        t_back.start()
        t_front.start()

        while True:
            time.sleep(0.4)
            be_status = backend_proc.poll()
            fe_status = frontend_proc.poll()

            if be_status is not None:
                print(
                    f"\n{Ansi.RED}{Ansi.BOLD}[ALERT] Django backend exited with code {be_status}. Shutting down...{Ansi.RESET}"
                )
                break
            if fe_status is not None:
                print(
                    f"\n{Ansi.RED}{Ansi.BOLD}[ALERT] Next.js frontend exited with code {fe_status}. Shutting down...{Ansi.RESET}"
                )
                break

    except KeyboardInterrupt:
        print(
            f"\n\n{Ansi.AMBER}{Ansi.BOLD}[SHUTDOWN] Ctrl + C received — stopping DukaSync servers...{Ansi.RESET}"
        )
    finally:
        stop_event.set()
        terminate_process_tree(frontend_proc, f"Next.js Frontend (:{frontend_port})")
        terminate_process_tree(backend_proc, f"Django Backend (:{backend_port})")
        print(
            f"{Ansi.GREEN}{Ansi.BOLD}[DONE] All DukaSync server processes stopped cleanly.{Ansi.RESET}\n"
        )

    return 0


if __name__ == "__main__":
    sys.exit(main())
