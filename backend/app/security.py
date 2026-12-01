"""JWT authentication and role checks."""
from datetime import datetime, timedelta, timezone
from typing import Annotated

import jwt
from fastapi import Depends, HTTPException, Query, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel

from .config import get_settings

_bearer = HTTPBearer(auto_error=False)
ALGORITHM = "HS256"


class CurrentUser(BaseModel):
    id: int
    role: str
    name: str


def create_token(user_id: int, role: str, name: str) -> str:
    s = get_settings()
    now = datetime.now(timezone.utc)
    payload = {"sub": str(user_id), "role": role, "name": name,
               "iat": now, "exp": now + timedelta(hours=s.jwt_hours)}
    return jwt.encode(payload, s.jwt_secret, algorithm=ALGORITHM)


def _decode(token: str) -> CurrentUser:
    try:
        p = jwt.decode(token, get_settings().jwt_secret, algorithms=[ALGORITHM])
    except jwt.ExpiredSignatureError:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Session expired, please log in again")
    except jwt.InvalidTokenError:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid token")
    return CurrentUser(id=int(p["sub"]), role=p["role"], name=p["name"])


def current_user(creds: Annotated[HTTPAuthorizationCredentials | None, Depends(_bearer)]) -> CurrentUser:
    if creds is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Login required")
    return _decode(creds.credentials)


def user_from_query_token(token: Annotated[str, Query()]) -> CurrentUser:
    """EventSource (SSE) cannot send headers, so the stream passes ?token=."""
    return _decode(token)


def require(*roles: str):
    def checker(user: Annotated[CurrentUser, Depends(current_user)]) -> CurrentUser:
        if user.role not in roles:
            raise HTTPException(status.HTTP_403_FORBIDDEN, f"Requires role: {', '.join(roles)}")
        return user
    return checker


User = Annotated[CurrentUser, Depends(current_user)]
Trekker = Annotated[CurrentUser, Depends(require("trekker"))]
Guide = Annotated[CurrentUser, Depends(require("guide"))]
Admin = Annotated[CurrentUser, Depends(require("admin"))]
Staff = Annotated[CurrentUser, Depends(require("admin", "rescuer"))]
