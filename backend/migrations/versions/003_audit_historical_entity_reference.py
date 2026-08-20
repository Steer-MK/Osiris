"""Allow audit events to retain historical entity identifiers."""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "003_audit_historical_entity_reference"
down_revision: str | None = "002_simplified_semantic_model"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.alter_column(
        "alembic_version",
        "version_num",
        existing_type=sa.String(length=32),
        type_=sa.String(length=255),
        existing_nullable=False,
    )
    op.drop_constraint(
        "fk_audit_events_entity_id_entities",
        "audit_events",
        type_="foreignkey",
    )


def downgrade() -> None:
    op.create_foreign_key(
        "fk_audit_events_entity_id_entities",
        "audit_events",
        "entities",
        ["entity_id"],
        ["id"],
        ondelete="RESTRICT",
    )
