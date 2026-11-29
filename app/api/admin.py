from typing import Annotated

from fastapi import APIRouter, HTTPException, Path, Response
from sqlalchemy import select

from app.api.dependencies import CurrentAdmin, DatabaseSession
from app.models import Student
from app.schemas.admin import AdminStudentRead, AdminStudentUpdate
from app.schemas.resources import MAX_RESOURCE_ID

router = APIRouter(prefix="/admin", tags=["Administration"])
StudentId = Annotated[int, Path(gt=0, le=MAX_RESOURCE_ID)]


def _lock_student(session: DatabaseSession, student_id: int) -> Student:
    student = session.get(Student, student_id, with_for_update=True)
    if student is None:
        raise HTTPException(404, "Student not found")
    return student


@router.get("/students", response_model=list[AdminStudentRead])
def list_students(session: DatabaseSession, _admin: CurrentAdmin):
    return session.scalars(select(Student).order_by(Student.id)).all()


@router.patch("/students/{student_id}", response_model=AdminStudentRead)
def update_student(
    student_id: StudentId, payload: AdminStudentUpdate, session: DatabaseSession, _admin: CurrentAdmin
):
    student = _lock_student(session, student_id)
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(student, field, value)
    session.commit()
    return student


@router.delete("/students/{student_id}", status_code=204)
def delete_student(student_id: StudentId, session: DatabaseSession, _admin: CurrentAdmin):
    student = _lock_student(session, student_id)
    if student.status != "expelled":
        raise HTTPException(409, "Only expelled students can be deleted")
    session.delete(student)
    session.commit()
    return Response(status_code=204)
