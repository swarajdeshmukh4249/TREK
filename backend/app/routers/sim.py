"""Demo controls for the control room: inject scenarios into the simulator."""
from typing import Literal

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from ..services import simulator as sim_module
from ..services.timeline import user_actor
from ..security import Admin

router = APIRouter(prefix="/api/sim", tags=["simulator"])


class ScenarioIn(BaseModel):
    booking_id: int
    scenario: Literal["normal", "off_route", "low_spo2", "signal_lost", "stopped", "sos"]


def _sim():
    if sim_module.simulator is None:
        raise HTTPException(409, "The simulator is not running (TG_RUN_SIMULATOR=false)")
    return sim_module.simulator


@router.get("/state")
def state(_: Admin):
    return {"running": sim_module.simulator is not None,
            "trekkers": sim_module.simulator.snapshot() if sim_module.simulator else []}


@router.post("/scenario")
def set_scenario(body: ScenarioIn, user: Admin):
    try:
        return _sim().set_scenario(body.booking_id, body.scenario, user_actor(user))
    except KeyError:
        raise HTTPException(404, "That trekker is not on the trail (or the simulator hasn't seen them yet)")
