BEGIN;

CREATE TABLE IF NOT EXISTS alert_severities (
	id UUID NOT NULL, 
	name VARCHAR(100) NOT NULL, 
	code VARCHAR(50) NOT NULL, 
	priority INTEGER NOT NULL, 
	color VARCHAR(50) NOT NULL, 
	description TEXT, 
	is_active BOOLEAN NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now(), 
	updated_at TIMESTAMP WITH TIME ZONE DEFAULT now(), 
	PRIMARY KEY (id)
)

;
CREATE UNIQUE INDEX IF NOT EXISTS ix_alert_severities_code ON alert_severities (code);
CREATE UNIQUE INDEX IF NOT EXISTS ix_alert_severities_name ON alert_severities (name);
CREATE UNIQUE INDEX IF NOT EXISTS ix_alert_severities_priority ON alert_severities (priority);

CREATE TABLE IF NOT EXISTS alert_types (
	id UUID NOT NULL, 
	module_id VARCHAR(64) NOT NULL, 
	name VARCHAR(150) NOT NULL, 
	code VARCHAR(100) NOT NULL, 
	description TEXT, 
	severity_id UUID NOT NULL, 
	is_active BOOLEAN NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now(), 
	updated_at TIMESTAMP WITH TIME ZONE DEFAULT now(), 
	PRIMARY KEY (id), 
	CONSTRAINT uq_alert_types_code UNIQUE (code), 
	FOREIGN KEY(severity_id) REFERENCES alert_severities (id) ON DELETE RESTRICT
)

