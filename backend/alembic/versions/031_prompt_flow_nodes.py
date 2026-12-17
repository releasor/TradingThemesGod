"""流程节点：一条流程按顺序包含多个节点，节点下挂 Prompt。"""

import sqlalchemy as sa
from alembic import op

revision = "031_prompt_flow_nodes"
down_revision = "030_prompt_versions_and_links"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "prompt_flow_nodes",
        sa.Column("id", sa.BigInteger(), autoincrement=True, nullable=False),
        sa.Column("flow_id", sa.BigInteger(), nullable=False),
        sa.Column("name", sa.String(length=200), nullable=False),
        sa.Column("sort_order", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("CURRENT_TIMESTAMP"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("CURRENT_TIMESTAMP"), nullable=False),
        sa.ForeignKeyConstraint(["flow_id"], ["prompt_flows.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        mysql_engine="InnoDB",
        mysql_charset="utf8mb4",
        mysql_collate="utf8mb4_0900_ai_ci",
    )
    op.create_index("ix_prompt_flow_nodes_flow_id", "prompt_flow_nodes", ["flow_id"])
    op.add_column("prompt_flow_entries", sa.Column("node_id", sa.BigInteger(), nullable=True))
    bind = op.get_bind()
    rows = bind.execute(
        sa.text("SELECT id, flow_id, title, sort_order FROM prompt_flow_entries ORDER BY flow_id, sort_order, id")
    ).fetchall()
    for row in rows:
        name = (row.title or "节点")[:200]
        bind.execute(
            sa.text(
                "INSERT INTO prompt_flow_nodes (flow_id, name, sort_order, created_at, updated_at) "
                "VALUES (:flow_id, :name, :sort_order, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)"
            ),
            {"flow_id": row.flow_id, "name": name, "sort_order": row.sort_order},
        )
        node_id = bind.execute(sa.text("SELECT LAST_INSERT_ID()")).scalar()
        bind.execute(
            sa.text("UPDATE prompt_flow_entries SET node_id = :node_id, sort_order = 0 WHERE id = :id"),
            {"node_id": node_id, "id": row.id},
        )
    op.create_index("ix_prompt_flow_entries_node_id", "prompt_flow_entries", ["node_id"])
    op.create_foreign_key(
        "fk_prompt_flow_entries_node_id",
        "prompt_flow_entries",
        "prompt_flow_nodes",
        ["node_id"],
        ["id"],
        ondelete="CASCADE",
    )


def downgrade() -> None:
    op.drop_constraint("fk_prompt_flow_entries_node_id", "prompt_flow_entries", type_="foreignkey")
    op.drop_index("ix_prompt_flow_entries_node_id", table_name="prompt_flow_entries")
    op.drop_column("prompt_flow_entries", "node_id")
    op.drop_index("ix_prompt_flow_nodes_flow_id", table_name="prompt_flow_nodes")
    op.drop_table("prompt_flow_nodes")
