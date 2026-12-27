import threading
import time


class RateLimiter:
    def __init__(self, limit, window_seconds):
        self.limit = limit
        self.window = window_seconds
        self._hits = {}
        self._lock = threading.Lock()

    def allow(self, key):
        if self.limit <= 0:
            return True
        moment = time.monotonic()
        with self._lock:
            recent = [stamp for stamp in self._hits.get(key, []) if moment - stamp < self.window]
            if len(recent) >= self.limit:
                self._hits[key] = recent
                return False
            recent.append(moment)
            self._hits[key] = recent
            return True

    def remaining(self, key):
        if self.limit <= 0:
            return self.limit
        moment = time.monotonic()
        with self._lock:
            recent = [stamp for stamp in self._hits.get(key, []) if moment - stamp < self.window]
            return max(0, self.limit - len(recent))

    def retry_after(self, key):
        with self._lock:
            stamps = self._hits.get(key, [])
            if not stamps:
                return 0
            moment = time.monotonic()
            oldest = min(stamps)
            return max(0, int(self.window - (moment - oldest)) + 1)

    def reset(self):
        with self._lock:
            self._hits.clear()
