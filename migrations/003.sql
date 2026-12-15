CREATE TABLE tool_instances_new(
  account_id INTEGER PRIMARY KEY REFERENCES provider_accounts,
  path TEXT,
  entry TEXT NOT NULL DEFAULT ''
);
INSERT INTO tool_instances_new(account_id,path,entry) SELECT account_id,path,'' FROM tool_instances;
DROP TABLE tool_instances;
ALTER TABLE tool_instances_new RENAME TO tool_instances;
CREATE UNIQUE INDEX tool_instance_identity ON tool_instances(path COLLATE NOCASE,entry COLLATE NOCASE);
PRAGMA user_version=3;
