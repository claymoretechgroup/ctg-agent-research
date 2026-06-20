"""Reference memory-gate adapter for the execution pass.

Wires the deterministic OKF Tier-1 validator (kept in Node, per the
project's language split) into the Python execution loop across the
pluggable execution boundary: it shells out to the `okf-memory` CLI.

The gate it returns matches the `MemoryGate` contract in
`execution_pass.py`: given a context dict, return a decision dict whose
"status" (when set) overrides the task's reported status before its
transition fires. See okf-memory/docs/GATE.md for the full contract.
"""

import json
import subprocess
from pathlib import Path
from typing import Any, Callable, Dict, Optional, Set


# Default location of the okf-memory validate CLI relative to this file:
# orchestrator/ -> ../okf-memory/src/cli.js
DEFAULT_CLI_PATH = str(Path(__file__).resolve().parents[1] / "okf-memory" / "src" / "cli.js")


def make_node_cli_memory_gate(
    *,
    bundle_path_for: Callable[[Dict[str, Any]], Optional[str]],
    cli_path: str = DEFAULT_CLI_PATH,
    node_command: str = "node",
    on_fail_status: str = "needs_more_info",
    advancing_statuses: Optional[Set[str]] = None,
    fail_closed: bool = False,
) -> Callable[[Dict[str, Any]], Dict[str, Any]]:
    """Build a memory-gate hook backed by the okf-memory Node CLI.

    - bundle_path_for: maps a gate context to the OKF bundle dir to validate
      (return None to skip gating for that task).
    - on_fail_status: the transition key emitted when the bundle is invalid.
      Must be a transition the gated task declares (e.g. 'needs_more_info').
    - advancing_statuses: only these proposed statuses are gated; a status
      already routing to remediation passes through. Defaults to {'completed'}.
    - fail_closed: if the CLI cannot be run at all, block (override to
      on_fail_status) when True, or pass through when False (default).

    The gate is silent on success (returns status=None) so a valid bundle
    leaves the run byte-for-byte identical to an ungated run.
    """
    advancing = advancing_statuses if advancing_statuses is not None else {"completed"}

    def gate(context: Dict[str, Any]) -> Dict[str, Any]:
        proposed = context.get("proposed_status")
        if proposed not in advancing:
            return {"status": None, "gated": False}

        bundle_path = bundle_path_for(context)
        if not bundle_path:
            return {"status": None, "gated": False}

        try:
            completed = subprocess.run(
                [node_command, cli_path, "validate", str(bundle_path), "--json"],
                capture_output=True,
                text=True,
                check=False,
            )
        except OSError as exc:
            return {
                "status": on_fail_status if fail_closed else None,
                "gated": bool(fail_closed),
                "error": f"memory gate could not run: {exc}",
            }

        report: Dict[str, Any] = {}
        if completed.stdout.strip():
            try:
                report = json.loads(completed.stdout)
            except json.JSONDecodeError:
                report = {}

        if completed.returncode == 0:
            return {"status": None, "gated": False, "report": report}

        error_count = len(report.get("errors", []))
        reason = (
            f"{error_count} memory conformance error(s)" if error_count else "memory bundle invalid"
        )
        return {"status": on_fail_status, "gated": True, "reason": reason, "report": report}

    return gate
