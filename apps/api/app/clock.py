from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Optional

SPEEDS = (1, 10, 60, 1440)


def parse_timestamp(value: str) -> datetime:
    format_string = "%Y-%m-%dT%H:%M:%S.%f%z" if "." in value else "%Y-%m-%dT%H:%M:%S%z"
    return datetime.strptime(value, format_string)


class StaleRevision(ValueError):
    pass


@dataclass(frozen=True)
class RunClock:
    real_anchor: datetime
    virtual_anchor: datetime
    revision: int = 0
    speed: int = 1
    running: bool = True

    def __post_init__(self) -> None:
        if self.real_anchor.utcoffset() is None or self.virtual_anchor.utcoffset() is None:
            raise ValueError("Clock anchors must include time zones.")
        if self.speed not in SPEEDS:
            raise ValueError("Unsupported simulation speed.")

    def virtual_time(self, now: datetime) -> datetime:
        elapsed = max(now - self.real_anchor, timedelta())
        if self.running:
            return self.virtual_anchor + elapsed * self.speed
        return self.virtual_anchor

    def transition(
        self,
        now: datetime,
        *,
        expected_revision: int,
        speed: Optional[int] = None,
        running: Optional[bool] = None,
    ) -> "RunClock":
        if expected_revision != self.revision:
            raise StaleRevision("The run clock changed. Refresh and retry.")
        return RunClock(
            real_anchor=max(now, self.real_anchor),
            virtual_anchor=self.virtual_time(now),
            revision=self.revision + 1,
            speed=self.speed if speed is None else speed,
            running=self.running if running is None else running,
        )
