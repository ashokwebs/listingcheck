import pytest


@pytest.fixture(autouse=True)
def no_language_model(monkeypatch):
    """Tests never use a real key or the network."""
    for name in ("LISTINGCHECK_PROVIDER", "LISTINGCHECK_MODEL", "LISTINGCHECK_API_KEY"):
        monkeypatch.delenv(name, raising=False)


@pytest.fixture
def model_settings(monkeypatch):
    monkeypatch.setenv("LISTINGCHECK_PROVIDER", "groq")
    monkeypatch.setenv("LISTINGCHECK_MODEL", "made-up-model")
    monkeypatch.setenv("LISTINGCHECK_API_KEY", "made-up-key")
