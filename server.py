from __future__ import annotations

import asyncio
import json
import os
import re
import shutil
import subprocess
import time
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, JSONResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from watchfiles import Change, awatch

BASE_DIR = Path(__file__).resolve().parent
DOCS_DIR = BASE_DIR / "docs"
BUILD_DIR = BASE_DIR / ".build"
STATIC_DIR = BASE_DIR / "static"

MAIN_TEX_NAME = os.environ.get("LATEX_MAIN", "main.tex")
MAIN_TEX = DOCS_DIR / MAIN_TEX_NAME
COMPILED_PDF = BUILD_DIR / f"{MAIN_TEX.stem}.pdf"
LAST_GOOD_PDF = BUILD_DIR / f".{MAIN_TEX.stem}.last_good.pdf"
COMPILED_LOG = BUILD_DIR / f"{MAIN_TEX.stem}.log"

EXPORT_FILENAME = os.environ.get("LATEX_EXPORT_NAME", "document.pdf")
COMPILE_TIMEOUT_SECONDS = int(os.environ.get("LATEX_TIMEOUT", "120"))

WATCHED_EXTENSIONS = {
    ".tex",
    ".bib",
    ".cls",
    ".sty",
    ".bst",
    ".def",
    ".cfg",
    ".png",
    ".jpg",
    ".jpeg",
    ".pdf",
    ".svg",
    ".eps",
    ".csv",
    ".txt",
}

IGNORED_SUFFIXES = (
    ".swp",
    ".swo",
    ".swx",
    ".tmp",
    ".temp",
    ".bak",
    ".part",
    ".aux",
    ".log",
    ".fls",
    ".fdb_latexmk",
    ".out",
    ".toc",
    ".lof",
    ".lot",
    ".bbl",
    ".blg",
    ".synctex",
    ".synctex.gz",
    "~",
)

ERROR_START_PATTERNS = (
    re.compile(r"^! "),
    re.compile(r"^.+:\d+: "),
    re.compile(r"^(LaTeX|Package \S+|Class \S+) Error:"),
    re.compile(r"^Emergency stop\."),
    re.compile(r"^Fatal error occurred"),
    re.compile(r"^Undefined control sequence"),
    re.compile(r"^Latexmk: .*error", re.IGNORECASE),
    re.compile(r"^! LaTeX Error:"),
)


def is_relevant_change(_change: Change, raw_path: str) -> bool:
    path = Path(raw_path)

    try:
        resolved = path.resolve()
        if BUILD_DIR.resolve() in resolved.parents or resolved == BUILD_DIR.resolve():
            return False
    except OSError:
        pass

    name = path.name
    if not name or name.startswith(".#") or name.startswith("#") or name == ".DS_Store":
        return False

    lower_name = name.lower()
    if any(lower_name.endswith(suffix) for suffix in IGNORED_SUFFIXES):
        return False

    return path.suffix.lower() in WATCHED_EXTENSIONS


def format_sse(payload: dict[str, Any]) -> str:
    return f"data: {json.dumps(payload)}\n\n"


def get_active_pdf() -> Path | None:
    if LAST_GOOD_PDF.is_file() and LAST_GOOD_PDF.stat().st_size > 0:
        return LAST_GOOD_PDF
    if COMPILED_PDF.is_file() and COMPILED_PDF.stat().st_size > 0:
        return COMPILED_PDF
    return None


def extract_error_snippet(stdout: str, stderr: str, log_path: Path, compile_started: float) -> str:
    combined_parts: list[str] = []

    log_text = ""
    if log_path.is_file():
        try:
            if log_path.stat().st_mtime >= compile_started - 2.0:
                log_text = log_path.read_text(encoding="utf-8", errors="replace")
        except OSError:
            pass

    source = log_text or "\n".join(part for part in (stdout, stderr) if part)
    lines = source.splitlines()

    if lines:
        captured: list[str] = []
        i = 0
        while i < len(lines):
            line = lines[i]
            if any(pattern.search(line) for pattern in ERROR_START_PATTERNS):
                block = lines[max(0, i) : min(len(lines), i + 8)]
                captured.append("\n".join(block))
                i += 8
                continue
            i += 1
        if captured:
            combined_parts.append("\n\n".join(captured))

    if not combined_parts:
        fallback = "\n".join(part.strip() for part in (stderr, stdout) if part.strip())
        if not fallback and log_text:
            fallback = "\n".join(log_text.splitlines()[-40:])
        combined_parts.append(fallback or "Compilation failed with no diagnostic output.")

    message = "\n\n".join(part for part in combined_parts if part).strip()
    max_chars = 12_000
    if len(message) > max_chars:
        message = "... (truncated) ...\n" + message[-max_chars:]
    return message


