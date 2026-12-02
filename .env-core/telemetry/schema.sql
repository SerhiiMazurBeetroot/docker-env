-- One row per install, per source (cli or webui), per day. No IP address is stored.
CREATE TABLE IF NOT EXISTS reports (
	day TEXT NOT NULL,
	id TEXT NOT NULL,
	source TEXT NOT NULL,
	version TEXT NOT NULL,
	os TEXT NOT NULL,
	arch TEXT NOT NULL,
	sites TEXT NOT NULL,
	PRIMARY KEY (day, id, source)
);
CREATE INDEX IF NOT EXISTS reports_id ON reports (id);
