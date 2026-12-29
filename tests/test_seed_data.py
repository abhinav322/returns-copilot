from datetime import date, timedelta

import pytest

from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from backend.database import Base
from backend.repositories import get_order_by_number
from backend.seed_data import refresh_sample_dates, seed_orders
from backend.services import evaluate_return_for_order


SEEDED_ON = date(2026, 9, 17)


@pytest.fixture
def db():
    engine = create_engine("sqlite://")
    Base.metadata.create_all(engine)

    with Session(engine) as session:
        seed_orders(session, SEEDED_ON)
        yield session


def decision(db, order_number, as_of):
    return evaluate_return_for_order(db, order_number, as_of=as_of)


def test_sample_orders_stay_current_after_a_long_gap(db):
    later = SEEDED_ON + timedelta(days=200)
    assert decision(db, "ORD-1001", later)["eligible"] is False

    assert refresh_sample_dates(db, later) == 4

    result = decision(db, "ORD-1001", later)
    assert result["eligible"] is True
    assert result["days_since_delivery"] == 5


def test_each_sample_order_reaches_its_intended_rule(db):
    reasons = {
        number: decision(db, number, SEEDED_ON)["reason"]
        for number in ("ORD-1001", "ORD-1002", "ORD-1003", "ORD-1004")
    }

    assert reasons == {
        "ORD-1001": "Return meets policy requirements",
        "ORD-1002": "Return window exceeded",
        "ORD-1003": "Final sale items cannot be returned",
        "ORD-1004": "Item must be unused",
    }


def test_refresh_is_repeatable_and_leaves_other_orders_alone(db):
    order = get_order_by_number(db, "ORD-1001")
    order.customer_email = "real.customer@example.com"
    db.commit()

    later = SEEDED_ON + timedelta(days=10)

    assert refresh_sample_dates(db, later) == 3
    assert refresh_sample_dates(db, later) == 0
    assert get_order_by_number(db, "ORD-1001").delivered_at == (
        SEEDED_ON - timedelta(days=5)
    )
