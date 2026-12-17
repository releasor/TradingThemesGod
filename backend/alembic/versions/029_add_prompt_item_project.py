"""Prompt 可以归到一个项目。删除项目时只解除归属。"""

import sqlalchemy as sa
from alembic import op

revision = "029_add_prompt_item_project"
down_revision = "028_create_prompt_projects"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("prompt_items", sa.Column("project_id", sa.BigInteger(), nullable=True))
    op.create_index("ix_prompt_items_project_id", "prompt_items", ["project_id"])
    op.create_foreign_key(
        "fk_prompt_items_project_id",
        "prompt_items",
        "prompt_projects",
        ["project_id"],
        ["id"],
        ondelete="SET NULL",
    )


def downgrade() -> None:
    op.drop_constraint("fk_prompt_items_project_id", "prompt_items", type_="foreignkey")
    op.drop_index("ix_prompt_items_project_id", table_name="prompt_items")
    op.drop_column("prompt_items", "project_id")
