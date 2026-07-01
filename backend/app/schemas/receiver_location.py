from pydantic import BaseModel, ConfigDict
import uuid


class ReceiverLocationRead(BaseModel):
    id: uuid.UUID
    name: str
    latitude: float
    longitude: float
    status: str
    receiver_type: str | None = None

    model_config = ConfigDict(from_attributes=True)

