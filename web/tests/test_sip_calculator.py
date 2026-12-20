"""SIP / lumpsum maths is done by the app, not the model.

    cd web && python3 -m unittest tests.test_sip_calculator

Found in the 2026-12-20 retest with a real small Qwen model: "If I invest
₹10,000 every month for 15 years at 12% a year, how much will I have?" got a
formula and "use an online calculator", with no figure. Now the question is
read by markettools.parse_calc, the figure is worked out (calculate) and put in
the prompt, and sip_calculator is offered as a tool for loosely worded asks.
"""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import chatlog  # noqa: E402
import markettools as m  # noqa: E402


class Calculator(unittest.TestCase):
    def test_sip_matches_indian_sip_calculators(self):
        out = m.calculate({"monthly": 10000, "years": 15, "annual_return_pct": 12})
        self.assertEqual(out["estimatedValue"], "₹50,45,760 (₹50.46 lakh)")
        self.assertEqual(out["totalInvested"], "₹18,00,000 (₹18.00 lakh)")

    def test_lumpsum_and_both(self):
        self.assertTrue(m.calculate({"lumpsum": 500000, "years": 10, "annual_return_pct": 12})["estimatedValue"].startswith("₹15,52,924"))
        both = m.calculate({"monthly": 10000, "lumpsum": 200000, "years": 10, "annual_return_pct": 11})
        self.assertTrue(both["estimatedValue"].startswith("₹27,57,75"))

    def test_bad_input(self):
        self.assertIn("error", m.calculate({"years": 0, "annual_return_pct": 12, "monthly": 1000}))
        self.assertIn("error", m.calculate({"years": 5, "annual_return_pct": "x"}))

    def test_parse(self):
        self.assertEqual(m.parse_calc("If I invest ₹10,000 every month for 15 years at 12% a year, how much will I have?"),
                         {"years": 15.0, "annual_return_pct": 12.0, "monthly": 10000.0, "lumpsum": 0})
        self.assertEqual(m.parse_calc("I invest 5 lakh for 10 years at 12% what will I get")["lumpsum"], 500000.0)
        self.assertEqual(m.parse_calc("10k per month and 2 lakh lumpsum for 10 years at 11%")["monthly"], 10000.0)
        for q in ("What is a SIP?", "Top 10 funds by 3 year return", "worst 5 flexi cap funds over 5 years"):
            self.assertIsNone(m.parse_calc(q), q)

    def test_context_and_tool(self):
        ctx = m.context("5000 monthly SIP for 20 years at 10%")
        self.assertIn("CALCULATION FOR THIS QUESTION", ctx)
        self.assertIn("₹38,28,485", ctx)
        self.assertIn("sip_calculator", m.NAMES)
        self.assertIn("₹50,45,760", m.run("sip_calculator", {"monthly": 10000, "years": 15, "annual_return_pct": 12})["estimatedValue"])
        self.assertIn("SIP calculator", chatlog.source_line("m", [{"name": "sip_calculator"}]))
        self.assertNotIn("NJ records", chatlog.source_line("m", [{"name": "sip_calculator"}]))


if __name__ == "__main__":
    unittest.main()


class CalcSourceLine(unittest.TestCase):
    def test_source_names_calculator(self):
        import chatlog
        self.assertIn("SIP calculator (given in the prompt)", chatlog.source_line("m", [], False, "calc"))
        self.assertNotIn("AMFI", chatlog.source_line("m", [], False, "calc"))
