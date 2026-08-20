"""Remove the inactive ingestion schema and unified record source fields."""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "004_remove_ingestion_and_record_source"
down_revision: str | None = "003_audit_historical_entity_reference"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

UUID = postgresql.UUID(as_uuid=True)
JSONB = postgresql.JSONB(astext_type=sa.Text())
JSON_OBJECT_DEFAULT = sa.text("'{}'::jsonb")


def upgrade() -> None:
    op.execute("UPDATE unified_records SET data = data - 'source'")
    op.execute(
        """
        UPDATE entities
        SET entity_data = jsonb_set(
            entity_data - 'source',
            '{_meta}',
            COALESCE(
                (
                    SELECT jsonb_object_agg(field_name, metadata - 'source')
                    FROM jsonb_each(COALESCE(entity_data -> '_meta', '{}'::jsonb))
                    AS fields(field_name, metadata)
                ),
                '{}'::jsonb
            ),
            true
        )
        """
    )
    op.execute("UPDATE review_tasks SET details = details - 'source'")
    op.execute("UPDATE audit_events SET details = details - 'source'")
    op.execute("UPDATE recompute_runs SET scope = scope - 'source'")

    op.drop_constraint(
        "uq_unified_records_scope_record",
        "unified_records",
        type_="unique",
    )
    op.create_unique_constraint(
        "uq_unified_records_record_id",
        "unified_records",
        ["record_id"],
    )
    op.drop_column("entity_track_points", "source")
    op.drop_column("unified_records", "source")

    op.drop_table("source_records")
    op.drop_table("ingestion_packages")


def downgrade() -> None:
    op.create_table(
        "ingestion_packages",
        sa.Column("id", UUID, nullable=False),
        sa.Column("package_id", sa.String(length=255), nullable=False),
        sa.Column("source_id", sa.String(length=255), nullable=False),
        sa.Column("content_hash", sa.String(length=64), nullable=False),
        sa.Column("schema_version", sa.String(length=32), nullable=False),
        sa.Column("status", sa.String(length=32), nullable=False),
        sa.Column("manifest", JSONB, server_default=JSON_OBJECT_DEFAULT, nullable=False),
        sa.Column(
            "received_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.PrimaryKeyConstraint("id", name="pk_ingestion_packages"),
        sa.UniqueConstraint(
            "source_id",
            "package_id",
            name="uq_ingestion_packages_source_package",
        ),
    )
    op.create_table(
        "source_records",
        sa.Column("id", UUID, nullable=False),
        sa.Column("package_id", UUID, nullable=False),
        sa.Column("source_id", sa.String(length=255), nullable=False),
        sa.Column("record_id", sa.String(length=255), nullable=False),
        sa.Column("record_version", sa.Integer(), nullable=False),
        sa.Column("content_hash", sa.String(length=64), nullable=False),
        sa.Column("record_type", sa.String(length=64), nullable=False),
        sa.Column("entity_type", sa.String(length=64), nullable=False),
        sa.Column("source_entity_id", sa.String(length=255), nullable=True),
        sa.Column("observed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "annotated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("raw_payload", JSONB, nullable=False),
        sa.Column("normalized_payload", JSONB, nullable=False),
        sa.Column(
            "evidence_metadata",
            JSONB,
            server_default=JSON_OBJECT_DEFAULT,
            nullable=False,
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["package_id"],
            ["ingestion_packages.id"],
            name="fk_source_records_package_id_ingestion_packages",
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_source_records"),
        sa.UniqueConstraint(
            "source_id",
            "record_id",
            "content_hash",
            name="uq_source_records_source_record_hash",
        ),
        sa.UniqueConstraint(
            "source_id",
            "record_id",
            "record_version",
            name="uq_source_records_source_record_version",
        ),
    )
    op.create_index(
        "ix_source_records_source_entity",
        "source_records",
        ["source_id", "source_entity_id"],
    )
    op.create_index("ix_source_records_entity_type", "source_records", ["entity_type"])

    op.add_column(
        "unified_records",
        sa.Column(
            "source",
            sa.String(length=255),
            server_default="legacy",
            nullable=False,
        ),
    )
    op.add_column(
        "entity_track_points",
        sa.Column(
            "source",
            sa.String(length=255),
            server_default="legacy",
            nullable=False,
        ),
    )
    op.drop_constraint(
        "uq_unified_records_record_id",
        "unified_records",
        type_="unique",
    )
    op.create_unique_constraint(
        "uq_unified_records_scope_record",
        "unified_records",
        ["source", "reconnaissance_system", "record_id"],
    )
