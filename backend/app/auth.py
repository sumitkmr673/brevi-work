import os
from dataclasses import dataclass
from functools import lru_cache
from uuid import UUID

import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jwt import InvalidTokenError, PyJWKClient, PyJWKClientError

ALLOWED_ALGORITHMS = ["ES256"]
EXPECTED_AUDIENCE = "authenticated"
JWKS_CACHE_LIFESPAN_SECONDS = 600

bearer_scheme = HTTPBearer(auto_error=False)


@dataclass(frozen=True)
class AuthUser:
    user_id: str
    access_token: str


def get_supabase_url() -> str:
    supabase_url = os.getenv("SUPABASE_URL", "").strip().rstrip("/")
    if not supabase_url:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="SUPABASE_URL is not configured on the server",
        )
    return supabase_url


@lru_cache(maxsize=1)
def _get_jwk_client(jwks_url: str) -> PyJWKClient:
    return PyJWKClient(
        jwks_url,
        cache_keys=True,
        lifespan=JWKS_CACHE_LIFESPAN_SECONDS,
    )


def _unauthorized(detail: str = "Invalid or missing authentication token") -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail=detail,
        headers={"WWW-Authenticate": "Bearer"},
    )


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
) -> AuthUser:
    if credentials is None or credentials.scheme.lower() != "bearer" or not credentials.credentials:
        raise _unauthorized("Missing bearer token")

    token = credentials.credentials
    supabase_url = get_supabase_url()
    issuer = f"{supabase_url}/auth/v1"
    jwks_url = f"{issuer}/.well-known/jwks.json"

    try:
        unverified_header = jwt.get_unverified_header(token)
        alg = unverified_header.get("alg")
        if alg not in ALLOWED_ALGORITHMS:
            raise _unauthorized("Unsupported token signing algorithm")

        signing_key = _get_jwk_client(jwks_url).get_signing_key_from_jwt(token)

        payload = jwt.decode(
            token,
            signing_key.key,
            algorithms=ALLOWED_ALGORITHMS,
            issuer=issuer,
            audience=EXPECTED_AUDIENCE,
            options={
                "verify_signature": True,
                "verify_exp": True,
                "verify_iss": True,
                "verify_aud": True,
                "require": ["exp", "iss", "aud", "sub"],
            },
        )
    except HTTPException:
        raise
    except (PyJWKClientError, InvalidTokenError):
        raise _unauthorized()

    subject = payload.get("sub")
    if not isinstance(subject, str) or not subject:
        raise _unauthorized("Token missing valid subject claim")

    try:
        parsed_uuid = UUID(subject)
    except ValueError:
        raise _unauthorized("Token subject is not a valid UUID")

    return AuthUser(user_id=str(parsed_uuid), access_token=token)


def get_current_user_id(
    current_user: AuthUser = Depends(get_current_user),
) -> str:
    return current_user.user_id
