BEGIN;
CREATE TABLE IF NOT EXISTS signal_audio_recordings (
 id UUID PRIMARY KEY,
 signal_id BIGINT REFERENCES signal_analyzer(id) ON DELETE SET NULL,
 stream_id VARCHAR NOT NULL,
 device_id VARCHAR NOT NULL,
 source_host VARCHAR NOT NULL,
 source_port INTEGER NOT NULL,
 frequency_hz BIGINT NOT NULL,
 mode VARCHAR NOT NULL,
 label VARCHAR,
 created_by UUID REFERENCES users(id) ON DELETE SET NULL,
 started_at TIMESTAMPTZ NOT NULL,
 ended_at TIMESTAMPTZ,
 status VARCHAR NOT NULL,
 duration_ms FLOAT NOT NULL,
 sample_rate INTEGER NOT NULL,
 file_size BIGINT NOT NULL,
 file_path VARCHAR NOT NULL,
 error TEXT
);
CREATE INDEX IF NOT EXISTS ix_signal_audio_recordings_signal_id ON signal_audio_recordings(signal_id);
CREATE INDEX IF NOT EXISTS ix_signal_audio_recordings_stream_id ON signal_audio_recordings(stream_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_signal_audio_active_carrier ON signal_audio_recordings(source_host,source_port,device_id,stream_id) WHERE status='recording';
GRANT SELECT, INSERT, UPDATE, DELETE ON signal_audio_recordings TO c2_runtime_secure;
COMMIT;
