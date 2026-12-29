from datetime import date, datetime, timedelta

from fastapi.testclient import TestClient

from backend.courier_app import SHIPMENTS, app, build_shipment


NOW = datetime(2027, 3, 1, 9, 30)


def test_shipment_dates_follow_the_current_date():
    shipment = build_shipment("ORD-2001", NOW)

    assert shipment["estimated_delivery"] == "2027-03-03"
    assert shipment["last_updated"] == NOW - timedelta(hours=3)


def test_no_open_shipment_has_a_past_delivery_date():
    client = TestClient(app)

    for order_number, sample in SHIPMENTS.items():
        before = date.today()
        body = client.get(f"/shipments/{order_number}").json()

        assert body["order_number"] == order_number

        if sample["status"] == "delivered":
            assert body["estimated_delivery"] is None
        else:
            assert date.fromisoformat(body["estimated_delivery"]) >= before


def test_unknown_shipment_returns_404():
    assert TestClient(app).get("/shipments/ORD-9999").status_code == 404