;
CREATE INDEX IF NOT EXISTS idx_alert_types_module_id ON alert_types (module_id);
CREATE INDEX IF NOT EXISTS ix_alert_types_code ON alert_types (code);
CREATE INDEX IF NOT EXISTS ix_alert_types_module_id ON alert_types (module_id);
CREATE INDEX IF NOT EXISTS ix_alert_types_severity_id ON alert_types (severity_id);
INSERT INTO alert_severities (id, name, code, priority, color, description, is_active) VALUES ('42b9a880-a384-432c-8af0-1d7c997cc2a3', 'Critical', 'CRITICAL', 1, '#EF4444', 'Critical level alerts requiring immediate operational intervention', true) ON CONFLICT DO NOTHING;
INSERT INTO alert_severities (id, name, code, priority, color, description, is_active) VALUES ('eff7fc12-b51b-4859-bea3-7358ac5fd54b', 'High', 'HIGH', 2, '#F97316', 'High priority alerts indicating serious events or anomalies', true) ON CONFLICT DO NOTHING;
INSERT INTO alert_severities (id, name, code, priority, color, description, is_active) VALUES ('49f3246e-616e-4ed8-ba47-1a8e3d38cd02', 'Medium', 'MEDIUM', 3, '#EAB308', 'Medium priority alerts indicating events of operational interest', true) ON CONFLICT DO NOTHING;
INSERT INTO alert_severities (id, name, code, priority, color, description, is_active) VALUES ('b223f92e-c7fa-468e-9efc-ed7aefad30df', 'Low', 'LOW', 4, '#3B82F6', 'Low priority informational or routine notifications', true) ON CONFLICT DO NOTHING;
INSERT INTO alert_types (id, module_id, name, code, description, severity_id, is_active) VALUES ('60cdc4ba-6dce-47ea-89c6-6ab534335b95', 'RADAR', 'New Track Detected', 'NEW_TRACK', 'First detection of a new radar target', (SELECT alert_severities.id 
FROM alert_severities 
WHERE alert_severities.code = 'LOW'), true) ON CONFLICT (code) DO NOTHING;
INSERT INTO alert_types (id, module_id, name, code, description, severity_id, is_active) VALUES ('db637681-f2e8-4753-b308-0ecac4723a40', 'RADAR', 'Track Position Update', 'TRACK_UPDATE', 'Radar target state and position updated', (SELECT alert_severities.id 
FROM alert_severities 
WHERE alert_severities.code = 'LOW'), true) ON CONFLICT (code) DO NOTHING;
INSERT INTO alert_types (id, module_id, name, code, description, severity_id, is_active) VALUES ('29e8fc9a-8652-4f51-b69e-5c8d1975b368', 'RADAR', 'Track Lost', 'LOST_TRACK', 'Radar target track lost due to inactivity', (SELECT alert_severities.id 
FROM alert_severities 
WHERE alert_severities.code = 'MEDIUM'), true) ON CONFLICT (code) DO NOTHING;
INSERT INTO alert_types (id, module_id, name, code, description, severity_id, is_active) VALUES ('5cad3171-5ff5-4f30-b1b0-637241f8b3b9', 'RADAR', 'Track Anomaly', 'ANOMALY', 'Sudden speed jump or heading anomaly detected', (SELECT alert_severities.id 
FROM alert_severities 
WHERE alert_severities.code = 'HIGH'), true) ON CONFLICT (code) DO NOTHING;
INSERT INTO alert_types (id, module_id, name, code, description, severity_id, is_active) VALUES ('2532ff77-c94f-461f-b913-d7b7b90c37d5', 'RADAR', 'Restricted Zone Target', 'CRITICAL', 'Target penetrated restricted zone perimeter', (SELECT alert_severities.id 
FROM alert_severities 
WHERE alert_severities.code = 'CRITICAL'), true) ON CONFLICT (code) DO NOTHING;
INSERT INTO alert_types (id, module_id, name, code, description, severity_id, is_active) VALUES ('a50145fc-7577-4469-8e2b-be241fb5102a', 'RADAR', 'Threat Level Escalated', 'THREAT_CHANGE', 'Target threat classification escalated', (SELECT alert_severities.id 
FROM alert_severities 
WHERE alert_severities.code = 'HIGH'), true) ON CONFLICT (code) DO NOTHING;
INSERT INTO alert_types (id, module_id, name, code, description, severity_id, is_active) VALUES ('0a027fa0-ef31-4fe2-b418-bdaf2cdd1365', 'RADAR', 'Radar Target Alert', 'RADAR', 'General radar detection and surveillance alert', (SELECT alert_severities.id 
FROM alert_severities 
WHERE alert_severities.code = 'MEDIUM'), true) ON CONFLICT (code) DO NOTHING;
INSERT INTO alert_types (id, module_id, name, code, description, severity_id, is_active) VALUES ('33930a5d-9bf5-42c6-8f85-2632fbcfb54c', 'RADAR', 'Radar Track Loss', 'RADAR_TRACK_LOSS', 'Target track loss notification', (SELECT alert_severities.id 
FROM alert_severities 
WHERE alert_severities.code = 'HIGH'), true) ON CONFLICT (code) DO NOTHING;
INSERT INTO alert_types (id, module_id, name, code, description, severity_id, is_active) VALUES ('94d920e1-1b9c-4363-b468-4c43e45edd72', 'C2_NODE', 'C2 Node Offline', 'NODE_OFFLINE', 'Command and control node heartbeat missed or disconnected', (SELECT alert_severities.id 
FROM alert_severities 
WHERE alert_severities.code = 'HIGH'), true) ON CONFLICT (code) DO NOTHING;
INSERT INTO alert_types (id, module_id, name, code, description, severity_id, is_active) VALUES ('216775d8-450a-4f26-be66-a9e7662b7b96', 'C2_NODE', 'C2 Node Degraded', 'NODE_DEGRADED', 'Command and control node degraded performance or partial link loss', (SELECT alert_severities.id 
FROM alert_severities 
WHERE alert_severities.code = 'MEDIUM'), true) ON CONFLICT (code) DO NOTHING;
INSERT INTO alert_types (id, module_id, name, code, description, severity_id, is_active) VALUES ('93cc52cf-82b1-4249-8f1f-215d2c79aec5', 'C2_NODE', 'C2 Node Online', 'NODE_ONLINE', 'Command and control node restored and operational', (SELECT alert_severities.id 
FROM alert_severities 
WHERE alert_severities.code = 'LOW'), true) ON CONFLICT (code) DO NOTHING;
INSERT INTO alert_types (id, module_id, name, code, description, severity_id, is_active) VALUES ('b547b0e1-d663-4a78-a023-689135cbca2f', 'C2_NODE', 'Node Communication Fault', 'COMMUNICATION_FAULT', 'Subsystem data link communication failure', (SELECT alert_severities.id 
FROM alert_severities 
WHERE alert_severities.code = 'HIGH'), true) ON CONFLICT (code) DO NOTHING;
INSERT INTO alert_types (id, module_id, name, code, description, severity_id, is_active) VALUES ('faee604b-786f-42d1-91d3-535a30f8e353', 'C2_NODE', 'System Health Warning', 'SYSTEM_HEALTH_ALERT', 'Infrastructure hardware or resource threshold warning', (SELECT alert_severities.id 
FROM alert_severities 
WHERE alert_severities.code = 'MEDIUM'), true) ON CONFLICT (code) DO NOTHING;
INSERT INTO alert_types (id, module_id, name, code, description, severity_id, is_active) VALUES ('8ebd09cc-7d63-45af-88e7-966bbc0b32ef', 'DIRECTION_FINDER', 'DF Signal Detected', 'DIRECTION_FINDER', 'Direction finding bearing line signal detected', (SELECT alert_severities.id 
FROM alert_severities 
WHERE alert_severities.code = 'HIGH'), true) ON CONFLICT (code) DO NOTHING;
INSERT INTO alert_types (id, module_id, name, code, description, severity_id, is_active) VALUES ('790b0d76-4ec9-457a-8d81-29b41646f410', 'DIRECTION_FINDER', 'DF Line Intersection', 'DF_INTERSECTION', 'Multi-bearing line intersection localized emitter target', (SELECT alert_severities.id 
FROM alert_severities 
WHERE alert_severities.code = 'CRITICAL'), true) ON CONFLICT (code) DO NOTHING;
INSERT INTO alert_types (id, module_id, name, code, description, severity_id, is_active) VALUES ('91e53631-3d02-46de-be35-1017629a754f', 'DIRECTION_FINDER', 'RF Emitter Triangulated', 'RF_GEOLOCATION', 'Multi-station RF geolocation triangulation estimate', (SELECT alert_severities.id 
FROM alert_severities 
WHERE alert_severities.code = 'HIGH'), true) ON CONFLICT (code) DO NOTHING;
INSERT INTO alert_types (id, module_id, name, code, description, severity_id, is_active) VALUES ('4e480f07-0154-45e3-a2b0-17c43882d5f2', 'DIRECTION_FINDER', 'RF Triangulation Alert', 'RF_TRIANGULATION', 'RF sensor triangulation event', (SELECT alert_severities.id 
FROM alert_severities 
WHERE alert_severities.code = 'HIGH'), true) ON CONFLICT (code) DO NOTHING;
INSERT INTO alert_types (id, module_id, name, code, description, severity_id, is_active) VALUES ('4c273173-040d-4af6-9729-941313495daf', 'DIRECTION_FINDER', 'DF Bearing Line', 'DF_BEARING', 'Single-station direction finding angle-of-arrival bearing', (SELECT alert_severities.id 
FROM alert_severities 
WHERE alert_severities.code = 'MEDIUM'), true) ON CONFLICT (code) DO NOTHING;
INSERT INTO alert_types (id, module_id, name, code, description, severity_id, is_active) VALUES ('4d9c6648-2942-4ae1-86ee-d1e9440f5672', 'DIRECTION_FINDER', 'DF Track Established', 'DF_TRACK', 'Direction finder continuous bearing track established', (SELECT alert_severities.id 
FROM alert_severities 
WHERE alert_severities.code = 'MEDIUM'), true) ON CONFLICT (code) DO NOTHING;
INSERT INTO alert_types (id, module_id, name, code, description, severity_id, is_active) VALUES ('0a52d596-d9f9-45a3-9f55-3136aa3f08d8', 'JAMMER', 'Jammer Activity Detected', 'JAMMER', 'Electronic warfare RF jamming countermeasure activity', (SELECT alert_severities.id 
FROM alert_severities 
WHERE alert_severities.code = 'CRITICAL'), true) ON CONFLICT (code) DO NOTHING;
INSERT INTO alert_types (id, module_id, name, code, description, severity_id, is_active) VALUES ('cefafb1e-9bed-4194-bcb0-52f91df444d4', 'JAMMER', 'Jammer Active Emission', 'JAMMER_ACTIVE', 'Jammer transmitter actively radiating on programmed band', (SELECT alert_severities.id 
FROM alert_severities 
WHERE alert_severities.code = 'HIGH'), true) ON CONFLICT (code) DO NOTHING;
INSERT INTO alert_types (id, module_id, name, code, description, severity_id, is_active) VALUES ('d688e1eb-7210-42eb-852e-a498f2bbc5ec', 'JAMMER', 'Jammer System Fault', 'JAMMER_FAULT', 'Jammer power amplifier or RF stage hardware fault', (SELECT alert_severities.id 
FROM alert_severities 
WHERE alert_severities.code = 'CRITICAL'), true) ON CONFLICT (code) DO NOTHING;
INSERT INTO alert_types (id, module_id, name, code, description, severity_id, is_active) VALUES ('82e68b07-1262-43f5-8cf6-584cec00f286', 'JAMMER', 'Jammer Thermal Warning', 'JAMMER_OVERHEAT', 'Jammer power stage temperature threshold exceeded', (SELECT alert_severities.id 
FROM alert_severities 
WHERE alert_severities.code = 'HIGH'), true) ON CONFLICT (code) DO NOTHING;
INSERT INTO alert_types (id, module_id, name, code, description, severity_id, is_active) VALUES ('cfb64a7e-2377-4a67-a9f6-0aa552948c5a', 'JAMMER', 'Jammer Frequency Lock Fail', 'JAMMER_FREQ_FAIL', 'Jammer synthesizer failed to lock on target frequency', (SELECT alert_severities.id 
FROM alert_severities 
WHERE alert_severities.code = 'HIGH'), true) ON CONFLICT (code) DO NOTHING;
INSERT INTO alert_types (id, module_id, name, code, description, severity_id, is_active) VALUES ('9f51c7af-6ef2-4c96-b474-f307ff68aa1d', 'ELECTRIC_FENCE', 'Electric Fence Intrusion', 'ELECTRIC_FENCE', 'High voltage perimeter fence intrusion detected', (SELECT alert_severities.id 
FROM alert_severities 
WHERE alert_severities.code = 'CRITICAL'), true) ON CONFLICT (code) DO NOTHING;
INSERT INTO alert_types (id, module_id, name, code, description, severity_id, is_active) VALUES ('a2522542-b1a8-4da9-b7d8-deca92c23f4a', 'ELECTRIC_FENCE', 'Fence Zone Intrusion', 'EF_INTRUSION', 'Perimeter fence sensor zone intrusion trigger', (SELECT alert_severities.id 
FROM alert_severities 
WHERE alert_severities.code = 'CRITICAL'), true) ON CONFLICT (code) DO NOTHING;
INSERT INTO alert_types (id, module_id, name, code, description, severity_id, is_active) VALUES ('5a89aa56-0a14-44fb-8960-b7572354be59', 'ELECTRIC_FENCE', 'Fence Enclosure Tamper', 'EF_TAMPER', 'Electric fence energizer lid or enclosure tamper switch opened', (SELECT alert_severities.id 
FROM alert_severities 
WHERE alert_severities.code = 'HIGH'), true) ON CONFLICT (code) DO NOTHING;
INSERT INTO alert_types (id, module_id, name, code, description, severity_id, is_active) VALUES ('9b91dde7-73ef-4998-8bcb-2c81b39f2563', 'ELECTRIC_FENCE', 'Fence Low Voltage Warning', 'EF_VOLTAGE_LOW', 'Fence return voltage dropped below security threshold', (SELECT alert_severities.id 
FROM alert_severities 
WHERE alert_severities.code = 'MEDIUM'), true) ON CONFLICT (code) DO NOTHING;
INSERT INTO alert_types (id, module_id, name, code, description, severity_id, is_active) VALUES ('103d22e3-716d-4fa5-883c-597fa1c32d43', 'ELECTRIC_FENCE', 'Fence Mains Power Failure', 'EF_MAINS_FAIL', 'AC mains supply lost; energizer operating on battery backup', (SELECT alert_severities.id 
FROM alert_severities 
WHERE alert_severities.code = 'HIGH'), true) ON CONFLICT (code) DO NOTHING;
INSERT INTO alert_types (id, module_id, name, code, description, severity_id, is_active) VALUES ('2bb3f838-8550-42b9-a812-7510f7cafe9d', 'ELECTRIC_FENCE', 'Fence Wire Cut', 'EF_CUT', 'Fence circuit continuity severed or open circuit detected', (SELECT alert_severities.id 
FROM alert_severities 
WHERE alert_severities.code = 'CRITICAL'), true) ON CONFLICT (code) DO NOTHING;
INSERT INTO alert_types (id, module_id, name, code, description, severity_id, is_active) VALUES ('934e8c8b-2b95-425a-b3c1-d625a52cc17c', 'VEHICLE', 'Vehicle Overspeed', 'OVERSPEED', 'Vehicle speed exceeded defined maximum velocity threshold', (SELECT alert_severities.id 
FROM alert_severities 
WHERE alert_severities.code = 'HIGH'), true) ON CONFLICT (code) DO NOTHING;
INSERT INTO alert_types (id, module_id, name, code, description, severity_id, is_active) VALUES ('7b51fc47-5977-4a6b-882c-c78e3d041967', 'VEHICLE', 'Vehicle SOS Panic Alert', 'SOS', 'Vehicle operator panic / SOS emergency switch triggered', (SELECT alert_severities.id 
FROM alert_severities 
WHERE alert_severities.code = 'CRITICAL'), true) ON CONFLICT (code) DO NOTHING;
INSERT INTO alert_types (id, module_id, name, code, description, severity_id, is_active) VALUES ('a106eabe-bef3-41ee-aee4-d004f53199d6', 'VEHICLE', 'Position Jump Anomaly', 'POSITION_JUMP', 'Anomalous GPS position jump detected beyond physical limits', (SELECT alert_severities.id 
FROM alert_severities 
WHERE alert_severities.code = 'HIGH'), true) ON CONFLICT (code) DO NOTHING;
INSERT INTO alert_types (id, module_id, name, code, description, severity_id, is_active) VALUES ('64e7c63d-1ead-42b9-a7a3-6f668f51d5df', 'VEHICLE', 'Geofence Entry', 'GEOFENCE_ENTRY', 'Vehicle entered designated boundary or operational zone', (SELECT alert_severities.id 
FROM alert_severities 
WHERE alert_severities.code = 'MEDIUM'), true) ON CONFLICT (code) DO NOTHING;
INSERT INTO alert_types (id, module_id, name, code, description, severity_id, is_active) VALUES ('82b8c1c8-ea9a-4529-b92d-806ff4268ef2', 'VEHICLE', 'Geofence Exit', 'GEOFENCE_EXIT', 'Vehicle exited designated boundary or operational zone', (SELECT alert_severities.id 
FROM alert_severities 
WHERE alert_severities.code = 'MEDIUM'), true) ON CONFLICT (code) DO NOTHING;
INSERT INTO alert_types (id, module_id, name, code, description, severity_id, is_active) VALUES ('0a549b26-37a6-4028-90fa-33dd65977fd0', 'VEHICLE', 'Restricted Geofence Breach', 'GEOFENCE_BREACH', 'Unauthorized vehicle entry into restricted perimeter zone', (SELECT alert_severities.id 
FROM alert_severities 
WHERE alert_severities.code = 'CRITICAL'), true) ON CONFLICT (code) DO NOTHING;
INSERT INTO alert_types (id, module_id, name, code, description, severity_id, is_active) VALUES ('979bde19-514f-4cd8-b729-65c933712d33', 'VEHICLE', 'Geofence Alert Zone', 'GEOFENCE_ALERT', 'Vehicle entry into monitored alert zone', (SELECT alert_severities.id 
FROM alert_severities 
WHERE alert_severities.code = 'MEDIUM'), true) ON CONFLICT (code) DO NOTHING;
INSERT INTO alert_types (id, module_id, name, code, description, severity_id, is_active) VALUES ('51bb61a3-4b97-4ba3-856d-d5110541a5bf', 'SIGNAL_ANALYZER', 'SMS Threat Detected', 'SMS_THREAT', 'Suspicious or threatening SMS intercepted by cellular monitoring', (SELECT alert_severities.id 
FROM alert_severities 
WHERE alert_severities.code = 'HIGH'), true) ON CONFLICT (code) DO NOTHING;
INSERT INTO alert_types (id, module_id, name, code, description, severity_id, is_active) VALUES ('6c94b1b4-ed4c-4a4a-9495-014caefa0da0', 'SIGNAL_ANALYZER', 'Suspicious Intercept Signal', 'SIGNAL_LOG', 'Suspicious IMSI/IMEI or rogue cellular broadcast intercepted', (SELECT alert_severities.id 
FROM alert_severities 
WHERE alert_severities.code = 'HIGH'), true) ON CONFLICT (code) DO NOTHING;
INSERT INTO alert_types (id, module_id, name, code, description, severity_id, is_active) VALUES ('3d8cd205-8cdc-4e73-bc10-52b5aa902265', 'SIGNAL_ANALYZER', 'Suspicious CDR Activity', 'CDR_RECORD', 'Anomalous call detail record or spoofed mobile subscriber event', (SELECT alert_severities.id 
FROM alert_severities 
WHERE alert_severities.code = 'MEDIUM'), true) ON CONFLICT (code) DO NOTHING;
INSERT INTO alert_types (id, module_id, name, code, description, severity_id, is_active) VALUES ('0c3e57aa-5baf-4101-9232-31b42b95ccfa', 'SIGNAL_ANALYZER', 'High Power RF Signal', 'RF_SIGNAL', 'High power RF transmission detected in protected frequency band', (SELECT alert_severities.id 
FROM alert_severities 
WHERE alert_severities.code = 'HIGH'), true) ON CONFLICT (code) DO NOTHING;
INSERT INTO alert_types (id, module_id, name, code, description, severity_id, is_active) VALUES ('8b8a05ef-2f28-4ce0-9aec-3f754e59b52e', 'SIGNAL_ANALYZER', 'CRFS RF Spectrum Event', 'CRFS_EVENT', 'CRFS spectrum monitoring receiver anomaly or threshold event', (SELECT alert_severities.id 
FROM alert_severities 
WHERE alert_severities.code = 'HIGH'), true) ON CONFLICT (code) DO NOTHING;
INSERT INTO alert_types (id, module_id, name, code, description, severity_id, is_active) VALUES ('f05570f6-ae8e-48ec-8c66-5b64c03dee7e', 'SIGNAL_ANALYZER', 'Spectrum Anomaly Detected', 'SPECTRUM_ANOMALY', 'Decodio / RF spectrum energy anomaly detected', (SELECT alert_severities.id 
FROM alert_severities 
WHERE alert_severities.code = 'MEDIUM'), true) ON CONFLICT (code) DO NOTHING;
INSERT INTO alert_types (id, module_id, name, code, description, severity_id, is_active) VALUES ('b85b0efd-eec6-4ade-85d8-0c814c1f4165', 'VMS', 'Video Stream Error', 'VMS_STREAM_ERROR', 'Camera video stream RTSP / WebRTC ingestion error', (SELECT alert_severities.id 
FROM alert_severities 
WHERE alert_severities.code = 'HIGH'), true) ON CONFLICT (code) DO NOTHING;
INSERT INTO alert_types (id, module_id, name, code, description, severity_id, is_active) VALUES ('7adecb46-b2ee-4cf5-8d0c-c97ee352e586', 'VMS', 'VMS Recording Failure', 'VMS_RECORDING_FAIL', 'VMS edge / NVR recording pipeline write failure', (SELECT alert_severities.id 
FROM alert_severities 
WHERE alert_severities.code = 'HIGH'), true) ON CONFLICT (code) DO NOTHING;
INSERT INTO alert_types (id, module_id, name, code, description, severity_id, is_active) VALUES ('fb73b4a8-42e5-43fa-ae15-d214c33b3dcf', 'VMS', 'VMS Server Connection Lost', 'VMS_CONNECTION_LOST', 'Connection to video management server lost', (SELECT alert_severities.id 
FROM alert_severities 
WHERE alert_severities.code = 'CRITICAL'), true) ON CONFLICT (code) DO NOTHING;
INSERT INTO alert_types (id, module_id, name, code, description, severity_id, is_active) VALUES ('294fce96-b95e-4c66-ba52-e9f85fc7bd03', 'VMS', 'VMS Analytics Event', 'VMS_ANALYTICS_EVENT', 'General server-side video analytics event', (SELECT alert_severities.id 
FROM alert_severities 
WHERE alert_severities.code = 'MEDIUM'), true) ON CONFLICT (code) DO NOTHING;
INSERT INTO alert_types (id, module_id, name, code, description, severity_id, is_active) VALUES ('56767cae-26cb-4a81-b49c-71d9cc30bda8', 'VMS', 'VMS Virtual Tripwire', 'VMS_TRIPWIRE', 'Server-side video tripwire intrusion detection', (SELECT alert_severities.id 
FROM alert_severities 
WHERE alert_severities.code = 'HIGH'), true) ON CONFLICT (code) DO NOTHING;
INSERT INTO alert_types (id, module_id, name, code, description, severity_id, is_active) VALUES ('b80ba096-ce7a-4027-857f-08dd6f243b97', 'PIDS_NODE', 'PIDS Perimeter Alarm', 'PIDS', 'Perimeter Intrusion Detection System alarm condition', (SELECT alert_severities.id 
FROM alert_severities 
WHERE alert_severities.code = 'HIGH'), true) ON CONFLICT (code) DO NOTHING;
INSERT INTO alert_types (id, module_id, name, code, description, severity_id, is_active) VALUES ('f9658fbf-fdbd-4d6b-bfbf-5f8b581ba371', 'PIDS_NODE', 'PIDS Sensor Alarm', 'SENSOR_ALARM', 'PIDS sensor cable disturbance or vibration intrusion', (SELECT alert_severities.id 
FROM alert_severities 
WHERE alert_severities.code = 'HIGH'), true) ON CONFLICT (code) DO NOTHING;
INSERT INTO alert_types (id, module_id, name, code, description, severity_id, is_active) VALUES ('73ff1971-9c29-4e67-9fdc-66199a104d09', 'PIDS_NODE', 'PIDS Enclosure Tamper', 'TAMPER_ALARM', 'PIDS processor enclosure or sensor enclosure tamper', (SELECT alert_severities.id 
FROM alert_severities 
WHERE alert_severities.code = 'HIGH'), true) ON CONFLICT (code) DO NOTHING;
INSERT INTO alert_types (id, module_id, name, code, description, severity_id, is_active) VALUES ('796e07e4-15fb-47b7-a304-6adf90ef94c3', 'PIDS_NODE', 'PIDS Diagnostic Fault', 'DIAGNOSTIC_FAULT', 'PIDS hardware diagnostic error or voltage rail deviation', (SELECT alert_severities.id 
FROM alert_severities 
WHERE alert_severities.code = 'MEDIUM'), true) ON CONFLICT (code) DO NOTHING;
INSERT INTO alert_types (id, module_id, name, code, description, severity_id, is_active) VALUES ('d5642341-f14d-4aab-a598-d46a953e5a2c', 'PIDS_NODE', 'PIDS Comm Failure', 'COMMUNICATION_FAIL', 'PIDS loop or network manager communication failure', (SELECT alert_severities.id 
FROM alert_severities 
WHERE alert_severities.code = 'CRITICAL'), true) ON CONFLICT (code) DO NOTHING;
INSERT INTO alert_types (id, module_id, name, code, description, severity_id, is_active) VALUES ('30864633-0ca7-46aa-a2d0-381d33f32223', 'PIDS_NODE', 'PIDS Fiber Line Cut', 'FIBER_CUT', 'Fiber-optic sensor cable cut or physical break detected', (SELECT alert_severities.id 
FROM alert_severities 
WHERE alert_severities.code = 'CRITICAL'), true) ON CONFLICT (code) DO NOTHING;
INSERT INTO alert_types (id, module_id, name, code, description, severity_id, is_active) VALUES ('353fb38c-4372-425b-afdd-ee1e9bd724d5', 'CAMERA', 'ANPR', 'ANPR_DETECTED', 'Automatic number plate recognition detection', (SELECT alert_severities.id 
FROM alert_severities 
WHERE alert_severities.code = 'HIGH'), true) ON CONFLICT (code) DO NOTHING;
INSERT INTO alert_types (id, module_id, name, code, description, severity_id, is_active) VALUES ('a91f3839-9524-4ed6-a317-4bbf640f542f', 'CAMERA', 'Person Fallen', 'PERSON_FALLEN', 'Person fallen or man-down detection', (SELECT alert_severities.id 
FROM alert_severities 
WHERE alert_severities.code = 'HIGH'), true) ON CONFLICT (code) DO NOTHING;
INSERT INTO alert_types (id, module_id, name, code, description, severity_id, is_active) VALUES ('1cad8331-ed58-48f9-b373-5d7059c0a221', 'CAMERA', 'Camera Intrusion', 'INTRUSION_DETECTED', 'Perimeter or zone camera intrusion detection', (SELECT alert_severities.id 
FROM alert_severities 
WHERE alert_severities.code = 'HIGH'), true) ON CONFLICT (code) DO NOTHING;
INSERT INTO alert_types (id, module_id, name, code, description, severity_id, is_active) VALUES ('a5e52190-db27-4629-9e4d-adead35039ce', 'CAMERA', 'Line Crossing', 'LINE_CROSSING', 'Virtual line crossing event', (SELECT alert_severities.id 
FROM alert_severities 
WHERE alert_severities.code = 'MEDIUM'), true) ON CONFLICT (code) DO NOTHING;
INSERT INTO alert_types (id, module_id, name, code, description, severity_id, is_active) VALUES ('c2caaea1-9a59-462f-88e7-7053ee8878b5', 'CAMERA', 'Motion Detection', 'MOTION_DETECTED', 'Motion detected in camera field of view', (SELECT alert_severities.id 
FROM alert_severities 
WHERE alert_severities.code = 'LOW'), true) ON CONFLICT (code) DO NOTHING;
INSERT INTO alert_types (id, module_id, name, code, description, severity_id, is_active) VALUES ('14d94f5f-a092-4f00-bd0d-1926f9382d50', 'CAMERA', 'FIRE_DETECTED', 'FIRE_DETECTED', 'Optical camera fire or smoke detection', (SELECT alert_severities.id 
FROM alert_severities 
WHERE alert_severities.code = 'CRITICAL'), true) ON CONFLICT (code) DO NOTHING;
INSERT INTO alert_types (id, module_id, name, code, description, severity_id, is_active) VALUES ('534dbccb-1fc5-469e-a296-f6e377bd1337', 'CAMERA', 'CROWD_DETECTED', 'CROWD_DETECTED', 'Crowd gathering or density threshold exceeded', (SELECT alert_severities.id 
FROM alert_severities 
WHERE alert_severities.code = 'MEDIUM'), true) ON CONFLICT (code) DO NOTHING;
INSERT INTO alert_types (id, module_id, name, code, description, severity_id, is_active) VALUES ('47cf12cd-3ccc-49b7-b8c1-9ab72427e758', 'CAMERA', 'Camera Offline', 'CAMERA_OFFLINE', 'Optical camera connectivity lost or heartbeat timed out', (SELECT alert_severities.id 
FROM alert_severities 
WHERE alert_severities.code = 'HIGH'), true) ON CONFLICT (code) DO NOTHING;
INSERT INTO alert_types (id, module_id, name, code, description, severity_id, is_active) VALUES ('4288876f-b9d7-4179-ba62-48e8318646cc', 'CAMERA', 'Camera Tampering', 'CAMERA_TAMPERING', 'Camera lens occlusion, redirection or spray detected', (SELECT alert_severities.id 
FROM alert_severities 
WHERE alert_severities.code = 'HIGH'), true) ON CONFLICT (code) DO NOTHING;
INSERT INTO alert_types (id, module_id, name, code, description, severity_id, is_active) VALUES ('352f904d-d7b6-475f-b4b9-cf391e1f7367', 'SAND_BOX', 'Simulation Scenario Started', 'SIMULATION_START', 'Simulation scenario execution initiated in sandbox', (SELECT alert_severities.id 
FROM alert_severities 
WHERE alert_severities.code = 'LOW'), true) ON CONFLICT (code) DO NOTHING;
INSERT INTO alert_types (id, module_id, name, code, description, severity_id, is_active) VALUES ('eeba3ad6-a6a7-4158-9e82-b769382d89ee', 'SAND_BOX', 'Simulation Scenario Stopped', 'SIMULATION_STOP', 'Simulation scenario execution terminated in sandbox', (SELECT alert_severities.id 
FROM alert_severities 
WHERE alert_severities.code = 'LOW'), true) ON CONFLICT (code) DO NOTHING;
INSERT INTO alert_types (id, module_id, name, code, description, severity_id, is_active) VALUES ('b8f38820-df4e-4aad-9de3-ddd5bfec7dbe', 'SAND_BOX', 'Simulated High Threat Injected', 'SIMULATED_THREAT', 'High threat tactical scenario event injected', (SELECT alert_severities.id 
FROM alert_severities 
WHERE alert_severities.code = 'HIGH'), true) ON CONFLICT (code) DO NOTHING;
INSERT INTO alert_types (id, module_id, name, code, description, severity_id, is_active) VALUES ('1da26f22-7f23-4fc7-a532-1aad7ca04115', 'SAND_BOX', 'Replay Scenario Event', 'REPLAY_EVENT', 'Historical telemetry replay event active', (SELECT alert_severities.id 
FROM alert_severities 
WHERE alert_severities.code = 'LOW'), true) ON CONFLICT (code) DO NOTHING;
INSERT INTO alert_types (id, module_id, name, code, description, severity_id, is_active) VALUES ('5e52510c-59e1-4558-ba53-52e5c28bc77c', 'LIGHT', 'Flood Light Fault', 'LIGHT_FAULT', 'Smart perimeter flood light luminaire hardware fault', (SELECT alert_severities.id 
FROM alert_severities 
WHERE alert_severities.code = 'HIGH'), true) ON CONFLICT (code) DO NOTHING;
INSERT INTO alert_types (id, module_id, name, code, description, severity_id, is_active) VALUES ('7f91aa32-01e3-414a-9439-e0e5bea7adfc', 'LIGHT', 'Flood Light Motion Detected', 'LIGHT_MOTION', 'Motion detected by integrated flood light PIR sensor', (SELECT alert_severities.id 
FROM alert_severities 
WHERE alert_severities.code = 'LOW'), true) ON CONFLICT (code) DO NOTHING;
INSERT INTO alert_types (id, module_id, name, code, description, severity_id, is_active) VALUES ('14dd9190-46bf-4284-82cf-e28691f8cf44', 'LIGHT', 'Lighting Gateway Offline', 'GATEWAY_OFFLINE', 'Flood light IoT gateway controller disconnected', (SELECT alert_severities.id 
FROM alert_severities 
WHERE alert_severities.code = 'HIGH'), true) ON CONFLICT (code) DO NOTHING;
INSERT INTO alert_types (id, module_id, name, code, description, severity_id, is_active) VALUES ('04a95f33-3f82-412f-92e2-af13ca03e83d', 'LIGHT', 'Light Enclosure Tamper', 'LIGHT_TAMPER', 'Flood light fixture or enclosure tamper switch triggered', (SELECT alert_severities.id 
FROM alert_severities 
WHERE alert_severities.code = 'HIGH'), true) ON CONFLICT (code) DO NOTHING;
INSERT INTO alert_types (id, module_id, name, code, description, severity_id, is_active) VALUES ('bfa6c9a0-c85b-4af7-8a67-de8504632967', 'LIGHT', 'Fence Intrusion Light Activated', 'FENCE_LIGHT_TRIGGER', 'Perimeter flood light triggered by fence zone intrusion', (SELECT alert_severities.id 
FROM alert_severities 
WHERE alert_severities.code = 'MEDIUM'), true) ON CONFLICT (code) DO NOTHING;
INSERT INTO alert_types (id, module_id, name, code, description, severity_id, is_active) VALUES ('cf4d073f-2846-4810-a1ac-49a250b8efb7', 'ACCESS_CONTROL', 'Access Granted', 'GRANTED', 'Biometric or credential authentication successful', (SELECT alert_severities.id 
FROM alert_severities 
WHERE alert_severities.code = 'LOW'), true) ON CONFLICT (code) DO NOTHING;
INSERT INTO alert_types (id, module_id, name, code, description, severity_id, is_active) VALUES ('d0b02dd9-a5e0-48b5-a251-f349fac9f94d', 'ACCESS_CONTROL', 'Access Denied', 'DENIED', 'Unauthorized access attempt; credential rejected', (SELECT alert_severities.id 
FROM alert_severities 
WHERE alert_severities.code = 'HIGH'), true) ON CONFLICT (code) DO NOTHING;
INSERT INTO alert_types (id, module_id, name, code, description, severity_id, is_active) VALUES ('878e879b-f58f-4888-b0fc-f523730b8bec', 'ACCESS_CONTROL', 'Door Forced Open', 'FORCED_OPEN', 'Door forced open without authorized credential release', (SELECT alert_severities.id 
FROM alert_severities 
WHERE alert_severities.code = 'CRITICAL'), true) ON CONFLICT (code) DO NOTHING;
INSERT INTO alert_types (id, module_id, name, code, description, severity_id, is_active) VALUES ('fe0998c6-87e7-429b-8e0e-798ae1bf7f30', 'ACCESS_CONTROL', 'Tailgating Detected', 'TAILGATE', 'Tailgating or multiple persons entering on single credential', (SELECT alert_severities.id 
FROM alert_severities 
WHERE alert_severities.code = 'HIGH'), true) ON CONFLICT (code) DO NOTHING;
INSERT INTO alert_types (id, module_id, name, code, description, severity_id, is_active) VALUES ('f3aa8417-bc22-4dc8-9616-c9cad87644c1', 'ACCESS_CONTROL', 'Unregistered Face Detected', 'UNREGISTERED_FACE', 'Unregistered face detected at biometric terminal', (SELECT alert_severities.id 
FROM alert_severities 
WHERE alert_severities.code = 'HIGH'), true) ON CONFLICT (code) DO NOTHING;
INSERT INTO alert_types (id, module_id, name, code, description, severity_id, is_active) VALUES ('692c2d0b-d3ec-408d-ade9-5ade42fc2b0a', 'ACCESS_CONTROL', 'Door Held Open Alarm', 'DOOR_HELD_OPEN', 'Door sensor open longer than configured duration', (SELECT alert_severities.id 
FROM alert_severities 
WHERE alert_severities.code = 'MEDIUM'), true) ON CONFLICT (code) DO NOTHING;
INSERT INTO alert_types (id, module_id, name, code, description, severity_id, is_active) VALUES ('59910762-f5c1-40c4-a252-cc8bf8bbd5f4', 'ACCESS_CONTROL', 'Access Control Event', 'ACCESS_CONTROL', 'General access control terminal notification', (SELECT alert_severities.id 
FROM alert_severities 
WHERE alert_severities.code = 'LOW'), true) ON CONFLICT (code) DO NOTHING;
GRANT SELECT, INSERT, UPDATE, DELETE ON alert_severities, alert_types TO c2_runtime_secure;
COMMIT;
