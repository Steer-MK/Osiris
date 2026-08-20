from __future__ import annotations

from datetime import datetime
from typing import Any
from uuid import UUID, uuid4

from geoalchemy2 import Geography
from sqlalchemy import (
    DateTime,
    Float,
    ForeignKey,
    Index,
    String,
    Text,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.dialects.postgresql import UUID as PostgreSQLUUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base

UUID_TYPE = PostgreSQLUUID(as_uuid=True)
JSON_OBJECT_DEFAULT = text("'{}'::jsonb")


class UnifiedRecord(Base):
    __tablename__ = "unified_records"
    __table_args__ = (
        UniqueConstraint("record_id", name="uq_unified_records_record_id"),
        Index(
            "ix_unified_records_scope_time",
            "reconnaissance_system",
            "entity_type",
            "observed_at",
        ),
    )

    id: Mapped[UUID] = mapped_column(UUID_TYPE, primary_key=True, default=uuid4)
    record_id: Mapped[str] = mapped_column(String(255), nullable=False)
    reconnaissance_system: Mapped[str] = mapped_column(String(255), nullable=False)
    entity_type: Mapped[str] = mapped_column(String(32), nullable=False)
    observed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    annotated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )
    data: Mapped[dict[str, Any]] = mapped_column(
        JSONB,
        nullable=False,
        default=dict,
        server_default=JSON_OBJECT_DEFAULT,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )


class Entity(Base):
    __tablename__ = "entities"
    __table_args__ = (
        Index("ix_entities_type_system", "entity_type", "reconnaissance_system"),
        Index("ix_entities_updated_at", "updated_at"),
    )

    id: Mapped[UUID] = mapped_column(UUID_TYPE, primary_key=True, default=uuid4)
    entity_type: Mapped[str] = mapped_column(String(32), nullable=False)
    reconnaissance_system: Mapped[str] = mapped_column(String(255), nullable=False)
    identity_status: Mapped[str] = mapped_column(String(32), nullable=False)
    entity_data: Mapped[dict[str, Any]] = mapped_column(
        JSONB,
        nullable=False,
        default=dict,
        server_default=JSON_OBJECT_DEFAULT,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )


class EntityIdentityKey(Base):
    __tablename__ = "entity_identity_keys"
    __table_args__ = (
        UniqueConstraint(
            "reconnaissance_system",
            "entity_type",
            "key_type",
            "key_value",
            name="uq_entity_identity_keys_scope_value",
        ),
        Index(
            "ix_entity_identity_keys_lookup",
            "reconnaissance_system",
            "entity_type",
            "key_type",
            "key_value",
        ),
    )

    id: Mapped[UUID] = mapped_column(UUID_TYPE, primary_key=True, default=uuid4)
    entity_id: Mapped[UUID] = mapped_column(
        UUID_TYPE,
        ForeignKey("entities.id", ondelete="RESTRICT"),
        nullable=False,
    )
    reconnaissance_system: Mapped[str] = mapped_column(String(255), nullable=False)
    entity_type: Mapped[str] = mapped_column(String(32), nullable=False)
    key_type: Mapped[str] = mapped_column(String(64), nullable=False)
    key_value: Mapped[str] = mapped_column(String(255), nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )


class EntityTrackPoint(Base):
    __tablename__ = "entity_track_points"
    __table_args__ = (
        Index("ix_entity_track_points_entity_time", "entity_id", "observed_at"),
        Index("ix_entity_track_points_position", "position", postgresql_using="gist"),
    )

    id: Mapped[UUID] = mapped_column(UUID_TYPE, primary_key=True, default=uuid4)
    entity_id: Mapped[UUID] = mapped_column(
        UUID_TYPE,
        ForeignKey("entities.id", ondelete="RESTRICT"),
        nullable=False,
    )
    unified_record_id: Mapped[UUID] = mapped_column(
        UUID_TYPE,
        ForeignKey("unified_records.id", ondelete="RESTRICT"),
        nullable=False,
    )
    observed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    longitude: Mapped[float] = mapped_column(Float, nullable=False)
    latitude: Mapped[float] = mapped_column(Float, nullable=False)
    position: Mapped[Any] = mapped_column(
        Geography(geometry_type="POINT", srid=4326, spatial_index=False),
        nullable=False,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )


class ReviewTask(Base):
    __tablename__ = "review_tasks"
    __table_args__ = (Index("ix_review_tasks_status", "status"),)

    id: Mapped[UUID] = mapped_column(UUID_TYPE, primary_key=True, default=uuid4)
    unified_record_id: Mapped[UUID] = mapped_column(
        UUID_TYPE,
        ForeignKey("unified_records.id", ondelete="RESTRICT"),
        nullable=False,
    )
    status: Mapped[str] = mapped_column(String(32), nullable=False)
    task_type: Mapped[str] = mapped_column(String(64), nullable=False)
    details: Mapped[dict[str, Any]] = mapped_column(
        JSONB,
        nullable=False,
        default=dict,
        server_default=JSON_OBJECT_DEFAULT,
    )
    resolution: Mapped[dict[str, Any] | None] = mapped_column(JSONB)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class RecomputeRun(Base):
    __tablename__ = "recompute_runs"
    __table_args__ = (Index("ix_recompute_runs_status", "status"),)

    id: Mapped[UUID] = mapped_column(UUID_TYPE, primary_key=True, default=uuid4)
    scope: Mapped[dict[str, Any]] = mapped_column(
        JSONB,
        nullable=False,
        default=dict,
        server_default=JSON_OBJECT_DEFAULT,
    )
    status: Mapped[str] = mapped_column(String(32), nullable=False)
    error: Mapped[str | None] = mapped_column(Text)
    started_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class AuditEvent(Base):
    __tablename__ = "audit_events"
    __table_args__ = (
        Index("ix_audit_events_actor_action", "actor", "action"),
        Index("ix_audit_events_occurred_at", "occurred_at"),
    )

    id: Mapped[UUID] = mapped_column(UUID_TYPE, primary_key=True, default=uuid4)
    actor: Mapped[str] = mapped_column(String(255), nullable=False)
    action: Mapped[str] = mapped_column(String(64), nullable=False)
    entity_id: Mapped[UUID | None] = mapped_column(UUID_TYPE)
    unified_record_id: Mapped[UUID | None] = mapped_column(
        UUID_TYPE,
        ForeignKey("unified_records.id", ondelete="RESTRICT"),
    )
    details: Mapped[dict[str, Any]] = mapped_column(
        JSONB,
        nullable=False,
        default=dict,
        server_default=JSON_OBJECT_DEFAULT,
    )
    occurred_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )
