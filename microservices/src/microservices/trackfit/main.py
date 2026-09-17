from fastapi import FastAPI

from microservices.trackfit.api.location import router as location_router
from fastapi.middleware.cors import CORSMiddleware

app = FastAPI(
    title="TrackFit Microservice",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[],
    allow_origin_regex= "^https?://[^/]+$",
    # allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


app.include_router(location_router)