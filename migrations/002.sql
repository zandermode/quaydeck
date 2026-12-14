CREATE TABLE training_runs(id INTEGER PRIMARY KEY, name TEXT NOT NULL,engine TEXT,created INTEGER,config TEXT,status TEXT,step INTEGER DEFAULT 0,loss REAL,tokens INTEGER DEFAULT 0,output TEXT,error TEXT,task_id INTEGER REFERENCES tasks,remote_id TEXT,file_id TEXT);
CREATE TABLE training_metrics(run_id INTEGER REFERENCES training_runs,step INTEGER,loss REAL,tokens INTEGER,PRIMARY KEY(run_id,step));
CREATE TABLE training_profiles(project_id INTEGER PRIMARY KEY REFERENCES projects,config TEXT);
PRAGMA user_version=2;
