-- Work Model Schema v1
-- SQLite is the source of truth.
-- This schema stays intentionally narrow and auditable.
-- Status IDs are stored as integers owned semantically by the StatusManager singleton.
-- Agent and caller identity semantics are enforced in the service layer, not by raw schema defaults.

PRAGMA foreign_keys = ON;

BEGIN;

CREATE TABLE agents (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  role TEXT NOT NULL,
  runtime_config_path TEXT NOT NULL,
  instructions TEXT NOT NULL DEFAULT '',
  toolsets_json TEXT NOT NULL DEFAULT '[]',
  skills_json TEXT NOT NULL DEFAULT '[]',
  constraints_json TEXT NOT NULL DEFAULT '[]',
  max_iterations INTEGER NOT NULL DEFAULT 30,
  execution_strategy TEXT NOT NULL DEFAULT 'delegate' CHECK (execution_strategy IN ('delegate', 'process')),
  enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
  description TEXT NOT NULL DEFAULT '',
  created_by TEXT NOT NULL,
  created_on TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  last_updated_by TEXT NOT NULL,
  last_updated_on TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE ideas (
  id INTEGER PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  created_by TEXT NOT NULL,
  created_on TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  last_updated_by TEXT NOT NULL,
  last_updated_on TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE projects (
  id INTEGER PRIMARY KEY,
  idea_id INTEGER DEFAULT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  status_id INTEGER NOT NULL,
  assigned_agent_id INTEGER DEFAULT NULL,
  parent_project_id INTEGER DEFAULT NULL,
  order_index INTEGER DEFAULT NULL,
  created_by TEXT NOT NULL,
  created_on TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  last_updated_by TEXT NOT NULL,
  last_updated_on TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  FOREIGN KEY (idea_id) REFERENCES ideas(id) ON DELETE SET NULL,
  FOREIGN KEY (assigned_agent_id) REFERENCES agents(id) ON DELETE SET NULL,
  FOREIGN KEY (parent_project_id) REFERENCES projects(id) ON DELETE RESTRICT
);

CREATE TABLE tasks (
  id INTEGER PRIMARY KEY,
  project_id INTEGER NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  status_id INTEGER NOT NULL,
  assigned_agent_id INTEGER DEFAULT NULL,
  order_index INTEGER DEFAULT NULL,
  input_artifact_ref TEXT DEFAULT NULL,
  output_artifact_ref TEXT DEFAULT NULL,
  created_by TEXT NOT NULL,
  created_on TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  last_updated_by TEXT NOT NULL,
  last_updated_on TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
  FOREIGN KEY (assigned_agent_id) REFERENCES agents(id) ON DELETE SET NULL
);

CREATE TABLE outcomes (
  id INTEGER PRIMARY KEY,
  project_id INTEGER NOT NULL UNIQUE,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  artifact_ref TEXT DEFAULT NULL,
  created_by TEXT NOT NULL,
  created_on TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  last_updated_by TEXT NOT NULL,
  last_updated_on TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
);

CREATE TABLE agent_runs (
  id INTEGER PRIMARY KEY,
  task_id INTEGER NOT NULL,
  agent_id INTEGER NOT NULL,
  status_id INTEGER NOT NULL,
  prompt TEXT NOT NULL,
  result_json TEXT DEFAULT NULL,
  stdout TEXT DEFAULT NULL,
  stderr TEXT DEFAULT NULL,
  started_on TEXT DEFAULT NULL,
  completed_on TEXT DEFAULT NULL,
  created_by TEXT NOT NULL,
  created_on TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  last_updated_by TEXT NOT NULL,
  last_updated_on TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE,
  FOREIGN KEY (agent_id) REFERENCES agents(id) ON DELETE RESTRICT
);

CREATE TABLE project_history (
  id INTEGER PRIMARY KEY,
  project_id INTEGER NOT NULL,
  from_status_id INTEGER DEFAULT NULL,
  to_status_id INTEGER DEFAULT NULL,
  from_assigned_agent_id INTEGER DEFAULT NULL,
  to_assigned_agent_id INTEGER DEFAULT NULL,
  description TEXT NOT NULL,
  created_by TEXT NOT NULL,
  created_on TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
  FOREIGN KEY (from_assigned_agent_id) REFERENCES agents(id) ON DELETE SET NULL,
  FOREIGN KEY (to_assigned_agent_id) REFERENCES agents(id) ON DELETE SET NULL
);

CREATE TABLE task_history (
  id INTEGER PRIMARY KEY,
  task_id INTEGER NOT NULL,
  from_status_id INTEGER DEFAULT NULL,
  to_status_id INTEGER DEFAULT NULL,
  from_assigned_agent_id INTEGER DEFAULT NULL,
  to_assigned_agent_id INTEGER DEFAULT NULL,
  from_artifact_ref TEXT DEFAULT NULL,
  to_artifact_ref TEXT DEFAULT NULL,
  description TEXT NOT NULL,
  created_by TEXT NOT NULL,
  created_on TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE,
  FOREIGN KEY (from_assigned_agent_id) REFERENCES agents(id) ON DELETE SET NULL,
  FOREIGN KEY (to_assigned_agent_id) REFERENCES agents(id) ON DELETE SET NULL
);

CREATE INDEX idx_projects_idea_id ON projects(idea_id);
CREATE INDEX idx_projects_status_id ON projects(status_id);
CREATE INDEX idx_projects_assigned_agent_id ON projects(assigned_agent_id);
CREATE INDEX idx_projects_parent_project_id ON projects(parent_project_id);
CREATE INDEX idx_projects_order_index ON projects(order_index);

CREATE INDEX idx_tasks_project_id ON tasks(project_id);
CREATE INDEX idx_tasks_status_id ON tasks(status_id);
CREATE INDEX idx_tasks_assigned_agent_id ON tasks(assigned_agent_id);
CREATE INDEX idx_tasks_project_order ON tasks(project_id, order_index, id);

CREATE INDEX idx_outcomes_project_id ON outcomes(project_id);

CREATE INDEX idx_agent_runs_task_id ON agent_runs(task_id);
CREATE INDEX idx_agent_runs_agent_id ON agent_runs(agent_id);
CREATE INDEX idx_agent_runs_status_id ON agent_runs(status_id);
CREATE INDEX idx_agent_runs_status_created_on ON agent_runs(status_id, created_on, id);

CREATE INDEX idx_project_history_project_id_created_on ON project_history(project_id, created_on, id);
CREATE INDEX idx_task_history_task_id_created_on ON task_history(task_id, created_on, id);

COMMIT;
