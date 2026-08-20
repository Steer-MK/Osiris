from __future__ import annotations

import argparse
import signal
from collections.abc import Sequence
from pathlib import Path
from threading import Event

WORKER_MODES = ("resolution",)


def parse_worker_mode(arguments: Sequence[str] | None = None) -> str:
    parser = argparse.ArgumentParser(description="Run an offline OSIRIS worker.")
    parser.add_argument("mode", choices=WORKER_MODES)
    return str(parser.parse_args(arguments).mode)


def run_worker(
    mode: str,
    *,
    ready_directory: Path = Path("/tmp/osiris-worker"),
    stop_event: Event | None = None,
) -> None:
    if mode not in WORKER_MODES:
        raise ValueError(f"unsupported worker mode: {mode}")

    ready_directory.mkdir(parents=True, exist_ok=True)
    (ready_directory / f"{mode}.ready").write_text("ready\n", encoding="ascii")

    shutdown = stop_event or Event()
    if stop_event is None:
        signal.signal(signal.SIGTERM, lambda *_: shutdown.set())
        signal.signal(signal.SIGINT, lambda *_: shutdown.set())
    shutdown.wait()


def main(arguments: Sequence[str] | None = None) -> None:
    run_worker(parse_worker_mode(arguments))


if __name__ == "__main__":
    main()
