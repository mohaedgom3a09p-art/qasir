from app.ratelimit import RateLimiter


def test_allows_up_to_the_limit():
    limiter = RateLimiter(limit=3, window_seconds=60)
    assert [limiter.allow("ip") for _ in range(3)] == [True, True, True]


def test_blocks_past_the_limit():
    limiter = RateLimiter(limit=2, window_seconds=60)
    limiter.allow("ip")
    limiter.allow("ip")
    assert limiter.allow("ip") is False


def test_keys_are_isolated():
    limiter = RateLimiter(limit=1, window_seconds=60)
    assert limiter.allow("a") is True
    assert limiter.allow("b") is True


def test_remaining_counts_down():
    limiter = RateLimiter(limit=3, window_seconds=60)
    limiter.allow("ip")
    assert limiter.remaining("ip") == 2


def test_zero_limit_disables_the_guard():
    limiter = RateLimiter(limit=0, window_seconds=60)
    assert all(limiter.allow("ip") for _ in range(50))


def test_reset_clears_history():
    limiter = RateLimiter(limit=1, window_seconds=60)
    limiter.allow("ip")
    assert limiter.allow("ip") is False
    limiter.reset()
    assert limiter.allow("ip") is True


def test_retry_after_is_positive_when_blocked():
    limiter = RateLimiter(limit=1, window_seconds=60)
    limiter.allow("ip")
    limiter.allow("ip")
    assert limiter.retry_after("ip") > 0
