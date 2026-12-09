"""Generate demo CAS-style portfolio statements for the NJ WealthGenix upload.

All investors, PANs, folios, ARNs (except NJ's demo ARN-0155) and fund ISINs are
fictional. Every page is marked SAMPLE. Run: python3 demo-document/generate.py
Needs reportlab and pypdf.
"""
import datetime as dt, io, os, zipfile
from reportlab.lib.pagesizes import A4
from reportlab.lib import colors
from reportlab.pdfgen import canvas
from pypdf import PdfReader, PdfWriter

OUT = os.path.dirname(os.path.abspath(__file__))
AS_OF = dt.date(2026, 12, 5)
NAVY, TEAL, GREY = colors.HexColor("#0B2545"), colors.HexColor("#13838F"), colors.HexColor("#5C6B7A")


def d(x): return x.strftime("%d-%b-%Y")


def inr(x, dec=2):
    neg, x = x < 0, abs(x)
    s = f"{x:.{dec}f}"
    whole, frac = (s.split(".") + [""])[:2]
    if len(whole) > 3:
        head, tail = whole[:-3], whole[-3:]
        parts = []
        while len(head) > 2: parts.insert(0, head[-2:]); head = head[:-2]
        if head: parts.insert(0, head)
        whole = ",".join(parts + [tail])
    return ("-" if neg else "") + whole + ("." + frac if dec else "")


def add_months(day, n):
    m = day.month - 1 + n
    y, m = day.year + m // 12, m % 12 + 1
    return dt.date(y, m, min(day.day, 28))


