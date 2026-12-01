"""Unit tests for the explainable risk score and geometry helpers."""
from app.services.geometry import bearing_deg, distance_to_route_m, haversine_m, offset_point
from app.services.risk_rules import Signals, evaluate


def test_healthy_trekker_is_green():
    r = evaluate(Signals(spo2=96, off_route_m=40, minutes_since_ping=0.2, altitude_m=1400))
    assert r.score == 0 and r.band == "green" and not r.incidents


def test_low_spo2_opens_medical_incident():
    r = evaluate(Signals(spo2=82, altitude_m=3800))
    assert r.score == 45 and r.band == "amber"
    assert r.incidents[0][:2] == ("medical", "critical")


def test_vulnerable_and_rapid_ascent_add_up():
    r = evaluate(Signals(spo2=87, vulnerable=True, altitude_m=3600, ascent_24h_m=900))
    assert r.score == 20 + 10 + 15
    assert any("Pre-existing" in x for x in r.reasons)


def test_overdue_plus_off_route_goes_red():
    r = evaluate(Signals(overdue_min=12, next_checkpoint="Summit", off_route_m=450))
    assert r.score == 65 and r.band == "red"
    assert r.incidents and r.incidents[0][0] == "off_route"   # strongest non-SQL signal


def test_far_off_route_and_signal_lost():
    r = evaluate(Signals(off_route_m=1200, minutes_since_ping=40))
    assert r.score == 70
    assert {i[0] for i in r.incidents} == {"off_route", "signal_lost"}


def test_weather_zone_and_sos_floor():
    r = evaluate(Signals(zone=("Storm", "critical"), sos_open=True))
    assert r.score == 90 and r.reasons[0] == "SOS pressed"
    assert r.incidents[0][:2] == ("weather", "critical")


def test_score_is_capped_at_100():
    r = evaluate(Signals(overdue_min=60, next_checkpoint="X", off_route_m=2000, spo2=80, vulnerable=True,
                         zone=("Storm", "critical"), minutes_since_ping=90))
    assert r.score == 100


def test_geometry():
    assert 110_000 < haversine_m(19.0, 73.0, 20.0, 73.0) < 112_000
    route = [(19.60, 73.70), (19.61, 73.71)]
    sideways = bearing_deg(*route) + 90
    lat, lng = offset_point(19.605, 73.705, sideways, 500)  # 500 m perpendicular to the route
    assert 450 < distance_to_route_m(lat, lng, route) < 550
    assert distance_to_route_m(19.605, 73.705, route) < 5