def _get_latex_env() -> dict[str, str]:
    """Build subprocess environment, ensuring common Windows TeX/Perl paths are on PATH."""
    env = os.environ.copy()
    if os.name != "nt":
        return env

    current_path = env.get("PATH", "")
    if shutil.which("latexmk", path=current_path) and shutil.which("perl", path=current_path):
        return env

    candidates: list[Path] = []
    local_app_data = env.get("LOCALAPPDATA")
    if local_app_data:
        candidates.append(Path(local_app_data) / "Programs" / "MiKTeX" / "miktex" / "bin" / "x64")
    program_files = env.get("ProgramFiles", r"C:\Program Files")
    candidates.extend([
        Path(program_files) / "MiKTeX" / "miktex" / "bin" / "x64",
        Path(r"C:\Strawberry\perl\bin"),
        Path(r"C:\Strawberry\perl\site\bin"),
        Path(r"C:\Strawberry\c\bin"),
    ])

    extra = [str(p) for p in candidates if p.is_dir() and str(p) not in current_path]
    if extra:
        env["PATH"] = os.pathsep.join([current_path, *extra]) if current_path else os.pathsep.join(extra)
    return env


def _run_latexmk_sync() -> dict[str, Any]:
    started_at = time.time()
    BUILD_DIR.mkdir(parents=True, exist_ok=True)
    DOCS_DIR.mkdir(parents=True, exist_ok=True)

    if not MAIN_TEX.is_file():
        return {
            "status": "error",
            "timestamp": int(time.time() * 1000),
            "duration_ms": 0,
            "log": f"Main TeX file not found: {MAIN_TEX}",
        }

    latex_env = _get_latex_env()
    latexmk_path = shutil.which("latexmk", path=latex_env.get("PATH"))
    if not latexmk_path:
        return {
            "status": "error",
            "timestamp": int(time.time() * 1000),
            "duration_ms": 0,
            "log": (
                "latexmk was not found on PATH.\n"
                "Install TeX Live or MiKTeX (plus Perl on Windows for latexmk), "
                "restart your terminal, and verify with: latexmk --version"
            ),
        }

    try:
        outdir_arg = os.path.relpath(BUILD_DIR, DOCS_DIR)
    except ValueError:
        outdir_arg = str(BUILD_DIR)

    cmd = [
        latexmk_path,
        "-pdf",
        "-interaction=nonstopmode",
        "-halt-on-error",
        "-file-line-error",
        f"-outdir={outdir_arg}",
        MAIN_TEX.name,
    ]

    try:
        result = subprocess.run(
            cmd,
            cwd=str(DOCS_DIR),
            env=latex_env,
            stdin=subprocess.DEVNULL,
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=COMPILE_TIMEOUT_SECONDS,
        )
    except subprocess.TimeoutExpired:
        duration_ms = int((time.time() - started_at) * 1000)
        return {
            "status": "error",
            "timestamp": int(time.time() * 1000),
            "duration_ms": duration_ms,
            "log": f"latexmk timed out after {COMPILE_TIMEOUT_SECONDS} seconds.",
        }
    except OSError as exc:
        duration_ms = int((time.time() - started_at) * 1000)
        return {
            "status": "error",
            "timestamp": int(time.time() * 1000),
            "duration_ms": duration_ms,
            "log": f"Failed to execute latexmk: {exc}",
        }

    duration_ms = int((time.time() - started_at) * 1000)
    finished_ms = int(time.time() * 1000)

    if result.returncode == 0 and COMPILED_PDF.is_file() and COMPILED_PDF.stat().st_size > 0:
        tmp_pdf = BUILD_DIR / f".{MAIN_TEX.stem}.tmp.pdf"
        shutil.copy2(COMPILED_PDF, tmp_pdf)
        os.replace(tmp_pdf, LAST_GOOD_PDF)
        return {
            "status": "ok",
            "timestamp": finished_ms,
            "duration_ms": duration_ms,
        }

    snippet = extract_error_snippet(result.stdout or "", result.stderr or "", COMPILED_LOG, started_at)
    return {
        "status": "error",
        "timestamp": finished_ms,
        "duration_ms": duration_ms,
        "log": snippet,
    }


