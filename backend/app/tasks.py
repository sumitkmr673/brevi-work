import os
from uuid import UUID

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query, Response, status

from app.auth import AuthUser, get_current_user, get_supabase_url
from app.schemas import TaskCreate, TaskResponse, TaskStatus, TaskUpdate

router = APIRouter(prefix="/api/tasks", tags=["tasks"])

HTTP_TIMEOUT = httpx.Timeout(10.0)


def _get_publishable_key() -> str:
    key = os.getenv("SUPABASE_PUBLISHABLE_KEY", "").strip()
    if not key:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="SUPABASE_PUBLISHABLE_KEY is not configured on the server",
        )
    return key


def _build_headers(access_token: str, *, prefer: str | None = None) -> dict[str, str]:
    headers = {
        "apikey": _get_publishable_key(),
        "Authorization": f"Bearer {access_token}",
        "Content-Type": "application/json",
    }
    if prefer:
        headers["Prefer"] = prefer
    return headers


def _tasks_url() -> str:
    return f"{get_supabase_url()}/rest/v1/tasks"


async def _supabase_request(
    method: str,
    url: str,
    *,
    headers: dict[str, str],
    params: dict[str, str] | None = None,
    json_body: dict | None = None,
) -> httpx.Response:
    try:
        async with httpx.AsyncClient(timeout=HTTP_TIMEOUT) as client:
            response = await client.request(
                method,
                url,
                headers=headers,
                params=params,
                json=json_body,
            )
    except httpx.RequestError:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Unable to reach task storage service",
        )

    if response.status_code in (401, 403):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication rejected by database service",
        )

    if response.status_code >= 400:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Task storage request failed",
        )

    return response


@router.get("", response_model=list[TaskResponse])
async def list_tasks(
    task_status: TaskStatus | None = Query(default=None, alias="status"),
    current_user: AuthUser = Depends(get_current_user),
) -> list[TaskResponse]:
    params: dict[str, str] = {
        "select": "*",
        "order": "created_at.desc",
    }
    if task_status is not None:
        params["status"] = f"eq.{task_status}"

    response = await _supabase_request(
        "GET",
        _tasks_url(),
        headers=_build_headers(current_user.access_token),
        params=params,
    )
    return [TaskResponse.model_validate(row) for row in response.json()]


@router.get("/{task_id}", response_model=TaskResponse)
async def get_task(
    task_id: UUID,
    current_user: AuthUser = Depends(get_current_user),
) -> TaskResponse:
    response = await _supabase_request(
        "GET",
        _tasks_url(),
        headers=_build_headers(current_user.access_token),
        params={
            "select": "*",
            "id": f"eq.{task_id}",
        },
    )
    rows = response.json()
    if not rows:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Task not found",
        )
    return TaskResponse.model_validate(rows[0])


@router.post("", response_model=TaskResponse, status_code=status.HTTP_201_CREATED)
async def create_task(
    payload: TaskCreate,
    current_user: AuthUser = Depends(get_current_user),
) -> TaskResponse:
    # Omit user_id so PostgreSQL assigns DEFAULT auth.uid() from the verified JWT context
    insert_data = payload.model_dump(mode="json")

    response = await _supabase_request(
        "POST",
        _tasks_url(),
        headers=_build_headers(
            current_user.access_token,
            prefer="return=representation",
        ),
        json_body=insert_data,
    )
    rows = response.json()
    if not rows:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Task creation returned no data",
        )
    return TaskResponse.model_validate(rows[0])


@router.patch("/{task_id}", response_model=TaskResponse)
async def update_task(
    task_id: UUID,
    payload: TaskUpdate,
    current_user: AuthUser = Depends(get_current_user),
) -> TaskResponse:
    update_data = payload.model_dump(exclude_unset=True, mode="json")
    if not update_data:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="At least one field must be provided for update",
        )

    response = await _supabase_request(
        "PATCH",
        _tasks_url(),
        headers=_build_headers(
            current_user.access_token,
            prefer="return=representation",
        ),
        params={"id": f"eq.{task_id}"},
        json_body=update_data,
    )
    rows = response.json()
    if not rows:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Task not found",
        )
    return TaskResponse.model_validate(rows[0])


@router.delete("/{task_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_task(
    task_id: UUID,
    current_user: AuthUser = Depends(get_current_user),
) -> Response:
    response = await _supabase_request(
        "DELETE",
        _tasks_url(),
        headers=_build_headers(
            current_user.access_token,
            prefer="return=representation",
        ),
        params={"id": f"eq.{task_id}"},
    )
    if not response.json():
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Task not found",
        )
    return Response(status_code=status.HTTP_204_NO_CONTENT)
