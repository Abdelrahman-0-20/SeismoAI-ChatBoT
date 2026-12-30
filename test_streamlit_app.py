from streamlit.testing.v1 import AppTest


def test_app_renders_without_exception():
    at = AppTest.from_file("streamlit_app.py", default_timeout=120)
    at.run()
    assert at.exception[0] is None


def test_app_answer_shows_citation():
    at = AppTest.from_file("streamlit_app.py", default_timeout=120)
    at.run()
    at.text_input[0].set_value("What are the soft checks in data validation?")
    at.run()
    assert at.exception[0] is None
    assert any("METHODOLOGY" in m.value or "ARCHITECTURE" in m.value for m in at.markdown)
