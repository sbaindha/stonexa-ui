"""SQLAlchemy engine/session setup (Step 1).

Engine creation is lazy — importing this module does not connect to the
database, so the API skeleton runs before PostgreSQL exists (Step 2).
"""
from sqlalchemy import create_engine
from sqlalchemy.orm import declarative_base, sessionmaker

from app.core.config import settings

engine = create_engine(settings.database_url, future=True)
SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False)
Base = declarative_base()


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
