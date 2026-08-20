"""Create the initial semantic fact schema."""

from collections.abc import Sequence

import geoalchemy2
import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "001_initial_semantic_schema"
down_revision: str | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


UUID = postgresql.UUID(as_uuid=True)
JSONB = postgresql.JSONB(astext_type=sa.Text())
JSON_OBJECT_DEFAULT = sa.text("'{}'::jsonb")


def upgrade() -> None:
    op.execute("CREATE EXTENSION IF NOT EXISTS postgis")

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

    op.create_table(
        "canonical_entities",
        sa.Column("id", UUID, nullable=False),
        sa.Column("entity_type", sa.String(length=64), nullable=False),
        sa.Column("subtype", sa.String(length=128), nullable=True),
        sa.Column(
            "identity_status",
            sa.String(length=32),
            server_default="ACTIVE",
            nullable=False,
        ),
        sa.Column(
            "current_attributes",
            JSONB,
            server_default=JSON_OBJECT_DEFAULT,
            nullable=False,
        ),
        sa.Column(
            "current_state",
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
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id", name="pk_canonical_entities"),
    )
    op.create_index(
        "ix_canonical_entities_entity_type",
        "canonical_entities",
        ["entity_type"],
    )

    op.create_table(
        "attribute_assertions",
        sa.Column("id", UUID, nullable=False),
        sa.Column("entity_id", UUID, nullable=False),
        sa.Column("source_record_id", UUID, nullable=False),
        sa.Column("attribute_path", sa.String(length=255), nullable=False),
        sa.Column("value", JSONB, nullable=False),
        sa.Column("source_value", JSONB, nullable=True),
        sa.Column("observed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("annotated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("valid_from", sa.DateTime(timezone=True), nullable=True),
        sa.Column("valid_to", sa.DateTime(timezone=True), nullable=True),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["entity_id"],
            ["canonical_entities.id"],
            name="fk_attribute_assertions_entity_id_canonical_entities",
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["source_record_id"],
            ["source_records.id"],
            name="fk_attribute_assertions_source_record_id_source_records",
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_attribute_assertions"),
    )
    op.create_index(
        "ix_attribute_assertions_attribute_path",
        "attribute_assertions",
        ["attribute_path"],
    )
    op.create_index(
        "ix_attribute_assertions_entity_path",
        "attribute_assertions",
        ["entity_id", "attribute_path"],
    )

    op.create_table(
        "observations",
        sa.Column("id", UUID, nullable=False),
        sa.Column("entity_id", UUID, nullable=False),
        sa.Column("source_record_id", UUID, nullable=False),
        sa.Column("observed_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("attributes", JSONB, server_default=JSON_OBJECT_DEFAULT, nullable=False),
        sa.Column(
            "position",
            geoalchemy2.types.Geography(
                geometry_type="POINT",
                srid=4326,
                spatial_index=False,
            ),
            nullable=True,
        ),
        sa.Column("latitude", sa.Float(), nullable=True),
        sa.Column("longitude", sa.Float(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["entity_id"],
            ["canonical_entities.id"],
            name="fk_observations_entity_id_canonical_entities",
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["source_record_id"],
            ["source_records.id"],
            name="fk_observations_source_record_id_source_records",
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_observations"),
    )
    op.create_index("ix_observations_observed_at", "observations", ["observed_at"])
    op.create_index(
        "ix_observations_position",
        "observations",
        ["position"],
        postgresql_using="gist",
    )

    op.create_table(
        "relationships",
        sa.Column("id", UUID, nullable=False),
        sa.Column("source_record_id", UUID, nullable=False),
        sa.Column("subject_entity_id", UUID, nullable=False),
        sa.Column("object_entity_id", UUID, nullable=False),
        sa.Column("predicate", sa.String(length=255), nullable=False),
        sa.Column("attributes", JSONB, server_default=JSON_OBJECT_DEFAULT, nullable=False),
        sa.Column("observed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("annotated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["object_entity_id"],
            ["canonical_entities.id"],
            name="fk_relationships_object_entity_id_canonical_entities",
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["source_record_id"],
            ["source_records.id"],
            name="fk_relationships_source_record_id_source_records",
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["subject_entity_id"],
            ["canonical_entities.id"],
            name="fk_relationships_subject_entity_id_canonical_entities",
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_relationships"),
    )
    op.create_index(
        "ix_relationships_subject_predicate",
        "relationships",
        ["subject_entity_id", "predicate"],
    )
    op.create_index(
        "ix_relationships_object_predicate",
        "relationships",
        ["object_entity_id", "predicate"],
    )

    op.create_table(
        "identity_links",
        sa.Column("id", UUID, nullable=False),
        sa.Column("source_record_id", UUID, nullable=False),
        sa.Column("entity_id", UUID, nullable=False),
        sa.Column("decision", sa.String(length=32), nullable=False),
        sa.Column("confidence_score", sa.Float(), nullable=False),
        sa.Column("decision_reason", sa.String(length=255), nullable=False),
        sa.Column("resolver_version", sa.String(length=64), nullable=False),
        sa.Column(
            "feature_scores",
            JSONB,
            server_default=JSON_OBJECT_DEFAULT,
            nullable=False,
        ),
        sa.Column(
            "linked_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint(
            "confidence_score >= 0 AND confidence_score <= 1",
            name=op.f("ck_identity_links_confidence_score_range"),
        ),
        sa.ForeignKeyConstraint(
            ["entity_id"],
            ["canonical_entities.id"],
            name="fk_identity_links_entity_id_canonical_entities",
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["source_record_id"],
            ["source_records.id"],
            name="fk_identity_links_source_record_id_source_records",
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_identity_links"),
    )
    op.create_index("ix_identity_links_decision", "identity_links", ["decision"])
    op.create_index(
        "ix_identity_links_source_record",
        "identity_links",
        ["source_record_id"],
    )

    op.create_table(
        "resolution_runs",
        sa.Column("id", UUID, nullable=False),
        sa.Column("source_record_id", UUID, nullable=True),
        sa.Column("entity_type", sa.String(length=64), nullable=False),
        sa.Column("resolver_version", sa.String(length=64), nullable=False),
        sa.Column("status", sa.String(length=32), nullable=False),
        sa.Column("scope", JSONB, server_default=JSON_OBJECT_DEFAULT, nullable=False),
        sa.Column(
            "started_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(
            ["source_record_id"],
            ["source_records.id"],
            name="fk_resolution_runs_source_record_id_source_records",
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_resolution_runs"),
    )
    op.create_index("ix_resolution_runs_status", "resolution_runs", ["status"])

    op.create_table(
        "resolution_candidates",
        sa.Column("id", UUID, nullable=False),
        sa.Column("resolution_run_id", UUID, nullable=False),
        sa.Column("source_record_id", UUID, nullable=False),
        sa.Column("candidate_entity_id", UUID, nullable=False),
        sa.Column("rank", sa.Integer(), nullable=False),
        sa.Column("score", sa.Float(), nullable=False),
        sa.Column(
            "feature_scores",
            JSONB,
            server_default=JSON_OBJECT_DEFAULT,
            nullable=False,
        ),
        sa.Column("review_status", sa.String(length=32), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "score >= 0 AND score <= 1",
            name=op.f("ck_resolution_candidates_score_range"),
        ),
        sa.ForeignKeyConstraint(
            ["candidate_entity_id"],
            ["canonical_entities.id"],
            name="fk_resolution_candidates_candidate_entity_id_canonical_entities",
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["resolution_run_id"],
            ["resolution_runs.id"],
            name="fk_resolution_candidates_resolution_run_id_resolution_runs",
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["source_record_id"],
            ["source_records.id"],
            name="fk_resolution_candidates_source_record_id_source_records",
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_resolution_candidates"),
        sa.UniqueConstraint(
            "resolution_run_id",
            "candidate_entity_id",
            name="uq_resolution_candidates_run_entity",
        ),
    )
    op.create_index(
        "ix_resolution_candidates_review_status",
        "resolution_candidates",
        ["review_status"],
    )

    op.create_table(
        "review_decisions",
        sa.Column("id", UUID, nullable=False),
        sa.Column("resolution_candidate_id", UUID, nullable=False),
        sa.Column("identity_link_id", UUID, nullable=True),
        sa.Column("action", sa.String(length=32), nullable=False),
        sa.Column("actor", sa.String(length=255), nullable=False),
        sa.Column("rationale", sa.Text(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["identity_link_id"],
            ["identity_links.id"],
            name="fk_review_decisions_identity_link_id_identity_links",
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["resolution_candidate_id"],
            ["resolution_candidates.id"],
            name="fk_review_decisions_candidate_resolution_candidates",
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_review_decisions"),
    )
    op.create_index(
        "ix_review_decisions_created_at",
        "review_decisions",
        ["created_at"],
    )

    op.create_table(
        "audit_events",
        sa.Column("id", UUID, nullable=False),
        sa.Column("actor", sa.String(length=255), nullable=False),
        sa.Column("action", sa.String(length=64), nullable=False),
        sa.Column("entity_id", UUID, nullable=True),
        sa.Column("source_record_id", UUID, nullable=True),
        sa.Column("identity_link_id", UUID, nullable=True),
        sa.Column("details", JSONB, server_default=JSON_OBJECT_DEFAULT, nullable=False),
        sa.Column(
            "occurred_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["entity_id"],
            ["canonical_entities.id"],
            name="fk_audit_events_entity_id_canonical_entities",
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["identity_link_id"],
            ["identity_links.id"],
            name="fk_audit_events_identity_link_id_identity_links",
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["source_record_id"],
            ["source_records.id"],
            name="fk_audit_events_source_record_id_source_records",
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_audit_events"),
    )
    op.create_index(
        "ix_audit_events_actor_action",
        "audit_events",
        ["actor", "action"],
    )
    op.create_index(
        "ix_audit_events_occurred_at",
        "audit_events",
        ["occurred_at"],
    )


def downgrade() -> None:
    op.drop_index("ix_audit_events_occurred_at", table_name="audit_events")
    op.drop_index("ix_audit_events_actor_action", table_name="audit_events")
    op.drop_table("audit_events")
    op.drop_index("ix_review_decisions_created_at", table_name="review_decisions")
    op.drop_table("review_decisions")
    op.drop_index(
        "ix_resolution_candidates_review_status",
        table_name="resolution_candidates",
    )
    op.drop_table("resolution_candidates")
    op.drop_index("ix_resolution_runs_status", table_name="resolution_runs")
    op.drop_table("resolution_runs")
    op.drop_index("ix_identity_links_source_record", table_name="identity_links")
    op.drop_index("ix_identity_links_decision", table_name="identity_links")
    op.drop_table("identity_links")
    op.drop_index("ix_relationships_object_predicate", table_name="relationships")
    op.drop_index("ix_relationships_subject_predicate", table_name="relationships")
    op.drop_table("relationships")
    op.drop_index("ix_observations_position", table_name="observations")
    op.drop_index("ix_observations_observed_at", table_name="observations")
    op.drop_table("observations")
    op.drop_index(
        "ix_attribute_assertions_entity_path",
        table_name="attribute_assertions",
    )
    op.drop_index(
        "ix_attribute_assertions_attribute_path",
        table_name="attribute_assertions",
    )
    op.drop_table("attribute_assertions")
    op.drop_index(
        "ix_canonical_entities_entity_type",
        table_name="canonical_entities",
    )
    op.drop_table("canonical_entities")
    op.drop_index("ix_source_records_entity_type", table_name="source_records")
    op.drop_index("ix_source_records_source_entity", table_name="source_records")
    op.drop_table("source_records")
    op.drop_table("ingestion_packages")
