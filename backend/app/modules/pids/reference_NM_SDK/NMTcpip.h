// Network Manager (NM) TCP/IP Interface
#pragma once
#pragma pack(1)

// Connection is a client-server asynchronous relationship with the NM being the server.
// The client attaches to port 849+ NM number (1-10) at the NM's computer's IP address.
// If the client's IP address is on NM's list of SMS IPs the connection is accepted.

// Storage conventions
//	- words and other multi-byte types are stored least significant byte first
//	- bit 0 is the least significant bit in a byte or word
//	- structure elements are byte aligned

// Message Format
//	- messages are of a variable length
//	- 1st pair of bytes are Format id: 0xE0 x31
//	- next word is message length
//	- next byte is message type
//	- following bytes are message data

// Message Types
#define NM_MT_NULL				0
#define NM_MT_LOOPBACK			1
#define NM_MT_DEVC_TYPE			2
#define NM_MT_COMM_STAT			3
#define NM_MT_DIAG_ALARM		4
#define NM_MT_DIAG_ALARMS		5
#define NM_MT_SENSOR_ALARM		6
#define NM_MT_SENSOR_ALARMS		7
#define NM_MT_CONTROL			8
#define NM_MT_CONTROLS			9
#define NM_MT_STANDBY			10
#define NM_MT_MATE_STAT			11
#define NM_MT_AUDIO_FOLDER		12
#define NM_MT_AUDIO_EVENT		13
#define NM_MT_SHUNT				14
#define NM_MT_SHUNTS			15
#define NM_MT_FILTER_ALARM		16
#define NM_MT_FILTER_ALARMS		17
#define NM_MT_DESC				18
#define NM_MT_DEVC_SMRY			19
#define NM_MT_SENSOR_TRBL		20
#define NM_MT_PRE_ALARMS		21
#define NM_MT_SENSOR_INUSE		22
#define NM_MT_SMRY_INUSE		23
#define NM_MT_VERSION			24
#define NM_MT_CONTROL_INUSE		25
#define NM_MT_LRANGE_ALARMS		26
#define NM_MT_PLOT_CTRL			27
#define NM_MT_PLOT_DATA			28	// supported on private (per sensor) link
#define NM_MT_GPS_PATH_ALARMS	29
#define NM_MT_DB_VERSION		30
#define NM_MT_RETRIEVE_QUEUE	31
#define NM_MT_SET_CONFIG		32
#define NM_NM_CONFIGS			33


#define NM_MT_LINK_STAT		50		// For use with NM DLL (see NMDLL.h for format)
#define NM_MT_PASSTHRU		51		// For passing messages verbatim between Device & SMS
									//	Data consists of a device specific message

// NM_MT_NULL Message Format
//	- Null Message, data bytes not applicable, no reply

// NM_MT_LOOPBACK Message Format
//	- 2 data bytes loaded by originator, inverted value return
//	- client can use to verify continued TCP/IP connection (Windows slow to report link down)

// NM_MT_DEVC_TYPE Message Format
//	Client:
//	- query data consists of a short to identify a device address
//	-  the short can be filled in with a specific address to query an individual device's 
//	   status or set to -1 to query for all known device statuses
//	Server (NM):
//	- data consists 1 or more NM_D_DEVC_TYPE structs
//  - sends message in response to client query
//	- sends message unsolicited when new device detected 
typedef struct s_NM_D_DEVC_TYPE
{
	WORD nAddress;
	short nDevcType;
	WORD nMaxDiag;
	WORD nMaxAlrm;
	WORD nMaxCtrl;
} NM_D_DEVC_TYPE;
#define NM_NO_DEVC	-1	// Unknown Device Type

// NM_MT_COMM_STAT Message Format
//	Client:
//	- query data consists of a short to identify a device address
//	-  the short can be filled in with a specific address to query an individual device's 
//	   status or set to -1 to query for all known device statuses
//	Server (NM):
//	- data consists 1 or more NM_D_COMM_STATUS structs
//  - sends message in response to client query
//	- sends message unsolicited when status changes 
typedef struct s_NM_D_COMM_STAT
{
	WORD nAddress;
	BYTE bConnected;
	BYTE bSideFault;	// bit 0: Side A Fault (Sennet network = X side)
						// bit 1: Side B Fault (Sennet network = Y side)
						// not applicable for FiberPatrol, MX, Starcom, SX & VoE networks
} NM_D_COMM_STAT;

// NM_MT_DIAG_ALARM Message Format
//	Server (NM):
//	- data consists of NM_D_DIAG_ALARM struct
//	- sends message unsolicited when diag alarm changes state 
typedef struct s_NM_D_DIAG_ALARM
{
	WORD nAddress;
	WORD nPoint;	// Diagnostic alarm number (device dependent see below)
	BYTE bActive;
} NM_D_DIAG_ALARM;

// NM_MT_DIAG_ALARMS Message Format
//	Client:
//	- query data consists of a WORD to identify a device address
//	-  the WORD is filled in with a specific address to query an individual device's status
//	Server (NM):
//	- data consists of NM_D_DIAG_ALARMS struct followed by enough bytes to contain
//	  1 status bit for each diagnostic alarm defined for the device
//	  (e.g. if device has 12 diagnostic alarms -> 2 data bytes)
//	- status bits are packed starting with least significant bit of 1st byte
//	  (e.g. 16th alarm in most significant bit of 2nd byte) 
//  - sends message in response to client query
typedef struct s_NM_D_DIAG_ALARMS
{
	WORD nAddress;
	WORD nPoints;	// Number of Diagnostic alarm points
} NM_D_DIAG_ALARMS;

// NM_MT_SENSOR_ALARM Message Format
//	Client:
//	- used to query a sensor alarm's status
//	- query data consists of two WORDs to identify a device address and a Sensor alarm number
//	-  the first WORD is filled in with a specific address to identify an individual device
//	-  the second WORD is filled in with a Sensor Alarm number to query an individual point status 
//	   and alarm location information (if applicable)
//	Server:
//	- data consists of NM_D_SENSOR_ALARM struct followed by enough device dependent structs
//	  containing location information
//	- location information is only relevant with ranging devices in the Silver network family
//	  (refer to the documentation devices below for format of location information)
//	- sends message unsolicited when sensor alarm changes state 
typedef struct s_NM_D_SENSOR_ALARM
{
	WORD nAddress;
	WORD nPoint;	// Sensor alarm number (device dependent see below)
	BYTE uStatus;	// bit 0: Alarm
					// bit 1: Tamper
	WORD nLocation;	// Number of alarm location structs
} NM_D_SENSOR_ALARM;

// NM_MT_SENSOR_ALARMS Message Format
//	Client:
//	- used to query the status of all a device's sensor alarms
//	- query data consists of a WORD to identify a device address
//		- the WORD is filled in with a specific address to query an individual device's status
//	Server (NM):
//	- data consists of NM_D_SENSOR_ALARMS struct followed by enough bytes to contain
//	  2 status bits for each sensor point defined for the device
//	  (e.g. if device has 12 sensor points -> 3 data bytes)
//	- status bits are packed starting with least significant bit of 1st byte with the alarm state
//    in the 1st bit and the tamper state in the 2nd bit
//	  (e.g. 7th alarm in bit 4, 7th tamper in bit 5 of 2nd byte) 
//  - sends message in response to client query
typedef struct s_NM_D_SENSOR_ALARMS
{
	WORD nAddress;
	WORD nPoints;	// Number of sensor alarm points
} NM_D_SENSOR_ALARMS;

// NM_MT_CONTROL Message Format
//	Client:
//	- data consists of NM_D_CONTROL struct
//	- sends message to change state of an output point 
//	Server:
//	- data consists of NM_D_CONTROL struct
//	- sends message when device reports change state of an output point 
typedef struct s_NM_D_CONTROL
{
	WORD nAddress;
	WORD nPoint;	// Output number (device dependent see below)
	BYTE bActive;
} NM_D_CONTROL;

// NM_MT_CONTROLS Message Format
//	Client:
//	- used as a query, data consists of a WORD to identify a device address
//		-  the WORD is filled in with a specific address to query an individual device's status
//	- used as a command, data consists of NM_D_CONTROLS struct followed by enough bytes to contain
//	  1 status bit for each control defined for the device
//	  (e.g. if device has 12 controls -> 2 data bytes)
//	- status bits are packed starting with least significant bit of 1st byte
//	  (e.g. 7th control in bit 6 of 1st byte) 
//	Server (NM):
//	- data consists of NM_D_CONTROLS struct followed by enough bytes to contain
//	  1 status bit for each control defined for the device
//	  (e.g. if device has 12 controls -> 2 data bytes)
//	- status bits are packed starting with least significant bit of 1st byte
//	  (e.g. 7th control in bit 6 of 1st byte) 
//  - sends message in response to client query
typedef struct s_NM_D_CONTROLS
{
	WORD nAddress;
	WORD nPoints;	// Number of output points
} NM_D_CONTROLS;

// NM_MT_STANDBY Message Format
//	Client:
//	- message to force a redundant NM into Standby mode
//	- will have no effect on non-redundant NM or when alternate NM not available
//	- data bytes not applicable

// NM_MT_MATE_STAT Message Format
//	Client:
//	- message to query connection status to mate NM (active NM connection to standby NM)
//	- data bytes not applicable
//	Server (NM):
//	- data consists 1 byte giving connection status (0 = unconnected, 1 = connected)
//  - sends message in response to client query
//	- sends message unsolicited when status changes 

// NM_MT_AUDIO_FOLDER Message Format
//	Client:
//	- used as a query, data consists of a WORD to identify the audio channel (1-5)
//	- used as a command, data consists of a WORD to identify the audio channel followed by a null terminated string 
//	   containing the pathname, in UNC syntax, of the folder used to store the audio recordings for the channel
//		- will not affect a recording already in progress
//		- string is in little endian Unicode
//	Server (NM):
//	- data consists of a WORD to identify the audio channel (1-5) followed by a null terminated string 
//	   containing the audio folder pathname in UNC syntax
//		- string is in little endian Unicode

