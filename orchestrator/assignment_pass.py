import argparse
import copy
import json
import re
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple


def load_json(path: str) -> Any:
    return json.loads(Path(path).read_text())


LANGUAGE_PATTERNS = {
    "javascript": [
        r"\bjavascript\b",
        r"\bnode(?:\.js)?\b",
        r"\besm\b",
        r"\bes module\b",
        r"\bnpm\b",
        r"\bpackage\.json\b",
    ],
    "python": [
        r"\bpython\b",
        r"\bpytest\b",
        r"\bpypi\b",
    ],
    "go": [
        r"\bgolang\b",
        r"\bgo-specific\b",
        r"\bgo\.mod\b",
        r"\bpackage main\b",
    ],
}


def infer_stage(task: Dict[str, Any]) -> Optional[str]:
    title = task.get("title", "").lower()
    description = task.get("description", "").lower()
    title_haystack = f" {title} "
    combined = f"{title} {description}"

    if "design doc" in title_haystack or "design document" in title_haystack:
        return "design-doc"
    if (
        " review" in title_haystack
        or title.startswith("review")
        or "adversarial" in title
        or ("parity" in title and "implementation" in title)
    ):
        return "review"
    if (
        " spec" in title_haystack
        or title.startswith("write spec")
        or "implementation spec" in title
        or ("language-specific" in title and "spec" in title)
    ):
        return "spec"
    if " test" in title_haystack or " tests" in title_haystack:
        return "tests"
    if "implement" in title_haystack or "implementation" in title_haystack:
        return "implementation"

    if "test suite" in combined:
        return "tests"
    if (
        "implementation spec" in combined
        or ("language-specific" in combined and "spec" in combined)
    ):
        return "spec"
    if (
        ("design doc" in combined or "design document" in combined)
        and "spec" not in title_haystack
        and "test" not in title_haystack
        and "implement" not in title_haystack
        and "review" not in title_haystack
    ):
        return "design-doc"
    if "adversarial" in combined or ("parity" in combined and "implementation" in combined):
        return "review"
    if "implement" in combined or "implementation" in combined:
        return "implementation"
    if "review" in combined:
        return "review"
    return None


def detect_language(haystack: str) -> Optional[str]:
    lowered = haystack.lower()
    for language, patterns in LANGUAGE_PATTERNS.items():
        for pattern in patterns:
            if re.search(pattern, lowered):
                return language
    return None


def infer_project_language(project_graph: Optional[Dict[str, Any]]) -> Optional[str]:
    if not project_graph:
        return None

    project = project_graph.get("project", {})
    for key in ("target_language", "language"):
        value = project.get(key)
        if isinstance(value, str) and value.strip():
            lowered = value.strip().lower()
            if lowered in LANGUAGE_PATTERNS:
                return lowered
    haystack = f"{project.get('title', '')} {project.get('description', '')}"
    return detect_language(haystack)


def infer_language(task: Dict[str, Any], project_graph: Optional[Dict[str, Any]] = None) -> Optional[str]:
    task_haystack = " ".join(
        str(task.get(field, ""))
        for field in ("title", "description", "input_artifact_ref", "output_artifact_ref")
    )
    task_language = detect_language(task_haystack)
    if task_language:
        return task_language
    return infer_project_language(project_graph)


def agent_language(agent: Dict[str, Any]) -> Optional[str]:
    name = agent.get("name", "").lower()
    description = agent.get("description", "").lower()
    constraints = " ".join(agent.get("constraints", [])).lower()
    haystack = f"{name} {description} {constraints}"
    if "javascript" in haystack or "js-engineer" in name:
        return "javascript"
    if "python" in haystack:
        return "python"
    if "go" in haystack:
        return "go"
    return None


