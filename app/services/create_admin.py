"""Create the single administrator account from a trusted terminal."""
import argparse
from getpass import getpass

from pydantic import TypeAdapter, ValidationError
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.db import get_engine
from app.models import Administrator
from app.schemas.auth import Password, Username
from app.services.security import hash_password


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("username")
    args = parser.parse_args()
    try:
        username = TypeAdapter(Username).validate_python(args.username)
    except ValidationError:
        raise SystemExit("Use 3–50 Latin letters, numbers, dots, underscores or hyphens") from None

    with Session(get_engine()) as session:
        if session.get(Administrator, 1) is not None:
            raise SystemExit("An administrator already exists")
        password = getpass("New administrator password: ")
        try:
            password = TypeAdapter(Password).validate_python(password)
        except ValidationError:
            raise SystemExit("Password must contain 8–128 characters") from None
        if password != getpass("Repeat password: "):
            raise SystemExit("Passwords differ")
        session.add(Administrator(id=1, username=username, password_hash=hash_password(password)))
        try:
            session.commit()
        except IntegrityError as error:
            if getattr(getattr(error.orig, "diag", None), "constraint_name", None) == "pk_administrators":
                raise SystemExit("An administrator already exists") from None
            raise

    print(f"Administrator {username} created. Sign in at /admin.")


if __name__ == "__main__":
    main()