// NM_MT_AUDIO_EVENT Message Format
//	Server (NM):
//	- data consists of NM_D_AUDIO_EVENT struct followed by enough bytes to contain the recording file pathname and 
//	  description null terminated strings
//		- string is in little endian Unicode
typedef struct s_NM_D_AUDIO_EVENT
{
	WORD nChannel;		// Channel recorded (1-5)
	WORD nPathname;		// Length of recording file pathname in WCHAR (including terminating NULL)
	WORD nDesc;			// Length of recording description in WCHAR (including terminating NULL)
} NM_D_AUDIO_EVENT;

// NM_MT_SHUNT Message Format
//	Client:
//	- used to set a sensor alarm's shunt state
//	- data consists of NM_D_SHUNT struct
//	Server:
//	- if shunt state changed, sends NM_MT_FILTER_ALARM giving resulting filtered alarm status
typedef struct s_NM_D_SHUNT
{
	WORD nAddress;
	WORD nPoint;	// Sensor alarm number (device dependent see below)
	BYTE uMask;		// Status bit to change	(bit 0: Alarm, bit 1: Tamper)
	BYTE uState;	// Shunt states (bit 0: Alarm, bit 1: Tamper)
} NM_D_SHUNT;

// NM_MT_SHUNTS Message Format
//	Client:
//	- used as a query, data consists of a WORD to identify a device address
//		-  the WORD is filled in with a specific address to query an individual device's status
//	- used as a command, data consists of NM_D_SHUNTS struct followed by enough bytes to contain
//	  2 shunt status bits for each sensor alarm defined for the device
//	  (e.g. if device has 6 sensor alarms -> 2 data bytes)
//	- status bits are packed starting with least significant bit of 1st byte with the alarm shunt state
//    in the 1st bit and the tamper shunt state in the 2nd bit
//	  (e.g. 7th alarm shunt in bit 4, 7th tamper shunt in bit 5 of 2nd byte) 
//	Server (NM):
//  - sends message in response to client query
//	  - data consists of NM_D_SHUNTS struct followed by enough bytes to contain
//		2 status bits for each sensor point defined for the device
//		(e.g. if device has 12 sensor points -> 3 data bytes)
//	  - status bits are packed starting with least significant bit of 1st byte with the alarm shunt state
//		in the 1st bit and the tamper shunt state in the 2nd bit
//		(e.g. 7th alarm shunt in bit 4, 7th tamper shunt in bit 5 of 2nd byte) 
//	- in response to client command
//	  - if shunt status changed, sends NM_MT_FILTER_ALARMS message giving resulting filtered alarm status
typedef struct s_NM_D_SHUNTS
{
	WORD nAddress;
	WORD nPoints;	// Number of sensor alarm points
} NM_D_SHUNTS;

// NM_MT_FILTER_ALARM Message Format
//	Client:
//	- used to query a sensor alarm's status filtered by the shunt status
//	- query data consists of two WORDs to identify a device address and a Sensor alarm number
//	-  the first WORD is filled in with a specific address to identify an individual device
//	-  the second WORD is filled in with a Sensor Alarm number to query an individual point status 
//	   and alarm location information (if applicable)
//	Server:
//	- data consists of NM_D_FILTER_ALARM struct followed by enough device dependent structs
//	  containing location information
//	- location information is only relevant with ranging devices in the Silver network family
//	  (refer to the documentation devices below for format of location information)
//	- sends message unsolicited when sensor alarm changes state 
typedef NM_D_SENSOR_ALARM NM_D_FILTER_ALARM;

// NM_MT_FILTER_ALARMS Message Format
//	Client:
//	- used to query the status of all a device's sensor alarms filtered by the shunt states
//	- query data consists of a WORD to identify a device address
//		- the WORD is filled in with a specific address to query an individual device's status
//	Server (NM):
//	- data consists of NM_D_FILTER_ALARMS struct followed by enough bytes to contain
//	  2 status bits for each sensor point defined for the device
//	  (e.g. if device has 12 sensor points -> 3 data bytes)
//	- status bits are packed starting with least significant bit of 1st byte with the alarm state
//    in the 1st bit and the tamper state in the 2nd bit
//	  (e.g. 7th alarm in bit 4, 7th tamper in bit 5 of 2nd byte) 
//  - sends message in response to client query
typedef NM_D_SENSOR_ALARMS NM_D_FILTER_ALARMS;

// NM_MT_DESC Message Format
//	Client:
//	- used to query the Network Manager's description for a Network, Device or Comm/Diagnostic/Sensor/Control Point
//	- data consists of NM_D_DESC struct
//	Server (NM):
//	- data consists of NM_D_DESC struct followed by a null terminated string 
//	   containing the description
//		- string is in little endian Unicode
//  - sends message in response to client query
#define NM_DEVC_DESC 0x0
#define NM_COMM_DESC 0x1
#define NM_DIAG_DESC 0x2
#define NM_SENS_DESC 0x3
#define NM_CTRL_DESC 0x4
#define NM_SMRY_DESC 0x5
#define NM_NET_DESC	 0x6
#define NM_USER_DESC 0x10	// OR with above for user defined description for a Device or Comm/Diagnostic/Sensor/Control Point
typedef struct s_NM_D_DESC
{
	WORD nAddress;	// Node address (n/a for Net Descriptions)
	WORD nPoint;	// Point number (n/a for Net & Device Descriptions)
	BYTE bType;		// Description Type: Bits 0-4: 0-Device, 1-Comm Point, 2-Diagnostic Point, 3-Sensor Point, 4-Control Point,
					//							   5-Summary Point, 6-Network
					//					 bit 5: 0-NM description, 1-User description (if applicable)
} NM_D_DESC;

// NM_MT_DEVC_SMRY Message Format
//	Client:
//	- query data consists of a WORD to identify a device address
//	-  the WORD is filled with a specific address to query an individual device's status
//	Server (NM):
//	- data consists of NM_D_DEVC_SMRY struct
//  - sends message in response to client query
//	- sends message unsolicited when status changes 
#define NM_MAX_SMRY_PNT 5
typedef struct s_NM_D_DEVC_SMRY
{
	WORD nAddress;
	BYTE bSummary;		// bit 0: Comm fail active / mismatch between configured & connected device type
						// bit 1: 1 or more comm side faults active
						// bit 2: 1 or more critical diagnostic alarms active
						// bit 3: 1 or more warning diagnostic alarms active
						// bit 4: Encl tamper alarm active
} NM_D_DEVC_SMRY;

// NM_MT_SENSOR_TRBL Message Format
//	Client:
//	- query data consists of a WORD to identify a device address
//	-  the WORD is filled in with a specific address to query an individual device's status
//	Server (NM):
//	- data consists of NM_D_SENSOR_TRBL struct followed by enough bytes to contain
//	  1 status bit for each sensor point defined for the device
//	  (e.g. if device has 12 sensor points -> 2 data bytes)
//	- status bits are packed starting with least significant bit of 1st byte
//	  (e.g. 16th alarm in most significant bit of 2nd byte) 
//	- sends message unsolicited when sensor trouble status changes state 
//  - sends message in response to client query
typedef struct s_NM_D_SENSOR_TRBL
{
	WORD nAddress;
	WORD nPoints;	// Number of sensor alarm points
} NM_D_SENSOR_TRBL;

// NM_MT_PRE_ALARMS Message Format
//	Client:
//	- query data consists of a WORD to identify a device address
//	-  the WORD is filled in with a specific address to query an individual device's status
//	Server (NM):
//	- data consists of NM_D_PRE_ALARMS struct followed by enough bytes to contain
//	  1 status bit for each sensor point defined for the device
//	  (e.g. if device has 12 sensor points -> 2 data bytes)
//	- status bits are packed starting with least significant bit of 1st byte
//	  (e.g. 16th alarm in most significant bit of 2nd byte) 
//	- sends message unsolicited when sensor pre-alarm status changes state 
//  - sends message in response to client query
typedef struct s_NM_D_PRE_ALARMS
{
	WORD nAddress;
	WORD nPoints;	// Number of sensor alarm points
} NM_D_PRE_ALARMS;

// NM_MT_SENSOR_INUSE Message Format
//	Client:
//	- used to query if the sensor point is in-use and if alarm and supervision states are defined
//	  Points are reported as not in-use for zones not defined on ranging sensors, if an expansion card (e.g. Optional
//	  Aux I/P card) or Gate Sensor Module is not configured for installation.
//	- query data consists of a WORD to identify a device address
//	Server (NM):
//	- data consists of NM_D_SENSOR_INUSE struct followed by enough bytes to contain
//	  4 in-use bits for each sensor point defined for the device
//	  (e.g. if device has 12 sensor points -> 6 data bytes)
//	- in-use bits are packed starting with least significant bit of 1st byte with the alarm state defined
//    in the 1st bit, the supervision state defined in the 2nd bit, the pre-alarm state defined in the 3rd bit,
//	  and the point in use state in the 4th bit. 
//	  Bit 3 is unused(0) at this time.
//	  (e.g. 4th alarm in bit 4, 4th tamper in bit 5 and 4th in-use in bit 7 of 2nd byte) 
//  - sends message in response to client query
typedef struct s_NM_D_SENSOR_INUSE
{
	WORD nAddress;
	WORD nPoints;	// Number of sensor alarm points
} NM_D_SENSOR_INUSE;

// NM_MT_SMRY_INUSE Message Format
//	Client:
//	- used to query if the summary point is in-use
//	- query data consists of a WORD to identify a device address
//	Server (NM):
//	- data consists of NM_D_SMRY_INUSE struct 
//  - sends message in response to client query
typedef struct s_NM_D_SMRY_INUSE
{
	WORD nAddress;
	BYTE bInUse;		// bit 0: Comm fail active / mismatch summary in-use
						// bit 1: comm side faults summary in-use
						// bit 2: critical diagnostic alarms summary in-use
						// bit 3: warning diagnostic alarms summary in-use
						// bit 4: Encl tamper alarm summary in-use
} NM_D_SMRY_INUSE;

