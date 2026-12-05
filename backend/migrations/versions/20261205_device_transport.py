"""Add device connection_type and connection_address

Revision ID: 20261205_transport
Revises: 5b109a0e9ec5
Create Date: 2026-12-05 21:25:00
"""
from alembic import op
import sqlalchemy as sa


revision = "20261205_transport"
down_revision = "5b109a0e9ec5"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "devices",
        sa.Column("connection_type", sa.String(length=32), nullable=False, server_default="Wi-Fi / REST"),
    )
    op.add_column(
        "devices",
        sa.Column("connection_address", sa.String(length=120), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("devices", "connection_address")
    op.drop_column("devices", "connection_type")
