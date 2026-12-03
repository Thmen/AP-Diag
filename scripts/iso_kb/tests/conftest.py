import pytest

from iso_kb.store import Store


@pytest.fixture(scope="session")
def store() -> Store:
    """The committed viewer datasets (viewer/public/data)."""
    return Store()
