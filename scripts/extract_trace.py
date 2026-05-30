#!/usr/bin/env python3
from __future__ import annotations

import json
import plistlib
import re
import subprocess
import tempfile
import xml.etree.ElementTree as ET
from datetime import datetime
from pathlib import Path
from typing import Any

TRACE_PATH = Path("/Users/catsjuice/Desktop/ScreenCamTests/benchmark/Compare-2.trace")
PROJECT_ROOT = Path(__file__).resolve().parents[1]
OUTPUT_PATH = PROJECT_ROOT / "src" / "data" / "benchmark.ts"

GIB = 1024**3
MIB = 1024**2

TEST_DEVICE_INFO = {
    "device": "MacBook Pro 14 英寸",
    "chip": "M5 Max",
    "memory": "128G 内存",
    "display": "Studio Display XDR (5120x2880)",
}

APP_CONFIG = {
    "screencam": {
        "name": "ScreenCam",
        "architecture": "Native macOS",
        "icon": "/icons/screencam.png",
        "color": "#BC2221",
        "app_path": Path("/Applications/ScreenCamTF.app"),
        "exportResolution": "5K 60fps",
    },
    "screenstudio": {
        "name": "Screen Studio",
        "architecture": "Electron",
        "icon": "/icons/screen-studio.png",
        "color": "#A03EF5",
        "app_path": Path("/Applications/Screen Studio.app"),
        "exportResolution": "4K 60fps",
    },
    "recordly": {
        "name": "Recordly",
        "architecture": "Electron",
        "icon": "/icons/recordly.png",
        "color": "#0066F5",
        "app_path": Path("/Applications/Recordly.app"),
        "exportResolution": "1080p 60fps",
    },
}

SCENARIOS = {
    "record": {"label": "屏幕录制", "shortLabel": "录制"},
    "play": {"label": "预览播放", "shortLabel": "播放"},
    "export": {"label": "导出", "shortLabel": "导出"},
}

RUN_NAME_RE = re.compile(r"^(ScreenCam|ScreenStudio|Recordly)-(Record|Play|Export)(?:-([^-]+))?(?:-1)?$")


def run_xctrace(args: list[str], output: Path) -> None:
    subprocess.run(
        ["xctrace", "export", "--input", str(TRACE_PATH), *args, "--output", str(output)],
        check=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )


def read_app_version(config: dict[str, Any]) -> dict[str, str]:
    info_path = config["app_path"] / "Contents" / "Info.plist"
    if not info_path.exists():
        return {"version": "unknown", "build": "unknown"}
    with info_path.open("rb") as file:
        plist = plistlib.load(file)
    return {
        "version": str(plist.get("CFBundleShortVersionString", "unknown")),
        "build": str(plist.get("CFBundleVersion", "unknown")),
    }


def parse_run_name(name: str) -> tuple[str, str, str | None]:
    match = RUN_NAME_RE.match(name)
    if not match:
        raise ValueError(f"Unexpected run name: {name}")
    product, scenario, resolution = match.groups()
    app_id = {
        "ScreenCam": "screencam",
        "ScreenStudio": "screenstudio",
        "Recordly": "recordly",
    }[product]
    scenario_id = {
        "Record": "record",
        "Play": "play",
        "Export": "export",
    }[scenario]
    return app_id, scenario_id, resolution


def normalize_resolution(resolution: str) -> str:
    match = re.fullmatch(r"(\d+)k(\d+fps)", resolution, flags=re.IGNORECASE)
    if match:
        return f"{match.group(1)}K {match.group(2).lower()}"
    match = re.fullmatch(r"(\d+p)(\d+fps)", resolution, flags=re.IGNORECASE)
    if match:
        return f"{match.group(1).lower()} {match.group(2).lower()}"
    if resolution.lower().endswith("k"):
        return f"{resolution[:-1]}K"
    return resolution


def trace_run_names() -> list[str]:
    return [path.name for path in sorted(TRACE_PATH.glob("Trace*.run"), key=lambda path: path.stat().st_mtime)]


