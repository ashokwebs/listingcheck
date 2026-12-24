from app.models import Fact
from app.verify import verify_facts

LISTING = "Role: Web Intern\nStipend: Rs 5,000 per month"


def test_true_quote_is_kept_with_its_position():
    kept, dropped = verify_facts([Fact(field="pay", value="Rs 5,000", quote="Stipend: Rs 5,000 per month")], LISTING)
    assert dropped == 0
    assert LISTING[kept[0].start : kept[0].end] == "Stipend: Rs 5,000 per month"


def test_made_up_quote_is_dropped():
    assert verify_facts([Fact(field="fee", value="Rs 999", quote="Pay Rs 999", source="model")], LISTING) == ([], 1)


def test_made_up_value_on_a_true_quote_is_dropped():
    fact = Fact(field="pay", value="Rs 50,000", quote="Stipend: Rs 5,000 per month", source="model")
    assert verify_facts([fact], LISTING) == ([], 1)


def test_empty_quote_is_dropped():
    assert verify_facts([Fact(field="fee", value="", quote=" ", source="model")], LISTING) == ([], 1)
