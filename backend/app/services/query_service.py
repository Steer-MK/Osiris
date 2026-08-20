from __future__ import annotations

from typing import Any
from uuid import UUID

from sqlalchemy import exists, func, select
from sqlalchemy.orm import Session

from app.api.schemas import EntityListQuery, TrackQuery
from app.db.models import Entity, EntityTrackPoint
from app.domain.entity_fields import empty_entity_data


class EntityQueryService:
    def __init__(self, session: Session) -> None:
        self.session = session

    def list_entities(self, query: EntityListQuery) -> dict[str, Any]:
        predicates: list[Any] = []
        if query.entity_type is not None:
            predicates.append(Entity.entity_type == query.entity_type.value)
        if query.reconnaissance_system is not None:
            predicates.append(
                Entity.reconnaissance_system == query.reconnaissance_system
            )
        if query.identity_status is not None:
            predicates.append(Entity.identity_status == query.identity_status)
        if query.updated_from is not None:
            predicates.append(Entity.updated_at >= query.updated_from)
        if query.updated_to is not None:
            predicates.append(Entity.updated_at <= query.updated_to)
        if query.bounding_box is not None:
            min_lon, min_lat, max_lon, max_lat = query.bounding_box
            predicates.append(
                exists(
                    select(EntityTrackPoint.id).where(
                        EntityTrackPoint.entity_id == Entity.id,
                        EntityTrackPoint.longitude.between(min_lon, max_lon),
                        EntityTrackPoint.latitude.between(min_lat, max_lat),
                    )
                )
            )

        filtered = select(Entity).where(*predicates)
        total = int(
            self.session.scalar(
                select(func.count()).select_from(filtered.subquery())
            )
            or 0
        )
        statement = (
            filtered.order_by(Entity.updated_at.desc(), Entity.id)
            .offset((query.page - 1) * query.page_size)
            .limit(query.page_size)
        )
        items = [
            serialize_entity(entity)
            for entity in self.session.scalars(statement).all()
        ]
        return {
            "items": items,
            "page": query.page,
            "page_size": query.page_size,
            "total": total,
        }

    def get_entity(self, entity_id: UUID) -> dict[str, Any] | None:
        entity = self.session.get(Entity, entity_id)
        return serialize_entity(entity) if entity is not None else None

    def get_track(
        self,
        entity_id: UUID,
        query: TrackQuery,
    ) -> dict[str, Any] | None:
        if self.session.get(Entity, entity_id) is None:
            return None

        predicates: list[Any] = [EntityTrackPoint.entity_id == entity_id]
        if query.observed_from is not None:
            predicates.append(EntityTrackPoint.observed_at >= query.observed_from)
        if query.observed_to is not None:
            predicates.append(EntityTrackPoint.observed_at <= query.observed_to)

        total = int(
            self.session.scalar(
                select(func.count())
                .select_from(EntityTrackPoint)
                .where(*predicates)
            )
            or 0
        )
        statement = (
            select(EntityTrackPoint)
            .where(*predicates)
            .order_by(EntityTrackPoint.observed_at.asc(), EntityTrackPoint.id.asc())
            .offset((query.page - 1) * query.page_size)
            .limit(query.page_size)
        )
        items = [
            serialize_track_point(point)
            for point in self.session.scalars(statement).all()
        ]
        return {
            "items": items,
            "page": query.page,
            "page_size": query.page_size,
            "total": total,
        }


def serialize_entity(entity: Entity) -> dict[str, Any]:
    entity_data = empty_entity_data()
    entity_data.update(entity.entity_data)
    entity_data.update(
        {
            "entity_uuid": str(entity.id),
            "entity_type": entity.entity_type,
            "reconnaissance_system": entity.reconnaissance_system,
            "identity_status": entity.identity_status,
        }
    )
    return {
        "entity_uuid": str(entity.id),
        "entity_type": entity.entity_type,
        "reconnaissance_system": entity.reconnaissance_system,
        "identity_status": entity.identity_status,
        "entity_data": entity_data,
        "updated_at": entity.updated_at,
    }


def serialize_track_point(point: EntityTrackPoint) -> dict[str, Any]:
    return {
        "track_point_id": str(point.id),
        "entity_uuid": str(point.entity_id),
        "unified_record_id": str(point.unified_record_id),
        "observed_at": point.observed_at,
        "longitude": point.longitude,
        "latitude": point.latitude,
    }