def filter_enabled_agents(registry: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    return [agent for agent in registry if agent.get("enabled", False)]


def matching_agents(
    registry: List[Dict[str, Any]],
    task: Dict[str, Any],
    project_graph: Optional[Dict[str, Any]] = None,
) -> List[Dict[str, Any]]:
    stage = infer_stage(task)
    language = infer_language(task, project_graph=project_graph)
    enabled_agents = filter_enabled_agents(registry)

    stage_matches = []
    if stage:
        stage_matches = [agent for agent in enabled_agents if stage in agent.get("skills", [])]
    if stage_matches:
        candidates = stage_matches
    else:
        candidates = enabled_agents

    if stage == "design-doc":
        candidates = [agent for agent in candidates if agent.get("role") == "designer"]
    elif stage in {"spec", "tests", "implementation"}:
        candidates = [agent for agent in candidates if agent.get("role") == "engineer"]
    elif stage == "review":
        candidates = [agent for agent in candidates if agent.get("role") == "reviewer"]

    if language:
        language_matches = [agent for agent in candidates if agent_language(agent) == language]
        if language_matches:
            return language_matches
        if stage in {"spec", "tests", "implementation"}:
            return []

    return candidates


def resolve_assignment(
    registry: List[Dict[str, Any]],
    task: Dict[str, Any],
    project_graph: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    candidates = matching_agents(registry, task, project_graph=project_graph)
    stage = infer_stage(task)
    language = infer_language(task, project_graph=project_graph)
    language_display = {
        "javascript": "JavaScript",
        "python": "Python",
        "go": "Go",
    }
    engineer_display = {
        "javascript": "JavaScript engineer",
        "python": "Python engineer",
        "go": "Go engineer",
    }

    if not candidates:
        if language:
            reason = f"No enabled engineer matched the {language_display.get(language, language)}-specific downstream task."
        else:
            reason = "No acceptable enabled agent matched the task."
        return {
            "assigned_agent_id": None,
            "status": "unassigned",
            "reason": reason,
            "resolver": "assignment-pass",
        }

    if stage in {"spec", "tests", "implementation"} and not language:
        return {
            "assigned_agent_id": None,
            "status": "conflict",
            "reason": "Both js-engineer and python-engineer are plausible implementation matches because the task does not specify a target language.",
            "resolver": "assignment-pass",
        }

    if len(candidates) == 1:
        agent = candidates[0]
        if task.get("proposed_assigned_agent_id") and task.get("proposed_assigned_agent_id") != agent.get("id"):
            reason = (
                f"Overrode the planner hint because the task clearly targets {language_display.get(language, language)} "
                f"and matches the enabled {engineer_display.get(language, agent.get('name'))}."
            )
        elif stage == "design-doc":
            reason = "Matched design-doc task to the only enabled designer agent with the design-doc skill."
        elif stage == "review":
            reason = "Matched final review task to the enabled reviewer agent for adversarial post-implementation inspection."
        elif stage and language:
            reason = (
                f"Matched {stage}-stage {language_display.get(language, language)} work to the enabled "
                f"{engineer_display.get(language, agent.get('name'))}."
            )
        else:
            reason = f"Matched task to enabled agent {agent.get('name')}."
        return {
            "assigned_agent_id": agent.get("id"),
            "status": "assigned",
            "reason": reason,
            "resolver": "assignment-pass",
        }

    if language:
        return {
            "assigned_agent_id": None,
            "status": "conflict",
            "reason": f"Multiple enabled {language_display.get(language, language)} engineers are plausible matches for the task.",
            "resolver": "assignment-pass",
        }

    return {
        "assigned_agent_id": None,
        "status": "conflict",
        "reason": "Both js-engineer and python-engineer are plausible implementation matches because the task does not specify a target language.",
        "resolver": "assignment-pass",
    }


def run_assignment_pass(registry: List[Dict[str, Any]], project_graph: Dict[str, Any]) -> Dict[str, Any]:
    graph = copy.deepcopy(project_graph)
    assigned = 0
    unassigned = 0
    conflicted = 0

    for task in graph.get("tasks", []):
        resolution = resolve_assignment(registry, task, project_graph=graph)
        task["assignment_resolution"] = resolution
        if resolution["status"] == "assigned":
            assigned += 1
        elif resolution["status"] == "unassigned":
            unassigned += 1
        elif resolution["status"] == "conflict":
            conflicted += 1

    return {
        "version": "1.0",
        "project_graph": graph,
        "summary": {
            "assigned_tasks": assigned,
            "unassigned_tasks": unassigned,
            "conflicted_tasks": conflicted,
        },
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Run the alpha assignment pass against a registry and project graph.")
    parser.add_argument("registry_path")
    parser.add_argument("project_graph_path")
    parser.add_argument("--output", dest="output_path")
    args = parser.parse_args()

    result = run_assignment_pass(
        registry=load_json(args.registry_path),
        project_graph=load_json(args.project_graph_path),
    )
    payload = json.dumps(result, indent=2) + "\n"
    if args.output_path:
        Path(args.output_path).write_text(payload)
    else:
        print(payload, end="")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