// NM_MT_CONTROL_INUSE Message Format
//	Client:
//	- used to query if the control point is in-use
//	  Points are reported as not in-use if an expansion card (e.g. OptionalAux I/P card) is not configured for installation.
//	- query data consists of a WORD to identify a device address
//	Server (NM):
//	- data consists of NM_D_CTRL_INUSE struct followed by enough bytes to contain
//	  1 in-use bits for each control point defined for the device
//	  (e.g. if device has 12 sensor points -> 2 data bytes)
//	- in-use bits are packed starting with least significant bit of 1st byte
//	  (e.g. 7th control in bit 6 of 1st byte) 
//  - sends message in response to client query
typedef struct s_NM_D_CONTROL_INUSE
{
	WORD nAddress;
	WORD nPoints;	// Number of control points
} NM_D_CONTROL_INUSE;

// NM_MT_LRANGE_ALARMS Message Format
//	Client:
//	- used to query the linear ranges of ranging sensor alarm points of a device
//	- query data consists of a WORD to identify a device address
//	Server (NM):
//	- data consists of NM_D_LRANGE_ALARMS struct followed by enough NM_D_LRANGE_POINT structs
//	  containing range information for Sensor Alarm points supporting ranging
//	- devices with no ranging points reply with no range structures
//  - sends message in response to client query
typedef struct s_NM_D_LRANGE_ALARMS
{
	WORD nAddress;
	short nRanges;	// Number of point range structures (-1: non-ranging sensor, 0: no range data available)
} NM_D_LRANGE_ALARMS;

typedef struct s_NM_D_LRANGE_POINT
{
	WORD nPoint;		// Sensor Alarm number (device dependent)
	BYTE nSide;			// 0xFF: N/A, 0: Side A, 1: Side B 
	DWORD nStart;		// Start of range
	DWORD nEnd;			// End of range
} NM_D_LRANGE_POINT;

// NM_MT_GPS_PATH_ALARMS Message Format
//	Client:
//	- used to query the GPS path of ranging sensor alarm points of a device
//	- query data consists of a WORD to identify a device address
//	Server (NM):
//	- responds with one message for each sensor alarm point with a defined GPS path
//	- data consists of NM_D_GPS_PATH_ALARM struct followed by enough NM_D_GPS_COORD structs
//	  to define the detection path for the sensor alarm point
//	- devices with no detection path gps points reply with single response with no range structures
//  - sends message in response to client query
typedef struct s_NM_D_GPS_PATH_ALARM
{
	WORD nAddress;
	WORD nPoint;		// Sensor Alarm number (device dependent)
	short nPathPnts;	// Number of gps path points (-1: non-ranging sensor, 0: no path data available)
} NM_D_GPS_PATH_ALARM;

typedef struct s_NM_D_GPS_COORD
{
	float fLat;			// Latitude
	float fLong;		// Longitude
	float fAlt;			// Altitude
} NM_D_GPS_COORD;

// NM_MT_VERSION Message Format
//	Client:
//	- used to query the NMS version
//	- data bytes not applicable
//	Server (NM):
//	- data consists of 4 bytes
//		byte 1: 'X' of version X.yz
//		byte 2: 'Y' of version x.Yz
//		byte 3:	'Z' of version x.yZ
//		byte 4:	build number (displayed as letter in version string of beta software)
//  - sends message in response to client query

// NM_MT_DB_VERSION Message Format
//	Client:
//	- used to query the database version of a device
//	- query data consists of a WORD to identify a device address. The WORD can be filled in with a specific 
//	  address to query an individual device's version or set to -1 to query for all known device statuses
//	Server (NM):
//	- data consists 1 or more NM_D_DB_VERSION structs
//  - sends message in response to client query
//	- sends message unsolicited when NMS detects a sensor database change 
typedef struct s_NM_D_DB_VERSION
{
	WORD nAddress;
	WORD wVersion;		// 0 : Default database version
						// 1-n : Configured database version
						// 0xFFFF : Not applicable
} NM_D_DB_VERSION;

// NM_MT_PLOT_CTRL Message Format
//	Client:
//	- used to request normalized Sensor response data 
//		Data will be provided at a private link using the same message format as the main interface
//	- data consists of NM_D_PLOT_CTRL struct 
//	Server (NM):
//	- not applicable
typedef struct s_NM_D_PLOT_CTRL
{
	WORD nAddress;			// Device node
	DWORD dwIpv4Addr;		// IPv4 address where Plot data will be sent
	WORD wIpv6Addr[8];		// IPv6 address where Plot data will be sent (for future expansion)
	short uPort;			// Port (UDP) where Plot data will be sent (0 stops transmission)
	BYTE nIndex;			// Index 0-7 of workers receiving streaming data
} NM_D_PLOT_CTRL;

// NM_MT_PLOT_DATA Message Format
//	Client:
//	- not applicable
//	Server (NM):
//	- data consists of NM_D_PLOT_DATA struct followed by enough sample structs containing plot data 
//  - sends message as data available from sensor
typedef struct s_NM_D_PLOT_DATA
{
	BYTE bVersion;			// Version of protocol
	WORD nAddress;			// Device node
	long long tTime;		// UTC Time plot data received at NMS (msec since 1970/1/1 12:00 AM)
	BYTE nSampleType;		// Sample struct to use (1 = NM_D_PLOT_DATA1, 2 = NM_D_PLOT_DATA2)
	int nMagnScaling;		// Scaling factor for nMagn (for encoding float magn as int)
	short nSamples;			// Number of samples following
} NM_D_PLOT_DATA;
 
typedef struct s_NM_D_PLOT_DATA1	// Ranging Sensors
{
	int nType;			// Specifies type of message 0: magnitude data 1:tracking event count
	WORD nPoint;		// Sensor Alarm number (device dependent)
	BYTE nSide;			// 0xFF: N/A, 0: Side A, 1: Side B 
	DWORD nLocn;		// 0xFFFFFFFF: N/A, 0 - n:  device dependent
	int nMagn;			// normalized response value or tracking even count
	int nThresh;		// Threshold value for the relevant zone
} NM_D_PLOT_DATA1;

typedef struct s_NM_D_PLOT_DATA2	// Block Sensors
{
	WORD nPoint;		// Sensor Alarm number (device dependent)
	int nMagn;			// normalized response value
	int nThresh;		// Threshold value
	int nDeltaTime;     // sample time adjustment from tTime (in msec).
} NM_D_PLOT_DATA2;


// NM_MT_RETRIEVE_QUEUE	message Format
// NMS will send all messages from it's 15 minute (or 512 length) historical queue that
// were timestamped after the value sent as the parameter in MS 

typedef struct s_NM_D_HISTORIC_ALARMS 
{
	long long nUTCTime;	// UTC Time in MS.

}NM_D_HISTORIC_ALARMS;


typedef struct s_NM_D_HISTORIC_STATECHANGE 
{
	WORD nAddress;
	long long nUTCTime; //UTC time in MS that the alarm was received by NMS
	BYTE bStateChangeType;	// Message type 1 Sensor Alarm, 2 Control, 3 Diagnostic, 4 Tamper, 5 Pre-Alarm
	WORD nPoint;		// Point number of related state change on device 
						// ex. nPoint = 4 for a SensorAlarm on Fz60 is zone 2 
						// ex2. nPoint = 4 for Control on Fz60 is processor relay 4
						// ex3.  nPoint = 6 for Diagnostic alarm on Fz60 is 3V Rail Fault 
						// tamper and pre alarm would coincide with the same inputs as for SensorAlarms

	bool bState;		// signifies that the state is on/Off, or alarm/secure. To Force one state change per message. 
	int nLocn;
}NM_D_HISTORIC_STATECHANGE;

// NM_MT_SET_CONFIG Message Format
//	Client:
//	- data consists of NM_D_S struct
//	- sends message to change state of an output point 
//	Server:
//	- data consists of NM_D_CONTROL struct
//	- sends message when device reports change state of an output point 
typedef struct s_NM_D_CONFIGSET
{
	BYTE bState;	//True turns on, false turns off
	WORD nAddress;	//Device address
	BYTE nConfig;	// Temporary Config Number (device dependent see below)
	BYTE nHours;	//Integer number of hours to enable config for.
	BYTE nZone;
} NM_D_CONFIGSET;

//---------------------------------------------------------------------------------------
// Crossfire Network Defines
//	- valid device addresses : 0-127
#define NM_XF_MIN_ADDR 0
#define NM_XF_MAX_ADDR 127

// Crossfire Device Defines
#define NM_XF_410	0x001	// PLC-410
#define NM_XF_420	0x002	// PLC-420
#define NM_XF_430	0x003	// PLC-430
#define NM_XF_4100	0x004	// MPS-4100
#define NM_XF_IFLX	0x005	// IntelliFlex/Fiber
#define NM_XF_IFLD	0x006	// IntelliField

//	PLC-410	
//	  Sensor Alarms
//			1-64 : Inputs 1-64 (bit 0: Alarm)
//	  Controls
//			1-128 : Outputs 1-128
#define NM_XF_410_DIAGS		0
#define NM_XF_410_ALARMS	64
#define NM_XF_410_CONTROLS	128

//	PLC-420	
//	  Sensor Alarms
//			1-16 : Card 1 IO-101/102 Inputs 1-16 (bit 0: Alarm, bit 1: unused)
//			17-32: Card 1 IO-101     Inputs 17-32 (bit 0: Alarm, bit 1: unused)
//						  IO-102     Inputs 1-16 (bit 0: Tamper, bit 1: unused)
//			33-48: Card 2 IO-101/102 Inputs 1-16 (bit 0: Alarm, bit 1: unused)
//			49-64: Card 2 IO-101     Inputs 17-32 (bit 0: Alarm, bit 1: unused)
//						  IO-102     Inputs 1-16 (bit 0: Tamper, bit 1: unused)
//	  Controls
//			1-16 : Card 1 IO-201     Output 1-16
//				   Card 1A IO-202    Output 1-16
//			17-32: Card 1 IO-201     Output 17-32
//				   Card 1B IO-202    Output 1-16
//			33-48: Card 2 IO-201     Output 1-16
//				   Card 2A IO-202    Output 1-16
//			49-64: Card 2 IO-201     Output 17-32
//				   Card 2B IO-202    Output 1-16
#define NM_XF_420_DIAGS		0
#define NM_XF_420_ALARMS	64
#define NM_XF_420_CONTROLS	64

