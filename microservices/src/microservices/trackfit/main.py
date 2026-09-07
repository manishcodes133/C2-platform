from fastapi import FastAPI

from microservices.trackfit.api.location import router as location_router


app = FastAPI(
    title="TrackFit Microservice",
    version="1.0.0",
)

app.include_router(location_router)