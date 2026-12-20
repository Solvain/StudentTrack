"""Add optional group names without changing existing student records."""

import sqlalchemy as sa
from alembic import op

revision = "0004_student_groups"
down_revision = "0003_administration"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("students", sa.Column("group_name", sa.String(40), nullable=True))


def downgrade():
    op.drop_column("students", "group_name")
