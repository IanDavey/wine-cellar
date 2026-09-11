from datetime import datetime, timezone

from sqlalchemy import Boolean, Column, DateTime, Integer, String, Text, create_engine
from sqlalchemy.orm import declarative_base, sessionmaker

DATABASE_URL = "sqlite:////data/wines.db"

engine = create_engine(DATABASE_URL, connect_args={"check_same_thread": False})
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()


class Wine(Base):
    __tablename__ = "wines"

    id = Column(Integer, primary_key=True, autoincrement=True)
    name = Column(String, nullable=False)
    producer = Column(String, nullable=True)
    varietal = Column(String, nullable=True)
    region = Column(String, nullable=True)
    vintage = Column(Integer, nullable=True)
    quantity = Column(Integer, default=1)
    fancy = Column(Boolean, default=False)
    pinned = Column(Boolean, default=False)
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))
    enrichment_status = Column(String, default="pending", nullable=False)
    enrichment_summary = Column(Text, nullable=True)
    enrichment_profile = Column(Text, nullable=True)
    enriched_at = Column(DateTime, nullable=True)
    enrichment_error = Column(Text, nullable=True)


Base.metadata.create_all(bind=engine)
