from __future__ import annotations

from uuid import UUID, uuid4

from geoalchemy2.elements import WKTElement

from app.db.models import EntityTrackPoint
from app.domain.unified_records import UnifiedRecord


def build_track_point(
    entity_id: UUID,
    record_id: UUID,
    record: UnifiedRecord,
) -> EntityTrackPoint | None:
    longitude = record.data.get("longitude")
    latitude = record.data.get("latitude")
    if (
        not isinstance(longitude, int | float)
        or isinstance(longitude, bool)
        or not isinstance(latitude, int | float)
        or isinstance(latitude, bool)
    ):
        return None

    normalized_longitude = float(longitude)
    normalized_latitude = float(latitude)
    if not -180 <= normalized_longitude <= 180 or not -90 <= normalized_latitude <= 90:
        raise ValueError("coordinates are outside WGS84 bounds")

    return EntityTrackPoint(
        id=uuid4(),
        entity_id=entity_id,
        unified_record_id=record_id,
        observed_at=record.observed_at,
        longitude=normalized_longitude,
        latitude=normalized_latitude,
        position=WKTElement(
            f"POINT({normalized_longitude} {normalized_latitude})",
            srid=4326,
        ),
    )