def parse_toc(toc_path: Path) -> tuple[list[dict[str, Any]], dict[str, str]]:
    root = ET.parse(toc_path).getroot()
    runs: list[dict[str, Any]] = []
    device = root.find("run/info/target/device")
    environment = {
        "device": device.attrib.get("model", "unknown") if device is not None else "unknown",
        "os": device.attrib.get("os-version", "unknown") if device is not None else "unknown",
        "template": root.findtext("run/info/summary/template-name", default="Activity Monitor"),
    }

    core_runs = trace_run_names()
    for run in root.findall("run"):
        number = int(run.attrib["number"])
        name = run.attrib["name"]
        app_id, scenario_id, resolution = parse_run_name(name)
        table_count = len(run.findall("data/table"))
        runs.append(
            {
                "id": f"{app_id}-{scenario_id}",
                "runNumber": number,
                "coreRun": core_runs[number - 1] if number - 1 < len(core_runs) else "",
                "name": name,
                "appId": app_id,
                "scenario": scenario_id,
                "resolution": normalize_resolution(resolution) if resolution else APP_CONFIG[app_id]["exportResolution"],
                "duration": float(run.findtext("info/summary/duration", default="0")),
                "startDate": run.findtext("info/summary/start-date", default=""),
                "endDate": run.findtext("info/summary/end-date", default=""),
                "endReason": run.findtext("info/summary/end-reason", default=""),
                "tableCount": table_count,
                "status": "sampled" if table_count else "metadata-only",
                "samples": [],
                "stats": None,
            }
        )
    return runs, environment


def parse_numeric_element(
    element: ET.Element, id_map: dict[str, tuple[float | None, str | None]]
) -> tuple[float | None, str | None]:
    if element.tag == "sentinel":
        return None, None
    if "ref" in element.attrib:
        return id_map.get(element.attrib["ref"], (None, None))
    text = (element.text or "").strip()
    value = float(text) if text else None
    fmt = element.attrib.get("fmt")
    if "id" in element.attrib:
        id_map[element.attrib["id"]] = (value, fmt)
    return value, fmt


def parse_system_samples(system_path: Path) -> dict[int, list[dict[str, Any]]]:
    root = ET.parse(system_path).getroot()
    schema = root.find("node/schema")
    if schema is None:
        return {}
    columns = [col.findtext("mnemonic", default="") for col in schema.findall("col")]
    rows_by_run: dict[int, list[dict[str, Any]]] = {}

    for node in root.findall("node"):
        match = re.search(r"/run\[(\d+)\]", node.attrib.get("xpath", ""))
        if not match:
            continue
        run_number = int(match.group(1))
        id_map: dict[str, tuple[float | None, str | None]] = {}
        rows: list[dict[str, Any]] = []
        for row in node.findall("row"):
            parsed: dict[str, float | None] = {}
            for index, element in enumerate(list(row)):
                if index >= len(columns):
                    continue
                value, _ = parse_numeric_element(element, id_map)
                parsed[columns[index]] = value
            rows.append(parsed)
        rows_by_run[run_number] = rows
    return rows_by_run


def weighted_average(rows: list[dict[str, Any]], key: str) -> float | None:
    weighted_sum = 0.0
    duration_sum = 0.0
    for row in rows:
        value = row.get(key)
        duration = (row.get("duration") or 0) / 1_000_000_000
        if value is not None and duration > 0:
            weighted_sum += value * duration
            duration_sum += duration
    return weighted_sum / duration_sum if duration_sum else None


def max_value(rows: list[dict[str, Any]], key: str) -> float | None:
    values = [row.get(key) for row in rows if row.get(key) is not None]
    return max(values) if values else None


def round_or_none(value: float | None, digits: int = 2) -> float | None:
    return None if value is None else round(value, digits)


def metric_stats(rows: list[dict[str, Any]], key: str, divisor: float = 1, digits: int = 2) -> dict[str, float | None]:
    avg = weighted_average(rows, key)
    peak = max_value(rows, key)
    return {
        "avg": round_or_none(None if avg is None else avg / divisor, digits),
        "max": round_or_none(None if peak is None else peak / divisor, digits),
    }


def compact_sample(row: dict[str, Any], duration: float) -> dict[str, Any]:
    time = (row.get("start") or 0) / 1_000_000_000
    network_in = row.get("net-bytes-in-per-second")
    network_out = row.get("net-bytes-out-per-second")
    network_total = None
    if network_in is not None or network_out is not None:
        network_total = (network_in or 0) + (network_out or 0)
    return {
        "time": round(time, 3),
        "progress": round(min(100, (time / duration) * 100), 2) if duration else 0,
        "cpuTotal": round_or_none(row.get("cpu-total-load")),
        "cpuUser": round_or_none(row.get("cpu-user-load")),
        "cpuSystem": round_or_none(row.get("cpu-system-load")),
        "memoryUsedGiB": round_or_none(
            None if row.get("memory-physical-used") is None else row["memory-physical-used"] / GIB
        ),
        "memoryAppGiB": round_or_none(None if row.get("memory-app") is None else row["memory-app"] / GIB),
        "memoryWiredGiB": round_or_none(None if row.get("memory-wired") is None else row["memory-wired"] / GIB),
        "diskReadMiBps": round_or_none(
            None if row.get("disk-bytes-read-per-second") is None else row["disk-bytes-read-per-second"] / MIB,
            3,
        ),
        "diskWriteMiBps": round_or_none(
            None if row.get("disk-bytes-written-per-second") is None else row["disk-bytes-written-per-second"] / MIB,
            3,
        ),
        "networkMiBps": round_or_none(None if network_total is None else network_total / MIB, 3),
        "threads": None if row.get("total-threads") is None else int(row["total-threads"]),
        "processes": None if row.get("total-processes") is None else int(row["total-processes"]),
    }


