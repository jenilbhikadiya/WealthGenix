"""SIP / lumpsum maths is done by the app, not the model.

    cd web && python3 -m unittest shared/tests/test_sip_calculator.py

Found in the 2026-12-20 retest with a real small Qwen model: "If I invest
₹10,000 every month for 15 years at 12% a year, how much will I have?" got a
formula and "use an online calculator", with no figure. Now the question is
read by markettools.parse_calc, the figure is worked out (calculate) and put in
the prompt, and sip_calculator is offered as a tool for loosely worded asks.
"""
import sys
import unittest
from pathlib import Path

sys.path[:0] = [str(Path(__file__).resolve().parents[2] / d) for d in ("shared/server", "general")]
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


class GoalSip(unittest.TestCase):
    """2026-12-21 retest: "mujhe 5 saal me ghar ke liye 20 lakh chahiye, kitna SIP karu?"
    got "₹16,666 a month" (20 lakh / 60, no growth) and "₹10,000,000 invested"."""

    def test_goal_maths(self):
        out = m.calculate({"target_amount": 2000000, "years": 5, "annual_return_pct": 12})
        self.assertEqual(out["monthlySipNeeded"], "₹24,246")
        self.assertTrue(out["orLumpsumToday"].startswith("₹11,34,85"))

    def test_goal_questions_are_read(self):
        g = m.parse_goal("mujhe 5 saal me ghar ke liye 20 lakh chahiye, kitna SIP karu?")
        self.assertEqual([x["annual_return_pct"] for x in g], [8.0, 10.0, 12.0])  # no return given: three
        self.assertEqual(g[0]["target_amount"], 2000000)
        g = m.parse_goal("I need 1 crore in 15 years at 12%, how much SIP do I need?")
        self.assertEqual(g, [{"target_amount": 1e7, "years": 15.0, "annual_return_pct": 12.0}])
        self.assertIsNone(m.parse_goal("If I invest 10000 a month for 15 years at 12%, how much will I have?"))
        ctx = m.context("I want 50 lakh for my daughter's education in 12 years, how much should I invest monthly?")
        self.assertIn("monthlySipNeeded", ctx)

    def test_foreign_question_gets_no_indian_ranking(self):
        self.assertEqual(m.context("What is the best US index fund?", india=False), "")


if __name__ == "__main__":
    unittest.main()


class CalcSourceLine(unittest.TestCase):
    def test_source_names_calculator(self):
        import chatlog
        self.assertIn("SIP calculator (given in the prompt)", chatlog.source_line("m", [], False, "calc"))
        self.assertNotIn("AMFI", chatlog.source_line("m", [], False, "calc"))
