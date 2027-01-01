"""A stand-in for MF Central, for tests only: the same token, encryption and signature
steps as mfcentral.py expects, with throw-away keys and one invented investor.

    python3 tests/mock_mfc.py PORT FOLDER    # writes FOLDER/private.njl and FOLDER/public.njl
"""
import base64
import json
import os
import sys
import urllib.parse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import mfcentral as m  # noqa: E402
from cryptography.hazmat.primitives.asymmetric import rsa  # noqa: E402

PAN, MOBILE, OTP = "ABCDE1234F", "9825012345", "482913"
SETTINGS = {"XRAY_MFC_CLIENT_ID": "test-client", "XRAY_MFC_CLIENT_SECRET": "test:secret+/=", "XRAY_MFC_USERNAME": "test user",
            "XRAY_MFC_PASSWORD": "p&ss=word", "XRAY_MFC_ENCRYPTION_KEY": "test-key", "XRAY_MFC_AES_IV": "0123456789abcdef"}


def write_keys(folder):
    """A new key pair in the JWKS layout of NJ's .njl files; returns the settings to use."""
    k = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    n = k.private_numbers()
    b = lambda v: m.b64u(v.to_bytes((v.bit_length() + 7) // 8, "big"))  # noqa: E731
    pub = {"kty": "RSA", "use": "sig", "kid": "test-kid", "n": b(n.public_numbers.n), "e": b(n.public_numbers.e)}
    prv = {**pub, "d": b(n.d), "p": b(n.p), "q": b(n.q), "dp": b(n.dmp1), "dq": b(n.dmq1), "qi": b(n.iqmp)}
    out = dict(SETTINGS)
    for name, key in (("public", pub), ("private", prv)):
        p = Path(folder) / f"{name}.njl"
        p.write_text(json.dumps({"keys": [key]}))
        out[f"XRAY_MFC_{name.upper()}_KEY_FILE"] = str(p)
    return out


def row(folio, isin, name, units, nav, cost, arn=""):
    return {"amcName": name.split()[0], "folio": folio, "scheme": isin[-4:], "schemeName": name, "isin": isin, "brokerCode": arn,
            "closingBalance": str(units), "nav": str(nav), "marketValue": f"{units * nav:.2f}", "costValue": str(cost), "lastNavDate": "31-DEC-2026"}


def trx(folio, isin, day, amount, units, what="Purchase"):
    return {"folio": folio, "scheme": isin[-4:], "isin": isin, "trxnDate": day, "trxnDesc": what, "trxnAmount": str(amount), "trxnUnits": str(units)}


A, B = "INF879O01027", "INF179K01UT0"  # real ISINs of real schemes, so the AMFI match can be tried
DOCUMENT = {"reqId": 77, "pan": PAN, "data": [{
    "dtSummary": [row("11/1", A, "Parag Parikh Flexi Cap Fund - Direct Plan - Growth", 1000, 90, 60000, "ARN-0155"),
                  row("11/2", A, "Parag Parikh Flexi Cap Fund - Direct Plan - Growth", 500, 90, 40000, "ARN-0155"),
                  row("22/1", B, "HDFC Flexi Cap Fund - Direct Plan - Growth", 50, 2000, 80000),
                  row("33/1", "INF000000001", "Sold Fund", 0, 10, 0)],
    "dtTransaction": [trx("11/1", A, "01-JAN-2022", 60000, 1000), trx("11/2", A, "01-JAN-2024", 40000, 500),
                      trx("22/1", B, "31-DEC-2024", 75000, 48), trx("22/1", B, "", 0, 0),
                      trx("22/1", B, "20-DEC-2026", 5000, 2, "SIP Purchase - Instalment 24")]}]}


class Mfc(BaseHTTPRequestHandler):
    calls, waits, mode, tokens = [], 0, "ok", 0

    def log_message(self, *a):
        pass

    def out(self, status, j):
        raw = json.dumps(j).encode()
        self.send_response(status)
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def do_POST(self):
        cls, env = type(self), os.environ
        raw = self.rfile.read(int(self.headers["Content-Length"])).decode()
        api = self.path.rsplit("/", 1)[1]
        cls.calls.append(api)
        if self.path == "/oauth/token":
            form = dict(urllib.parse.parse_qsl(raw))
            basic = base64.b64encode(f"{env['XRAY_MFC_CLIENT_ID']}:{env['XRAY_MFC_CLIENT_SECRET']}".encode()).decode()
            if self.headers["Authorization"] != "Basic " + basic or form != {
                    "grant_type": "password", "username": env["XRAY_MFC_USERNAME"], "password": env["XRAY_MFC_PASSWORD"]}:
                return self.out(401, {"error": "invalid_client"})
            cls.tokens += 1
            return self.out(200, {"access_token": f"t{cls.tokens}", "expires_in": 600})
        if self.headers["Authorization"] != f"Bearer t{cls.tokens}" or self.headers["ClientId"] != env["XRAY_MFC_CLIENT_ID"]:
            return self.out(401, {"response": json.dumps({"reqId": "1", "errors": [{"code": "401", "message": "Access Denied !!!"}]})})
        c, j = m.client(), json.loads(raw)
        if not m.verify(j["request"], j["signature"], c.public):
            return self.out(400, {"errors": [{"code": "SIG", "message": "bad signature"}]})
        q = json.loads(m.decrypt(j["request"], c.key, c.iv))
        if api == "submitcasdetailrequest":
            if (q["pan"], q["mobile"]) != (PAN, "+91" + MOBILE):
                return self.out(400, {"errors": [{"code": "404", "message": f"no folio for {q['pan']} {q['mobile']}"}]})
            a = {"reqId": 77, "otpRef": "o-1", "userSubjectReference": "", "clientRefNo": q["clientRefNo"]}
        elif api == "investorconsent":
            if q["enteredOtp"] != OTP or q["reqId"] != 77 or q["otpRef"] != "o-1":
                return self.out(400, {"errors": [{"code": "OTP", "message": "invalid otp"}]})
            a = {"reqId": 77, "clientRefNo": q["clientRefNo"]}
        elif api == "getcasdocument":
            if cls.waits:
                cls.waits -= 1
                return self.out(400, {"errors": [{"code": "WAIT", "message": "not ready"}]})
            a = DOCUMENT
        if cls.mode == "unsigned":
            return self.out(200, a)
        body = m.encrypt(json.dumps({"response": json.dumps(a)}), c.key, c.iv)
        sig = m.sign(body, c.private, c.kid)
        if cls.mode == "tampered":
            body = m.encrypt(json.dumps({**a, "extra": 1}), c.key, c.iv)
        self.out(200, {"response": body, "signature": sig})


def serve(port, folder):
    os.environ.update(write_keys(folder))
    srv = ThreadingHTTPServer(("127.0.0.1", port), Mfc)
    os.environ["XRAY_MFC_BASE_URL"] = f"http://127.0.0.1:{srv.server_port}"
    return srv


if __name__ == "__main__":
    serve(int(sys.argv[1]), sys.argv[2]).serve_forever()