def attach_samples(runs: list[dict[str, Any]], samples_by_run: dict[int, list[dict[str, Any]]]) -> None:
    for run in runs:
        rows = samples_by_run.get(run["runNumber"], [])
        if not rows:
            continue
        run["sampleDuration"] = round(sum((row.get("duration") or 0) for row in rows) / 1_000_000_000, 3)
        run["samples"] = [compact_sample(row, run["duration"]) for row in rows]
        run["stats"] = {
            "cpuTotal": metric_stats(rows, "cpu-total-load"),
            "cpuUser": metric_stats(rows, "cpu-user-load"),
            "cpuSystem": metric_stats(rows, "cpu-system-load"),
            "memoryUsedGiB": metric_stats(rows, "memory-physical-used", GIB),
            "memoryAppGiB": metric_stats(rows, "memory-app", GIB),
            "memoryWiredGiB": metric_stats(rows, "memory-wired", GIB),
            "diskReadMiBps": metric_stats(rows, "disk-bytes-read-per-second", MIB, 3),
            "diskWriteMiBps": metric_stats(rows, "disk-bytes-written-per-second", MIB, 3),
            "networkMiBps": {
                "avg": round_or_none(
                    (
                        (weighted_average(rows, "net-bytes-in-per-second") or 0)
                        + (weighted_average(rows, "net-bytes-out-per-second") or 0)
                    )
                    / MIB,
                    3,
                ),
                "max": round_or_none(
                    max(
                        (
                            ((row.get("net-bytes-in-per-second") or 0) + (row.get("net-bytes-out-per-second") or 0))
                            for row in rows
                        ),
                        default=0,
                    )
                    / MIB,
                    3,
                ),
            },
            "threads": metric_stats(rows, "total-threads", 1, 0),
            "processes": metric_stats(rows, "total-processes", 1, 0),
        }
        run["status"] = "sampled"


def build_payload() -> dict[str, Any]:
    with tempfile.TemporaryDirectory(prefix="screen-cam-benchmark-") as tmp:
        toc_path = Path(tmp) / "toc.xml"
        system_path = Path(tmp) / "system.xml"
        run_xctrace(["--toc"], toc_path)
        run_xctrace(["--xpath", '//table[@schema="activity-monitor-system"]'], system_path)
        runs, environment = parse_toc(toc_path)
        attach_samples(runs, parse_system_samples(system_path))

    apps = []
    for app_id, config in APP_CONFIG.items():
        version = read_app_version(config)
        apps.append(
            {
                "id": app_id,
                "name": config["name"],
                "architecture": config["architecture"],
                "icon": config["icon"],
                "color": config["color"],
                "exportResolution": config["exportResolution"],
                **version,
            }
        )

    missing = [run["id"] for run in runs if run["status"] != "sampled"]
    return {
        "sourceTrace": str(TRACE_PATH),
        "generatedAt": datetime.now().astimezone().isoformat(timespec="seconds"),
        "environment": {
            **environment,
            **TEST_DEVICE_INFO,
            "scope": "整机 Activity Monitor 采样",
            "baseline": "录制期间系统空闲，仅目标软件工作",
        },
        "apps": apps,
        "scenarios": [{"id": key, **value} for key, value in SCENARIOS.items()],
        "dataQuality": {
            "sampledRuns": len(runs) - len(missing),
            "metadataOnlyRuns": len(missing),
            "metadataOnlyRunIds": missing,
        },
        "runs": runs,
    }


def main() -> None:
    payload = build_payload()
    OUTPUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    encoded = json.dumps(payload, ensure_ascii=False, indent=2)
    OUTPUT_PATH.write_text(
        f"// Generated from {TRACE_PATH.name} by scripts/extract_trace.py.\n"
        "export const benchmark = "
        + encoded
        + " as const;\n",
        encoding="utf-8",
    )
    print(f"Wrote {OUTPUT_PATH}")


if __name__ == "__main__":
    main()
