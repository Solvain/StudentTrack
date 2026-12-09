import pytest
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import Administrator, Grade, Semester, Student
from app.services import create_admin
from app.services.security import verify_password
from auth_helpers import register_and_login


def test_administrator_manages_four_students_without_mixing_permissions(
    client, migrated_engine, monkeypatch,
):
    monkeypatch.setattr(create_admin, "get_engine", lambda: migrated_engine)
    monkeypatch.setattr(create_admin, "getpass", lambda _: "local-test-admin-password")
    monkeypatch.setattr("sys.argv", ["create_admin", "Administrator"])
    create_admin.main()
    with pytest.raises(SystemExit, match="already exists"):
        create_admin.main()

    with Session(migrated_engine) as session:
        assert verify_password("local-test-admin-password", session.get(Administrator, 1).password_hash)

    students = []
    for index in range(1, 5):
        register_and_login(client, f"student-{index}")
        students.append((client.get("/api/students/me").json()["id"], dict(client.headers)))

    first_id, first_headers = students[0]
    second_id, second_headers = students[1]

    assert client.get("/api/admin/students", headers=first_headers).status_code == 401
    assert client.patch(f"/api/admin/students/{first_id}", headers=first_headers,
                        json={"status": "expelled"}).status_code == 401
    assert client.delete(f"/api/admin/students/{first_id}", headers=first_headers).status_code == 401
    assert client.post("/api/auth/admin-login", json={
        "username": "student-1", "password": "test-password-123",
    }).status_code == 401
    login = client.post("/api/auth/login", json={
        "username": "administrator", "password": "local-test-admin-password",
    })
    assert login.status_code == 200, login.text
    assert login.headers["Cache-Control"] == "no-store"
    assert login.json()["role"] == "admin"
    assert client.post("/api/auth/admin-login", json={
        "username": "administrator", "password": "local-test-admin-password",
    }).status_code == 200
    admin_headers = {"Authorization": f"Bearer {login.json()['access_token']}"}
    assert client.get("/api/students/me", headers=admin_headers).status_code == 401

    roster = client.get("/api/admin/students", headers=admin_headers).json()
    assert [student["id"] for student in roster] == [student_id for student_id, _ in students]
    assert all(set(student) == {"id", "username", "display_name", "surname", "group_name", "status"} for student in roster)
    assert all(student["status"] == "active" for student in roster)
    assert all(student["group_name"] is None for student in roster)

    group_path = f"/api/admin/students/{second_id}"
    for invalid_group in ("  ", "П" * 41):
        assert client.patch(group_path, headers=admin_headers, json={"group_name": invalid_group}).status_code == 422
    assigned = client.patch(group_path, headers=admin_headers, json={"group_name": "  ІПЗ-25  "})
    assert assigned.status_code == 200
    assert assigned.json()["group_name"] == "ІПЗ-25"
    assert client.patch(group_path, headers=admin_headers, json={"group_name": None}).json()["group_name"] is None

    assert client.delete(f"/api/admin/students/{first_id}", headers=admin_headers).status_code == 409
    patch_url = f"/api/admin/students/{first_id}"
    for body in ({}, {"status": "unknown"}, {"status": None}, {"surname": " "}, {"role": "admin"}):
        assert client.patch(patch_url, json=body, headers=admin_headers).status_code == 422

    semester = client.post("/api/semesters", headers=first_headers, json={
        "name": "Autumn", "grading_scale": 5,
    }).json()
    subject = client.post("/api/subjects", headers=first_headers, json={
        "name": "Math", "semester_id": semester["id"],
    }).json()
    grade = client.post("/api/grades", headers=first_headers, json={
        "subject_id": subject["id"], "value": 5,
    })
    assert grade.status_code == 201, grade.text
    assert client.get("/api/semesters", headers=second_headers).json() == []

    leave = client.patch(patch_url, headers=admin_headers, json={
        "surname": "Коваленко", "status": "academic_leave", "group_name": "П-24",
    })
    assert leave.status_code == 200, leave.text
    assert leave.json()["surname"] == "Коваленко"
    assert leave.json()["group_name"] == "П-24"
    saved_roster = client.get("/api/admin/students", headers=admin_headers).json()
    assert {student["id"]: student["group_name"] for student in saved_roster}[first_id] == "П-24"
    assert "group_name" not in client.get("/api/students/me", headers=first_headers).json()
    assert leave.json()["status"] == "academic_leave"
    assert client.get("/api/semesters", headers=first_headers).json()[0]["id"] == semester["id"]
    assert client.delete(patch_url, headers=admin_headers).status_code == 409

    expelled = client.patch(patch_url, headers=admin_headers, json={"status": "expelled"})
    assert expelled.json()["status"] == "expelled"
    assert len(client.get("/api/admin/students", headers=admin_headers).json()) == 4
    assert client.post("/api/auth/login", json={
        "username": "student-1", "password": "test-password-123",
    }).status_code == 403
    assert client.get("/api/students/me", headers=first_headers).status_code == 403
    assert client.delete("/api/students/me", headers=first_headers).status_code == 403
    with Session(migrated_engine) as session:
        assert session.get(Student, first_id).status == "expelled"
        assert session.get(Grade, grade.json()["id"]) is not None

    assert client.delete(patch_url, headers=admin_headers).status_code == 204
    assert client.delete(patch_url, headers=admin_headers).status_code == 404
    assert client.get("/api/students/me", headers=first_headers).status_code == 401
    assert len(client.get("/api/admin/students", headers=admin_headers).json()) == 3

    with Session(migrated_engine) as session:
        assert session.get(Student, first_id) is None
        assert session.get(Student, second_id) is not None
        assert session.get(Semester, semester["id"]) is None
        assert session.get(Grade, grade.json()["id"]) is None
        assert session.scalar(select(func.count()).select_from(Administrator)) == 1