//	PLC-430	
//	  Sensor Alarms
//			1-8 : Inputs 1-8 (bit 0: Alarm, bit 1: Tamper)
//	  Controls
//			1-8 : Outputs 1-8
#define NM_XF_430_DIAGS		0
#define NM_XF_430_ALARMS	8
#define NM_XF_430_CONTROLS	8

//	MPS-4100
//	  Sensor Alarms
//			1-2  : Microwave 1-2 (bit 0: Alarm, bit 1: Tamper)
//	  Controls
//			1-2  : Audio Select Microwave 1-2
//			3	 : Self Test Microwave 1 & 2
#define NM_XF_4100_DIAGS	0
#define NM_XF_4100_ALARMS	2
#define NM_XF_4100_CONTROLS	3

//	IntelliFlex/Fiber
//	  Diagnostic Alarms
//			1  : Enclosure Tamper (E)
//			2  : Low Power Fail (W)
//	  Sensor Alarms
//			1-2  : Aux Inputs 1-2 (bit 0: Alarm, bit 1: Tamper)
//			3-4  : Side A/B (bit 0: Alarm, bit 1: Tamper)
//	  Controls
//			1-2  : Relays 1-2
//			3-4  : Audio Select Side A/B
//			5-6	 : Self Test Side A/B
#define NM_XF_IFLX_DIAGS	2
#define NM_XF_IFLX_ALARMS	4
#define NM_XF_IFLX_CONTROLS	6

//	IntelliField	
//	  Diagnostic Alarms
//			1  : Enclosure Tamper (E)
//	  Sensor Alarms
//			1-2  : Aux Inputs 1-2 (bit 0: Alarm, bit 1: Tamper)
//			3-4  : Side A/B (bit 0: Alarm, bit 1: Tamper)
//	  Controls
//			1-6  : Relays
//			7-8	 : Self Test Side A/B
#define NM_XF_IFLD_DIAGS	1
#define NM_XF_IFLD_ALARMS	4
#define NM_XF_IFLD_CONTROLS	8
//---------------------------------------------------------------------------------------

//---------------------------------------------------------------------------------------
// Sennet Network Defines
//	- valid device addresses: 0-62, 0 reserved for Network Controller
#define NM_SN_MIN_ADDR 0
#define NM_SN_MAX_ADDR 62

// Sennet Device Defines
#define NM_SN_TU	0x100	// TU
#define NM_SN_LTU	0x101	// LTU
#define NM_SN_SM	0x103	// Perimitrax SM
#define NM_SN_IF	0x105	// IntelliFlex/Fiber
#define NM_SN_NC	0x106	// Network Controller

//	TU	
//	  Diagnostic Alarms
//			1  : ROM Error (C)
//			2  : RAM Error (C)
//			3  : Enclosure Tamper (E)
//			4  : AC Power Fail (W)
//	  Sensor Alarms
//			1-16: Inputs 1-16 (bit 0: Alarm, bit 1: Tamper)
//	  Controls
//			1-8 : Relays 1-8
#define NM_SN_TU_DIAGS		4
#define NM_SN_TU_ALARMS		16
#define NM_SN_TU_CONTROLS	8

//	LTU	
//	  Diagnostic Alarms
//			1  : ROM Error (C)
//			2  : RAM Error (C)
//			3  : Enclosure Tamper (E)
//	  Sensor Alarms
//			1-256: Inputs 1-256 (bit 0: Alarm, bit 1: Tamper)
//	  Controls
//			1-256: Relays 1-256
#define NM_SN_LTU_DIAGS		3
#define NM_SN_LTU_ALARMS	256
#define NM_SN_LTU_CONTROLS	256

//	Perimitrax SM	
//	  Diagnostic Alarms
//			1  : ROM Error (C)				5  : RX Cable Fault (W)
//			2  : RAM Error (C)				6  : TX Cable Fault (W)
//			3  : Enclosure Tamper (E)		7  : Voltage Fault (W)
//			4  : EEPROM Error (C)			8  : Temperature Fault (W)
//											9  : Local Mode (W)
//	  Sensor Alarms
//			1-8  : Aux Inputs 1-8 (bit 0: Alarm, bit 1: Tamper)
//			9-10 : Side A/B (bit 0: Alarm, bit 1: Unused)
//	  Controls
//			1-4  : Relays 1-4
//			5-6	 : Self Test Side A/B
#define NM_SN_SM_DIAGS		9
#define NM_SN_SM_ALARMS		10
#define NM_SN_SM_CONTROLS	6

//	IntelliFlex/Fiber
//	  Diagnostic Alarms
//			1  : RAM Error (C)
//			2  : Enclosure Tamper (E)
//			3  : Low Power Fail (W)
//	  Sensor Alarms
//			1-2  : Aux Inputs 1-2 (bit 0: Alarm, bit 1: Tamper)
//			3-4  : Side A/B (bit 0: Alarm, bit 1: Tamper)
//	  Controls
//			1-2  : Relays 1-2
//			3-4  : Audio Select Side A/B
//			5-6	 : Self Test Side A/B
#define NM_SN_IF_DIAGS		3
#define NM_SN_IF_ALARMS		4
#define NM_SN_IF_CONTROLS	6

//	NC	
//	  Diagnostic Alarms
//			1  : ROM Error (C)
//			2  : RAM Error (C)
//			3  : Enclosure Tamper (E)
//			4  : AC Power Fail (W)
//	  Sensor Alarms
//			None
//	  Controls
//			None
#define NM_SN_NC_DIAGS		4
#define NM_SN_NC_ALARMS		0
#define NM_SN_NC_CONTROLS	0
//---------------------------------------------------------------------------------------

//---------------------------------------------------------------------------------------
// Silver Network Defines
//	- valid device addresses : 1-60
#define NM_AG_MIN_ADDR 1
#define NM_AG_MAX_ADDR 60

// Silver Device Defines
#define NM_AG_NIU		0x200	// Network Interface Unit
#define NM_AG_OTRX		0x201	// OmniTrax
#define NM_AG_OTRX_LT	0x202	// OmniTrax LT
#define NM_AG_XFLD		0x203	// XField
#define NM_AG_IO16		0x204	// 16I/16O Transponder
#define NM_AG_TFDIDS	0x205	// TFDIDS
#define NM_AG_4100		0x206	// MPS-4100
#define NM_AG_FLXPS		0x207	// FlexPS
#define NM_AG_UWAVE		0x208	// UltraWave
#define NM_AG_ULIO		0x209	// UltraLink I/O
#define NM_AG_XFLD_LT	0x20A	// XField LT
#define NM_AG_FLXZ20	0x20B	// FlexZone-20
#define NM_AG_FLXPS_SC	0x20C	// FlexPS SC
#define NM_AG_FLXZ4		0x20D	// FlexZone-4
#define NM_AG_AMUX		0x20E	// Audio MUX (virtual device)
#define NM_AG_FLXZN		0x20F	// FlexZone-60
#define NM_AG_RBX510	0x210	// rBOX510 (1 only)
#define NM_AG_ALE		0x211	// Alarm Logic Engine (virtual device)
#define NM_AG_LM100		0x212	// LM100
#define NM_AG_FP400		0x213	// FP400
#define NM_AG_BR100		0x214	// BR100
#define NM_AG_E5000		0x215	// E5000 (1 only)

//	16I/16O	
//	  Diagnostic Alarms
//			1  : Enclosure Tamper (E)		4  : 8V Rail Fault (C)
//			2  : Program Flash Error (C)	5  : 3V3 Rail Fault (C)
//			3  : RAM Error (C)				6  : 5V Rail Fault (C)
//											7  : Battery Fault (W)
//											8  : Input Power Fail (W)
//	  Sensor Alarms
//			1-16 : Processor Inputs 1-16 (bit 0: Alarm, bit 1: Tamper)
//	  Controls
//			1-16 : Processor Relays 1-16
#define NM_AG_IO16_DIAGS	8
#define NM_AG_IO16_ALARMS	16
#define NM_AG_IO16_CONTROLS	16

//	Alarm Logic Engine (virtual device)
//	  Diagnostic Alarms
//			None
//	  Sensor Alarms
//			1-400 :	Logic Elements (bit 0: Alarm, bit 1: Tamper) Note: Alarm and Tamper states are not mutually exclusive
//	  Controls	
//			1-400 :	Fanout Points
#define NM_AG_ALE_DIAGS			0
#define NM_AG_ALE_ALARMS		400
#define NM_AG_ALE_CONTROLS		400

//	Audio Mux (virtual device)
//	  Diagnostic Alarms
//			None
//	  Sensor Alarms
//			None
//	  Controls
//			1-100  : Audio Channel Select
#define NM_AG_AMUX_DIAGS		0
#define NM_AG_AMUX_ALARMS		0
#define NM_AG_AMUX_CONTROLS		100

//	BR100	
//	  Diagnostic Alarms
//			1  : Enclosure Tamper (E)		6  : 3V6 Rail Fault (C)
//			2  : Program Flash Error (C)	7  : 3V3 Regulator Fault (C)
//			3  : Flash Error (C)			8  : Ethernet Regulator Fault (C)
//			4  : Synth Lock Fail (C)		9  : RF Regulator Fault (C)
//			5  : I2C Bus Fault (C)			10  : RS422 A Regulator Fault (C)
//											11  : RS422 B Regulator Fault (C)
//											12  : Input Power Fail (W)
//	  Sensor Alarms
//			1    : Processor Aux Input 1 (bit 0: Alarm, bit 1: Tamper)
//			2    : Microwave, Monostatic & Bistatic RX modes only (bit 0: Alarm, bit 1: unused)
//	  Controls
//			1-2 : Processor Relays 1-2
//			3	: Self Test
#define NM_AG_BR100_DIAGS		12
#define NM_AG_BR100_ALARMS		2
#define NM_AG_BR100_CONTROLS	3

