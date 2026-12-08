package com.njwealth.wealthgenix.statements;

import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.encryption.InvalidPasswordException;
import org.apache.pdfbox.text.PDFTextStripper;
import org.springframework.stereotype.Service;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.zip.ZipEntry;
import java.util.zip.ZipException;
import java.util.zip.ZipInputStream;

import static com.njwealth.wealthgenix.engine.Js.*;

/**
 * Statement upload: PDFs and .zip archives of PDFs. Port of web/js/cas.js and
 * web/js/zip.js. Reads a CAMS / KFintech mutual fund CAS or an NSDL / CDSL
 * depository CAS, validates every document first (documents that are not
 * holdings statements are rejected with the fields they miss), and turns the
 * holdings into the same shape the manual form produces.
 *
 * Statements are processed in memory and never stored.
 */
@Service
public class StatementService {
    static final int MAX_FILES = 60, MAX_DEPTH = 2;
    static final long MAX_BYTES = 150L * 1024 * 1024;

    public record Upload(String name, byte[] data) {}

    // ---------------------------------------------------------- PDF text
    /** Text line by line, sorted by position (like the pdf.js grouping in the web app). */
    static String pdfText(byte[] data, String password) throws IOException {
        try (PDDocument doc = password == null || password.isBlank() ? Loader.loadPDF(data) : Loader.loadPDF(data, password)) {
            PDFTextStripper st = new PDFTextStripper();
            st.setSortByPosition(true);
            String text = st.getText(doc);
            StringBuilder out = new StringBuilder();
            for (String line : text.split("\\R")) {
                String l = line.replaceAll("\\s+", " ").trim();
                if (!l.isEmpty()) out.append(l).append('\n');
            }
            return out.toString().trim();
        }
    }

    static boolean isPdf(byte[] b) {
        return new String(b, 0, Math.min(1024, b.length), StandardCharsets.ISO_8859_1).contains("%PDF-");
    }

    static boolean isZip(byte[] b) {
        return b.length >= 4 && b[0] == 0x50 && b[1] == 0x4b && (b[2] == 3 || b[2] == 5) && (b[3] == 4 || b[3] == 6);
    }

    static String ext(String n) {
        Matcher m = Pattern.compile("\\.([a-z0-9]+)$", Pattern.CASE_INSENSITIVE).matcher(n);
        return m.find() ? m.group(1).toLowerCase(Locale.ROOT) : "";
    }

    static boolean junk(String n) {
        return Pattern.compile("(^|/)(__MACOSX|\\.DS_Store|Thumbs\\.db|desktop\\.ini)(/|$)|(^|/)\\._", Pattern.CASE_INSENSITIVE).matcher(n).find();
    }

    // ---------------------------------------------------------- zip
    static final class ZipErr extends Exception { final String code; ZipErr(String c) { super(c); code = c; } }
    record ZipFileEntry(String name, byte[] data) {}
    record Skipped(String name, String reason) {}
    static final class ZipAcc { final List<ZipFileEntry> files = new ArrayList<>(); final List<Skipped> skipped = new ArrayList<>(); long bytes; }

    static void unpack(byte[] buf, int depth, String prefix, ZipAcc acc) throws ZipErr {
        int seen = 0, encrypted = 0;
        try (ZipInputStream zin = new ZipInputStream(new ByteArrayInputStream(buf))) {
            ZipEntry e;
            while (true) {
                try { e = zin.getNextEntry(); }
                catch (ZipException ze) {
                    if (String.valueOf(ze.getMessage()).contains("encrypted")) { encrypted++; seen++; break; }
                    throw new ZipErr("corrupt");
                }
                if (e == null) break;
                seen++;
                String name = prefix + e.getName();
                if (e.isDirectory() || junk(e.getName())) continue;
                String x = ext(e.getName());
                if (!x.equals("zip") && !x.equals("pdf")) { acc.skipped.add(new Skipped(name, "format")); continue; }
                if (acc.files.size() >= MAX_FILES) { acc.skipped.add(new Skipped(name, "too-many")); continue; }
                byte[] data;
                try { data = readCapped(zin, MAX_BYTES - acc.bytes); }
                catch (ZipException ze) {
                    if (String.valueOf(ze.getMessage()).contains("encrypted")) { encrypted++; acc.skipped.add(new Skipped(name, "encrypted")); continue; }
                    acc.skipped.add(new Skipped(name, "corrupt")); continue;
                }
                if (data == null) { acc.skipped.add(new Skipped(name, "too-big")); continue; }
                acc.bytes += data.length;
                if (x.equals("zip")) {
                    if (depth >= MAX_DEPTH) { acc.skipped.add(new Skipped(name, "nested")); continue; }
                    try { unpack(data, depth + 1, name + "/", acc); } catch (ZipErr z) { acc.skipped.add(new Skipped(name, z.code)); }
                    continue;
                }
                acc.files.add(new ZipFileEntry(name, data));
            }
        } catch (IOException io) {
            throw new ZipErr("corrupt");
        }
        if (seen > 0 && encrypted == seen) throw new ZipErr("encrypted");
        if (seen == 0 && !hasEndOfCentralDirectory(buf)) throw new ZipErr("corrupt");
    }