def transactions(invested, value, start, lump_share):
    """Lumpsum on `start` then monthly SIPs to AS_OF; NAV path solved so the
    closing units x closing NAV equals `value`."""
    months = []
    t = start
    while t <= AS_OF: months.append(t); t = add_months(t, 1)
    lump = round(invested * lump_share, -3)
    sip = round((invested - lump) / max(1, len(months) - 1), 0) if lump_share < 1 else 0
    amts = [lump] + [sip] * (len(months) - 1) if lump_share < 1 else [invested]
    if lump_share >= 1: months = months[:1]
    amts[-1] += invested - sum(amts)
    nav0 = 18 + (int(invested) // 1000 % 70)
    yrs = lambda day: (day - start).days / 365.25
    T = yrs(AS_OF)
    lo, hi = -0.5, 1.0
    for _ in range(80):
        g = (lo + hi) / 2
        units = sum(a / (nav0 * (1 + g) ** yrs(m)) for a, m in zip(amts, months))
        implied = value / units
        if implied > nav0 * (1 + g) ** T: lo = g
        else: hi = g
    rows, bal = [], 0.0
    for i, (a, m) in enumerate(zip(amts, months)):
        nav = round(nav0 * (1 + g) ** yrs(m), 4)
        u = round(a / nav, 3); bal += u
        kind = "Purchase" if i == 0 and lump_share < 1 else ("Purchase" if lump_share >= 1 else "SIP Purchase - Instalment %d" % i)
        rows.append((d(m), kind, a, u, nav, bal))
    close_nav = round(value / bal, 4)
    return rows, bal, close_nav


class Doc:
    def __init__(self, title, registrar, period_from):
        self.buf = io.BytesIO()
        self.c = canvas.Canvas(self.buf, pagesize=A4)
        self.c.setTitle(title); self.c.setAuthor("NJ WealthGenix demo generator"); self.c.setSubject("SAMPLE statement - fictional data")
        self.title, self.registrar, self.period_from = title, registrar, period_from
        self.page = 0
        self.new_page()

    def new_page(self):
        if self.page: self.footer(); self.c.showPage()
        self.page += 1
        c, W, H = self.c, *A4
        # watermark (origin kept clear of other text rows)
        c.saveState(); c.setFillColor(colors.Color(0.85, 0.2, 0.2, alpha=0.10)); c.setFont("Helvetica-Bold", 90)
        c.translate(95, 47); c.rotate(38); c.drawString(0, 0, "SAMPLE"); c.restoreState()
        c.setFillColor(NAVY); c.rect(0, H - 62, W, 62, fill=1, stroke=0)
        c.setFillColor(colors.white); c.setFont("Helvetica-Bold", 13); c.drawString(36, H - 28, self.title)
        c.setFont("Helvetica", 8.5); c.drawString(36, H - 44, f"{self.registrar}  |  {d(self.period_from)} To {d(AS_OF)}")
        c.setFillColor(colors.HexColor("#FFD166")); c.setFont("Helvetica-Bold", 8.5)
        c.drawRightString(W - 36, H - 44, "SAMPLE - demo data, not a real statement")
        self.y = H - 84

    def footer(self):
        c = self.c; c.setFont("Helvetica", 7); c.setFillColor(GREY)
        c.drawString(36, 20, "Fictional investor generated for the NJ WealthGenix hackathon demo. Names, PAN, folios and ISINs are made up.")
        c.drawRightString(A4[0] - 36, 20, f"Page {self.page}")

    def need(self, h):
        if self.y - h < 70: self.new_page()

    def text(self, s, x=36, size=8.5, bold=False, color=colors.black, gap=12):
        self.need(gap); c = self.c
        c.setFont("Helvetica-Bold" if bold else "Helvetica", size); c.setFillColor(color); c.drawString(x, self.y, s)
        self.y -= gap

    def row(self, cols, size=8, bold=False, color=colors.black, gap=11):
        """cols: list of (x, text, align)"""
        self.need(gap); c = self.c
        c.setFont("Helvetica-Bold" if bold else "Helvetica", size); c.setFillColor(color)
        for x, s, al in cols:
            (c.drawRightString if al == "r" else c.drawString)(x, self.y, s)
        self.y -= gap

    def rule(self, color=TEAL, gap=8):
        self.need(gap); self.c.setStrokeColor(color); self.c.setLineWidth(0.6)
        self.c.line(36, self.y + 4, A4[0] - 36, self.y + 4); self.y -= gap

    def investor(self, p):
        self.text(f"Email Id: {p['email']}   Mobile: {p['mobile']}", color=GREY)
        self.text(p["name"].upper(), size=11, bold=True, gap=14)
        self.text(p["address"], color=GREY)
        self.text(f"PAN: {p['pan']}   KYC: OK   PAN: OK", bold=True, gap=16)
        self.rule()

    def save(self, path, password):
        self.footer(); self.c.save()
        r = PdfReader(io.BytesIO(self.buf.getvalue())); w = PdfWriter()
        for pg in r.pages: w.add_page(pg)
        w.add_metadata({"/Title": self.title, "/Subject": "SAMPLE statement - fictional data"})
        if password: w.encrypt(user_password=password, owner_password=password + "-owner", algorithm="AES-128")
        with open(path, "wb") as f: w.write(f)
        return path


def mf_section(doc, funds):
    """funds: dicts with amc, folio, code, name, plan, isin, arn, invested, value, start, lump"""
    # Summary
    doc.text("PORTFOLIO SUMMARY", bold=True, color=TEAL, gap=13)
    doc.row([(36, "Mutual Fund", "l"), (420, "Cost Value (INR)", "r"), (555, "Current Value (INR)", "r")], bold=True)
    for f in funds:
        doc.row([(36, f["amc"], "l"), (420, inr(f["invested"]), "r"), (555, inr(f["value"]), "r")])
    doc.row([(36, "Total", "l"), (420, inr(sum(f["invested"] for f in funds)), "r"), (555, inr(sum(f["value"] for f in funds)), "r")], bold=True, gap=16)
    doc.rule()
    for f in funds:
        rows, units, nav = transactions(f["invested"], f["value"], f["start"], f.get("lump", 0.4))
        doc.need(80)
        doc.text(f["amc"], size=10, bold=True, color=NAVY, gap=13)
        doc.text(f"Folio No: {f['folio']}   KYC: OK   PAN: OK", color=GREY)
        doc.text(f"{f['code']}-{f['name']} - {f['plan']} - Growth (Non-Demat) - ISIN: {f['isin']}(Advisor: {f['arn']}) Registrar : {f['rta']}", size=7.8, bold=True, gap=12)
        doc.text("Opening Unit Balance: 0.000", color=GREY)
        doc.row([(36, "Date", "l"), (110, "Transaction", "l"), (370, "Amount (INR)", "r"), (430, "Units", "r"), (490, "NAV (INR)", "r"), (555, "Unit Balance", "r")], bold=True, color=GREY)
        for (dd, kind, a, u, n, b) in rows:
            doc.row([(36, dd, "l"), (110, kind, "l"), (370, inr(a), "r"), (430, inr(u, 3), "r"), (490, inr(n, 4), "r"), (555, inr(b, 3), "r")], size=7.5, gap=10)
        doc.need(34)
        doc.text(f"Closing Unit Balance: {inr(units, 3)}   NAV on {d(AS_OF)}: INR {inr(nav, 4)}   Total Cost Value: {inr(f['invested'])}", size=8, bold=True)
        doc.text(f"Market Value on {d(AS_OF)}: INR {inr(f['value'])}", size=8, bold=True, gap=18)
        doc.rule(colors.HexColor("#D5DDE5"))


def demat_section(doc, dp, rows):
    doc.text(dp["title"], size=10, bold=True, color=NAVY, gap=13)
    doc.text(f"DP ID: {dp['dpid']}   Client ID: {dp['client']}   Holding statement as on {d(AS_OF)}", color=GREY, gap=14)
    doc.row([(36, "ISIN", "l"), (110, "Security", "l"), (360, "Quantity", "r"), (420, "Price", "r"), (490, "Value", "r"), (555, "Cost", "r")], bold=True, color=GREY)
    for isin, name, qty, price, cost in rows:
        doc.row([(36, isin, "l"), (110, name, "l"), (360, str(qty), "r"), (420, inr(price), "r"), (490, inr(qty * price), "r"), (555, inr(cost), "r")], size=7.8)
    doc.text(f"Total demat value: INR {inr(sum(q * p for _, _, q, p, _ in rows))}", bold=True, gap=16)
    doc.rule()


def disclaimer(doc):
    doc.need(40)
    doc.text("This is a SAMPLE statement made for a product demo. It is not issued by any registrar or depository", size=7, color=GREY, gap=9)
    doc.text("and does not describe any real person or holding. Fund names, ISINs and folio numbers are fictional.", size=7, color=GREY, gap=9)


# ------------------------------------------------------------------ investors
RIYA = dict(name="Riya Kapoor", pan="AKRPK3210R", email="riya.kapoor@example.com", mobile="+91 90000 11111",
            address="B-404, Demo Heights, Vesu, Surat 395007")
ARJUN = dict(name="Arjun Desai", pan="BJDPD4521A", email="arjun.desai@example.com", mobile="+91 90000 22222",
             address="7, Sample Park Society, Andheri West, Mumbai 400053")
VIKRAM = dict(name="Vikram Shah", pan="CVSPS6789K", email="vikram.shah@example.com", mobile="+91 90000 33333",
              address="21, Example Bungalows, Adajan, Surat 395009")
MEERA = dict(name="Meera Nair", pan="DMNPN2468M", email="meera.nair@example.com", mobile="+91 90000 44444",
             address="304, Placeholder Residency, Indiranagar, Bengaluru 560038")

S3 = dt.date(2023, 12, 8)  # ~3 years before AS_OF
S2 = dt.date(2024, 12, 6)


def riya():
    doc = Doc("Consolidated Account Statement", "CAMS + KFintech", S3)
    doc.investor(RIYA)
    mf_section(doc, [
        dict(amc="Apex Mutual Fund", folio="40318872 / 12", code="APX104", name="Apex Bluechip Fund", plan="Regular Plan", isin="INF000A01RK1", arn="ARN-204517", rta="CAMS", invested=350000, value=432000, start=S3),
        dict(amc="Horizon Mutual Fund", folio="7710294 / 0", code="HZN220", name="Horizon Large Cap Fund", plan="Regular Plan", isin="INF000H01RK2", arn="ARN-204517", rta="KFINTECH", invested=300000, value=362000, start=S3),
        dict(amc="Summit Mutual Fund", folio="91028844", code="SMT221", name="Summit Top 100 Fund", plan="Regular Plan", isin="INF000S01RK3", arn="ARN-318820", rta="CAMS", invested=250000, value=296000, start=S3),
        dict(amc="Zenith Mutual Fund", folio="5520917 / 3", code="ZNT310", name="Zenith Value Fund", plan="Regular Plan", isin="INF000Z01RK4", arn="ARN-318820", rta="KFINTECH", invested=200000, value=211000, start=S3),
        dict(amc="Pinnacle Mutual Fund", folio="2290413", code="PNC415", name="Pinnacle Small Cap Fund", plan="Direct Plan", isin="INF000P01RK5", arn="DIRECT", rta="CAMS", invested=150000, value=228000, start=S3),
    ])
    disclaimer(doc)
    return doc.save(os.path.join(OUT, "riya-kapoor-cas.pdf"), RIYA["pan"])


def arjun():
    doc = Doc("Consolidated Account Statement", "CAMS + KFintech", S3)
    doc.investor(ARJUN)
    mf_section(doc, [
        dict(amc="NJ Mutual Fund", folio="1200561 / 0", code="NJF001", name="NJ Flexi Cap Fund", plan="Regular Plan", isin="INF0NJ001AD1", arn="ARN-0155", rta="KFINTECH", invested=1200000, value=1780000, start=S3),
        dict(amc="NJ Mutual Fund", folio="1200561 / 0", code="NJE003", name="NJ ELSS Tax Saver Scheme", plan="Regular Plan", isin="INF0NJ003AD3", arn="ARN-0155", rta="KFINTECH", invested=450000, value=690000, start=S3),
        dict(amc="NJ Mutual Fund", folio="1200561 / 0", code="NJB002", name="NJ Balanced Advantage Fund", plan="Regular Plan", isin="INF0NJ002AD2", arn="ARN-0155", rta="KFINTECH", invested=800000, value=1030000, start=S3),
        dict(amc="NJ Mutual Fund", folio="1200561 / 0", code="NJA004", name="NJ Arbitrage Fund", plan="Regular Plan", isin="INF0NJ004AD4", arn="ARN-0155", rta="KFINTECH", invested=400000, value=455000, start=S2, lump=1),
    ])
    disclaimer(doc)
    return doc.save(os.path.join(OUT, "arjun-desai-cas.pdf"), ARJUN["pan"])


def vikram():
    doc = Doc("Consolidated Account Statement (Mutual Funds + Demat)", "CAMS + KFintech + NSDL", S3)
    doc.investor(VIKRAM)
    mf_section(doc, [
        dict(amc="Apex Mutual Fund", folio="40377120 / 4", code="APX104", name="Apex Bluechip Fund", plan="Regular Plan", isin="INF000A01RK1", arn="ARN-441902", rta="CAMS", invested=500000, value=610000, start=S3),
        dict(amc="Harbor Mutual Fund", folio="6650231", code="HRB118", name="Harbor Balanced Advantage Fund", plan="Regular Plan", isin="INF000B01VS6", arn="ARN-441902", rta="KFINTECH", invested=400000, value=468000, start=S3),
    ])
    demat_section(doc, dict(title="NSDL Demat Account - Equities, Bonds and Gold", dpid="IN300999", client="10456721"), [
        ("INE040A01034", "HDFC BANK LIMITED", 400, 2050.00, 600000.00),
        ("INE002A01018", "RELIANCE INDUSTRIES LIMITED", 150, 1480.00, 195000.00),
        ("INE154A01025", "ITC LIMITED", 500, 412.00, 190000.00),
        ("INE000G01027", "SOVEREIGN GOLD BOND 2032", 40, 10500.00, 300000.00),
        ("INE000N01AB5", "9.10% SUNRISE FINANCE NCD 2028", 400, 1012.50, 400000.00),
    ])
    disclaimer(doc)
    return doc.save(os.path.join(OUT, "vikram-shah-multi-asset-cas.pdf"), VIKRAM["pan"])


def meera_bundle():
    tmp = []
    doc = Doc("Consolidated Account Statement", "CAMS", S3)
    doc.investor(MEERA)
    mf_section(doc, [
        dict(amc="NJ Mutual Fund", folio="1388014 / 0", code="NJF001", name="NJ Flexi Cap Fund", plan="Regular Plan", isin="INF0NJ001AD1", arn="ARN-0155", rta="CAMS", invested=400000, value=560000, start=S3),
        dict(amc="Vertex Mutual Fund", folio="8841207", code="VTX512", name="Vertex Midcap Opportunities", plan="Regular Plan", isin="INF000V01MN7", arn="ARN-552019", rta="CAMS", invested=300000, value=470000, start=S3),
        dict(amc="Atlas Mutual Fund", folio="3302195 / 1", code="ATL207", name="Atlas Infrastructure Fund", plan="Regular Plan", isin="INF000T01MN8", arn="ARN-552019", rta="CAMS", invested=250000, value=268000, start=S3),
    ])
    disclaimer(doc)
    tmp.append(doc.save(os.path.join(OUT, "_meera-cams.pdf"), MEERA["pan"]))
    doc = Doc("Consolidated Account Statement", "KFintech", S3)
    doc.investor(MEERA)
    mf_section(doc, [
        dict(amc="Crest Mutual Fund", folio="2019934", code="CRS330", name="Crest Tax Saver Fund", plan="Regular Plan", isin="INF000C01MN9", arn="ARN-552019", rta="KFINTECH", invested=150000, value=186000, start=S3),
        dict(amc="Meridian Mutual Fund", folio="9910542 / 2", code="MRD140", name="Meridian Corporate Bond Fund", plan="Regular Plan", isin="INF000M01MP1", arn="ARN-552019", rta="KFINTECH", invested=300000, value=352000, start=S3, lump=1),
    ])
    disclaimer(doc)
    tmp.append(doc.save(os.path.join(OUT, "_meera-kfintech.pdf"), MEERA["pan"]))
    doc = Doc("CDSL Consolidated Account Statement", "CDSL", S3)
    doc.investor(MEERA)
    demat_section(doc, dict(title="CDSL Demat Account - Holdings", dpid="12081600", client="00429317"), [
        ("INE009A01021", "INFOSYS LIMITED", 120, 1610.00, 168000.00),
        ("INE000G01035", "SOVEREIGN GOLD BOND 2033", 15, 10500.00, 98000.00),
    ])
    disclaimer(doc)
    tmp.append(doc.save(os.path.join(OUT, "_meera-cdsl.pdf"), MEERA["pan"]))
    names = ["meera-nair-cams-cas.pdf", "meera-nair-kfintech-cas.pdf", "meera-nair-cdsl-cas.pdf"]
    zp = os.path.join(OUT, "meera-nair-statements.zip")
    with zipfile.ZipFile(zp, "w", zipfile.ZIP_DEFLATED) as z:
        for src, nm in zip(tmp, names): z.write(src, nm)
    for src in tmp: os.remove(src)
    return zp


if __name__ == "__main__":
    for fn in (riya, arjun, vikram, meera_bundle): print(fn())
