"""Replace the legacy semantic schema with the simplified entity track model."""

from collections.abc import Sequence

import geoalchemy2
import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "002_simplified_semantic_model"
down_revision: str | None = "001_initial_semantic_schema"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

UUID = postgresql.UUID(as_uuid=True)
JSONB = postgresql.JSONB(astext_type=sa.Text())
JSON_OBJECT_DEFAULT = sa.text("'{}'::jsonb")


def upgrade() -> None:
    for table_name in (
        "audit_events",
        "review_decisions",
        "resolution_candidates",
        "resolution_runs",
        "identity_links",
        "relationships",
        "observations",
        "attribute_assertions",
        "canonical_entities",
    ):
        op.drop_table(table_name)

    op.execute("CREATE EXTENSION IF NOT EXISTS postgis")

    op.create_table(
        "unified_records",
        sa.Column("id", UUID, nullable=False),
        sa.Column("record_id", sa.String(length=255), nullable=False),
        sa.Column("source", sa.String(length=255), nullable=False),
        sa.Column("reconnaissance_system", sa.String(length=255), nullable=False),
        sa.Column("entity_type", sa.String(length=32), nullable=False),
        sa.Column("observed_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column(
            "annotated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("data", JSONB, server_default=JSON_OBJECT_DEFAULT, nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id", name="pk_unified_records"),
        sa.UniqueConstraint(
            "source",
            "reconnaissance_system",
            "record_id",
            name="uq_unified_records_scope_record",
        ),
    )
    op.create_index(
        "ix_unified_records_scope_time",
        "unified_records",
        ["reconnaissance_system", "entity_type", "observed_at"],
    )

    op.create_table(
        "entities",
        sa.Column("id", UUID, nullable=False),
        sa.Column("entity_type", sa.String(length=32), nullable=False),
        sa.Column("reconnaissance_system", sa.String(length=255), nullable=False),
        sa.Column("identity_status", sa.String(length=32), nullable=False),
        sa.Column("entity_data", JSONB, server_default=JSON_OBJECT_DEFAULT, nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id", name="pk_entities"),
    )
    op.create_index(
        "ix_entities_type_system",
        "entities",
        ["entity_type", "reconnaissance_system"],
    )
    op.create_index("ix_entities_updated_at", "entities", ["updated_at"])

    op.create_table(
        "entity_identity_keys",
        sa.Column("id", UUID, nullable=False),
        sa.Column("entity_id", UUID, nullable=False),
        sa.Column("reconnaissance_system", sa.String(length=255), nullable=False),
        sa.Column("entity_type", sa.String(length=32), nullable=False),
        sa.Column("key_type", sa.String(length=64), nullable=False),
        sa.Column("key_value", sa.String(length=255), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["entity_id"],
            ["entities.id"],
            name="fk_entity_identity_keys_entity_id_entities",
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_entity_identity_keys"),
        sa.UniqueConstraint(
            "reconnaissance_system",
            "entity_type",
            "key_type",
            "key_value",
            name="uq_entity_identity_keys_scope_value",
        ),
    )
    op.create_index(
        "ix_entity_identity_keys_lookup",
        "entity_identity_keys",
        ["reconnaissance_system", "entity_type", "key_type", "key_value"],
    )

    op.create_table(
        "entity_track_points",
        sa.Column("id", UUID, nullable=False),
        sa.Column("entity_id", UUID, nullable=False),
        sa.Column("unified_record_id", UUID, nullable=False),
        sa.Column("observed_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("longitude", sa.Float(), nullable=False),
        sa.Column("latitude", sa.Float(), nullable=False),
        sa.Column(
            "position",
            geoalchemy2.types.Geography(
                geometry_type="POINT",
                srid=4326,
                spatial_index=False,
            ),
            nullable=False,
        ),
        sa.Column("source", sa.String(length=255), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["entity_id"],
            ["entities.id"],
            name="fk_entity_track_points_entity_id_entities",
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["unified_record_id"],
            ["unified_records.id"],
            name="fk_entity_track_points_unified_record_id_unified_records",
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_entity_track_points"),
    )
    op.create_index(
        "ix_entity_track_points_entity_time",
        "entity_track_points",
        ["entity_id", "observed_at"],
    )
    op.create_index(
        "ix_entity_track_points_position",
        "entity_track_points",
        ["position"],
        postgresql_using="gist",
    )

    op.create_table(
        "review_tasks",
        sa.Column("id", UUID, nullable=False),
        sa.Column("unified_record_id", UUID, nullable=False),
        sa.Column("status", sa.String(length=32), nullable=False),
        sa.Column("task_type", sa.String(length=64), nullable=False),
        sa.Column("details", JSONB, server_default=JSON_OBJECT_DEFAULT, nullable=False),
        sa.Column("resolution", JSONB, nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("resolved_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(
            ["unified_record_id"],
            ["unified_records.id"],
            name="fk_review_tasks_unified_record_id_unified_records",
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_review_tasks"),
    )
    op.create_index("ix_review_tasks_status", "review_tasks", ["status"])

    op.create_table(
        "recompute_runs",
        sa.Column("id", UUID, nullable=False),
        sa.Column("scope", JSONB, server_default=JSON_OBJECT_DEFAULT, nullable=False),
        sa.Column("status", sa.String(length=32), nullable=False),
        sa.Column("error", sa.Text(), nullable=True),
        sa.Column(
            "started_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.PrimaryKeyConstraint("id", name="pk_recompute_runs"),
    )
    op.create_index("ix_recompute_runs_status", "recompute_runs", ["status"])

    op.create_table(
        "audit_events",
        sa.Column("id", UUID, nullable=False),
        sa.Column("actor", sa.String(length=255), nullable=False),
        sa.Column("action", sa.String(length=64), nullable=False),
        sa.Column("entity_id", UUID, nullable=True),
        sa.Column("unified_record_id", UUID, nullable=True),
        sa.Column("details", JSONB, server_default=JSON_OBJECT_DEFAULT, nullable=False),
        sa.Column(
            "occurred_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["entity_id"],
            ["entities.id"],
            name="fk_audit_events_entity_id_entities",
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["unified_record_id"],
            ["unified_records.id"],
            name="fk_audit_events_unified_record_id_unified_records",
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_audit_events"),
    )
    op.create_index("ix_audit_events_actor_action", "audit_events", ["actor", "action"])
    op.create_index("ix_audit_events_occurred_at", "audit_events", ["occurred_at"])


def downgrade() -> None:
    for table_name in (
        "audit_events",
        "recompute_runs",
        "review_tasks",
        "entity_track_points",
        "entity_identity_keys",
        "entities",
        "unified_records",
    ):
        op.drop_table(table_name)

    # The original migration owns both ingestion and legacy semantic tables.
    # Recreating it is intentionally destructive and is only suitable for a
    # disposable development database.
    op.drop_table("source_records")
    op.drop_table("ingestion_packages")

    from importlib import import_module

    initial_migration = import_module(
        "migrations.versions.001_initial_semantic_schema"
    )
    initial_migration.upgrade()
