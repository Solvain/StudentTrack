"""Add a single administrator and separate student lifecycle fields."""
import sqlalchemy as sa
from alembic import op

revision = "0003_administration"
down_revision = "0002_student_auth"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "administrators",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=False),
        sa.Column("username", sa.String(50), nullable=False),
        sa.Column("password_hash", sa.String(255), nullable=False),
        sa.CheckConstraint("id = 1", name="ck_administrators_singleton"),
    )
    op.add_column("students", sa.Column("surname", sa.String(120), nullable=True))
    op.add_column(
        "students", sa.Column("status", sa.String(16), nullable=False, server_default="active")
    )
    op.create_check_constraint(
        "ck_students_status", "students", "status IN ('active', 'academic_leave', 'expelled')"
    )


def downgrade():
    op.drop_constraint("ck_students_status", "students", type_="check")
    op.drop_column("students", "status")
    op.drop_column("students", "surname")
    op.drop_table("administrators")
