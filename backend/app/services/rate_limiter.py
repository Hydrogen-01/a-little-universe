"""In-Memory Sliding-Window Rate Limiter.

Provides lightweight, thread-safe request throttling per client IP
without introducing external dependencies or background workers.
"""

import time
import threading
from typing import Dict, List, Tuple
from fastapi import Request


class InMemoryRateLimiter:
    """Sliding-window in-memory rate limiter with automatic entry eviction."""

    def __init__(self, cleanup_interval_seconds: int = 300):
        self._lock = threading.Lock()
        self._records: Dict[str, List[float]] = {}
        self._last_cleanup = time.time()
        self._cleanup_interval = cleanup_interval_seconds

    def is_allowed(
        self, key: str, max_requests: int = 10, window_seconds: int = 60
    ) -> Tuple[bool, int]:
        """Check whether a request for `key` is allowed within `window_seconds`.
        
        Returns:
            Tuple[bool, int]: (allowed, retry_after_seconds)
        """
        now = time.time()
        window_start = now - window_seconds

        with self._lock:
            # Periodic lazy cleanup of stale keys
            if now - self._last_cleanup > self._cleanup_interval:
                self._evict_stale_records(now)

            timestamps = self._records.setdefault(key, [])
            # Filter timestamps outside the active window
            active_timestamps = [t for t in timestamps if t > window_start]
            self._records[key] = active_timestamps

            if len(active_timestamps) >= max_requests:
                # Oldest timestamp in window determines remaining wait time
                oldest_in_window = active_timestamps[0]
                retry_after = max(1, int(oldest_in_window + window_seconds - now))
                return False, retry_after

            # Record this attempt
            active_timestamps.append(now)
            return True, 0

    def _evict_stale_records(self, now: float) -> None:
        """Evict records with no active timestamps across a generous 1-hour window."""
        stale_threshold = now - 3600
        keys_to_delete = [
            k for k, v in self._records.items()
            if not v or max(v) < stale_threshold
        ]
        for k in keys_to_delete:
            del self._records[k]
        self._last_cleanup = now

    def reset(self) -> None:
        """Clear all rate limit tracking records (useful in tests)."""
        with self._lock:
            self._records.clear()
            self._last_cleanup = time.time()


# Global singleton instance for wish submissions
wish_rate_limiter = InMemoryRateLimiter()


def get_client_ip(request: Request) -> str:
    """Extract client IP from request, honoring X-Forwarded-For if behind a proxy."""
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        # Take the leftmost untrusted client IP
        return forwarded.split(",")[0].strip()
    if request.client:
        return request.client.host
    return "127.0.0.1"
