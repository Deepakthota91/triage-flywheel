"""Add services, documents, document_versions, ingest_jobs, coverage_gaps tables."""
from __future__ import annotations

import sqlalchemy as sa
from alembic import op

revision = "0008_kb_ingestion_tables"
down_revision = "0007_tenancy_auth_tables"
branch_labels = None
depends_on = None

NEW_TENANT_TABLES = [
    "services",
    "documents",
    "document_versions",
    "ingest_jobs",
    "coverage_gaps",
]


def upgrade() -> None:
    op.add_column("doc_chunks", sa.Column("document_id", sa.String(length=64), nullable=True))
    op.add_column(
        "doc_chunks", sa.Column("version", sa.Integer(), nullable=False, server_default="1")
    )
    op.add_column("doc_chunks", sa.Column("service_id", sa.String(length=64), nullable=True))
    op.add_column(
        "doc_chunks", sa.Column("valid_until", sa.DateTime(timezone=True), nullable=True)
    )

    op.create_table(
        "services",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("tenant_id", sa.String(length=64), nullable=False),
        sa.Column("name", sa.String(length=128), nullable=False),
        sa.Column("description", sa.Text(), nullable=False),
        sa.Column("eligibility", sa.Text(), nullable=False),
        sa.Column("links_json", sa.JSON(), nullable=False),
        sa.Column("in_scope", sa.Boolean(), nullable=False),
        sa.Column("escalation_contact", sa.String(length=256), nullable=False),
        sa.ForeignKeyConstraint(["tenant_id"], ["tenants.id"]),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_services_tenant_id", "services", ["tenant_id"], unique=False)

    op.create_table(
        "documents",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("tenant_id", sa.String(length=64), nullable=False),
        sa.Column("service_id", sa.String(length=64), nullable=True),
        sa.Column("title", sa.String(length=256), nullable=False),
        sa.Column("doc_type", sa.String(length=32), nullable=False),
        sa.Column("language", sa.String(length=16), nullable=False),
        sa.Column("current_version", sa.Integer(), nullable=False),
        sa.Column("status", sa.String(length=32), nullable=False),
        sa.Column("checksum", sa.String(length=64), nullable=False),
        sa.Column("valid_until", sa.DateTime(timezone=True), nullable=True),
        sa.Column("review_every_days", sa.Integer(), nullable=True),
        sa.Column("storage_path", sa.String(length=512), nullable=False),
        sa.Column("uploaded_by", sa.String(length=64), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["tenant_id"], ["tenants.id"]),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_documents_tenant_id", "documents", ["tenant_id"], unique=False)

    op.create_table(
        "document_versions",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("tenant_id", sa.String(length=64), nullable=False),
        sa.Column("document_id", sa.String(length=64), nullable=False),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.Column("checksum", sa.String(length=64), nullable=False),
        sa.Column("storage_path", sa.String(length=512), nullable=False),
        sa.Column("status", sa.String(length=32), nullable=False),
        sa.Column("chunk_count", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["document_id"], ["documents.id"]),
        sa.ForeignKeyConstraint(["tenant_id"], ["tenants.id"]),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_document_versions_tenant_id", "document_versions", ["tenant_id"], unique=False
    )

    op.create_table(
        "ingest_jobs",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("tenant_id", sa.String(length=64), nullable=False),
        sa.Column("document_id", sa.String(length=64), nullable=False),
        sa.Column("stage", sa.String(length=32), nullable=False),
        sa.Column("attempts", sa.Integer(), nullable=False),
        sa.Column("error", sa.Text(), nullable=True),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("finished_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(["document_id"], ["documents.id"]),
        sa.ForeignKeyConstraint(["tenant_id"], ["tenants.id"]),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_ingest_jobs_tenant_id", "ingest_jobs", ["tenant_id"], unique=False)

    op.create_table(
        "coverage_gaps",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("tenant_id", sa.String(length=64), nullable=False),
        sa.Column("ticket_id", sa.String(length=64), nullable=False),
        sa.Column("detected_service_id", sa.String(length=64), nullable=True),
        sa.Column("query_text_redacted", sa.Text(), nullable=False),
        sa.Column("reason", sa.String(length=64), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["tenant_id"], ["tenants.id"]),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_coverage_gaps_tenant_id", "coverage_gaps", ["tenant_id"], unique=False)

    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        for tbl in NEW_TENANT_TABLES:
            op.execute(f"ALTER TABLE {tbl} ENABLE ROW LEVEL SECURITY")
            op.execute(
                f"CREATE POLICY tenant_isolation ON {tbl} "
                "USING (tenant_id = current_setting('app.tenant_id', true))"
            )


def downgrade() -> None:
    bind = op.get_bind()
    for tbl in reversed(NEW_TENANT_TABLES):
        if bind.dialect.name == "postgresql":
            op.execute(f"DROP POLICY IF EXISTS tenant_isolation ON {tbl}")
            op.execute(f"ALTER TABLE {tbl} DISABLE ROW LEVEL SECURITY")
        op.drop_index(f"ix_{tbl}_tenant_id", table_name=tbl)
        op.drop_table(tbl)

    op.drop_column("doc_chunks", "valid_until")
    op.drop_column("doc_chunks", "service_id")
    op.drop_column("doc_chunks", "version")
    op.drop_column("doc_chunks", "document_id")