//	E5000 Embedded Controller hosting NMS (1 only)
//	  Diagnostic Alarms
//			None
//	  Sensor Alarms
//			1-8  : DIO inputs
//	  Controls
//			1-8  : DIO outputs
#define NM_AG_E5000_DIAGS		0
#define NM_AG_E5000_ALARMS		8
#define NM_AG_E5000_CONTROLS	8

//	FlexPS / FlexPS SC
//	  Diagnostic Alarms
//			1  : Enclosure Tamper (E)		4  : 8V Rail Fault (C)
//			2  : Program Flash Error (C)	5  : 3V3 Rail Fault (C)
//			3  : RAM Error (C)				6  : Battery Fault (W)
//											7  : Input Power Fail (W)
//	  Sensor Alarms
//			1-2  : Processor Aux Inputs 1-2 (bit 0: Alarm, bit 1: Tamper)
//			3-4  : Side A/B (bit 0: Alarm, bit 1: Tamper)
//	  Controls
//			1-4  : Processor Relays 1-4
//			5-6  : Audio Select Side A/B
//			7-8  : Self Test Side A/B
#define NM_AG_FLXPS_DIAGS		7
#define NM_AG_FLXPS_ALARMS		4
#define NM_AG_FLXPS_CONTROLS	8

//	FlexZone-4	
//	  Diagnostic Alarms
//			1  : Enclosure Tamper (E)		5  : 8V Rail Fault (C)
//			2  : Program Flash Error (C)	6  : 3V Rail Fault (C)
//			3  : RAM Error (C)				7  : 1V8 Rail Fault (C)
//			4  : Processor Boot Fail (C)	8  : 1V2 Rail Fault (C)
//											9  : Input Power Fail (W)
//			Cable Faults
//				10 : Side A Power Fault (W)		11 : Side B Power Fault (W)
//				12 : Side A Supervision (W)		13 : Side B Supervision (W)
//				14 : Side A Interference (W)	15 : Side B Interference (W)
//			16 : Processor Offline (W)		17 : Gate Module Rcvr Fault (C)
//											18 : Gate Module Rcvr Interference (W)
//			Gate Module 1
//				19 : Comm Fail (C)				23 : 2V7 Rail Fault (C)
//				20 : Enclosure Tamper (E)		24 : Low Power (W)				
//				21 : Program Flash Error (C)
//				22 : I2C Bus Fault (C)
//			Gate Module 2
//				25-30  : See Gate Module 1
//			Gate Module 3
//				31-36  : See Gate Module 1
//			Gate Module 4
//				37-42  : See Gate Module 1
//			43 : Opt Card fail (W)
//	  Sensor Alarms
//			1-2  : Processor Aux Inputs 1-2 (bit 0: Alarm, bit 1: Tamper)
//			3-6  : Cable Zone n (bit 0: Alarm, bit 1: unused)
//			Gate Module 1 (bit 0: Alarm, bit 1: Tamper) Note: Alarm and Tamper states are not mutually exclusive for Gate Status
//				7    : Gate Status 			8    : Aux Input
//			Gate Module 2
//				9-10 : See Gate Module 1 
//			Gate Module 3
//				11-12: See Gate Module 1
//			Gate Module 4
//				13-14: See Gate Module 1 
//			15-18 : Option Card Inputs 1-4 (bit 0: Alarm, bit 1: Tamper)
//	  Controls
//			1-4  : Processor Relays 1-4
//			5-8 : Option Card Relays 1-4
#define NM_AG_FLXZ4_DIAGS	43
#define NM_AG_FLXZ4_ALARMS	18
#define NM_AG_FLXZ4_CONTROLS	8

//	FlexZone-20	
//	  Diagnostic Alarms
//			1  : Enclosure Tamper (E)		5  : 8V Rail Fault (C)
//			2  : Program Flash Error (C)	6  : 3V Rail Fault (C)
//			3  : RAM Error (C)				7  : 1V8 Rail Fault (C)
//			4  : Processor Boot Fail (C)	8  : 1V2 Rail Fault (C)
//											9  : Input Power Fail (W)
//			Cable Faults
//				10 : Side A Power Fault (W)		11 : Side B Power Fault (W)
//				12 : Side A Supervision (W)		13 : Side B Supervision (W)
//				14 : Side A Interference (W)	15 : Side B Interference (W)
//			16 : Processor Offline (W)		17 : Gate Module Rcvr Fault (C)
//											18 : Gate Module Rcvr Interference (W)
//			Gate Module 1
//				19 : Comm Fail (C)				23 : 2V7 Rail Fault (C)
//				20 : Enclosure Tamper (E)		24 : Low Power (W)				
//				21 : Program Flash Error (C)
//				22 : I2C Bus Fault (C)
//			Gate Module 2
//				25-30  : See Gate Module 1
//			Gate Module 3
//				31-36  : See Gate Module 1
//			Gate Module 4
//				37-42  : See Gate Module 1
//			43 : Opt Card fail (W)
//	  Sensor Alarms
//			1-2  : Processor Aux Inputs 1-2 (bit 0: Alarm, bit 1: Tamper)
//			3-22 : Cable Zone n (bit 0: Alarm, bit 1: unused)
//			Gate Module 1 (bit 0: Alarm, bit 1: Tamper) Note: Alarm and Tamper states are not mutually exclusive for Gate Status
//				23   : Gate Status			24   : Aux Input 
//			Gate Module 2
//				25-26: See Gate Module 1 
//			Gate Module 3
//				27-28: See Gate Module 1
//			Gate Module 4
//				29-30: See Gate Module 1 
//			31-34 : Option Card Inputs 1-4 (bit 0: Alarm, bit 1: Tamper)
//	  Controls
//			1-4  : Processor Relays 1-4
//			5-8  : Option Card Relays 1-4
#define NM_AG_FLXZ20_DIAGS	43
#define NM_AG_FLXZ20_ALARMS	34
#define NM_AG_FLXZ20_CONTROLS	8

//	FlexZone-60	
//	  Diagnostic Alarms
//			1  : Enclosure Tamper (E)		5  : 8V Rail Fault (C)
//			2  : Program Flash Error (C)	6  : 3V Rail Fault (C)
//			3  : RAM Error (C)				7  : 1V8 Rail Fault (C)
//			4  : Processor Boot Fail (C)	8  : 1V2 Rail Fault (C)
//											9  : Input Power Fail (W)
//			Cable Faults
//				10 : Side A Power Fault (W)		11 : Side B Power Fault (W)
//				12 : Side A Supervision (W)		13 : Side B Supervision (W)
//				14 : Side A Interference (W)	15 : Side B Interference (W)
//			16 : Processor Offline (W)		17 : Gate Module Rcvr Fault (C)
//											18 : Gate Module Rcvr Interference (W)
//			Gate Module 1
//				19 : Comm Fail (C)				23 : 2V7 Rail Fault (C)
//				20 : Enclosure Tamper (E)		24 : Low Power (W)				
//				21 : Program Flash Error (C)
//				22 : I2C Bus Fault (C)
//			Gate Module 2
//				25-30  : See Gate Module 1
//			Gate Module 3
//				31-36  : See Gate Module 1
//			Gate Module 4
//				37-42  : See Gate Module 1
//			43 : Opt Card fail (W)
//	  Sensor Alarms
//			1-2  : Processor Aux Inputs 1-2 (bit 0: Alarm, bit 1: Tamper)
//			3-62 : Cable Zone n (bit 0: Alarm, bit 1: unused)
//			Gate Module 1 (bit 0: Alarm, bit 1: Tamper) Note: Alarm and Tamper states are not mutually exclusive for Gate Status
//				63   : Gate Status			64   : Aux Input 
//			Gate Module 2
//				65-66: See Gate Module 1 
//			Gate Module 3
//				67-68: See Gate Module 1
//			Gate Module 4
//				69-70: See Gate Module 1 
//			71-74 : Option Card Inputs 1-4 (bit 0: Alarm, bit 1: Tamper)
//	  Controls
//			1-4  : Processor Relays 1-4
//			5-8  : Option Card Relays 1-4
#define NM_AG_FLXZN_DIAGS	43
#define NM_AG_FLXZN_ALARMS	74
#define NM_AG_FLXZN_CONTROLS	8
typedef struct s_NM_AG_FLXZN_LOCN
{
	WORD nMeter:14;		// Distance from processor along cable
	WORD nSide:1;		// Side A/B (0/1)
	WORD nActive:1;		// Location active
} NM_AG_FLXZN_LOCN;

//	FP400 
//	  Diagnostic Alarms
//			1  : Program Flash Error (C)	5  : 6v5 Rail Fault (C)
//			2  : I2C Bus Fault (C)			6  : 3v3 Rail Fault (C)
//			3  : Laser Fault (C)			7  : Input Power Fail (W)
//			4  : Opt Card fail (C)			
//	  Sensor Alarms
//			1-2  : Processor Aux Inputs 1-2 (bit 0: Alarm, bit 1: Tamper)
//			3-6  : Option Card Inputs 1-4 (bit 0: Alarm, bit 1: Tamper)
//			7-10 : Zone 1-4 (bit 0: Alarm, bit 1: Tamper)
//	  Controls
//			1-6  : Processor Relays 1-6
//			7-10 : Option Card Relays 1-4
//				
#define NM_AG_FP400_DIAGS		7
#define NM_AG_FP400_ALARMS		10
#define NM_AG_FP400_CONTROLS	10