class CompilerManager:
    def __init__(self) -> None:
        self.is_compiling = False
        self.pending_recompile = False
        self.clients: set[asyncio.Queue[dict[str, Any]]] = set()
        self.last_event: dict[str, Any] = {
            "status": "idle",
            "timestamp": int(time.time() * 1000),
        }
        self._worker_task: asyncio.Task[None] | None = None

    def broadcast(self, event: dict[str, Any]) -> None:
        self.last_event = event
        stale: list[asyncio.Queue[dict[str, Any]]] = []
        for queue in self.clients:
            if queue.full():
                try:
                    queue.get_nowait()
                except asyncio.QueueEmpty:
                    pass
            try:
                queue.put_nowait(event)
            except asyncio.QueueFull:
                stale.append(queue)
        for queue in stale:
            self.clients.discard(queue)

    def schedule_compile(self, reason: str = "change") -> None:
        if self.is_compiling:
            self.pending_recompile = True
            return
        self.is_compiling = True
        self.pending_recompile = False
        self._worker_task = asyncio.create_task(self._run_loop(reason))

    async def _run_loop(self, reason: str) -> None:
        try:
            while True:
                self.pending_recompile = False
                self.broadcast(
                    {
                        "status": "compiling",
                        "timestamp": int(time.time() * 1000),
                        "reason": reason,
                    }
                )
                outcome = await asyncio.to_thread(_run_latexmk_sync)
                self.broadcast(outcome)
                if not self.pending_recompile:
                    break
                reason = "queued"
        except asyncio.CancelledError:
            pass
        finally:
            self.is_compiling = False
            self.pending_recompile = False

    def subscribe(self) -> asyncio.Queue[dict[str, Any]]:
        queue: asyncio.Queue[dict[str, Any]] = asyncio.Queue(maxsize=32)
        self.clients.add(queue)
        return queue

    def unsubscribe(self, queue: asyncio.Queue[dict[str, Any]]) -> None:
        self.clients.discard(queue)

    async def shutdown(self) -> None:
        if self._worker_task and not self._worker_task.done():
            self._worker_task.cancel()
            try:
                await self._worker_task
            except asyncio.CancelledError:
                pass


compiler = CompilerManager()


async def watch_docs(stop_event: asyncio.Event) -> None:
    DOCS_DIR.mkdir(parents=True, exist_ok=True)
    async for changes in awatch(
        DOCS_DIR,
        watch_filter=is_relevant_change,
        debounce=250,
        step=50,
        stop_event=stop_event,
    ):
        if changes:
            compiler.schedule_compile(reason="file_change")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    DOCS_DIR.mkdir(parents=True, exist_ok=True)
    BUILD_DIR.mkdir(parents=True, exist_ok=True)

    stop_event = asyncio.Event()
    watcher_task = asyncio.create_task(watch_docs(stop_event))
    compiler.schedule_compile(reason="startup")

    try:
        yield
    finally:
        stop_event.set()
        watcher_task.cancel()
        try:
            await watcher_task
        except asyncio.CancelledError:
            pass
        await compiler.shutdown()


app = FastAPI(title="LaTeX Live Preview Server", lifespan=lifespan)
app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")


@app.get("/")
async def serve_index() -> FileResponse:
    return FileResponse(
        STATIC_DIR / "index.html",
        headers={"Cache-Control": "no-store, no-cache, must-revalidate"},
    )


@app.get("/pdf")
async def serve_pdf() -> FileResponse:
    pdf_path = get_active_pdf()
    if pdf_path is None:
        raise HTTPException(status_code=404, detail="No compiled PDF available yet.")
    return FileResponse(
        pdf_path,
        media_type="application/pdf",
        headers={
            "Cache-Control": "no-store, no-cache, must-revalidate",
            "Pragma": "no-cache",
            "Expires": "0",
        },
    )


@app.get("/export")
async def export_pdf() -> FileResponse:
    pdf_path = get_active_pdf()
    if pdf_path is None:
        raise HTTPException(status_code=404, detail="No compiled PDF available to export.")
    return FileResponse(
        pdf_path,
        media_type="application/pdf",
        filename=EXPORT_FILENAME,
        headers={
            "Content-Disposition": f'attachment; filename="{EXPORT_FILENAME}"',
            "Cache-Control": "no-store, no-cache, must-revalidate",
        },
    )


@app.post("/compile")
async def trigger_compile() -> JSONResponse:
    compiler.schedule_compile(reason="manual")
    return JSONResponse({"queued": True, "is_compiling": compiler.is_compiling})


@app.get("/status")
async def get_status() -> JSONResponse:
    pdf_path = get_active_pdf()
    return JSONResponse(
        {
            **compiler.last_event,
            "is_compiling": compiler.is_compiling,
            "has_pdf": pdf_path is not None,
            "main_tex": MAIN_TEX.name,
            "export_name": EXPORT_FILENAME,
        }
    )


@app.get("/events")
async def stream_events(request: Request) -> StreamingResponse:
    queue = compiler.subscribe()

    async def event_generator():
        try:
            yield format_sse(compiler.last_event)
            while True:
                if await request.is_disconnected():
                    break
                try:
                    event = await asyncio.wait_for(queue.get(), timeout=15.0)
                    yield format_sse(event)
                except asyncio.TimeoutError:
                    yield ": ping\n\n"
        finally:
            compiler.unsubscribe(queue)

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )
