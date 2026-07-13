from typing import Iterable, Any
from datetime import datetime

from .messages import (
    CommStatusMessage,
    DeviceSummaryMessage,
    SensorTroubleMessage,
    SensorAlarmMessage,
    DeviceTypeMessage,
    DatabaseVersionMessage,
    SensorInUseMessage,
    ControlInUseMessage,
    SmryInUseMessage,
    DescMessage,
)
from ..events import (
    CommunicationStateChanged,
    DeviceHealthUpdated,
    SensorTroubleDetected,
    SensorAlarmReceived,
    DeviceObserved,
    DeviceDatabaseVersion,
    SensorPointsDiscovered,
    ControlPointsDiscovered,
    SummaryPointsDiscovered,
    PointDescriptionReceived,
    PointCapabilityData,
)

class ProtocolEventMapper:
    """
    Translates physical protocol packets into pure business Domain Events.
    This mapper contains zero database, WebSocket, or business logic.
    """
    
    @staticmethod
    def map_message(message: Any, observed_at: datetime) -> Iterable[Any]:
        if isinstance(message, CommStatusMessage):
            for dev in message.devices:
                yield CommunicationStateChanged(
                    address=dev.address,
                    connected=dev.connected,
                    side_a_fault=dev.side_a_fault,
                    side_b_fault=dev.side_b_fault,
                    observed_at=observed_at,
                )
                
        elif isinstance(message, DeviceTypeMessage):
            for dev in message.devices:
                yield DeviceObserved(
                    address=dev.address,
                    device_type_code=dev.device_type,
                    diag_alarm_count=dev.diag_alarm_count,
                    sensor_alarm_count=dev.sensor_alarm_count,
                    control_point_count=dev.control_point_count,
                    observed_at=observed_at,
                )
                
        elif isinstance(message, DatabaseVersionMessage):
            for dev in message.devices:
                yield DeviceDatabaseVersion(
                    address=dev.device_address,
                    db_version=dev.db_version,
                    observed_at=observed_at,
                )
                
        elif isinstance(message, SensorInUseMessage):
            points = tuple(
                PointCapabilityData(
                    point_index=p.point_index,
                    is_in_use=p.in_use,
                    has_alarm=p.alarm_defined,
                    has_tamper=p.supervision_defined,
                    has_pre_alarm=p.pre_alarm_defined,
                )
                for p in message.points
            )
            yield SensorPointsDiscovered(
                address=message.device_address,
                points=points,
                observed_at=observed_at,
            )
            
        elif isinstance(message, ControlInUseMessage):
            points = tuple(
                PointCapabilityData(
                    point_index=p.point_index,
                    is_in_use=p.in_use,
                    has_alarm=p.alarm_defined,
                    has_tamper=p.supervision_defined,
                    has_pre_alarm=p.pre_alarm_defined,
                )
                for p in message.points
            )
            yield ControlPointsDiscovered(
                address=message.device_address,
                points=points,
                observed_at=observed_at,
            )
                
        elif isinstance(message, SmryInUseMessage):
            points = tuple(
                PointCapabilityData(
                    point_index=p.point_index,
                    is_in_use=p.in_use,
                    has_alarm=p.alarm_defined,
                    has_tamper=p.supervision_defined,
                    has_pre_alarm=p.pre_alarm_defined,
                )
                for p in message.points
            )
            yield SummaryPointsDiscovered(
                address=message.device_address,
                points=points,
                observed_at=observed_at,
            )
            
        elif isinstance(message, DescMessage):
            yield PointDescriptionReceived(
                address=message.device_address,
                point_index=message.point_index,
                desc_type=message.desc_type,
                is_user_desc=message.is_user_desc,
                description=message.description,
                observed_at=observed_at,
            )
                
        elif isinstance(message, DeviceSummaryMessage):
            yield DeviceHealthUpdated(
                address=message.device_address,
                comm_fail=message.comm_fail,
                comm_side_fault=message.comm_side_fault,
                critical_diagnostic=message.critical_diagnostic,
                warning_diagnostic=message.warning_diagnostic,
                enclosure_tamper=message.enclosure_tamper,
                observed_at=observed_at,
            )
            
        elif isinstance(message, CommStatusMessage):
            for rec in message.records:
                yield CommunicationStateChanged(
                    address=rec.address,
                    connected=rec.connected,
                    side_a_fault=rec.side_a_fault,
                    side_b_fault=rec.side_b_fault,
                    observed_at=observed_at,
                )
            
        elif isinstance(message, SensorTroubleMessage):
            yield SensorTroubleDetected(
                address=message.device_address,
                total_points=message.total_points,
                compromised_points=message.compromised_points,
                observed_at=observed_at,
            )
            
        elif isinstance(message, SensorAlarmMessage):
            locs = tuple(
                (l.distance, l.latitude, l.longitude, l.altitude)
                for l in message.locations
            )
            import sys
            print(f"[DEBUG TRACE] 4. Mapper: SensorAlarmReceived created for point {message.point}", file=sys.stderr)
            
            yield SensorAlarmReceived(
                address=message.device_address,
                point=message.point,
                is_alarm=message.alarm,
                is_tamper=message.tamper,
                locations=locs,
                observed_at=observed_at,
            )
