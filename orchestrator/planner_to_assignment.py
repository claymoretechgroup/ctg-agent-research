import argparse
import json
import subprocess
from pathlib import Path

from assignment_pass import load_json, run_assignment_pass


def run_planner(prompt: str) -> dict:
    completed = subprocess.run(
        [
            "hermes",
            "-s",
            "project-description-to-ir-graph",
            "chat",
            "-Q",
            "-q",
            prompt,
        ],
        check=True,
        capture_output=True,
        text=True,
    )
    stdout = completed.stdout.strip()
    return json.loads(stdout)


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Run planner output through the deterministic alpha assignment pass."
    )
    parser.add_argument("registry_path")
    parser.add_argument("prompt", nargs="?", help="Inline planner prompt text.")
    parser.add_argument("--prompt-file", dest="prompt_file")
    parser.add_argument("--planner-output", dest="planner_output_path")
    parser.add_argument("--output", dest="output_path")
    args = parser.parse_args()

    if bool(args.prompt) == bool(args.prompt_file):
        raise SystemExit("Provide exactly one of: prompt or --prompt-file")

    prompt = args.prompt or Path(args.prompt_file).read_text()
    planner_graph = run_planner(prompt)
    result = run_assignment_pass(load_json(args.registry_path), planner_graph)

    if args.planner_output_path:
        Path(args.planner_output_path).write_text(json.dumps(planner_graph, indent=2) + "\n")

    payload = json.dumps(result, indent=2) + "\n"
    if args.output_path:
        Path(args.output_path).write_text(payload)
    else:
        print(payload, end="")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
