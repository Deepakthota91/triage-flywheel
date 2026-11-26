"""Add clusters, runbooks, and experience tables."""
from __future__ import annotations

import sqlalchemy as sa
from alembic import op

revision = "0006_flywheel_tables"
down_revision = "0005_hitl_tables"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "clusters",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("centroid", sa.JSON(), nullable=False),
        sa.Column("member_ids", sa.JSON(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )

    op.create_table(
        "runbooks",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("title", sa.String(length=256), nullable=False),
        sa.Column("trigger_signature", sa.Text(), nullable=False),
        sa.Column("steps_json", sa.JSON(), nullable=False),
        sa.Column("do_not_json", sa.JSON(), nullable=False),
        sa.Column("failed_hypotheses_json", sa.JSON(), nullable=False),
        sa.Column("status", sa.String(length=16), nullable=False),
        sa.Column("source_cluster_id", sa.String(length=64), nullable=True),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.Column("embedding", sa.JSON(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )

    op.create_table(
        "experience",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("resolution_id", sa.String(length=64), nullable=False),
        sa.Column("stage", sa.String(length=32), nullable=False),
        sa.Column("state_embedding", sa.JSON(), nullable=False),
        sa.Column("action_summary", sa.Text(), nullable=False),
        sa.Column("label", sa.String(length=16), nullable=False),
        sa.Column("feedback_summary", sa.Text(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["resolution_id"], ["resolutions.id"]),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_experience_resolution_id", "experience", ["resolution_id"], unique=False)


def downgrade() -> None:
    op.drop_index("ix_experience_resolution_id", table_name="experience")
    op.drop_table("experience")
    op.drop_table("runbooks")
    op.drop_table("clusters")