//	LM100	
//	  Diagnostic Alarms
//			1  : Enclosure Tamper (E)		6  : 8V Rail Fault (C)
//			2  : Program Flash Error (C)	7  : 3V Rail Fault (C)
//			3  : RAM Error (C)				8 : 3V9 Rail Fault (C)
//			4  : Head Net Fail (C)			9 : Input Power Fail (W)
//			5  : Opt Card fail (C)			
//			Zone 1-50 Head Diags
//			10,12..108	: Critical (C)		11,13..109 : Warning (W)
//			110  : Gate Module Rcvr Fault (C)
//			111  : Gate Module Rcvr Interference (W)
//			Gate Module 1
//				112 : Comm Fail (C)				116 : 2V7 Rail Fault (C)
//				113 : Enclosure Tamper (E)		117 : Low Power (W)				
//				114 : Program Flash Error (C)
//				115 : I2C Bus Fault (C)
//			Gate Module 2
//				118-123  : See Gate Module 1
//			Gate Module 3
//				124-129  : See Gate Module 1
//			Gate Module 4
//				130-135  : See Gate Module 1
//	  Sensor Alarms
//			1-10  : Processor Aux Inputs 1-10 (bit 0: Alarm, bit 1: Tamper)
//			11-14 : Option Card Inputs 1-4 (bit 0: Alarm, bit 1: Tamper)
//			15-64 : Zone n (bit 0: Alarm, bit 1: Tamper) Note: Alarm and Tamper states are not mutually exclusive
//			Gate Module 1 (bit 0: Alarm, bit 1: Tamper)  Note: Alarm and Tamper states are not mutually exclusive for Gate Status
//				65   : Gate Status			66   : Aux Input 
//			Gate Module 2
//				67-68: See Gate Module 1 
//			Gate Module 3
//				69-70: See Gate Module 1
//			Gate Module 4
//				71-72: See Gate Module 1 
//			73-122 : Zone n Aux (bit 0: Alarm, bit 1: Tamper) Note: Alarm and Tamper states are not mutually exclusive
//						Light Head: n/a
//						GSM Head: Supervised contact
//	  Controls
//			1-10    : Processor Relays 1-10
//			11-14   : Option Card Relays 1-4
//			15-64   : Zone n Lights - Light Level 1
//			65-114  : Zone n Lights - Light Level 2
//			115-164 : Zone n Lights - Light Level 3 (Alarm)
//			165-214 : Zone n Lights - Force off
#define NM_AG_LM100_DIAGS		135
#define NM_AG_LM100_ALARMS		122
#define NM_AG_LM100_CONTROLS	214
typedef struct s_NM_AG_LM100_LOCN
{
	BYTE nPosn;		// Head Position
	BYTE uStatus;	// bit 0: Alarm
					// bit 1: Tamper
} NM_AG_LM100_LOCN;

//	MPS-4100
//	  Sensor Alarms
//			1-2  : Microwave 1-2 (bit 0: Alarm, bit 1: Tamper)
//	  Controls
//			1-2  : Audio Select Microwave 1-2
//			3	 : Self Test Microwave 1 & 2
#define NM_AG_4100_DIAGS	0
#define NM_AG_4100_ALARMS	2
#define NM_AG_4100_CONTROLS	3

//	Network Interface Unit
//	  Diagnostic Alarms
//		1	: 1V2 Rail Fault				3	: 3V3 Rail Fault
//		2	: 2V5 Rail Fault				4	: 5V0 Rail Fault
//
//			  Network Power Supply Faults
//		5	: Module 1 AC					9	: Module 3 AC
//		6	: Module 1 DC					10	: Module 3 DC	
//		7	: Module 2 AC					11	: Module 4 AC
//		8	: Module 2 DC					12	: Module 4 DC
#define NM_AG_NIU_DIAGS		12
#define NM_AG_NIU_ALARMS	0
#define NM_AG_NIU_CONTROLS	0

//	OmniTrax	
//	  Diagnostic Alarms
//			1  : Enclosure Tamper (E)		6  : 8V Rail Fault (C)
//			2  : Program Flash Error (C)	7  : 3V3 Rail Fault (C)
//			3  : RAM Error (C)				8  : +5V/-5V Rail Fault (C)
//			4  : Processor Boot Fail (C)	9  : 2V5/1V2 Rail Fault (C)
//			5  : Opt Card fail (C)			10 : Battery Fault (W)
//											11 : Input Power Fail (W)
//				 Cable Faults
//			12 : Side A Supervision (W)		13 : Side B Supervision (W)
//			14 : Side A Interference (W)	15 : Side B Interference (W)
//	  Sensor Alarms
//			1-2  : Processor Aux Inputs 1-2 (bit 0: Alarm, bit 1: Tamper)
//			3-10 : Option Card Inputs 1-8 (bit 0: Alarm, bit 1: Tamper)
//			11-60: Cable Zone n (bit 0: Alarm, bit 1: unused)
//	  Controls
//			1-4  : Processor Relays 1-4
//			5-12 : Option Card Relays 1-8
#define NM_AG_OTRX_DIAGS	15
#define NM_AG_OTRX_ALARMS	60
#define NM_AG_OTRX_CONTROLS	12
typedef struct s_NM_AG_OTRX_LOCN
{
	WORD nMeter:14;		// Distance from processor along cable
	WORD nSide:1;		// Side A/B (0/1)
	WORD nActive:1;		// Location active
} NM_AG_OTRX_LOCN;

//	OmniTrax LT	
//	  Diagnostic Alarms
//			1  : Enclosure Tamper (E)		6  : 8V Rail Fault (C)
//			2  : Program Flash Error (C)	7  : 3V3 Rail Fault (C)
//			3  : RAM Error (C)				8  : +5V/-5V Rail Fault (C)
//			4  : Processor Boot Fail (C)	9  : 2V5/1V2 Rail Fault (C)
//			5  : Opt Card fail (C)			10 : Battery Fault (W)
//											11 : Input Power Fail (W)
//				 Cable Faults
//			12 : Side A Supervision (W)		13 : Side B Supervision (W)
//			14 : Side A Interference (W)	15 : Side B Interference (W)
//	  Sensor Alarms
//			1-2  : Processor Aux Inputs 1-2 (bit 0: Alarm, bit 1: Tamper)
//			3-10 : Option Card Inputs 1-8 (bit 0: Alarm, bit 1: Tamper)
//			11-15: Cable Zone n (bit 0: Alarm, bit 1: unused)
//	  Controls
//			1-4  : Processor Relays 1-4
//			5-12 : Option Card Relays 1-8
#define NM_AG_OTRX_LT_DIAGS	15
#define NM_AG_OTRX_LT_ALARMS	15
#define NM_AG_OTRX_LT_CONTROLS	12
#define NM_AG_OTRX_LT_LOCN NM_AG_OTRX_LOCN

//	rBOX510 Embedded Controller hosting NMS (1 only)
//	  Diagnostic Alarms
//			None
//	  Sensor Alarms
//			1-8  : DIO inputs
//	  Controls
//			1-8  : DIO outputs
#define NM_AG_RBX510_DIAGS		0
#define NM_AG_RBX510_ALARMS		8
#define NM_AG_RBX510_CONTROLS	8

//	UltraLink I/O	
//	  Diagnostic Alarms
//		Processor Card
//			1  : Program Flash Error (C)	3  : 5V5 Rail Fault (C)
//			2  : RAM Error (C)				4  : 3V3 Rail Fault (C)
//			I/O Card 1
//				5  : Card Fail (C)				9  : 3V3 Rail Fault (C)
//				6  : Card Mismatch (C)			
//				7  : Program Flash Error (C)
//				8  : RAM Error (C)
//			I/O Card 2
//				10-14  : See I/O Card 1
//			I/O Card 3
//				15-19  : See I/O Card 1
//			I/O Card 4
//				20-24  : See I/O Card 1
//			I/O Card 5
//				25-29  : See I/O Card 1
//			I/O Card 6
//				30-34  : See I/O Card 1
//			I/O Card 7
//				35-39  : See I/O Card 1
//			I/O Card 8
//				40-44 : See I/O Card 1
//	  Sensor Alarms
//			1-8		: Processor Inputs 1-8 (bit 0: Alarm, bit 1: Tamper)
//			9-40	: I/0 Card 1 Inputs 1-32 (bit 0: Alarm, bit 1: Tamper)
//			41-72	: I/0 Card 2 Inputs 1-32 (bit 0: Alarm, bit 1: Tamper)
//			73-104	: I/0 Card 3 Inputs 1-32 (bit 0: Alarm, bit 1: Tamper)
//			105-136	: I/0 Card 4 Inputs 1-32 (bit 0: Alarm, bit 1: Tamper)
//			137-168	: I/0 Card 5 Inputs 1-32 (bit 0: Alarm, bit 1: Tamper)
//			169-200	: I/0 Card 6 Inputs 1-32 (bit 0: Alarm, bit 1: Tamper)
//			201-232	: I/0 Card 7 Inputs 1-32 (bit 0: Alarm, bit 1: Tamper)
//			233-264	: I/0 Card 8 Inputs 1-32 (bit 0: Alarm, bit 1: Tamper)
//	  Controls
//			1-8		: Processor Relays 1-8
//			9-40	: I/0 Card 1 Relay/Open Collector Output 1-32
//			41-72	: I/0 Card 2 Relay/Open Collector Output 1-32
//			73-104	: I/0 Card 3 Relay/Open Collector Output 1-32
//			105-136	: I/0 Card 4 Relay/Open Collector Output 1-32
//			137-168	: I/0 Card 5 Relay/Open Collector Output 1-32
//			169-200	: I/0 Card 6 Relay/Open Collector Output 1-32
//			201-232	: I/0 Card 7 Relay/Open Collector Output 1-32
//			233-264	: I/0 Card 8 Relay/Open Collector Output 1-32
#define NM_AG_ULIO_DIAGS	44
#define NM_AG_ULIO_ALARMS	264
#define NM_AG_ULIO_CONTROLS	264

//	UltraWave	
//	  Diagnostic Alarms
//		Receiver
//			1  : Enclosure Tamper (E)		6  : 5V5 Rail Fault (C)
//			2  : Program Flash Error (C)	7  : 3V3 Rail Fault (C)
//			3  : RAM Error (C)				8  : 5V Rail Fault (C)
//			4  : Transmitter Link Fault (C)	9  : Input Power Fail (W)
//			5  : Transmitter Mismatch (W)
//		Transmitter
//			10 : Enclosure Tamper (E)		13 : 5V5 Rail Fault (C)
//			11 : Program Flash Error (C)	14 : 3V3 Rail Fault (C)
//			12 : RAM Error (C)				15 : 5V Rail Fault (C)
//											16 : Input Power Fail (W)
//	  Sensor Alarms
//			1    : Processor Aux Input 1 (bit 0: Alarm, bit 1: Tamper)
//			2    : Microwave (bit 0: Alarm, bit 1: unused)
//	  Controls
//			1-2 : Processor Relays 1-2
//			3	: Self Test
#define NM_AG_UWAVE_DIAGS		16
#define NM_AG_UWAVE_ALARMS		2
#define NM_AG_UWAVE_CONTROLS	3

