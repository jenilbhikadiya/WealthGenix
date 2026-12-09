# Demo documents

Sample portfolio statements to upload in the NJ WealthGenix website
(**Start your X-Ray → Upload CAS**). They look like a CAMS / KFintech / NSDL / CDSL
Consolidated Account Statement, are marked **SAMPLE** on every page, and use only
fictional people, PANs, folio numbers and fund ISINs. Like a real CAS, each PDF is
locked with the investor's PAN.

| File | Investor | Password | What it shows | X-Ray score |
|---|---|---|---|---|
| `riya-kapoor-cas.pdf` | Riya Kapoor, not an NJ client | `AKRPK3210R` | 5 funds via other distributors: 3 overlapping large caps, a lagging value fund, high-cost regular plans | 68 Fair |
| `arjun-desai-cas.pdf` | Arjun Desai, existing NJ client | `BJDPD4521A` | 4 NJ funds through NJ's ARN-0155, tagged "NJ" | 95 Healthy |
| `vikram-shah-multi-asset-cas.pdf` | Vikram Shah, multi-asset | `CVSPS6789K` | 2 mutual funds + NSDL demat: HDFC Bank, Reliance, ITC, a Sovereign Gold Bond and a 9.10% NCD | 79 Fair |
| `meera-nair-statements.zip` | Meera Nair, mixed | `DMNPN2468M` | One zip with 3 PDFs (CAMS CAS, KFintech CAS, CDSL demat CAS) merged into one X-Ray; one NJ fund | 88 Healthy |

Scores are with the website's default goal; each was checked by uploading it in the
running site on 9 Dec 2026. Statement date: 5 Dec 2026.

To rebuild: `python3 demo-document/generate.py` (needs `reportlab` and `pypdf`).
