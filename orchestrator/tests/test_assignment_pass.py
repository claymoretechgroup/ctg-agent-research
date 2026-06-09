import json
import unittest
from pathlib import Path

from assignment_pass import infer_language, infer_stage, run_assignment_pass


FIXTURES_ROOT = Path(__file__).resolve().parents[1] / "fixtures"


def load_json(path: Path):
    return json.loads(path.read_text())


class AssignmentPassTests(unittest.TestCase):
    def test_design_document_stage_beats_security_keyword(self):
        task = {
            "title": "Write canonical language-agnostic design document",
            "description": "Define the design document, security defaults, and public API contract.",
        }
        self.assertEqual(infer_stage(task), "design-doc")

    def test_json_word_does_not_imply_javascript(self):
        task = {
            "title": "Write conformance tests",
            "description": "Verify JSON parsing, JSON encoding failures, and raw response handling.",
        }
        self.assertIsNone(infer_language(task))

    def test_project_target_language_breaks_engineer_conflicts(self):
        registry = load_json(FIXTURES_ROOT / "assignment-alpha" / "registry.fixture.json")
        project_graph = {
            "version": "1.0",
            "project": {
                "title": "Build CTG JS API Client",
                "description": "Implement the client from the approved design.",
                "target_language": "javascript",
            },
            "entry_task_id": "write_language_spec",
            "tasks": [
                {
                    "id": "write_language_spec",
                    "title": "Write language-specific implementation spec",
                    "description": "Translate the canonical design into a language/runtime-specific specification.",
                    "input_artifact_ref": "artifacts/design-agnostic.md",
                    "output_artifact_ref": "artifacts/design-language.md",
                    "transitions": {"completed": "END", "needs_more_info": "WAIT"},
                },
                {
                    "id": "run_validation",
                    "title": "Run conformance validation",
                    "description": "Execute the conformance test suite and collect results.",
                    "input_artifact_ref": "artifacts/implementation.patch",
                    "output_artifact_ref": "artifacts/test-results.json",
                    "transitions": {"completed": "END", "needs_more_info": "WAIT"},
                },
            ],
        }

        result = run_assignment_pass(registry=registry, project_graph=project_graph)
        assignments = {
            task["id"]: task["assignment_resolution"]
            for task in result["project_graph"]["tasks"]
        }

        self.assertEqual(assignments["write_language_spec"]["status"], "assigned")
        self.assertEqual(assignments["write_language_spec"]["assigned_agent_id"], 3)
        self.assertEqual(assignments["run_validation"]["status"], "assigned")
        self.assertEqual(assignments["run_validation"]["assigned_agent_id"], 3)

    def test_assignment_pass_matches_all_expected_output_fixtures(self):
        fixture_dirs = sorted(
            path for path in FIXTURES_ROOT.glob("assignment-*") if path.is_dir()
        )
        self.assertGreaterEqual(len(fixture_dirs), 2)

        for fixture_dir in fixture_dirs:
            with self.subTest(fixture=fixture_dir.name):
                registry = load_json(fixture_dir / "registry.fixture.json")
                project_graph = load_json(fixture_dir / "project-graph.fixture.json")
                expected = load_json(fixture_dir / "expected-output.fixture.json")

                result = run_assignment_pass(registry=registry, project_graph=project_graph)

                self.assertEqual(result, expected)


if __name__ == "__main__":
    unittest.main()
