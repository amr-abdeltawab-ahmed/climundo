from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

Scenario = Literal["observed", "ssp245", "ssp370"]
Period = Literal[
    "annual", "djf", "mam", "jja", "son", "1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11", "12"
]  # noqa: E501
Year = Annotated[int, Field(ge=1800, le=2300)]
Code = Annotated[str, Field(max_length=16)]


class Filters(BaseModel):
    model_config = ConfigDict(extra="forbid")

    parameter: Code
    period: Period = "annual"
    change: bool = False
    baseline_from: Year = 1995
    baseline_to: Year = 2014

    @model_validator(mode="after")
    def ordered(self):
        first, last = getattr(self, "year_from", None), getattr(self, "year_to", None)
        if self.baseline_from > self.baseline_to or (first and last and first > last):
            raise ValueError("the first year is after the last")
        return self


class MapQuery(Filters):
    scenario: Scenario = "observed"
    year_from: Year | None = Field(None, alias="from")
    year_to: Year | None = Field(None, alias="to")


class FactsQuery(MapQuery):
    region: list[Code] = Field(["EG"], max_length=4)


class SeriesQuery(Filters):
    region: list[Code] = Field(["EG"], max_length=4)
    scenario: list[Scenario] = ["observed", "ssp245", "ssp370"]
    year_from: Year | None = Field(None, alias="from")
    year_to: Year | None = Field(None, alias="to")


class CsvQuery(SeriesQuery):
    region: list[Code] = Field([], max_length=40)  # empty means every region


class Geometry(BaseModel):
    model_config = ConfigDict(extra="forbid")

    type: Literal["Point", "Polygon"]
    coordinates: list

    @model_validator(mode="after")
    def positions(self):
        """A point, or closed rings with at most 200 vertices in all."""
        rings = [[self.coordinates]] if self.type == "Point" else self.coordinates
        vertices = 0
        for ring in rings:
            if not isinstance(ring, list):
                raise ValueError("not a ring")
            for position in ring:
                if not (
                    isinstance(position, list)
                    and len(position) == 2
                    and all(type(v) in (int, float) for v in position)
                    and -180 <= position[0] <= 180
                    and -90 <= position[1] <= 90
                ):
                    raise ValueError("a position is [longitude, latitude]")
            if self.type == "Polygon" and (len(ring) < 4 or ring[0] != ring[-1]):
                raise ValueError("a ring needs three corners and must be closed")
            vertices += len(ring) - (self.type == "Polygon")
        if not 1 <= vertices <= 200:
            raise ValueError("a shape has 1 to 200 vertices")
        return self


class AreaRequest(MapQuery):
    geometry: Geometry
