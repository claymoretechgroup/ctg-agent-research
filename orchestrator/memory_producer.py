"""Reference memory-producer adapter for the execution pass.

The live producer: after a task runs, synthesize an OKF concept for its
output into a per-run bundle, so the memory gate can then validate the
run's OWN output (not a static bundle).

Like the gate, all OKF format knowledge stays in Node — this adapter only
builds a concept spec from the task's `okf` mapping plus the live run
result, and shells out to `okf-memory produce` across the pluggable
execution boundary.

A task opts in by carrying an `okf` block in the project graph, e.g.:

    "okf": {
        "concept_id": "designs/api.generic",
        "type": "Design Doc",
        "derived_from": ["briefs/api"],
        "body_from": "ctg-api-client.design.md",   # workspace-relative; else summary
        "resource": "...",                          # optional
        "targets": ["modules/api"]                  # for Review concepts
    }

Tasks without an `okf` block produce nothing (the producer is a no-op).
"""

import json
import subprocess
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable, Dict, Optional

DEFAULT_CLI_PATH = str(Path(__file__).resolve().parents[1] / "okf-memory" / "src" / "cli.js")


def build_concept_spec(context: Dict[str, Any], *, timestamp: str) -> Optional[Dict[str, Any]]:
    """Map a producer context (task + live result) to a produce spec, or None."""
    task = context["task"]
    mapping = task.get("okf")
    if not mapping or not mapping.get("concept_id") or not mapping.get("type"):
        return None

    concept_type = mapping["type"]
    verdict = mapping.get("verdict")
    if verdict is None and concept_type == "Review":
        verdict = context.get("proposed_status")

    spec: Dict[str, Any] = {
        "conceptId": mapping["concept_id"],
        "type": concept_type,
        "title": mapping.get("title") or task.get("title"),
        "description": context.get("summary"),
        "derivedFrom": mapping.get("derived_from"),
        "targets": mapping.get("targets"),
        "resource": mapping.get("resource"),
        "verdict": verdict,
        "producedBy": context.get("task_id"),
        "runId": context.get("run_id"),
        "tags": mapping.get("tags"),
        "timestamp": timestamp,
    }

    body_from = mapping.get("body_from")
    if body_from:
        spec["bodyFile"] = str(Path(context["workspace_path"]) / body_from)
    else:
        spec["body"] = context.get("summary") or ""

    return spec


def make_node_cli_memory_producer(
    *,
    bundle_dir: str,
    cli_path: str = DEFAULT_CLI_PATH,
    node_command: str = "node",
    clock: Optional[Callable[[], str]] = None,
) -> Callable[[Dict[str, Any]], None]:
    """Build a producer hook that writes a task's OKF concept via the Node CLI.

    - bundle_dir: where concepts are written (the same dir the gate validates).
    - clock: returns an ISO 8601 timestamp; defaults to UTC now. Monotonic in
      execution order so provenance freshness holds (downstream produced later).
    """
    now = clock or (lambda: datetime.now(timezone.utc).isoformat())

    def producer(context: Dict[str, Any]) -> None:
        spec = build_concept_spec(context, timestamp=now())
        if spec is None:
            return
        subprocess.run(
            [node_command, cli_path, "produce", str(bundle_dir), "-"],
            input=json.dumps(spec),
            capture_output=True,
            text=True,
            check=True,
        )

    return producer
