from typing import Literal, Self

from pydantic import model_validator

from app.schemas.resources import Name, ReadModel, RequestModel

StudentStatus = Literal["active", "academic_leave", "expelled"]


class AdminStudentRead(ReadModel):
    id: int
    username: str | None
    display_name: str
    surname: str | None
    status: StudentStatus


class AdminStudentUpdate(RequestModel):
    display_name: Name | None = None
    surname: Name | None = None
    status: StudentStatus | None = None

    @model_validator(mode="after")
    def validate_update(self) -> Self:
        if not self.model_fields_set:
            raise ValueError("Provide at least one field to update")
        for field in self.model_fields_set - {"surname"}:
            if getattr(self, field) is None:
                raise ValueError(f"{field} cannot be null")
        return self