//	XField /XField LT	
//	  Diagnostic Alarms
//			1  : Enclosure Tamper (E)		6  : 8V Rail Fault (C)
//			2  : Program Flash Error (C)	7  : 3V3 Rail Fault (C)
//			3  : RAM Error (C)				8  : +5V/-5V Rail Fault (C)
//			4  : Processor Boot Fail (C)	9  : 2V5/1V2 Rail Fault (C)
//			5  : Opt Card Fail (C)			10 : Battery Fault (W)
//											11 : Input Power Fail (W)
//				 Cable Supervision Faults
//			12 : Side A Supervision (W)		13 : Side B Supervision (W)
//			14 : Side A Spoof (W)			15 : Side B Spoof (W)
//			16 : Jam (W)
//			17 : Side A Service Req'd (W)	18 : Side B Service Req'd (W)
//	  Sensor Alarms
//			1-2  : Processor Aux Inputs 1-2 (bit 0: Alarm, bit 1: Tamper)
//			3-10 : Option Card Inputs 1-8 (bit 0: Alarm, bit 1: Tamper)
//			11-12: Side A/B (bit 0: Alarm, bit 1: unused)
//	  Controls
//			1-4  : Processor Relays 1-4
//			5-12 : Option Card Relays 1-8
//			13-14: Self Test Side A/B
#define NM_AG_XFLD_DIAGS	18
#define NM_AG_XFLD_ALARMS	12
#define NM_AG_XFLD_CONTROLS	14
//---------------------------------------------------------------------------------------

//---------------------------------------------------------------------------------------
// MX Network Defines
//	- valid device addresses: 0-120, 0 reserved for MX-x000 Controller
#define NM_MX_MIN_ADDR 0
#define NM_MX_MAX_ADDR 120

// MX Device Defines
#define NM_MX_5000	0x300	// MX-5000
#define NM_MX_7000	0x300	// MX-7000
#define NM_MX_ZN	0x301	// Zone

//	MX-x000 Controller	
//	  Diagnostic Alarms
//			1  : Fiber Fault (C)
//			2  : Battery Fault (W)
//			3  : Input Power Fail (W)
//	  Sensor Alarms
//			None
//	  Controls
//			1	: Global Self Test	Note: 1) Test takes ~15 sec to execute
//										  2) Only one Global or Zone test may run at a time
#define NM_MX_5000_DIAGS	3
#define NM_MX_5000_ALARMS	0
#define NM_MX_5000_CONTROLS	1
#define NM_MX_7000_DIAGS	3
#define NM_MX_7000_ALARMS	0
#define NM_MX_7000_CONTROLS	1

//	Zone	
//	  Diagnostic Alarms
//			1  : Trouble (W) 
//	  Sensor Alarms
//			1  : Status (bit 0: Alarm, bit 1: Tamper)
//	  Controls
//			1  : Audio Select	Note: 1) Audio may only be selected on one zone at a time
//			2  : Alarm Access	Note: 1) Invalid if Alarm condition active
//			3  : Self Test		Note: 1) Test takes ~15 sec to execute
//									  2) Only one Global or Zone test may run at a time									
#define NM_MX_ZN_DIAGS		1
#define NM_MX_ZN_ALARMS		1
#define NM_MX_ZN_CONTROLS	3
//---------------------------------------------------------------------------------------

//---------------------------------------------------------------------------------------
// Voice Network Defines
//	- valid device addresses: 1-200
#define NM_VO_MIN_ADDR 1
#define NM_VO_MAX_ADDR 200

// Voice Network Device Defines
#define NM_VO_IPCC		0x400	// IPCC (1st Generation)
#define NM_VO_IPCC_G1	0x400	// IPCC (1st Generation)

//	IPCC (1st Generation)	
//	  Diagnostic Alarms
//			1  : 3V3 Rail Fault (C)
//			2  : 1V8 Rail Fault (C)
//			3  : 5V Rail Fault (C)
//			4  : 2V5 Rail Fault (C)
//	  Sensor Alarms
//			1-4 : Processor Inputs 1-4 (bit 0: Alarm, bit 1: Tamper)
//	  Controls
//			1-4 : Processor Relays 1-4	(UCM programmed state for relays)
//			5-8 : Latch Processor Relays 1-4 (Latch relay ON overriding programmed state)
//			9	: Audio Channel 1 Ctrl IPCC Slct		10	: Audio Channel 1 Dest IPCC Slct
//			11	: Audio Channel 2 Ctrl IPCC Slct		12	: Audio Channel 2 Dest IPCC Slct
//			13	: Audio Channel 3 Ctrl IPCC Slct		14	: Audio Channel 3 Dest IPCC Slct
//			15	: Audio Channel 4 Ctrl IPCC Slct		16	: Audio Channel	4 Dest IPCC Slct
//			17	: Audio Channel 5 Ctrl IPCC Slct		18	: Audio Channel 5 Dest IPCC Slct
#define NM_VO_IPCC_DIAGS	4
#define NM_VO_IPCC_ALARMS	4
#define NM_VO_IPCC_CONTROLS	18

//---------------------------------------------------------------------------------------

//---------------------------------------------------------------------------------------
// Sentrax Network Defines
//	- valid device addresses: 0-16, 0 reserved for Sentrax Control Module
#define NM_SX_MIN_ADDR 0
#define NM_SX_MAX_ADDR 16

// MX Device Defines
#define NM_SX_CM	0x500	// Control Module
#define NM_SX_TM	0x501	// Transceiver Module

//	Control Module	
//	  Diagnostic Alarms
//			1  : RAM Error (C)							6  : TX Cable Fault (W)
//			2  : ROM Error (C)							7  : RX Cable Fault (W)
//			3  : Enclosure Tamper (E)					8  : TX Cable Short (W)
//			4  : TM Power Off (C)						9  : RX Cable Short (W)
//			5  : CM Offline (C)							10 : TX Cable Open (W)
//														11 : RX Cable Open (W)
//	  Sensor Alarms
//			None
//	  Controls
//			1-32 : Option Board Relays 1-32
//			33	: Global Self Test
#define NM_SX_CM_DIAGS		11
#define NM_SX_CM_ALARMS		0
#define NM_SX_CM_CONTROLS	33

//	Transceiver Module	
//	  Diagnostic Alarms
//			1  : Enclosure Tamper  (E)
//	  Sensor Alarms		Note: Aux Input Alarm and Tamper states are not mutually exclusive
//			1  : Aux Input Side A:X (bit 0: Alarm, bit 1: Tamper)
//			2  : Aux Input Side B:X (bit 0: Alarm, bit 1: Tamper)
//			3  : Aux Input Side A:Y (bit 0: Alarm, bit 1: Tamper)
//			4  : Aux Input Side B:Y (bit 0: Alarm, bit 1: Tamper)
//			5-6  : Side A/B (bit 0: Alarm, bit 1: unused)
//	  Controls
//			1-4  : Aux Output 1-4									
#define NM_SX_TM_DIAGS		1
#define NM_SX_TM_ALARMS		6
#define NM_SX_TM_CONTROLS	4
//---------------------------------------------------------------------------------------

//---------------------------------------------------------------------------------------
// CCC Network Defines
//	- valid device addresses: 0-127 (0-120 when using "Boris" Card)
#define NM_C3_MIN_ADDR 0
#define NM_C3_MAX_ADDR 127

// CCC Device Defines
#define NM_C3_FOST	0x600	// Innofence Fiber Optic Sensor Transducer
#define NM_C3_GPRU	0x601	// General Purpose Reporting Unit
#define NM_C3_SPRU	0x602	// DTR Sensor Post Reporting Unit
#define NM_C3_VPRU	0x603	// Barricade Vibration Processing Reporting Unit
#define NM_C3_YAEL	0x604	// YAEL-16 Piezo Taut Wire Processor

//	FOST	
//	  Diagnostic Alarms
//			1  : Enclosure Tamper (E)
//	  Sensor Alarms
//			1-2  : Aux Inputs 1-2 (bit 0: Alarm, bit 1: unused)
//			3-4  : Fiber 1-2 (bit 0: Alarm, bit 1: Tamper)
//	  Controls
//			1	: Self Test
#define NM_C3_FOST_DIAGS	1
#define NM_C3_FOST_ALARMS	4
#define NM_C3_FOST_CONTROLS	1

//	GPRU	
//	  Diagnostic Alarms
//			None
//	  Sensor Alarms
//			1-8  : Inputs 1-8 (bit 0: Alarm, bit 1: unused)
//	  Controls
//			1-9 : Relays 1-9
//			10	: Self Test
#define NM_C3_GPRU_DIAGS	0
#define NM_C3_GPRU_ALARMS	8
#define NM_C3_GPRU_CONTROLS	10

//	SPRU	
//	  Diagnostic Alarms
//			1  : Enclosure Tamper (E)
//	  Sensor Alarms
//			1  : Taut-wire group 1 Lower (bit 0: Alarm, bit 1: unused)
//			2  : Taut-wire group 2 Lower (bit 0: Alarm, bit 1: unused)
//			3  : Taut-wire group 3 Lower (bit 0: Alarm, bit 1: unused)
//			4  : Taut-wire group 4 Lower (bit 0: Alarm, bit 1: unused)
//			5  : Taut-wire group 5 Lower (bit 0: Alarm, bit 1: unused)
//			6  : Taut-wire group 1 Upper (bit 0: Alarm, bit 1: unused)
//	  Controls
//			1	: Self Test
#define NM_C3_SPRU_DIAGS	1
#define NM_C3_SPRU_ALARMS	6
#define NM_C3_SPRU_CONTROLS	1