    private static boolean hasEndOfCentralDirectory(byte[] b) {
        for (int i = b.length - 22; i >= Math.max(0, b.length - 65557); i--)
            if (b[i] == 0x50 && b[i + 1] == 0x4b && b[i + 2] == 5 && b[i + 3] == 6) return true;
        return false;
    }

    /** Read an entry, refusing more than {@code limit} bytes (zip-bomb guard). Null when too big. */
    private static byte[] readCapped(ZipInputStream in, long limit) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buf = new byte[8192];
        long total = 0;
        int n;
        while ((n = in.read(buf)) > 0) {
            total += n;
            if (total > limit) return null;
            out.write(buf, 0, n);
        }
        return out.toByteArray();
    }

    // ---------------------------------------------------------- parsing
    static final Map<String, Integer> MON = Map.ofEntries(Map.entry("jan", 1), Map.entry("feb", 2), Map.entry("mar", 3), Map.entry("apr", 4),
            Map.entry("may", 5), Map.entry("jun", 6), Map.entry("jul", 7), Map.entry("aug", 8), Map.entry("sep", 9), Map.entry("oct", 10),
            Map.entry("nov", 11), Map.entry("dec", 12));

    static LocalDate date(String s) {
        Matcher m = Pattern.compile("(\\d{2})-([A-Za-z]{3})-(\\d{4})").matcher(s == null ? "" : s);
        if (!m.find()) return null;
        Integer mon = MON.get(m.group(2).toLowerCase(Locale.ROOT));
        return mon == null ? null : LocalDate.of(Integer.parseInt(m.group(3)), mon, Integer.parseInt(m.group(1)));
    }

    static double num(String s) { return Double.parseDouble((s == null ? "0" : s).replace(",", "")); }

    static String titleWords(String s) {
        Matcher m = Pattern.compile("\\b\\w+").matcher(s);
        StringBuilder b = new StringBuilder();
        while (m.find()) { String w = m.group(); m.appendReplacement(b, Matcher.quoteReplacement(w.charAt(0) + w.substring(1).toLowerCase(Locale.ROOT))); }
        m.appendTail(b);
        return b.toString();
    }

    static String cleanName(String n) {
        String s = n.replaceAll("(?i)\\s*\\((Non-)?Demat\\)\\s*", " ");
        s = s.split("\\s+-\\s+")[0];
        return s.replaceAll("\\s+", " ").trim();
    }

    static double yearsBetween(LocalDate a, LocalDate b) {
        return Math.max(0.1, round(ChronoUnit.DAYS.between(a, b) / 365.25 * 10) / 10);
    }

    /** Parse CAS text into holdings (raw names, not yet matched to funds). */
    public static Map<String, Object> parse(String text) {
        Map<String, Object> out = obj("source", null, "investor", "", "pan", "", "asOf", null, "holdings", new ArrayList<Map<String, Object>>(), "notes", new ArrayList<String>());
        @SuppressWarnings("unchecked") List<Map<String, Object>> holdings = (List<Map<String, Object>>) out.get("holdings");
        String beforePan = text.split("(?i)PAN\\s*:")[0];
        String[] bl = beforePan.split("\n");
        String tail4 = String.join("\n", Arrays.copyOfRange(bl, Math.max(0, bl.length - 4), bl.length));
        Matcher nm = Pattern.compile("(?m)^(?:Name\\s*:?\\s*)?([A-Z][A-Z .]{3,40})$").matcher(tail4);
        if (nm.find()) out.put("investor", titleWords(nm.group(1).trim()));
        Matcher pan = Pattern.compile("PAN\\s*:\\s*([A-Z]{5}\\d{4}[A-Z])").matcher(text);
        if (pan.find()) out.put("pan", pan.group(1));

        // CAMS / KFintech mutual fund CAS: one block per scheme ending in "Closing Unit Balance".
        String[] parts = text.split("(?i)Closing Unit Balance\\s*:?", -1);
        if (parts.length > 1) out.put("source", Pattern.compile("(?i)kfin").matcher(text).find() && !Pattern.compile("(?i)cams").matcher(text).find() ? "KFintech CAS" : "CAMS / KFintech CAS");
        Pattern schemeRe = Pattern.compile("(?:^|\\n)\\s*(?:[A-Z0-9]{2,10}-)?([^\\n]+?)\\s*-\\s*ISIN\\s*:\\s*([A-Z0-9]{12})\\s*(?:\\(\\s*Advisor\\s*:\\s*([A-Z0-9-]+)\\s*\\))?");
        for (int i = 0; i < parts.length - 1; i++) {
            String head = parts[i];
            String[] tl = parts[i + 1].split("\n");
            String tail = String.join(" ", Arrays.copyOfRange(tl, 0, Math.min(3, tl.length)));
            Matcher sm = schemeRe.matcher(head);
            int idx = -1; String sName = null, isin = null, adv = null;
            while (sm.find()) { idx = sm.start(); sName = sm.group(1); isin = sm.group(2); adv = sm.group(3); }
            if (idx < 0) continue;
            String block = head.substring(idx);
            Matcher cost = Pattern.compile("(?i)Total\\s+Cost\\s+Value\\s*:?\\s*(?:INR\\s*)?([\\d,]+\\.?\\d*)").matcher(tail);
            Matcher mv = Pattern.compile("(?i)Market\\s+Value\\s+on\\s+(\\d{2}-[A-Za-z]{3}-\\d{4})\\s*:?\\s*(?:INR\\s*)?([\\d,]+\\.?\\d*)").matcher(tail);
            if (!mv.find()) continue;
            LocalDate asOf = date(mv.group(1));
            if (out.get("asOf") == null && asOf != null) out.put("asOf", asOf.toString());
            Matcher dm = Pattern.compile("\\b(\\d{2}-[A-Za-z]{3}-\\d{4})\\b").matcher(block);
            LocalDate first = null;
            while (dm.find()) { LocalDate d = date(dm.group(1)); if (d != null && (first == null || d.isBefore(first))) first = d; }
            double value = num(mv.group(2));
            boolean costKnown = cost.find();
            double invested = costKnown ? num(cost.group(1)) : value;
            holdings.add(obj("kind", "mf", "raw", cleanName(sName), "isin", isin, "advisor", adv == null ? "" : adv, "invested", invested, "value", value,
                    "years", first != null && asOf != null ? yearsBetween(first, asOf) : 3.0, "costKnown", costKnown));
        }

        // NSDL / CDSL depository CAS: "ISIN  NAME  QTY  PRICE  VALUE [COST]" rows.
        Matcher dmat = Pattern.compile("(?m)^\\s*(IN[EF][A-Z0-9]{9})\\s+(.+?)\\s+([\\d,]+(?:\\.\\d+)?)\\s+([\\d,]+\\.\\d{2})\\s+([\\d,]+\\.\\d{2})(?:\\s+([\\d,]+\\.\\d{2}))?\\s*$").matcher(text);
        boolean any = false;
        Pattern keep = Pattern.compile("^(HDFC|ICICI|SBI|ITC|TCS|NTPC|ONGC|GAIL|LIC|HCL|IDFC|UPL|ABB|MRF|BHEL|SGB|NCD|ETF)$");
        while (dmat.find()) {
            any = true;
            String isin = dmat.group(1), name = dmat.group(2).replaceAll("\\s+", " ").trim();
            double v = num(dmat.group(5));
            String c = dmat.group(6);
            String kind = isin.startsWith("INF") ? "mf" : "stock";
            if (Pattern.compile("(?i)sovereign gold|\\bsgb\\b|gold bond|gold etf").matcher(name).find()) kind = "gold";
            else if (Pattern.compile("(?i)\\bncd\\b|bond|debenture").matcher(name).find()) kind = "bond";
            String pretty = name.replaceFirst("(?i)\\b(LIMITED|LTD)\\b\\.?", "");
            Matcher wm = Pattern.compile("\\b\\w+").matcher(pretty);
            StringBuilder pb = new StringBuilder();
            while (wm.find()) {
                String w = wm.group();
                wm.appendReplacement(pb, Matcher.quoteReplacement(keep.matcher(w).matches() || w.length() <= 3 ? w : w.charAt(0) + w.substring(1).toLowerCase(Locale.ROOT)));
            }
            wm.appendTail(pb);
            Map<String, Object> h = obj("kind", kind, "raw", pb.toString().trim(), "isin", isin, "invested", c != null ? num(c) : v, "value", v, "years", 1.0, "costKnown", c != null);
            if (kind.equals("bond")) {
                Matcher r = Pattern.compile("(\\d+(?:\\.\\d+)?)\\s*%").matcher(name);
                h.putAll(obj("rate", r.find() ? Double.parseDouble(r.group(1)) : 7.5, "rating", "AAA", "maturity", 3.0));
            }
            holdings.add(h);
        }
        if (any) out.put("source", out.get("source") != null ? out.get("source") + " + NSDL/CDSL" : "NSDL / CDSL CAS");
        if (holdings.stream().anyMatch(h -> !(boolean) h.get("costKnown"))) ((List<String>) out.get("notes")).add("cost");
        return out;
    }

    // ---------------------------------------------------------- document check
    record Field(String key, boolean need, Pattern re) {}
    static final List<Field> FIELDS = List.of(
            new Field("holder", true, Pattern.compile("\\b[A-Z]{5}\\d{4}[A-Z]\\b|\\bPAN\\b")),
            new Field("holdings", true, Pattern.compile("mutual fund|\\bscheme\\b|\\bfund\\b.{0,40}(growth|direct|regular|idcw|dividend)|equity shares|\\bSGB\\b|sovereign gold|\\bNCD\\b|debenture|\\bETF\\b", Pattern.CASE_INSENSITIVE)),
            new Field("ids", true, Pattern.compile("\\bIN[EF][A-Z0-9]{9}\\b|folio\\s*(no|number|:)|\\bDP\\s*ID\\b|client\\s*id|\\bBO\\s*ID\\b", Pattern.CASE_INSENSITIVE)),
            new Field("units", true, Pattern.compile("\\bunits?\\b|unit balance|\\bquantity\\b|\\bqty\\b|\\bshares held\\b", Pattern.CASE_INSENSITIVE)),
            new Field("value", true, Pattern.compile("market value|current value|valuation|\\bNAV\\b|closing price", Pattern.CASE_INSENSITIVE)),
            new Field("date", true, Pattern.compile("\\b\\d{2}[-/ ](?:[A-Za-z]{3}|\\d{2})[-/ ]\\d{4}\\b")),
            new Field("cost", false, Pattern.compile("cost value|purchase value|invested amount|acquisition cost|avg\\.? ?(cost|price)|buy value", Pattern.CASE_INSENSITIVE)));
    static final List<Map.Entry<String, Pattern>> KINDS = List.of(
            Map.entry("contract-note", Pattern.compile("contract note", Pattern.CASE_INSENSITIVE)),
            Map.entry("capital-gains", Pattern.compile("capital gains? (statement|report)|realised gain", Pattern.CASE_INSENSITIVE)),
            Map.entry("form16-itr", Pattern.compile("form\\s*(no\\.?)?\\s*16\\b|income tax return|\\bITR-?\\d\\b|assessment year", Pattern.CASE_INSENSITIVE)),
            Map.entry("salary-slip", Pattern.compile("pay\\s*slip|salary slip|basic (pay|salary)|gross earnings|net pay", Pattern.CASE_INSENSITIVE)),
            Map.entry("credit-card", Pattern.compile("credit card|minimum amount due|total amount due", Pattern.CASE_INSENSITIVE)),
            Map.entry("loan", Pattern.compile("loan account|\\bEMI\\b|outstanding principal|sanction letter", Pattern.CASE_INSENSITIVE)),
            Map.entry("insurance", Pattern.compile("policy (number|no)|sum assured|premium (amount|due)|insured", Pattern.CASE_INSENSITIVE)),
            Map.entry("bank-statement", Pattern.compile("savings account|current account|\\bIFSC\\b|opening balance|withdrawals?|cheque|narration", Pattern.CASE_INSENSITIVE)),
            Map.entry("invoice", Pattern.compile("tax invoice|\\bGSTIN\\b|bill to|invoice (no|number|date)|amount payable", Pattern.CASE_INSENSITIVE)),
            Map.entry("identity", Pattern.compile("aadhaa?r|passport|driving licen[cs]e|voter id|permanent account number card|date of birth", Pattern.CASE_INSENSITIVE)));
    static final Pattern REGISTRAR = Pattern.compile("\\bCAMS\\b|computer age management|kfin|karvy|\\bNSDL\\b|\\bCDSL\\b|central depository|national securities depository", Pattern.CASE_INSENSITIVE);

    public static Map<String, Object> inspect(String text) {
        String t = text == null ? "" : text;
        List<String> found = FIELDS.stream().filter(f -> f.re().matcher(t).find()).map(Field::key).toList();
        List<String> missing = FIELDS.stream().filter(f -> f.need() && !found.contains(f.key())).map(Field::key).toList();
        String kind;
        if (t.replaceAll("\\s", "").length() < 40) kind = "scanned";
        else if (REGISTRAR.matcher(t).find() && found.contains("ids") && found.contains("units")) kind = "statement-unread";
        else kind = KINDS.stream().filter(k -> k.getValue().matcher(t).find()).map(Map.Entry::getKey).findFirst().orElse("unknown");
        return obj("kind", kind, "found", new ArrayList<>(found), "missing", new ArrayList<>(missing));
    }

    // ---------------------------------------------------------- read many
    /**
     * Check and read any number of uploads. Returns
     * { docs: [{name, from?, status, kind?, found?, missing?, holdings?, source?}], holdings, investor, pan, asOf, source, notes }
     * with raw (unmatched) holdings; {@link HoldingResolver} maps them to funds.
     */
    @SuppressWarnings("unchecked")
    public Map<String, Object> readMany(List<Upload> files, String password) {
        List<Map<String, Object>> docs = new ArrayList<>();
        List<String[]> pdfMeta = new ArrayList<>();
        List<byte[]> pdfData = new ArrayList<>();
        for (Upload f : files) {
            String x = ext(f.name());
            if (x.equals("zip") || isZip(f.data())) {
                ZipAcc acc = new ZipAcc();
                try {
                    unpack(f.data(), 1, "", acc);
                    for (ZipFileEntry e : acc.files) { pdfMeta.add(new String[]{e.name(), f.name()}); pdfData.add(e.data()); }
                    for (Skipped s : acc.skipped) docs.add(obj("name", s.name(), "from", f.name(), "status", s.reason().equals("format") ? "format" : "zip-" + s.reason()));
                    if (acc.files.isEmpty() && acc.skipped.isEmpty()) docs.add(obj("name", f.name(), "status", "zip-empty"));
                } catch (ZipErr z) {
                    docs.add(obj("name", f.name(), "status", "zip-" + z.code));
                }
            } else if (x.equals("pdf") || isPdf(f.data())) { pdfMeta.add(new String[]{f.name(), null}); pdfData.add(f.data()); }
            else docs.add(obj("name", f.name(), "status", "format"));
        }
        Map<String, Object> all = obj("docs", docs, "holdings", new ArrayList<Map<String, Object>>(), "investor", "", "pan", "", "asOf", null,
                "sources", new ArrayList<String>(), "notes", new ArrayList<String>());
        Set<String> seen = new HashSet<>();
        for (int i = 0; i < pdfData.size(); i++) {
            byte[] data = pdfData.get(i);
            Map<String, Object> d = obj("name", pdfMeta.get(i)[0]);
            if (pdfMeta.get(i)[1] != null) d.put("from", pdfMeta.get(i)[1]);
            docs.add(d);
            if (!isPdf(data)) { d.put("status", "unreadable"); continue; }
            String text;
            try { text = pdfText(data, password); }
            catch (InvalidPasswordException e) { d.put("status", password == null || password.isBlank() ? "password" : "wrong-password"); continue; }
            catch (Exception e) { d.put("status", "unreadable"); continue; }
            Map<String, Object> p = parse(text);
            List<Map<String, Object>> hs = (List<Map<String, Object>>) p.get("holdings");
            if (hs.isEmpty()) { d.put("status", "rejected"); d.putAll(inspect(text)); continue; }
            d.putAll(obj("status", "ok", "holdings", hs.size(), "source", p.get("source")));
            for (Map<String, Object> h : hs) {
                String k = (h.get("isin") != null ? h.get("isin") : h.get("raw")) + "|" + Math.round((double) h.get("value"));
                if (seen.add(k)) ((List<Map<String, Object>>) all.get("holdings")).add(h);
            }
            if (!truthy(all.get("investor"))) all.put("investor", p.get("investor"));
            if (!truthy(all.get("pan"))) all.put("pan", p.get("pan"));
            if (p.get("asOf") != null && (all.get("asOf") == null || ((String) p.get("asOf")).compareTo((String) all.get("asOf")) > 0)) all.put("asOf", p.get("asOf"));
            List<String> sources = (List<String>) all.get("sources");
            if (p.get("source") != null && !sources.contains(p.get("source"))) sources.add((String) p.get("source"));
            for (String n : (List<String>) p.get("notes")) if (!((List<String>) all.get("notes")).contains(n)) ((List<String>) all.get("notes")).add(n);
        }
        all.put("source", String.join(" + ", (List<String>) all.get("sources")));
        return all;
    }
}
