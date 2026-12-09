from fastapi import APIRouter, HTTPException, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.routing import APIRoute
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from app.api.dependencies import DatabaseSession
from app.models import Administrator, Student
from app.schemas.auth import AccountRead, LoginRequest, LoginResponse, RegisterRequest, TokenResponse
from app.services.security import create_access_token, create_admin_token, hash_password, verify_password


class AuthRoute(APIRoute):
    def get_route_handler(self):
        route_handler = super().get_route_handler()

        async def handle(request: Request) -> Response:
            try:
                return await route_handler(request)
            except RequestValidationError as error:
                # Validation errors can contain the submitted credentials.
                detail = [
                    {key: issue[key] for key in ("loc", "msg", "type")}
                    for issue in error.errors()
                ]
                return JSONResponse(status_code=422, content={"detail": detail})

        return handle


router = APIRouter(prefix="/auth", tags=["Authentication"], route_class=AuthRoute)
# A dummy hash makes unknown usernames incur a password verification as well.
_DUMMY_HASH = hash_password("not-an-account-password")


@router.post("/register", response_model=AccountRead, status_code=201)
def register(payload: RegisterRequest, session: DatabaseSession):
    student = Student(display_name=payload.display_name, username=payload.username,
                      password_hash=hash_password(payload.password))
    session.add(student)
    try:
        session.commit()
    except IntegrityError as error:
        session.rollback()
        if getattr(getattr(error.orig, "diag", None), "constraint_name", None) == "uq_students_username":
            raise HTTPException(409, "Username already exists") from error
        raise
    return student


@router.post("/login", response_model=LoginResponse)
def login(payload: LoginRequest, session: DatabaseSession, response: Response):
    student = session.scalar(select(Student).where(Student.username == payload.username))
    admin = session.scalar(select(Administrator).where(Administrator.username == payload.username))
    student_hash = student.password_hash if student else None
    student_verified = verify_password(payload.password, student_hash or _DUMMY_HASH)
    admin_verified = verify_password(payload.password, admin.password_hash if admin else _DUMMY_HASH)
    student_matches = student is not None and student_hash is not None and student_verified
    admin_matches = admin is not None and admin_verified

    # Legacy accounts can share a username. Never guess a role when both match.
    if student_matches and admin_matches:
        raise HTTPException(409, "Ambiguous account credentials")
    if admin_matches:
        response.headers["Cache-Control"] = "no-store"
        return LoginResponse(access_token=create_admin_token(admin.id), role="admin")
    if student_matches:
        if student.status == "expelled":
            raise HTTPException(403, "Student is expelled")
        response.headers["Cache-Control"] = "no-store"
        return LoginResponse(access_token=create_access_token(student.id), role="student")
    raise HTTPException(401, "Invalid username or password", headers={"WWW-Authenticate": "Bearer"})


@router.post("/admin-login", response_model=TokenResponse, deprecated=True)
def admin_login(payload: LoginRequest, session: DatabaseSession, response: Response):
    admin = session.scalar(select(Administrator).where(Administrator.username == payload.username))
    valid = verify_password(payload.password, admin.password_hash if admin else _DUMMY_HASH)
    if admin is None or not valid:
        raise HTTPException(401, "Invalid username or password", headers={"WWW-Authenticate": "Bearer"})
    response.headers["Cache-Control"] = "no-store"
    return TokenResponse(access_token=create_admin_token(admin.id))
