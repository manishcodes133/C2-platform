from pydantic import BaseModel


class ReceiverLocationRead(BaseModel):
    id: str
    name: str
    latitude: float
    longitude: float
    status: str
