from datetime import date, timedelta

from sqlalchemy import select

from backend.database import SessionLocal
from backend.db_models import Order


# Delivery dates are stored as "days ago" so the samples never go stale.
# The first two match the browser demo: ORD-1001 is inside the 30-day
# return window and ORD-1002 is outside it.
SAMPLE_ORDERS = [
    {
        "order_number": "ORD-1001",
        "customer_email": "alice@example.com",
        "product_name": "Linen Shirt",
        "delivered_days_ago": 5,
        "item_condition": "unused",
        "final_sale": False,
        "region": "UK",
    },
    {
        "order_number": "ORD-1002",
        "customer_email": "bob@example.com",
        "product_name": "Denim Jacket",
        "delivered_days_ago": 49,
        "item_condition": "unused",
        "final_sale": False,
        "region": "UK",
    },
    {
        "order_number": "ORD-1003",
        "customer_email": "carol@example.com",
        "product_name": "Sale Dress",
        "delivered_days_ago": 2,
        "item_condition": "unused",
        "final_sale": True,
        "region": "EU",
    },
    {
        "order_number": "ORD-1004",
        "customer_email": "dan@example.com",
        "product_name": "Cotton T Shirt",
        "delivered_days_ago": 3,
        "item_condition": "used",
        "final_sale": False,
        "region": "UK",
    },
]


def _delivery_date(sample, today):
    return today - timedelta(days=sample["delivered_days_ago"])


def _find_order(db, sample):
    return db.scalar(
        select(Order).where(
            Order.order_number == sample["order_number"],
            Order.customer_email == sample["customer_email"],
        )
    )


def refresh_sample_dates(db, today=None):
    """
    Move the sample orders' delivery dates forward relative to today.

    Only the synthetic orders above are touched. Orders that are missing
    are left missing. Returns the number of orders updated.
    """
    today = today or date.today()
    updated = 0

    for sample in SAMPLE_ORDERS:
        order = _find_order(db, sample)
        delivered_at = _delivery_date(sample, today)

        if order and order.delivered_at != delivered_at:
            order.delivered_at = delivered_at
            updated += 1

    db.commit()

    return updated


def seed_orders(db, today=None):
    """Insert any missing sample orders and refresh the dates of the rest."""
    today = today or date.today()
    inserted = 0

    for sample in SAMPLE_ORDERS:
        if _find_order(db, sample):
            continue

        values = {
            key: value
            for key, value in sample.items()
            if key != "delivered_days_ago"
        }
        db.add(Order(**values, delivered_at=_delivery_date(sample, today)))
        inserted += 1

    db.commit()

    return inserted, refresh_sample_dates(db, today)


if __name__ == "__main__":
    with SessionLocal() as session:
        inserted_count, updated_count = seed_orders(session)

    print(
        f"Sample orders ready: {inserted_count} inserted, "
        f"{updated_count} dates refreshed."
    )
