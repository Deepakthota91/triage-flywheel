"""Add escalations, resolutions, and handoff_metrics tables."""
from __future__ import annotations

import sqlalchemy as sa
from alembic import op

revision = "0005_hitl_tables"
down_revision = "0004_agent_tables"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "escalations",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("ticket_id", sa.String(length=64), nullable=False),
        sa.Column("reason", sa.String(length=64), nullable=False),
        sa.Column("packet_json", sa.JSON(), nullable=False),
        sa.Column("claimed_by", sa.String(length=64), nullable=True),
        sa.Column("status", sa.String(length=32), nullable=False),
        sa.Column("sla_deadline", sa.DateTime(timezone=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["ticket_id"], ["tickets.id"]),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_escalations_ticket_id", "escalations", ["ticket_id"], unique=False)

    op.create_table(
        "resolutions",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("ticket_id", sa.String(length=64), nullable=False),
        sa.Column("root_cause", sa.Text(), nullable=False),
        sa.Column("fix_steps", sa.JSON(), nullable=False),
        sa.Column("category", sa.String(length=64), nullable=False),
        sa.Column("effect_label", sa.String(length=16), nullable=False),
        sa.Column("probe_results_json", sa.JSON(), nullable=False),
        sa.Column("embedding", sa.JSON(), nullable=False),
        sa.Column("author", sa.String(length=64), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["ticket_id"], ["tickets.id"]),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_resolutions_ticket_id", "resolutions", ["ticket_id"], unique=False)

    op.create_table(
        "handoff_metrics",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("escalation_id", sa.String(length=64), nullable=False),
        sa.Column("success", sa.Boolean(), nullable=False),
        sa.Column("context_score", sa.Float(), nullable=False),
        sa.Column("transfer_seconds", sa.Float(), nullable=False),
        sa.Column("reason", sa.String(length=64), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["escalation_id"], ["escalations.id"]),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_handoff_metrics_escalation_id", "handoff_metrics", ["escalation_id"], unique=False
    )


def downgrade() -> None:
    op.drop_index("ix_handoff_metrics_escalation_id", table_name="handoff_metrics")
    op.drop_table("handoff_metrics")
    op.drop_index("ix_resolutions_ticket_id", table_name="resolutions")
    op.drop_table("resolutions")
    op.drop_index("ix_escalations_ticket_id", table_name="escalations")
    op.drop_table("escalations")
