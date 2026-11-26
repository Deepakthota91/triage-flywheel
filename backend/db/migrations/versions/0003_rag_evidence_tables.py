"""Add doc_chunks and claims tables."""
from __future__ import annotations

import sqlalchemy as sa
from alembic import op

revision = "0003_rag_evidence_tables"
down_revision = "0002_triage_tables"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "doc_chunks",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("source", sa.String(length=256), nullable=False),
        sa.Column("title", sa.String(length=256), nullable=False),
        sa.Column("category", sa.String(length=64), nullable=False),
        sa.Column("text", sa.Text(), nullable=False),
        sa.Column("embedding", sa.JSON(), nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )

    op.create_table(
        "claims",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("ticket_id", sa.String(length=64), nullable=False),
        sa.Column("run_id", sa.String(length=64), nullable=True),
        sa.Column("source_type", sa.String(length=32), nullable=False),
        sa.Column("source_ref", sa.String(length=128), nullable=False),
        sa.Column("claim_text", sa.Text(), nullable=False),
        sa.Column("evidence_quote", sa.Text(), nullable=False),
        sa.Column("overlap_ratio", sa.Float(), nullable=False),
        sa.Column("status", sa.String(length=32), nullable=False),
        sa.Column("confidence", sa.String(length=16), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["ticket_id"], ["tickets.id"]),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_claims_ticket_id", "claims", ["ticket_id"], unique=False)
    op.create_index("ix_claims_run_id", "claims", ["run_id"], unique=False)


def downgrade() -> None:
    op.drop_index("ix_claims_run_id", table_name="claims")
    op.drop_index("ix_claims_ticket_id", table_name="claims")
    op.drop_table("claims")
    op.drop_table("doc_chunks")
