"""为 Prompt 增加可撤销的分享令牌。"""

import sqlalchemy as sa
from alembic import op

revision = "027_add_prompt_item_share_token"
down_revision = "026_create_os_dashboard_pins"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "prompt_items",
        sa.Column("share_token", sa.String(length=64), nullable=True),
    )
    op.create_index(
        "ix_prompt_items_share_token",
        "prompt_items",
        ["share_token"],
        unique=True,
    )


def downgrade() -> None:
    op.drop_index("ix_prompt_items_share_token", table_name="prompt_items")
    op.drop_column("prompt_items", "share_token")
