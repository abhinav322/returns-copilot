from datetime import datetime, timedelta
from typing import Literal

from fastapi import (
    FastAPI,
    HTTPException,
)

from pydantic import BaseModel


app = FastAPI(
    title="Mock Courier API",
    version="0.1.0",
)


class ShipmentResponse(BaseModel):
    order_number: str

    tracking_number: str

    status: Literal[
        "in_transit",
        "delayed",
        "out_for_delivery",
        "delivered",
    ]

    current_location: str

    estimated_delivery: str | None

    last_updated: datetime


# Dates are stored relative to now so the mock shipments never go stale.
SHIPMENTS = {
    "ORD-2001": {
        "tracking_number": "TRK-UK-2001",
        "status": "in_transit",
        "current_location": "Birmingham Distribution Centre",
        "delivery_in_days": 2,
        "updated_hours_ago": 3,
    },
    "ORD-2002": {
        "tracking_number": "TRK-UK-2002",
        "status": "delayed",
        "current_location": "Manchester Distribution Centre",
        "delivery_in_days": 4,
        "updated_hours_ago": 5,
    },
    "ORD-2003": {
        "tracking_number": "TRK-EU-2003",
        "status": "out_for_delivery",
        "current_location": "Amsterdam Local Depot",
        "delivery_in_days": 0,
        "updated_hours_ago": 1,
    },
    "ORD-2004": {
        "tracking_number": "TRK-UK-2004",
        "status": "delivered",
        "current_location": "Leeds",
        "delivery_in_days": None,
        "updated_hours_ago": 24,
    },
}


def build_shipment(order_number, now=None):
    """Return a mock shipment dated relative to now, or None if unknown."""
    sample = SHIPMENTS.get(order_number)

    if sample is None:
        return None

    now = (now or datetime.now()).replace(microsecond=0)
    days = sample["delivery_in_days"]

    return {
        "order_number": order_number,
        "tracking_number": sample["tracking_number"],
        "status": sample["status"],
        "current_location": sample["current_location"],
        "estimated_delivery": (
            None
            if days is None
            else (now + timedelta(days=days)).date().isoformat()
        ),
        "last_updated": now - timedelta(hours=sample["updated_hours_ago"]),
    }


@app.get("/health")
def health_check():

    return {
        "status": "ok",
        "service": "mock-courier",
    }


@app.get(
    "/shipments/{order_number}",
    response_model=ShipmentResponse,
)
def get_shipment(
    order_number: str,
):

    shipment = build_shipment(order_number)

    if shipment is None:

        raise HTTPException(
            status_code=404,
            detail="Shipment not found",
        )

    return shipment