//	VPRU	
//	  Diagnostic Alarms
//			1  : Enclosure Tamper (E)
//			2  : Input Power Fault (W)
//	  Sensor Alarms
//			1  : Sensor Line 1 (bit 0: Alarm, bit 1: Tamper)
//			2  : Sensor Line 2 (bit 0: Alarm, bit 1: Tamper)
//			3  : Sensor Line 3 (bit 0: Alarm, bit 1: Tamper)
//			4  : Sensor Line 4 (bit 0: Alarm, bit 1: Tamper)
//	  Controls
//			1-2 : Relays 1-2
//			3	: Self Test
#define NM_C3_VPRU_DIAGS	2
#define NM_C3_VPRU_ALARMS	4
#define NM_C3_VPRU_CONTROLS	3

//	YAEL	
//	  Diagnostic Alarms
//			1  : Enclosure Tamper (E)
//			2  : Input Power Fault (W)
//			3  : Detector Current Fault (C)
//			4  : Detector Amplifier Alarm (C)
//	  Sensor Alarms
//			1  : Fence (bit 0: Alarm, bit 1: Tamper)
//	  Controls
//			1-3 : TTL Output 1-3
//			4	: Self Test
#define NM_C3_YAEL_DIAGS	4
#define NM_C3_YAEL_ALARMS	1
#define NM_C3_YAEL_CONTROLS	4

//---------------------------------------------------------------------------------------

//---------------------------------------------------------------------------------------
// FiberPatrol Defines (Previously FiberLR)
#define NM_FP_MIN_ADDR 1
#define NM_FP_MAX_ADDR 10

// FiberPatrol Device Defines
#define NM_FP_SU	0x700	// FiberPatrol Sensor Unit
#define NM_FP_RSU	0x701	// FiberPatrol Redundant Sensor Unit (virtual device)

//	FiberPatrol	Sensor Unit
//	  Diagnostic Alarms
//			1  : Processor Fault (W)
//			2  : COM (Processor to Controller Communication) Fault (W)
//			3  : (Controller) Transmitter Fault (W)
//			4  : (Controller) Receiver Fault (W)
//			5  : ADC (Processor Signal Digitizer) Fault (C)
//			6  : Environmental (Ambient Temperature) Fault (W)
//			7  : Sensor 1 (Channel 1 Signal) Fault (C)
//			8  : Sensor 2 (Channel 1 Signal) Fault (C)
//			9  : Optical Power (Low in both channels) Fault (C)
//			10 : Fiber cut (W)
//	  Sensor Alarms
//			1-480  : Zone 1-480 (bit 0: Alarm, bit 1: Cable Cut)
//	  Controls
//			None
#define NM_FP_SU_DIAGS		10
#define NM_FP_SU_ALARMS		1440
#define NM_FP_SU_CONTROLS	0
// Basic Event Location reporting
typedef struct s_NM_FP_SU_LOCN
{
	BYTE bActive;		// bit 0: Cleared(0) / Active(1)
						// bit 1: Sensor Alarm(0) / Cable Cut(1)
	float fPosn;		// Distance along sensor cable (units FiberPatrol configuration dependent)
	float fLat;			// Latitude
	float fLong;		// Longitude
	float fAlt;			// Altitude
} NM_FP_SU_LOCN;
// Use if Alarm Type Classification reporting enabled on FiberPatrol SMS Configuration Tab
typedef struct s_NM_FP_SU_LOCN2
{
	BYTE bActive;		// bit 0: Cleared (0) / Active (1)
						// bit 1: Sensor Alarm(0) / Cable Cut(1)
	float fPosn;		// Distance along sensor cable (ft or m, FiberPatrol configuration dependent)
	float fLat;			// Latitude
	float fLong;		// Longitude
	float fAlt;			// Altitude
	BYTE bClass;		// Alarm Classification
						//	Contact Senstar FiberPatrol Product Management for the latest list of Alarm Classification codes.
	BYTE uMagn;			// Alarm Magnitude
	__int8 nVeloc;		// Alarm velocity (mph or kph, FiberPatrol configuration dependent)
	__int8 nUnits;		// Measurement units (-1: unknown, 0: English , 1: Metric)
	BYTE bReserved[3];
} NM_FP_SU_LOCN2;

// legacy FiberLR defines
#define NM_FLR_MIN_ADDR		NM_FP_MIN_ADDR
#define NM_FLR_MAX_ADDR		NM_FP_MAX_ADDR
#define NM_FLR_SU			NM_FP_SU	// FiberLR Sensor Unit
#define NM_FLR_SU_DIAGS		NM_FP_SU_DIAGS
#define NM_FLR_SU_ALARMS	NM_FP_SU_ALARMS
#define NM_FLR_SU_CONTROLS	NM_FP_SU_CONTROLS
#define NM_FLR_SU_LOCN		NM_FP_SU_LOCN

//	FiberPatrol	Redundant Sensor Unit
//	  Diagnostic Alarms
//			None
//	  Sensor Alarms
//			1-480  : Zone 1-480 (bit 0: Alarm, bit 1: Cable Cut)
//	  Controls
//			None
#define NM_FP_RSU_DIAGS		0
#define NM_FP_RSU_ALARMS	1440
#define NM_FP_RSU_CONTROLS	0
// Basic Event Location reporting
#define NM_FP_RSU_LOCN		NM_FP_SU_LOCN
// Use if Alarm Type Classification reporting enabled on FiberPatrol SMS Configuration Tab
#define NM_FP_RSU_LOCN2		NM_FP_SU_LOCN2

//---------------------------------------------------------------------------------------

//---------------------------------------------------------------------------------------
// Krypton Network Defines
#define NM_KR_MIN_ADDR 1
#define NM_KR_MAX_ADDR 200

// Krypton Device Defines
#define NM_KR_SU	0x800	// Sensor Unit (1st Generation)
#define NM_KR_SU_G1	0x800	// Sensor Unit (1st Generation)
#define NM_KR_SU_G2	0x801	// Sensor Unit (2nd Generation)

//	Sensor Unit  (1st Generation)
//	  Diagnostic Alarms
//			1  : Enclosure Tamper (E)		7  : 6V5 Rail Fault (C)
//			2  : Program Flash Error (C)	8  : 5V Rail Fault (C)
//			3  : RAM Error (C)				9  : 3V3 Rail Fault (C)
//			4  : Synthesizer Lock Fail (C)	10 :  Mode Switch Error
//			5  : Noise (W)					
//			6  : PPD processing disabled (C)
//	  Sensor Alarms		Note: events are momentary
//			1  : PPD Event
//	  Controls
//			1	: Relay 1
//			2	: Transmitter Test
#define NM_KR_SU_DIAGS		10
#define NM_KR_SU_ALARMS		1
#define NM_KR_SU_CONTROLS	2

//	Sensor Unit  (2nd Generation)
//	  Diagnostic Alarms
//			1  : Enclosure Tamper (E)		7  : 6V5 Rail Fault (C)
//			2  : Program Flash Error (C)	8  : 3V3 Rail Fault (C)
//			3  : RAM Error (C)
//			4  : Radio Fail (C)
//			5  : Noise (W)					
//			6  : PPD processing disabled (C)
//	  Sensor Alarms		Note: events are momentary
//			1  : PPD Event
//	  Controls
//			1	: Reserved
//			2	: Transmitter Test
#define NM_KR_SU_G2_DIAGS		8
#define NM_KR_SU_G2_ALARMS		1
#define NM_KR_SU_G2_CONTROLS	2

typedef union s_NM_KR_SU_LOCN
{
	struct
	{
		__time32_t tEvent;	// Time event occurred
		WORD wId;			// PPD Identifier
		BYTE bType;			// Event Type	Bit 0 : Push button		Bit 4 : Test
							//				Bit 1 : Low Batt		Bit 5 : 
							//				Bit 2 : Pull-Pin 		Bit 6 : Id Out of Range
							//				Bit 3 : Man Down 		Bit 7 : Invalid Id
		__int32 nAltitude;	// Altitude (1/256 of meter steps)
		__int32 nTemp;		// Temperature (deg C)
		BYTE bRSSI[2];		// RSSI 1 & 2 readings
	} PPD_Event;
} NM_KR_SU_LOCN;

//---------------------------------------------------------------------------------------

//---------------------------------------------------------------------------------------
// Starcom Defines
// Note: To date all implementations of Starcom have only supported device # 00 (device controller)
#define NM_SC_MIN_ADDR 0
#define NM_SC_MAX_ADDR 0

// Starcom Device Defines
#define NM_SC_DEV	0x900	// Starcom device

//	Starcom devices
//	  Diagnostic Alarms
//			1  : ROM Error (C)
//			2  : RAM Error (C)
//			3  : Data Error (C)
//			4  : Device Fault (C)
//			5  : Power fault (W)
//	  Sensor Alarms	Note: Alarm and Tamper states are not mutually exclusive
//			1-1024  : Input Point 1-1024 (bit 0: Alarm, bit 1: Tamper)
//	  Controls
//			1-1024  : Output Point 1-1024
#define NM_SC_DEV_DIAGS		5
#define NM_SC_DEV_ALARMS	1024
#define NM_SC_DEV_CONTROLS	1024

//---------------------------------------------------------------------------------------



//---------------------------------------------------------------------------------------
// Confidence Network Defines
#define NM_CF_MIN_ADDR 1
#define NM_CF_MAX_ADDR 32

// Confidence Device Defines
#define NM_CF_MS	0xA00	// MultiSensor Unit 


// MultiSensor Unit  (
//	  Diagnostic Alarms
//			1  : Supervision (W)	
//			2  : Sensor Health (C)	 
//			3  : Network A&B	(w)			
//			4  : 
//			5  : Input POwer (w)				
//			6  : 
//	  Sensor Alarms		
//			1  : Confidence Alarm
//		
//	  Controls
//			0	

#define NM_CF_MS_DIAGS		5
#define NM_CF_MS_ALARMS		1
#define NM_CF_MS_CONTROLS	0


//---------------------------------------------------------------------------------------




#pragma pack()
