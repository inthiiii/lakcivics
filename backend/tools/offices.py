"""Approximate office locations so a journey plan can be drawn on a map.

These are illustrative points for the prototype, not an official office directory:
district offices sit at the district centre, and passport applications go to the
nearest Department of Immigration and Emigration office. The UI says so.
"""

from math import asin, cos, radians, sin, sqrt

from pydantic import BaseModel

from schemas.models import JourneyStep, OfficeType

# Approximate district centres (lat, lng).
DISTRICT_CENTRES: dict[str, tuple[float, float]] = {
    "Ampara": (7.2964, 81.6820),
    "Anuradhapura": (8.3114, 80.4037),
    "Badulla": (6.9934, 81.0550),
    "Batticaloa": (7.7310, 81.6747),
    "Colombo": (6.9271, 79.8612),
    "Galle": (6.0535, 80.2210),
    "Gampaha": (7.0873, 79.9990),
    "Hambantota": (6.1241, 81.1185),
    "Jaffna": (9.6615, 80.0255),
    "Kalutara": (6.5854, 79.9607),
    "Kandy": (7.2906, 80.6337),
    "Kegalle": (7.2513, 80.3464),
    "Kilinochchi": (9.3803, 80.3770),
    "Kurunegala": (7.4863, 80.3647),
    "Mannar": (8.9810, 79.9044),
    "Matale": (7.4675, 80.6234),
    "Matara": (5.9549, 80.5550),
    "Monaragala": (6.8728, 81.3507),
    "Mullaitivu": (9.2671, 80.8142),
    "Nuwara Eliya": (6.9497, 80.7891),
    "Polonnaruwa": (7.9403, 81.0188),
    "Puttalam": (8.0362, 79.8283),
    "Ratnapura": (6.6828, 80.3992),
    "Trincomalee": (8.5874, 81.2152),
    "Vavuniya": (8.7514, 80.4971),
}

# Department of Immigration and Emigration: head office and regional offices (approximate).
PASSPORT_OFFICES: list[tuple[str, float, float]] = [
    ("Department of Immigration and Emigration, Battaramulla", 6.9020, 79.9180),
    ("Regional Passport Office, Kandy", 7.2930, 80.6350),
    ("Regional Passport Office, Matara", 5.9485, 80.5353),
    ("Regional Passport Office, Kurunegala", 7.4870, 80.3650),
    ("Regional Passport Office, Vavuniya", 8.7520, 80.4980),
]

# Small offsets so offices that share a district centre don't sit on one pin.
_OFFSETS: dict[str, tuple[float, float]] = {
    "grama_niladhari": (0.012, -0.010),
    "divisional_secretariat": (-0.006, 0.008),
    "registrar": (0.004, 0.014),
    "dmt_office": (-0.015, -0.012),
    "medical_centre": (0.009, 0.018),
    "police_station": (-0.010, 0.002),
}

OFFICE_LABELS: dict[str, str] = {
    "grama_niladhari": "Grama Niladhari office",
    "divisional_secretariat": "Divisional Secretariat",
    "registrar": "District Registrar",
    "passport_office": "Passport office",
    "dmt_office": "Department of Motor Traffic",
    "medical_centre": "Driving medical centre",
    "police_station": "Police station",
    "online": "Online",
}


class JourneyStop(BaseModel):
    order: int
    office_type: OfficeType
    name: str
    lat: float | None = None
    lng: float | None = None
    distance_km: float | None = None


def _km(a: tuple[float, float], b: tuple[float, float]) -> float:
    lat1, lng1, lat2, lng2 = map(radians, (*a, *b))
    h = sin((lat2 - lat1) / 2) ** 2 + cos(lat1) * cos(lat2) * sin((lng2 - lng1) / 2) ** 2
    return 6371 * 2 * asin(sqrt(h))


def district_centre(district: str) -> tuple[float, float]:
    return DISTRICT_CENTRES.get(district, DISTRICT_CENTRES["Colombo"])


def nearest_passport_office(district: str) -> tuple[str, float, float]:
    centre = district_centre(district)
    return min(PASSPORT_OFFICES, key=lambda o: _km(centre, (o[1], o[2])))


def locate_journey(district: str, steps: list[JourneyStep]) -> list[JourneyStop]:
    """Give each journey step an approximate place to go (online steps have no pin)."""
    centre = district_centre(district)
    name = district if district in DISTRICT_CENTRES else "Colombo"
    stops: list[JourneyStop] = []
    for step in steps:
        if step.office_type == "online":
            stops.append(JourneyStop(order=step.order, office_type="online", name="Online"))
            continue
        if step.office_type == "passport_office":
            label, lat, lng = nearest_passport_office(name)
        else:
            dlat, dlng = _OFFSETS.get(step.office_type, (0.0, 0.0))
            label = f"{OFFICE_LABELS[step.office_type]}, {name}"
            lat, lng = centre[0] + dlat, centre[1] + dlng
        stops.append(
            JourneyStop(
                order=step.order,
                office_type=step.office_type,
                name=label,
                lat=round(lat, 5),
                lng=round(lng, 5),
                distance_km=round(_km(centre, (lat, lng)), 1),
            )
        )
    return stops
