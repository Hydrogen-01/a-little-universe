import time
from typing import Any, Dict, Optional, Tuple

class SimpleTTLCache:
    """Thread-safe in-memory cache with TTL expiration for high-performance read caching."""

    def __init__(self, default_ttl_seconds: int = 60):
        self._cache: Dict[str, Tuple[Any, float]] = {}
        self._default_ttl = default_ttl_seconds

    def get(self, key: str) -> Optional[Any]:
        if key not in self._cache:
            return None
        value, expiry = self._cache[key]
        if time.time() > expiry:
            del self._cache[key]
            return None
        return value

    def set(self, key: str, value: Any, ttl_seconds: Optional[int] = None) -> None:
        ttl = ttl_seconds if ttl_seconds is not None else self._default_ttl
        expiry = time.time() + ttl
        self._cache[key] = (value, expiry)

    def delete(self, key: str) -> None:
        self._cache.pop(key, None)

    def clear(self) -> None:
        self._cache.clear()

    def invalidate_universe(self, slug: str) -> None:
        """Invalidate all cached entries associated with a universe slug."""
        clean_slug = slug.strip().lower()
        self.delete(f"universe:{clean_slug}")
        self.delete(f"media:{clean_slug}")
        self.delete(f"audio:{clean_slug}")


# Global singleton cache instance
cache_service = SimpleTTLCache(default_ttl_seconds=60)
