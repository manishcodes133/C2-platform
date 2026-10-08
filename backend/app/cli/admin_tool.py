"""
Admin User Management CLI Tool for C2 Platform
Provides secure operations to inspect, initialize, or reset the default Admin account.
Usage:
    python -m app.cli.admin_tool --status
    python -m app.cli.admin_tool --ensure-admin
    python -m app.cli.admin_tool --reset-password <new_password>
"""

import argparse
import asyncio
import sys
import uuid

import app.modules.vms.models  # register mappers
from app.config import settings
from app.core.security import hash_password, verify_password
from app.database import AsyncSessionLocal
from app.models import Role, User
from sqlalchemy import func, or_, select
from sqlalchemy.orm import selectinload


async def check_admin_status():
    username = (settings.ADMIN_BOOTSTRAP_USERNAME or "admin").strip()
    async with AsyncSessionLocal() as db:
        res = await db.execute(
            select(User)
            .options(selectinload(User.role))
            .where(
                or_(
                    func.lower(User.username) == username.lower(),
                    func.lower(User.email) == f"{username.lower()}@c2.local",
                )
            )
        )
        admin = res.scalar_one_or_none()
        if admin is None:
            print(f"[-] Admin account '{username}' does NOT exist in database.")
            return 1

        role_name = admin.role.name if admin.role else "NONE"
        print(f"[+] Admin account found:")
        print(f"    - ID: {admin.id}")
        print(f"    - Username: {admin.username}")
        print(f"    - Email: {admin.email}")
        print(f"    - Active: {admin.is_active}")
        print(f"    - Role: {role_name}")
        print(f"    - Password hash set: {bool(admin.hashed_password)}")
        return 0


async def ensure_admin(custom_password: str | None = None):
    username = (settings.ADMIN_BOOTSTRAP_USERNAME or "admin").strip()
    email = (settings.ADMIN_BOOTSTRAP_EMAIL or f"{username}@c2.local").strip()
    target_password = custom_password or settings.ADMIN_BOOTSTRAP_PASSWORD or "password"

    async with AsyncSessionLocal() as db:
        # 1. Ensure ADMIN role exists
        role_res = await db.execute(select(Role).where(Role.name == "ADMIN"))
        admin_role = role_res.scalar_one_or_none()
        if admin_role is None:
            admin_role = Role(name="ADMIN", level=10)
            db.add(admin_role)
            await db.flush()

        # 2. Lookup admin user
        user_res = await db.execute(
            select(User)
            .options(selectinload(User.role))
            .where(
                or_(
                    func.lower(User.username) == username.lower(),
                    func.lower(User.email) == email.lower(),
                )
            )
        )
        admin_user = user_res.scalar_one_or_none()

        new_hash = hash_password(target_password)

        if admin_user is not None:
            admin_user.role_id = admin_role.id
            admin_user.is_active = True
            admin_user.hashed_password = new_hash
            await db.commit()
            print(f"[+] Successfully ensured and synchronized Admin '{username}' (role=ADMIN, active=True).")
        else:
            admin_user = User(
                id=uuid.uuid4(),
                username=username,
                email=email,
                hashed_password=new_hash,
                role_id=admin_role.id,
                is_active=True,
            )
            db.add(admin_user)
            await db.commit()
            print(f"[+] Successfully created Admin user '{username}' (role=ADMIN, active=True).")
        return 0


async def reset_password(new_password: str):
    if not new_password or len(new_password) < 3:
        print("[-] Error: password must be at least 3 characters.")
        return 1

    return await ensure_admin(custom_password=new_password)


def main():
    parser = argparse.ArgumentParser(description="C2 Admin User Management CLI")
    parser.add_argument("--status", action="store_true", help="Check admin user status")
    parser.add_argument("--ensure-admin", action="store_true", help="Ensure default admin user exists with valid hash and role")
    parser.add_argument("--reset-password", type=str, metavar="NEW_PASSWORD", help="Reset the admin password")

    args = parser.parse_args()

    if args.status:
        code = asyncio.run(check_admin_status())
    elif args.ensure_admin:
        code = asyncio.run(ensure_admin())
    elif args.reset_password:
        code = asyncio.run(reset_password(args.reset_password))
    else:
        # Default behavior when invoked without flags: ensure admin
        code = asyncio.run(ensure_admin())

    sys.exit(code)


if __name__ == "__main__":
    main()
