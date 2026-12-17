"""流程引用库原文，并为库条目和流程条目保留版本。"""

import sqlalchemy as sa
from alembic import op

revision = "030_prompt_versions_and_links"
down_revision = "029_add_prompt_item_project"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "prompt_directory_summaries",
        sa.Column("truncated", sa.Boolean(), nullable=False, server_default=sa.false()),
    )
    op.add_column("prompt_generation_records", sa.Column("library_item_id", sa.BigInteger(), nullable=True))
    op.add_column("prompt_generation_records", sa.Column("entry_id", sa.BigInteger(), nullable=True))

    op.create_table(
        "prompt_item_versions",
        sa.Column("id", sa.BigInteger(), autoincrement=True, nullable=False),
        sa.Column("item_id", sa.BigInteger(), nullable=False),
        sa.Column("version_no", sa.Integer(), nullable=False),
        sa.Column("title", sa.String(length=200), nullable=False),
        sa.Column("body", sa.Text(), nullable=False),
        sa.Column("category", sa.String(length=100), nullable=True),
        sa.Column("tags", sa.JSON(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("CURRENT_TIMESTAMP"), nullable=False),
        sa.ForeignKeyConstraint(["item_id"], ["prompt_items.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        mysql_engine="InnoDB",
        mysql_charset="utf8mb4",
        mysql_collate="utf8mb4_0900_ai_ci",
    )
    op.create_index("ix_prompt_item_versions_item_id", "prompt_item_versions", ["item_id"])
    op.execute(
        """
        INSERT INTO prompt_item_versions (item_id, version_no, title, body, category, tags, created_at)
        SELECT id, 1, title, body, category, tags, created_at FROM prompt_items
        """
    )

    op.create_table(
        "prompt_flow_entry_versions",
        sa.Column("id", sa.BigInteger(), autoincrement=True, nullable=False),
        sa.Column("entry_id", sa.BigInteger(), nullable=False),
        sa.Column("version_no", sa.Integer(), nullable=False),
        sa.Column("title", sa.String(length=200), nullable=False),
        sa.Column("body", sa.Text(), nullable=False),
        sa.Column("category", sa.String(length=100), nullable=True),
        sa.Column("tags", sa.JSON(), nullable=False),
        sa.Column("source_item_id", sa.BigInteger(), nullable=True),
        sa.Column("library_version_no", sa.Integer(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("CURRENT_TIMESTAMP"), nullable=False),
        sa.ForeignKeyConstraint(["entry_id"], ["prompt_flow_entries.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        mysql_engine="InnoDB",
        mysql_charset="utf8mb4",
        mysql_collate="utf8mb4_0900_ai_ci",
    )
    op.create_index("ix_prompt_flow_entry_versions_entry_id", "prompt_flow_entry_versions", ["entry_id"])
    op.execute(
        """
        INSERT INTO prompt_flow_entry_versions
            (entry_id, version_no, title, body, category, tags, source_item_id, library_version_no, created_at)
        SELECT id, 1, title, body, category, tags, source_item_id, 1, created_at FROM prompt_flow_entries
        """
    )

    op.create_table(
        "prompt_work_contexts",
        sa.Column("user_id", sa.BigInteger(), nullable=False),
        sa.Column("project_id", sa.BigInteger(), nullable=True),
        sa.Column("flow_id", sa.BigInteger(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("CURRENT_TIMESTAMP"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("CURRENT_TIMESTAMP"), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("user_id"),
        mysql_engine="InnoDB",
        mysql_charset="utf8mb4",
        mysql_collate="utf8mb4_0900_ai_ci",
    )

    op.create_table(
        "prompt_summary_suggestions",
        sa.Column("id", sa.BigInteger(), autoincrement=True, nullable=False),
        sa.Column("summary_id", sa.BigInteger(), nullable=False),
        sa.Column("title", sa.String(length=200), nullable=False),
        sa.Column("action", sa.String(length=20), nullable=False),
        sa.Column("detail", sa.Text(), nullable=False),
        sa.Column("status", sa.String(length=20), nullable=False, server_default="pending"),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("CURRENT_TIMESTAMP"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("CURRENT_TIMESTAMP"), nullable=False),
        sa.ForeignKeyConstraint(["summary_id"], ["prompt_directory_summaries.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        mysql_engine="InnoDB",
        mysql_charset="utf8mb4",
        mysql_collate="utf8mb4_0900_ai_ci",
    )
    op.create_index("ix_prompt_summary_suggestions_summary_id", "prompt_summary_suggestions", ["summary_id"])


def downgrade() -> None:
    op.drop_table("prompt_summary_suggestions")
    op.drop_table("prompt_work_contexts")
    op.drop_table("prompt_flow_entry_versions")
    op.drop_table("prompt_item_versions")
    op.drop_column("prompt_generation_records", "entry_id")
    op.drop_column("prompt_generation_records", "library_item_id")
    op.drop_column("prompt_directory_summaries", "truncated")
