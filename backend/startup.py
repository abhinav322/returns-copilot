from sqlalchemy.exc import SQLAlchemyError

from backend.config import REFRESH_SAMPLE_DATES
from backend.database import SessionLocal
from backend.logging_config import logger
from backend.seed_data import refresh_sample_dates


def refresh_sample_orders_on_startup():
    """
    Keep the synthetic orders current so they do not need reseeding.

    A database problem is logged and never stops the application starting.
    """
    if not REFRESH_SAMPLE_DATES:
        return

    try:
        with SessionLocal() as db:
            refresh_sample_dates(db)
    except SQLAlchemyError:
        logger.exception("sample_date_refresh_failed")
