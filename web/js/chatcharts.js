/* ==========================================================================
   NJ WealthGenix — charts in the chat ("bar graph of my profit each year")
   Used by all three chats: Ask WealthGenix (General), E-Wealth and the
   Partner Copilot.

   detect(q)      Is this a chart request? Which chart type and which metric?
                  Pure pattern matching in English, Hindi and Gujarati; the
                  AI model is never asked, so it can't invent a number.
   answer(r, ctx) Builds the chart(s) from data we already hold: the scan's
                  rules-engine output, the NJ records (mock), or live AMFI
                  data from our own server. Nothing about the portfolio is
                  sent anywhere. Returns text + chart specs + notes.
   render(el, a)  Draws the answer into a chat bubble (SVG/HTML, theme
                  colours --v1..--v6, a "See the numbers" table).

   When it can't do what was asked it says so politely and shows the
   closest thing it can do:
   - chart type we don't draw (radar, candlestick...) -> same data, closest type
   - type that doesn't suit the data (pie of yearly profit) -> why + right type
   - data we don't have (share prices, inflation...) -> what we can draw
   - live AMFI data unreachable -> clear message, no guessing
   Pure functions apart from render(), so detect/answer also run in Node.
   ========================================================================== */
(function (root) {
  "use strict";
  const DAY = 864e5, YEAR = 365.25 * DAY;
  const round = (n, d = 0) => { const p = Math.pow(10, d); return Math.round(n * p) / p; };

  // ------------------------------------------------------------ language
  // [English, Hindi, Gujarati]; {x} = placeholder.
  const TX = {
    // chart type names
    "type.bar": ["bar", "बार", "બાર"], "type.hbar": ["horizontal bar", "आड़ी बार", "આડી બાર"], "type.line": ["line", "लाइन", "લાઇન"],
    "type.area": ["area", "एरिया", "એરિયા"], "type.pie": ["pie", "पाई", "પાઇ"], "type.donut": ["donut", "डोनट", "ડોનટ"],
    // titles
    allocation: ["Asset allocation (equity, debt, gold)", "एसेट एलोकेशन (इक्विटी, डेट, गोल्ड)", "એસેટ એલોકેશન (ઇક્વિટી, ડેટ, ગોલ્ડ)"],
    mix: ["Where your money is, by type", "पैसा कहाँ लगा है, प्रकार के हिसाब से", "પૈસા ક્યાં રોકાયા છે, પ્રકાર મુજબ"],
    category: ["Fund categories", "फंड कैटेगरी", "ફંડ કેટેગરી"],
    holdings: ["Holdings by current value", "मौजूदा वैल्यू के हिसाब से होल्डिंग्स", "હાલની વેલ્યુ મુજબ હોલ્ડિંગ્સ"],
    gain: ["Profit or loss by holding", "हर होल्डिंग पर मुनाफ़ा या नुकसान", "દરેક હોલ્ડિંગ પર નફો કે નુકસાન"],
    returns: ["Your yearly return (CAGR) by holding", "हर होल्डिंग पर आपका सालाना रिटर्न (CAGR)", "દરેક હોલ્ડિંગ પર તમારું વાર્ષિક રિટર્ન (CAGR)"],
    returnsOf: ["{n}'s yearly return (CAGR) by holding", "{n} का हर होल्डिंग पर सालाना रिटर्न (CAGR)", "{n}નું દરેક હોલ્ડિંગ પર વાર્ષિક રિટર્ન (CAGR)"],
    mixOf: ["Where {n}'s money is, by type", "{n} का पैसा कहाँ लगा है, प्रकार के हिसाब से", "{n}ના પૈસા ક્યાં રોકાયા છે, પ્રકાર મુજબ"],
    bench: ["3-year return vs benchmark", "3 साल का रिटर्न बनाम बेंचमार्क", "3 વર્ષનું રિટર્ન વિરુદ્ધ બેન્ચમાર્ક"],
    benchBad: ["{w}funds trailing their benchmark (3-year return)", "{w}बेंचमार्क से पीछे चल रहे फंड (3 साल का रिटर्न)", "{w}બેન્ચમાર્કથી પાછળ ચાલતા ફંડ (3 વર્ષનું રિટર્ન)"],
    benchGood: ["{w}funds beating their benchmark (3-year return)", "{w}बेंचमार्क से आगे चल रहे फंड (3 साल का रिटर्न)", "{w}બેન્ચમાર્કથી આગળ ચાલતા ફંડ (3 વર્ષનું રિટર્ન)"],
    returnsBad: ["{w}lowest yearly returns (CAGR)", "{w}सबसे कम सालाना रिटर्न (CAGR)", "{w}સૌથી ઓછાં વાર્ષિક રિટર્ન (CAGR)"],
    gainBad: ["{w}weakest holdings by profit or loss", "{w}मुनाफ़े या नुकसान में सबसे कमज़ोर होल्डिंग", "{w}નફા કે નુકસાનમાં સૌથી નબળાં હોલ્ડિંગ"],
    "read.benchBad": ["**{k} of {n}** funds trail their benchmark over 3 years. Worst: **{l}**, {v} a year vs {b} ({g} points behind).",
      "{n} में से **{k}** फंड 3 साल में अपने बेंचमार्क से पीछे हैं। सबसे पीछे: **{l}**, {v} सालाना बनाम {b} ({g} अंक पीछे)।",
      "{n}માંથી **{k}** ફંડ 3 વર્ષમાં પોતાના બેન્ચમાર્કથી પાછળ છે. સૌથી પાછળ: **{l}**, {v} વાર્ષિક વિરુદ્ધ {b} ({g} પોઇન્ટ પાછળ)."],
    "read.noneBad": ["Good news: none of these funds trails its benchmark over 3 years, so here is every fund against its benchmark.",
      "अच्छी खबर: इनमें से कोई फंड 3 साल में अपने बेंचमार्क से पीछे नहीं है, इसलिए यहाँ हर फंड बेंचमार्क के साथ है।",
      "સારા સમાચાર: આમાંનું કોઈ ફંડ 3 વર્ષમાં પોતાના બેન્ચમાર્કથી પાછળ નથી, એટલે અહીં દરેક ફંડ બેન્ચમાર્ક સાથે છે."],
    "read.lowest": ["No benchmark data here, so these are the {k} lowest returns.", "यहाँ बेंचमार्क डेटा नहीं है, इसलिए ये {k} सबसे कम रिटर्न हैं।", "અહીં બેન્ચમાર્ક ડેટા નથી, એટલે આ {k} સૌથી ઓછાં રિટર્ન છે."],
    cost: ["Yearly cost (expense ratio, TER) by fund", "हर फंड का सालाना खर्च (एक्सपेंस रेशियो, TER)", "દરેક ફંડનો વાર્ષિક ખર્ચ (એક્સપેન્સ રેશિયો, TER)"],
    investedVsValue: ["Invested vs current value", "लगाया पैसा बनाम मौजूदा वैल्यू", "રોકેલા પૈસા વિરુદ્ધ હાલની વેલ્યુ"],
    yearlyValue: ["Portfolio value at each year-end", "हर साल के अंत में पोर्टफोलियो वैल्यू", "દરેક વર્ષના અંતે પોર્ટફોલિયો વેલ્યુ"],
    yearlyProfit: ["Profit made each year", "हर साल का मुनाफ़ा", "દર વર્ષનો નફો"],
    yearlyInvested: ["Money invested each year", "हर साल लगाया गया पैसा", "દર વર્ષે રોકેલા પૈસા"],
    goal: ["Goal progress: {g}", "लक्ष्य की प्रगति: {g}", "લક્ષ્યની પ્રગતિ: {g}"],
    sip: ["Monthly SIP by fund", "हर फंड में मासिक SIP", "દરેક ફંડમાં માસિક SIP"],
    score: ["Why this score: points kept in each check", "यह स्कोर क्यों: हर जाँच में बचे अंक", "આ સ્કોર કેમ: દરેક તપાસમાં બચેલા પોઇન્ટ"],
    nj: ["Held through NJ vs outside NJ", "NJ के ज़रिए बनाम NJ के बाहर", "NJ દ્વારા વિરુદ્ધ NJની બહાર"],
    clientsValue: ["Clients by portfolio value", "पोर्टफोलियो वैल्यू के हिसाब से क्लाइंट", "પોર્ટફોલિયો વેલ્યુ મુજબ ક્લાયન્ટ"],
    clientsScore: ["Clients by Wealth Health Score", "वेल्थ हेल्थ स्कोर के हिसाब से क्लाइंट", "વેલ્થ હેલ્થ સ્કોર મુજબ ક્લાયન્ટ"],
    bookNJ: ["Your book: money with NJ vs outside NJ", "आपकी बुक: NJ में बनाम NJ के बाहर पैसा", "તમારી બુક: NJમાં વિરુદ્ધ NJની બહાર પૈસા"],
    sipBook: ["Monthly SIP by client", "हर क्लाइंट की मासिक SIP", "દરેક ક્લાયન્ટની માસિક SIP"],
    alerts: ["Clients by alert", "अलर्ट के हिसाब से क्लाइंट", "અલર્ટ મુજબ ક્લાયન્ટ"],
    topFunds: ["Top {n} {c}mutual funds in India by {p}-year return", "{p} साल के रिटर्न के हिसाब से भारत के टॉप {n} {c}म्यूचुअल फंड", "{p} વર્ષના રિટર્ન મુજબ ભારતના ટોપ {n} {c}મ્યુચ્યુઅલ ફંડ"],
    projSip: ["₹{a} a month SIP for {y} years at {r}% a year", "₹{a} महीने की SIP, {y} साल, {r}% सालाना", "₹{a} મહિનાની SIP, {y} વર્ષ, {r}% વાર્ષિક"],
    projLump: ["₹{a} invested once for {y} years at {r}% a year", "₹{a} एक बार, {y} साल, {r}% सालाना", "₹{a} એક વાર, {y} વર્ષ, {r}% વાર્ષિક"],
    index: ["How ₹100 grew: {x}, last {y}", "₹100 कैसे बढ़े: {x}, पिछले {y}", "₹100 કેવી રીતે વધ્યા: {x}, છેલ્લાં {y}"],
    // series and labels
    Invested: ["Invested", "लगाया", "રોક્યા"], "Current value": ["Current value", "मौजूदा वैल्यू", "હાલની વેલ્યુ"],
    Value: ["Value", "वैल्यू", "વેલ્યુ"], Profit: ["Profit", "मुनाफ़ा", "નફો"], Return: ["Return", "रिटर्न", "રિટર્ન"],
    Fund: ["Fund (3Y)", "फंड (3 साल)", "ફંડ (3 વર્ષ)"], Benchmark: ["Benchmark (3Y)", "बेंचमार्क (3 साल)", "બેન્ચમાર્ક (3 વર્ષ)"],
    Reached: ["On track", "पहुँच में", "પહોંચમાં"], "To go": ["Still to go", "बाकी", "બાકી"],
    "With NJ": ["With NJ", "NJ में", "NJમાં"], "Outside NJ": ["Outside NJ", "NJ के बाहर", "NJની બહાર"],
    Equity: ["Equity", "इक्विटी", "ઇક્વિટી"], Debt: ["Debt", "डेट", "ડેટ"], Gold: ["Gold", "गोल्ड", "ગોલ્ડ"], Cash: ["Cash", "कैश", "કેશ"],
    Others: ["Others", "अन्य", "અન્ય"], Score: ["Score", "स्कोर", "સ્કોર"], Clients: ["Clients", "क्लाइंट", "ક્લાયન્ટ"],
    "so far": ["so far", "अब तक", "અત્યાર સુધી"], years: ["years", "साल", "વર્ષ"], year: ["year", "साल", "વર્ષ"],
    "See the numbers": ["See the numbers", "आँकड़े देखें", "આંકડા જુઓ"],
    // replies
    here: ["Here's your chart: **{t}**.", "यह रहा आपका चार्ट: **{t}**।", "આ રહ્યો તમારો ચાર્ટ: **{t}**."],
    herePlural: ["Here are your charts.", "यह रहे आपके चार्ट।", "આ રહ્યા તમારા ચાર્ટ."],
    unsupportedType: ["Sorry, I can't draw a {a} chart here yet. Here's the same data as a {g} chart instead.",
      "माफ़ कीजिए, मैं यहाँ अभी {a} चार्ट नहीं बना सकता। इसकी जगह यही डेटा {g} चार्ट में देखिए।",
      "માફ કરશો, હું અહીં હજી {a} ચાર્ટ બનાવી શકતો નથી. તેના બદલે આ જ ડેટા {g} ચાર્ટમાં જુઓ."],
    "unfit.time": ["A {a} chart doesn't suit this data, because it shows change over time. Here's a {g} chart instead.",
      "{a} चार्ट इस डेटा के लिए ठीक नहीं है, क्योंकि यह समय के साथ बदलाव दिखाता है। इसकी जगह {g} चार्ट देखिए।",
      "{a} ચાર્ટ આ ડેટા માટે યોગ્ય નથી, કારણ કે તે સમય સાથે ફેરફાર બતાવે છે. તેના બદલે {g} ચાર્ટ જુઓ."],
    "unfit.negative": ["A {a} chart can't show losses, and some of these values are losses. Here's a {g} chart instead.",
      "{a} चार्ट नुकसान नहीं दिखा सकता, और इनमें से कुछ आँकड़े नुकसान हैं। इसकी जगह {g} चार्ट देखिए।",
      "{a} ચાર્ટ નુકસાન બતાવી શકતો નથી, અને આમાંના કેટલાક આંકડા નુકસાન છે. તેના બદલે {g} ચાર્ટ જુઓ."],
    "unfit.whole": ["A {a} chart shows the parts of one total, and these values don't add up to a total. Here's a {g} chart instead.",
      "{a} चार्ट एक कुल के हिस्से दिखाता है, और ये आँकड़े जुड़कर कोई कुल नहीं बनाते। इसकी जगह {g} चार्ट देखिए।",
      "{a} ચાર્ટ એક કુલના ભાગ બતાવે છે, અને આ આંકડા ઉમેરીને કોઈ કુલ બનતું નથી. તેના બદલે {g} ચાર્ટ જુઓ."],
    "unfit.items": ["A {a} chart is for change over time, and these are separate items. Here's a {g} chart instead.",
      "{a} चार्ट समय के साथ बदलाव के लिए होता है, और ये अलग-अलग चीज़ें हैं। इसकी जगह {g} चार्ट देखिए।",
      "{a} ચાર્ટ સમય સાથેના ફેરફાર માટે હોય છે, અને આ અલગ-અલગ વસ્તુઓ છે. તેના બદલે {g} ચાર્ટ જુઓ."],
    needScan: ["I need your portfolio to draw this, and you haven't scanned it yet. Scan your portfolio first (about 30 seconds), then ask again and I'll draw it from your own numbers.",
      "इसे बनाने के लिए मुझे आपका पोर्टफोलियो चाहिए, जो अभी स्कैन नहीं हुआ है। पहले अपना पोर्टफोलियो स्कैन करें (लगभग 30 सेकंड), फिर दोबारा पूछें, मैं आपके अपने आँकड़ों से चार्ट बना दूँगा।",
      "આ બનાવવા માટે મને તમારો પોર્ટફોલિયો જોઈએ, જે હજી સ્કેન થયો નથી. પહેલાં તમારો પોર્ટફોલિયો સ્કેન કરો (લગભગ 30 સેકન્ડ), પછી ફરી પૂછો, હું તમારા પોતાના આંકડાથી ચાર્ટ બનાવી દઈશ."],
    unknownData: ["Sorry, I don't have {x} data, so I can't draw that chart without guessing.",
      "माफ़ कीजिए, मेरे पास {x} का डेटा नहीं है, इसलिए अंदाज़ा लगाए बिना यह चार्ट नहीं बना सकता।",
      "માફ કરશો, મારી પાસે {x}નો ડેટા નથી, એટલે અનુમાન વિના આ ચાર્ટ બનાવી શકતો નથી."],
    canDraw: ["Here's what I can draw for you:", "मैं आपके लिए ये चार्ट बना सकता हूँ:", "હું તમારા માટે આ ચાર્ટ બનાવી શકું:"],
    liveDown: ["Sorry, I couldn't get live market data (AMFI NAVs) just now, so I can't draw this chart, and I won't guess the numbers. Please try again in a few minutes.",
      "माफ़ कीजिए, अभी लाइव बाज़ार डेटा (AMFI NAV) नहीं मिल पाया, इसलिए यह चार्ट नहीं बना सकता, और मैं आँकड़ों का अंदाज़ा नहीं लगाऊँगा। कुछ मिनट बाद फिर कोशिश करें।",
      "માફ કરશો, હમણાં લાઇવ બજાર ડેટા (AMFI NAV) મળ્યો નહીં, એટલે આ ચાર્ટ બનાવી શકતો નથી, અને હું આંકડાનું અનુમાન નહીં કરું. થોડી મિનિટ પછી ફરી પ્રયાસ કરો."],
    warming: ["I'm still loading today's AMFI returns for every fund in India ({x} of {t} so far). Ask again in a minute and I'll draw it.",
      "मैं अभी भारत के हर फंड का आज का AMFI रिटर्न लोड कर रहा हूँ (अब तक {t} में से {x})। एक मिनट बाद फिर पूछें, मैं चार्ट बना दूँगा।",
      "હું હજી ભારતના દરેક ફંડનું આજનું AMFI રિટર્ન લોડ કરી રહ્યો છું (અત્યાર સુધી {t}માંથી {x}). એક મિનિટ પછી ફરી પૂછો, હું ચાર્ટ બનાવી દઈશ."],
    noSipData: ["Your scan has no per-fund SIP details, so I can't draw SIPs by fund.", "आपके स्कैन में हर फंड की SIP का ब्योरा नहीं है, इसलिए फंड के हिसाब से SIP का चार्ट नहीं बना सकता।", "તમારા સ્કેનમાં દરેક ફંડની SIPની વિગત નથી, એટલે ફંડ મુજબ SIPનો ચાર્ટ બનાવી શકતો નથી."],
    noActiveSip: ["There are no active SIPs in these records, so there's no SIP chart to draw.", "इन रिकॉर्ड में कोई चालू SIP नहीं है, इसलिए SIP का चार्ट नहीं बन सकता।", "આ રેકોર્ડમાં કોઈ ચાલુ SIP નથી, એટલે SIPનો ચાર્ટ બની શકતો નથી."],
    noBench: ["NJ's records don't include benchmark returns, so this shows each holding's own yearly return instead.", "NJ के रिकॉर्ड में बेंचमार्क रिटर्न नहीं है, इसलिए यहाँ हर होल्डिंग का अपना सालाना रिटर्न दिखाया है।", "NJના રેકોર્ડમાં બેન્ચમાર્ક રિટર્ન નથી, એટલે અહીં દરેક હોલ્ડિંગનું પોતાનું વાર્ષિક રિટર્ન બતાવ્યું છે."],
    noScoreParts: ["NJ's records have the score ({s}/100) but not the points for each check, so I can't break it down in a chart.", "NJ के रिकॉर्ड में स्कोर ({s}/100) है, पर हर जाँच के अंक नहीं, इसलिए चार्ट में इसका ब्योरा नहीं दिखा सकता।", "NJના રેકોર્ડમાં સ્કોર ({s}/100) છે, પણ દરેક તપાસના પોઇન્ટ નથી, એટલે ચાર્ટમાં તેની વિગત બતાવી શકતો નથી."],
    noCost: ["None of these holdings has a fund expense ratio (stocks, FDs, bonds and gold have none), so there's no cost chart.", "इनमें से किसी होल्डिंग का एक्सपेंस रेशियो नहीं है (शेयर, FD, बॉन्ड और गोल्ड पर नहीं होता), इसलिए खर्च का चार्ट नहीं बन सकता।", "આમાંના કોઈ હોલ્ડિંગનો એક્સપેન્સ રેશિયો નથી (શેર, FD, બોન્ડ અને ગોલ્ડ પર નથી હોતો), એટલે ખર્ચનો ચાર્ટ બની શકતો નથી."],
    noGoal: ["There's no goal set in these records, so there's no goal chart.", "इन रिकॉर्ड में कोई लक्ष्य नहीं है, इसलिए लक्ष्य का चार्ट नहीं बन सकता।", "આ રેકોર્ડમાં કોઈ લક્ષ્ય નથી, એટલે લક્ષ્યનો ચાર્ટ બની શકતો નથી."],
    noHoldings: ["There are no holdings to chart yet.", "चार्ट बनाने के लिए अभी कोई होल्डिंग नहीं है।", "ચાર્ટ બનાવવા માટે હજી કોઈ હોલ્ડિંગ નથી."],
    bookOnly: ["That chart needs one client's portfolio. Pick a client on the left and ask again.", "इस चार्ट के लिए एक क्लाइंट का पोर्टफोलियो चाहिए। बाईं ओर कोई क्लाइंट चुनें और फिर पूछें।", "આ ચાર્ટ માટે એક ક્લાયન્ટનો પોર્ટફોલિયો જોઈએ. ડાબી બાજુ કોઈ ક્લાયન્ટ પસંદ કરો અને ફરી પૂછો."],
    clientOnly: ["That's a whole-book chart. Open \"Whole book\" and ask again.", "यह पूरी बुक का चार्ट है। \"Whole book\" खोलें और फिर पूछें।", "આ આખી બુકનો ચાર્ટ છે. \"Whole book\" ખોલો અને ફરી પૂછો."],
    noNJ: ["Couldn't open the NJ records just now. Please try again in a moment.", "अभी NJ रिकॉर्ड नहीं खुल पाए। थोड़ी देर में फिर कोशिश करें।", "હમણાં NJ રેકોર્ડ ખૂલ્યા નહીં. થોડી વારમાં ફરી પ્રયાસ કરો."],
    // notes
    estimate: ["Estimated: your records have each holding's amount invested, current value and years held, not its value at every year-end. I spread the growth steadily over those years, so real values went up and down more than this.",
      "अनुमान: आपके रिकॉर्ड में हर होल्डिंग का लगाया पैसा, मौजूदा वैल्यू और कितने साल से है, यह है, हर साल के अंत की वैल्यू नहीं। मैंने बढ़त को उन सालों में बराबर बाँटा है, असल वैल्यू इससे ज़्यादा ऊपर-नीचे हुई होगी।",
      "અંદાજ: તમારા રેકોર્ડમાં દરેક હોલ્ડિંગના રોકેલા પૈસા, હાલની વેલ્યુ અને કેટલાં વર્ષથી છે તે છે, દરેક વર્ષના અંતની વેલ્યુ નથી. મેં વધારો એ વર્ષોમાં સરખો વહેંચ્યો છે, ખરી વેલ્યુ આનાથી વધુ ઉપર-નીચે થઈ હશે."],
    estimateNav: ["Estimated: your records have what you invested, today's value and years held, not every year-end value. For {k} of {n} funds I used their real AMFI NAV ups and downs; the rest grow steadily.",
      "अनुमान: आपके रिकॉर्ड में लगाया पैसा, आज की वैल्यू और साल हैं, हर साल के अंत की वैल्यू नहीं। {n} में से {k} फंड के लिए मैंने उनके असली AMFI NAV का उतार-चढ़ाव लिया है; बाकी बराबर बढ़ते दिखाए हैं।",
      "અંદાજ: તમારા રેકોર્ડમાં રોકેલા પૈસા, આજની વેલ્યુ અને વર્ષ છે, દરેક વર્ષના અંતની વેલ્યુ નથી. {n}માંથી {k} ફંડ માટે મેં તેમની ખરી AMFI NAVની ચઢ-ઉતર લીધી છે; બાકીના સરખા વધતા બતાવ્યા છે."],
    assumedYears: ["{k} holding(s) had no purchase date, so I assumed 3 years.", "{k} होल्डिंग की खरीद की तारीख नहीं थी, इसलिए 3 साल माने हैं।", "{k} હોલ્ડિંગની ખરીદ તારીખ નહોતી, એટલે 3 વર્ષ માન્યાં છે."],
    clampStart: ["Your oldest holding started in {y}, so the chart starts in {y}.", "आपकी सबसे पुरानी होल्डिंग {y} में शुरू हुई, इसलिए चार्ट {y} से शुरू होता है।", "તમારું સૌથી જૂનું હોલ્ડિંગ {y}માં શરૂ થયું, એટલે ચાર્ટ {y}થી શરૂ થાય છે."],
    clampEnd: ["{y} hasn't ended yet, so the chart stops at {y} so far.", "{y} अभी खत्म नहीं हुआ, इसलिए चार्ट {y} में अब तक का है।", "{y} હજી પૂરું થયું નથી, એટલે ચાર્ટ {y}માં અત્યાર સુધીનો છે."],
    beforeStart: ["You held nothing in {r}: your oldest holding started in {y}. Here are all the years you have.", "{r} में आपके पास कोई होल्डिंग नहीं थी: सबसे पुरानी {y} में शुरू हुई। यह रहे आपके सारे साल।", "{r}માં તમારી પાસે કોઈ હોલ્ડિંગ નહોતું: સૌથી જૂનું {y}માં શરૂ થયું. આ રહ્યાં તમારાં બધાં વર્ષ."],
    partYear: ["{y} is the year so far.", "{y} अब तक का साल है।", "{y} અત્યાર સુધીનું વર્ષ છે."],
    projNote: ["Projection at an assumed {r}% a year, compounded monthly. Real returns go up and down; this is not a promise. Contact an NJ advisor for free to plan the right SIP for your goal.",
      "{r}% सालाना के मान्य रिटर्न पर अनुमान (मासिक चक्रवृद्धि)। असल रिटर्न ऊपर-नीचे होते हैं; यह कोई वादा नहीं है। अपने लक्ष्य के लिए सही SIP तय करने के लिए मुफ़्त में NJ सलाहकार से संपर्क करें।",
      "{r}% વાર્ષિકના ધારેલા રિટર્ન પર અંદાજ (માસિક ચક્રવૃદ્ધિ). ખરાં રિટર્ન ઉપર-નીચે થાય છે; આ કોઈ વચન નથી. તમારા લક્ષ્ય માટે સાચી SIP નક્કી કરવા મફતમાં NJ સલાહકારનો સંપર્ક કરો."],
    projAssumed: ["You didn't give {x}, so I used {v}.", "आपने {x} नहीं बताया, इसलिए {v} लिया है।", "તમે {x} આપ્યું નથી, એટલે {v} લીધું છે."],
    "a.rate": ["a return", "रिटर्न", "રિટર્ન"], "a.years": ["a period", "अवधि", "સમયગાળો"], "a.amount": ["an amount", "रकम", "રકમ"],
    indexNote: ["Index lines use the NAVs of index funds that track each index (AMFI data, as of {d}). Past returns do not guarantee future returns.",
      "इंडेक्स लाइनें हर इंडेक्स को ट्रैक करने वाले इंडेक्स फंड की NAV से हैं (AMFI डेटा, {d} तक)। पिछला रिटर्न भविष्य की गारंटी नहीं है।",
      "ઇન્ડેક્સ લાઇનો દરેક ઇન્ડેક્સને ટ્રેક કરતા ઇન્ડેક્સ ફંડની NAVથી છે (AMFI ડેટા, {d} સુધી). ભૂતકાળનું રિટર્ન ભવિષ્યની ગેરંટી નથી."],
    sensex: ["I don't have Sensex data; the Nifty 50 moves very closely with it, so I've drawn that.", "मेरे पास सेंसेक्स का डेटा नहीं है; Nifty 50 लगभग उसी तरह चलता है, इसलिए वही दिखाया है।", "મારી પાસે સેન્સેક્સનો ડેટા નથી; Nifty 50 લગભગ તેની જેમ જ ચાલે છે, એટલે એ બતાવ્યો છે."],
    maxYears: ["I have up to 5 years of index data, so this shows 5 years.", "मेरे पास 5 साल तक का इंडेक्स डेटा है, इसलिए 5 साल दिखाए हैं।", "મારી પાસે 5 વર્ષ સુધીનો ઇન્ડેક્સ ડેટા છે, એટલે 5 વર્ષ બતાવ્યાં છે."],
    topNote: ["Direct Plan, Growth; ranked from {t} schemes, AMFI NAVs as of {d}. Past returns do not guarantee future returns. Contact an NJ advisor for free to invest in any of these.",
      "डायरेक्ट प्लान, ग्रोथ; {t} स्कीमों में से, AMFI NAV {d} तक। पिछला रिटर्न भविष्य की गारंटी नहीं है। इनमें से किसी में निवेश के लिए मुफ़्त में NJ सलाहकार से संपर्क करें।",
      "ડાયરેક્ટ પ્લાન, ગ્રોથ; {t} સ્કીમમાંથી, AMFI NAV {d} સુધી. ભૂતકાળનું રિટર્ન ભવિષ્યની ગેરંટી નથી. આમાંથી કોઈમાં રોકાણ માટે મફતમાં NJ સલાહકારનો સંપર્ક કરો."],
    othersNote: ["The smallest {k} are grouped as Others.", "सबसे छोटे {k} को \"अन्य\" में रखा है।", "સૌથી નાના {k}ને \"અન્ય\"માં રાખ્યા છે."],
    "src.scan": ["Source: your scan.", "स्रोत: आपका स्कैन।", "સ્રોત: તમારું સ્કેન."],
    "src.nj": ["Source: NJ records (mock data).", "स्रोत: NJ रिकॉर्ड (मॉक डेटा)।", "સ્રોત: NJ રેકોર્ડ (મોક ડેટા)."],
    "src.amfi": ["Source: AMFI NAVs (via our server).", "स्रोत: AMFI NAV (हमारे सर्वर से)।", "સ્રોત: AMFI NAV (અમારા સર્વરથી)."],
    "src.calc": ["Source: WealthGenix calculator.", "स्रोत: WealthGenix कैलकुलेटर।", "સ્રોત: WealthGenix કેલ્ક્યુલેટર."],
    // one-line readings
    "read.top": ["Biggest: **{l}** at {v} ({p}%).", "सबसे बड़ा: **{l}**, {v} ({p}%)।", "સૌથી મોટું: **{l}**, {v} ({p}%)."],
    "read.hiLo": ["Highest: **{l}** ({v}). Lowest: **{l2}** ({v2}).", "सबसे ज़्यादा: **{l}** ({v})। सबसे कम: **{l2}** ({v2})।", "સૌથી વધુ: **{l}** ({v}). સૌથી ઓછું: **{l2}** ({v2})."],
    "read.total": ["Invested {i}, worth {v} now ({g}).", "लगाया {i}, अभी वैल्यू {v} ({g})।", "રોક્યા {i}, હવે વેલ્યુ {v} ({g})."],
    "read.grow": ["From {a} at the end of {y0} to {b} in {y1}.", "{y0} के अंत में {a} से {y1} में {b} तक।", "{y0}ના અંતે {a}થી {y1}માં {b} સુધી."],
    "read.best": ["Best year: **{y}** ({v}).", "सबसे अच्छा साल: **{y}** ({v})।", "સૌથી સારું વર્ષ: **{y}** ({v})."],
    "read.worst": ["Weakest: {y} ({v}).", "सबसे कमज़ोर: {y} ({v})।", "સૌથી નબળું: {y} ({v})."],
    "read.goal": ["At the current pace you reach about **{p}%** of the goal.", "मौजूदा रफ़्तार से आप लक्ष्य के लगभग **{p}%** तक पहुँचेंगे।", "હાલની ઝડપે તમે લક્ષ્યના લગભગ **{p}%** સુધી પહોંચશો."],
    "read.proj": ["You'd put in {i} and could have about **{v}** at the end.", "आप {i} लगाएँगे और अंत में लगभग **{v}** हो सकते हैं।", "તમે {i} રોકશો અને અંતે લગભગ **{v}** થઈ શકે."],
    "read.index": ["{x}: ₹100 became **₹{v}**.", "{x}: ₹100 के **₹{v}** हुए।", "{x}: ₹100ના **₹{v}** થયા."],
    "read.score": ["Score {s}/100. A full bar means nothing to fix there.", "स्कोर {s}/100। पूरी बार का मतलब वहाँ कुछ ठीक करने को नहीं।", "સ્કોર {s}/100. પૂરી બારનો અર્થ ત્યાં કંઈ સુધારવાનું નથી."],
    // menu
    "m.allocation": ["Asset allocation as a pie", "एसेट एलोकेशन पाई चार्ट में", "એસેટ એલોકેશન પાઇ ચાર્ટમાં"],
    "m.holdings": ["Holdings by value as a bar chart", "वैल्यू के हिसाब से होल्डिंग्स बार चार्ट में", "વેલ્યુ મુજબ હોલ્ડિંગ્સ બાર ચાર્ટમાં"],
    "m.gain": ["Profit or loss by fund", "हर फंड पर मुनाफ़ा या नुकसान", "દરેક ફંડ પર નફો કે નુકસાન"],
    "m.yearly": ["Bar graph of my profit each year", "हर साल के मुनाफ़े का बार ग्राफ", "દર વર્ષના નફાનો બાર ગ્રાફ"],
    "m.value": ["Line chart of my portfolio value over the years", "सालों में पोर्टफोलियो वैल्यू का लाइन चार्ट", "વર્ષોમાં પોર્ટફોલિયો વેલ્યુનો લાઇન ચાર્ટ"],
    "m.cost": ["Chart of my fund costs", "मेरे फंड के खर्च का चार्ट", "મારા ફંડના ખર્ચનો ચાર્ટ"],
    "m.goal": ["Goal progress as a donut", "लक्ष्य की प्रगति डोनट में", "લક્ષ્યની પ્રગતિ ડોનટમાં"],
    "m.top": ["Chart of the top 10 funds by 3-year return", "3 साल के रिटर्न वाले टॉप 10 फंड का चार्ट", "3 વર્ષના રિટર્નવાળા ટોપ 10 ફંડનો ચાર્ટ"],
    "m.proj": ["Graph of a ₹10,000 SIP for 15 years", "₹10,000 की SIP 15 साल का ग्राफ", "₹10,000ની SIP 15 વર્ષનો ગ્રાફ"],
    "m.index": ["Line chart of the Nifty 50 for 5 years", "Nifty 50 के 5 साल का लाइन चार्ट", "Nifty 50ના 5 વર્ષનો લાઇન ચાર્ટ"],
    "m.clients": ["Chart of my clients by value", "वैल्यू के हिसाब से क्लाइंट का चार्ट", "વેલ્યુ મુજબ ક્લાયન્ટનો ચાર્ટ"],
    "m.scores": ["Chart of client scores", "क्लाइंट स्कोर का चार्ट", "ક્લાયન્ટ સ્કોરનો ચાર્ટ"],
    "m.bookNJ": ["Pie of money with NJ vs outside", "NJ में बनाम बाहर के पैसे की पाई", "NJમાં વિરુદ્ધ બહારના પૈસાની પાઇ"],
    "m.sipBook": ["Chart of SIPs by client", "क्लाइंट के हिसाब से SIP का चार्ट", "ક્લાયન્ટ મુજબ SIPનો ચાર્ટ"],
  };
  const LI = { en: 0, hi: 1, gu: 2 };
  function tx(lang, key, v = {}) {
    const e = TX[key];
    const s = e ? (e[LI[lang] || 0] || e[0]) : key;
    return s.replace(/\{(\w+)\}/g, (_, k) => (v[k] ?? ""));
  }

  // ------------------------------------------------------------ number formats
  function fmtINR(n) {
    const E = root.XRayEngine;
    if (E && E.fmt) return E.fmt(n);
    return Math.round(n).toLocaleString("en-IN");
  }
  function fmtVal(v, unit) {
    if (v == null || isNaN(v)) return "–";
    const neg = v < 0 ? "−" : "";
    const a = Math.abs(v);
    if (unit === "inr") return neg + "₹" + fmtINR(a);
    if (unit === "pct") return neg + (a >= 100 ? Math.round(a) : round(a, 1)) + "%";
    if (unit === "idx") return neg + "₹" + round(a, a >= 1000 ? 0 : 1);
    return neg + (Number.isInteger(a) ? a : round(a, 1));
  }

  // ------------------------------------------------------------ detection
  const CHART_WORD = /\b(charts?|graphs?|graphically|plot(?:ted|ting)?|visuali[sz](?:e|ed|ation)|visual|diagram|infographic|pie|donut|doughnut|histograms?|candlesticks?|heat ?maps?|tree ?maps?|scatter ?plots?|sankey|gantt)\b|\bas (?:a |an )?(?:bars?|lines?|columns?)\b|\bdraw (?:me |a |an |my |the |it)|ग्राफ़?|चार्ट|आरेख|डायग्राम|ગ્રાફ|ચાર્ટ|આલેખ|ડાયાગ્રામ/i;
  const NOT_CHART = /\bplot (?:of land|in|near)\b|\b(buy|purchase|sell)(?:ing)? (?:a )?plot\b|\bresidential plot\b|\bchartered\b/i;
  const LEARN = /^\s*(what(?:'s| is| are| does)|explain|define|meaning of|how (?:do|to|can) (?:i |you |we )?(?:read|use|understand)|tell me about)\b/i;
  const ACT = /\b(show|draw|make|create|give|plot|generate|display|build|see|need|want|can you|could you|please)\b|मुझे|दिखा|बना|દેખાડ|બતાવ|બનાવ/i;
  // Chart types we draw.
  const TYPE_RX = [
    ["donut", /\b(donut|doughnut|ring chart)\b|डोनट|ડોનટ/i],
    ["pie", /\bpie\b|पाई|પાઇ|પાઈ/i],
    ["area", /\barea (chart|graph)\b|\bas an area\b|एरिया|એરિયા/i],
    ["hbar", /\bhorizontal bars?\b|\bhbar\b|आड़ी बार|આડી બાર/i],
    ["line", /\bline\b|\btrend ?line\b|लाइन|રેખા|લાઇન/i],
    ["bar", /\bbars?\b|\bcolumns?\b|\bbar ?(chart|graph)s?\b|बार|स्तंभ|બાર|સ્તંભ/i],
  ];
  // Chart types we don't draw -> closest one we do (null = keep the metric's own type).
  const UNSUPPORTED = [
    [/\bcandle ?sticks?\b|\bohlc\b|कैंडलस्टिक|કેન્ડલસ્ટિક/i, "candlestick", "line"],
    [/\bscatter(?: ?plots?)?\b|\bbubble\b|स्कैटर|સ્કેટર/i, "scatter", "bar"],
    [/\bradar\b|\bspider\b|\bpolar\b|\bweb chart\b|रडार|રડાર/i, "radar", "bar"],
    [/\bheat ?maps?\b|हीट ?मैप|હીટ ?મેપ/i, "heatmap", "bar"],
    [/\btree ?maps?\b/i, "treemap", "pie"],
    [/\bwaterfall\b/i, "waterfall", "bar"],
    [/\bfunnel\b/i, "funnel", "bar"],
    [/\bsankey\b/i, "Sankey", "bar"],
    [/\bhistograms?\b/i, "histogram", "bar"],
    [/\bbox ?(?:plot|and whisker)s?\b|\bwhiskers?\b/i, "box plot", "bar"],
    [/\b3[- ]?d\b/i, "3D", null],
    [/\bstacked\b/i, "stacked", "bar"],
    [/\bgauges?\b|\bspeedometer\b|\bdial\b/i, "gauge", "donut"],
    [/\bgantt\b/i, "Gantt", "bar"],
    [/\bvenn\b/i, "Venn", "bar"],
    [/\bmaps?\b(?! (?:of|to) )|\bgeo(?:graphic)?\b/i, "map", "bar"],
  ];

  // Data we simply don't have (never guessed).
  const UNKNOWN = [
    [/\b(share|stock|equity) prices?\b|\bprice (?:chart|of|history)\b|\b(reliance|tcs|infosys|hdfc bank|icici bank|sbi|adani|tata motors|wipro|itc)\b|शेयर (?:का )?(?:भाव|प्राइस)|શેરના ભાવ/i, "share price"],
    [/\b(gold|silver) (?:price|rate)s?\b|सोने का भाव|સોનાનો ભાવ/i, "gold and silver price"],
    [/\binflation\b|महँगाई|महंगाई|મોંઘવારી/i, "inflation"],
    [/\bgdp\b|\beconomy\b/i, "GDP"],
    [/\brepo rate\b|\binterest rates?\b|\bfd rates?\b|ब्याज दर|વ્યાજ દર/i, "interest rate"],
    [/\b(dollar|usd|exchange rate|forex|currency)\b/i, "exchange rate"],
    [/\b(crypto|bitcoin|ethereum)\b/i, "crypto"],
    [/\bexpenses?\b(?! ratio)|\bspending\b|\bsalary\b|\bincome\b(?! funds?)|\bbudget\b|खर्चे|ખર્ચા/i, "income and spending"],
    [/\breal estate\b|\bproperty prices?\b/i, "property price"],
    [/\bp\/?e ratio\b|\bvaluation\b/i, "valuation (P/E)"],
    [/\baum\b|\bfund size\b|\bassets under management\b/i, "fund size (AUM)"],
  ];

  const R = {
    yearly: /\b(each|every|per|by|a|in) (year|yr)\b|\byear[- ]?(wise|by[- ]?year|on[- ]?year|end)s?\b|\byearly\b|\bannual(?:ly)?\b(?! (?:return|fee|cost|expense))|\bover (?:the )?(?:years|time|last \d+ years)\b|\b(?:19|20)\d{2}\b|\bsince\b|\bhistory\b|\btrend\b|\btimeline\b|\bgrowth\b(?! rate)|\bgrew\b|\bover (?:the )?last\b|साल[- ]?दर[- ]?साल|हर साल|सालाना|वर्षवार|साल के हिसाब|દર વર્ષ|વર્ષવાર|વર્ષ પ્રમાણે|વર્ષ મુજબ/i,
    profit: /\bprofits?\b|\bgains?\b|\bearn(?:ed|ings?)?\b|\bmade\b|\breturns?\b|\bp ?& ?l\b|\blos(?:s|ses)\b|मुनाफ|लाभ|फ़?ायद|कमाई|रिटर्न|नुकसान|નફ|ફાયદ|કમાણી|રિટર્ન|નુકસાન/i,
    invested: /\b(?:how much|amount|money)\b.*\binvest|\binvested (?:each|every|per)\b|\bcontribut|\bput in\b|लगाया|निवेश किया|રોક્યા|રોકાણ કર્યું/i,
    goal: /\bgoals?\b|\btarget\b|\bretirement\b|लक्ष्य|ગોલ|લક્ષ્ય/i,
    sip: /\bsips?\b|एसआईपी|એસઆઈપી/i,
    cost: /\bcosts?\b|\bfees?\b|\bexpense ratio\b|\bter\b|\bcharges?\b|खर्च|लागत|ખર્ચ/i,
    score: /\bscores?\b|\bhealth\b|स्कोर|સ્કોર/i,
    nj: /\b(?:with|through|via|inside|outside|in) nj\b|\bnj vs\b|\bvs\.? nj\b|\bnot (?:with|in) nj\b|\boutside\b/i,
    ivv: /\binvested (?:vs|versus|and|against|compared)|\b(?:vs|versus|against) (?:what i )?invested|\bcost vs value\b|\bvalue vs\b|लगाया.*(बनाम|और).*वैल्यू|રોક્યા.*વેલ્યુ/i,
    bench: /\bbenchmark\b|\bvs\.? (?:the )?(?:nifty|index|market)\b|\bcompare.*\b(?:nifty|index|market)\b|बेंचमार्क|બેન્ચમાર્ક/i,
    returns: /\breturns?\b|\bcagr\b|\bperformance\b|\bperforming\b|\bxirr\b|रिटर्न|प्रदर्शन|રિટર્ન|પ્રદર્શન/i,
    gain: /\bprofits?\b|\bgains?\b|\blos(?:s|ses)\b|\bp ?& ?l\b|\bearn(?:ed|ings?)\b|मुनाफ|लाभ|नुकसान|फ़?ायद|નફ|નુકસાન|ફાયદ/i,
    category: /\bcategor(?:y|ies)\b|\bstyles?\b|\b(?:large|mid|small|flexi|multi) ?caps?\b|\bsectors?\b|कैटेगरी|શ્રેણી|કેટેગરી/i,
    mix: /\btypes?\b|\bproducts?\b|\binstruments?\b|\bkinds?\b|\bmf vs\b|\bstocks? vs\b|\bfds? vs\b|\basset types?\b|प्रकार|પ્રકાર/i,
    allocation: /\ballocat\w*|\bassets?(?: class(?:es)?)?\b|\bequity\b|\bdebt\b|\bsplit\b|\bspread\b|\bdistribut\w*|\bdiversif\w*|\bbreak ?(?:up|down)\b|\bmix\b|एसेट|आवंटन|इक्विटी|डेट|बँटवारा|એસેટ|ફાળવણી|ઇક્વિટી|વહેંચણી/i,
    holdings: /\bholdings?\b|\bfunds?\b|\bschemes?\b|\binvestments?\b|\bvalue\b|\bportfolio\b|\bmoney\b|होल्डिंग|फंड|पोर्टफोलियो|હોલ્ડિંગ|ફંડ|પોર્ટફોલિયો/i,
    personal: /\b(my|mine|me|i|our|his|her|their|client'?s?)\b|मेरा|मेरे|मेरी|हमारा|મારું|મારો|મારા|મારી|અમારું/i,
    // general (no portfolio needed)
    top: /\b(top|best|highest|leading|ranking|rank)\b.*\b(funds?|schemes?|mfs?)\b|\b(funds?|schemes?) by (?:\d+[- ]?(?:y|yr|year) )?returns?\b|टॉप.*(फंड|स्कीम)|ટોપ.*(ફંડ|સ્કીમ)/i,
    index: /\bnifty\b|\bsensex\b|\bindex\b|\bindices\b|\bmid ?cap ?150\b|\bsmall ?cap ?250\b|\bstock market\b|\bmarket (?:trend|growth|chart|performance)\b|निफ्टी|सेंसेक्स|બજાર|નિફ્ટી|સેન્સેક્સ/i,
    proj: /\b(sips?|lump ?sums?|one[- ]time|invest(?:ing|ed)?|monthly|per month|a month)\b|एसआईपी|एकमुश्त|हर महीने|મહિને|એકસાથે/i,
    // partner book
    clients: /\bclients?\b|\binvestors?\b|क्लाइंट|ક્લાયન્ટ/i,
    alerts: /\balerts?\b|\battention\b|\bstopped\b|\brisk mismatch\b/i,
  };

  // "2020-2026", "2020 to 2026", "since 2021", "last 5 years"
  function yearRange(q, now) {
    const s = String(q || "");
    const ny = now.getFullYear();
    let m = /\b((?:19|20)\d{2})\s*(?:-|–|—|to|till|until|through|thru|and|से|थी|સુધી|થી)\s*((?:19|20)\d{2})\b/i.exec(s);
    if (m) { const a = +m[1], b = +m[2]; return { from: Math.min(a, b), to: Math.max(a, b), asked: `${Math.min(a, b)}-${Math.max(a, b)}` }; }
    m = /\b(?:since|from|after)\s+((?:19|20)\d{2})\b|\b((?:19|20)\d{2})\s*(?:से|થી)/i.exec(s);
    if (m) { const a = +(m[1] || m[2]); return { from: a, to: ny, asked: `${a}-${ny}` }; }
    m = /\b(?:last|past|previous)\s+(\d{1,2})\s*(?:years?|yrs?)\b|पिछले\s*(\d{1,2})\s*साल|છેલ્લાં?\s*(\d{1,2})\s*વર્ષ/i.exec(s);
    if (m) { const n = +(m[1] || m[2] || m[3]); return { from: ny - n + 1, to: ny, asked: `${ny - n + 1}-${ny}`, lastN: n }; }
    m = /\bin\s+((?:19|20)\d{2})\b/i.exec(s);
    if (m) return { from: +m[1], to: +m[1], asked: m[1] };
    return null;
  }

  function parseAmount(s) {
    const units = { k: 1e3, thousand: 1e3, "हज़ार": 1e3, "हजार": 1e3, "હજાર": 1e3, l: 1e5, lakh: 1e5, lakhs: 1e5, lac: 1e5, lacs: 1e5, "लाख": 1e5, "લાખ": 1e5, cr: 1e7, crore: 1e7, crores: 1e7, "करोड़": 1e7, "કરોડ": 1e7 };
    const rx = /(?:₹|rs\.?|inr)?\s*(\d{1,3}(?:,\d{2,3})+|\d+(?:\.\d+)?)\s*(k|thousand|lakhs?|lacs?|l|cr|crores?|हज़ार|हजार|लाख|करोड़|હજાર|લાખ|કરોડ)?(?![\d%])(?!\s*(?:years?|yrs?|y\b|months?|%|percent|साल|वर्ष|વર્ષ|ટકા|प्रतिशत))/gi;
    let m, best = null;
    while ((m = rx.exec(s))) {
      const n = parseFloat(m[1].replace(/,/g, "")) * (units[(m[2] || "").toLowerCase()] || 1);
      if (/^(19|20)\d{2}$/.test(m[1]) && !m[2]) continue; // a year, not an amount
      if (n >= 100 && (!best || n > best)) best = n;
    }
    return best;
  }
  function parseProjection(q) {
    const s = String(q || "");
    const amount = parseAmount(s);
    const ym = /(\d{1,2})\s*(?:years?|yrs?|y\b|साल|वर्ष|વર્ષ)/i.exec(s);
    const rm = /(\d{1,2}(?:\.\d+)?)\s*(?:%|percent|प्रतिशत|ટકા)/i.exec(s);
    const lump = /\blump ?sums?\b|\bone[- ]time\b|\bonce\b|एकमुश्त|एक बार|એકસાથે|એક વાર/i.test(s);
    const sip = /\bsips?\b|\bmonthly\b|\bper month\b|\ba month\b|\bevery month\b|एसआईपी|हर महीने|महीना|મહિને|દર મહિને/i.test(s);
    return { amount, years: ym ? +ym[1] : null, rate: rm ? +rm[1] : null, mode: lump || !sip ? "lump" : "sip" };
  }

  function chartType(q) {
    const s = String(q || "");
    let un = null;
    for (const [rx, name, closest] of UNSUPPORTED) if (rx.test(s)) { un = { name, closest }; break; }
    let type = null, first = Infinity;
    for (const [t, rx] of TYPE_RX) { const m = rx.exec(s); if (m && m.index < first) { first = m.index; type = t; } }
    if (type === "line" && /\bonline\b/i.test(s) && !/\bline (chart|graph)\b/i.test(s)) type = null;
    return { type, unsupported: un };
  }

  // Is this a chart request? last = the previous chart request in this chat, so
  // "make it a pie chart" or "now as a line" re-draws the same data.
  function detect(q, opts = {}) {
    const s = String(q || "").trim();
    if (!s || s.length > 400) return null;
    const isChart = CHART_WORD.test(s) && !NOT_CHART.test(s);
    const { type, unsupported } = chartType(s);
    const last = opts.last || null;
    // "make it a pie" / "as a line instead" / "show the same as bars"
    const restyle = last && (type || unsupported) && /\b(it|that|this|same|instead|now|again|too)\b|इसे|इसको|इसी|આને|એને|એ જ/i.test(s) && !metricOf(s, opts).metric;
    if (!isChart && !restyle) return null;
    if (LEARN.test(s) && !ACT.test(s.replace(LEARN, "")) && !R.personal.test(s)) return null; // "what is a pie chart?"
    if (restyle) return { ...last, q: s, type, unsupported, restyle: true };
    const m = metricOf(s, opts);
    const n = /\b(?:top|best|worst|bottom|lowest|highest)\s+(\d{1,2})\b|\b(\d{1,2})\s+(?:best|worst|lowest|highest|weakest)\b/i.exec(s);
    return { q: s, type, unsupported, ...m, qual: qualOf(s, opts), topN: n ? +(n[1] || n[2]) : null, range: yearRange(s, opts.now || new Date()) };
  }

  // The part of a chart request that asks for something else as well:
  // "chart her weak funds and tell me what to say on the call" -> "tell me what to say on the call".
  // The chat draws the chart AND answers this part, so nothing asked is dropped.
  function rest(q) {
    const s = String(q || "");
    const parts = s.split(/\s*(?:[?;.]\s+|,\s*(?:and\s+)?|\s+(?:and also|and then|also|plus|and)\s+)(?=(?:also\s+)?(?:tell|explain|why|what|how|which|who|should|suggest|give|list|write|prepare|draft|summari[sz]e|compare|is|are|can|do|does)\b)/i);
    const other = parts.slice(1).filter(p => p && !CHART_WORD.test(p) && p.split(/\s+/).length >= 3);
    return other.length ? other.join(". ") : null;
  }

  // "bad performance scheme", "underperforming funds", "worst 3": only the laggards.
  const BAD = /\b(bad|badly|poor(?:ly)?|worst|weak(?:est)?|under-?perform\w*|lagg(?:ing|ards?)|trail(?:ing|s)?|losing|loss[- ]making|not (?:doing|performing) well|non[- ]performing)\b|खराब|कमज़ोर|कमजोर|ખરાબ|નબળ/i;
  const GOOD = /\b(good|best|strong(?:est)?|out-?perform\w*|beating|winners?)\b|अच्छ|સારા|સારું/i;
  function isOwn(s, opts = {}) {
    return /\b(my|mine|her|his|their|our|client'?s?)\b|मेरे|મારા/i.test(s) || !!(opts.who && new RegExp("\\b" + opts.who + "(?:'?s)?\\b", "i").test(s));
  }
  function qualOf(s, opts) { return BAD.test(s) ? "bad" : GOOD.test(s) && (!R.top.test(s) || isOwn(s, opts)) ? "good" : null; }

  function metricOf(s, opts = {}) {
    const personal = R.personal.test(s);
    for (const [rx, thing] of UNKNOWN) if (rx.test(s) && !(thing === "share price" && R.holdings.test(s) && personal && !/\bprice\b/i.test(s))) return { metric: "unknown", thing };
    // General charts that need no portfolio.
    // "top funds" is the market ranking, unless it's someone's own funds ("her best funds", "Riya's top 3").
    if (R.top.test(s) && !isOwn(s, opts)) return { metric: "top" };
    const p = parseProjection(s);
    if (p.amount && p.years && R.proj.test(s) && !/\bmy (portfolio|funds?|holdings?)\b/i.test(s)) return { metric: "projection", proj: p };
    if (R.index.test(s) && !(personal && R.bench.test(s))) {
      if (!(personal && R.holdings.test(s))) return { metric: "index" };
      return { metric: "bench" };
    }
    // Partner's whole book.
    if (opts.book) {
      if (R.alerts.test(s)) return { metric: "alerts" };
      if (R.nj.test(s)) return { metric: "bookNJ" };
      if (R.sip.test(s)) return { metric: "sipBook" };
      if (R.score.test(s)) return { metric: "clientsScore" };
      if (R.clients.test(s) && !R.yearly.test(s)) return { metric: "clientsValue" };
    }
    if (R.yearly.test(s) && !/\bannual (?:return|fee|cost)/i.test(s) && !(R.returns.test(s) && /\bcagr\b|\bby (fund|holding|scheme)\b/i.test(s))) {
      if (R.invested.test(s)) return { metric: "yearly", sub: "invested" };
      if (R.profit.test(s)) return { metric: "yearly", sub: "profit" };
      if (R.goal.test(s) || R.sip.test(s)) { /* fall through: goal/sip charts */ } else return { metric: "yearly", sub: "value" };
    }
    if (R.goal.test(s)) return { metric: "goal" };
    if (R.sip.test(s)) return { metric: "sip" };
    if (R.cost.test(s)) return { metric: "cost" };
    if (R.score.test(s)) return { metric: "score" };
    if (R.nj.test(s)) return { metric: "nj" };
    if (R.ivv.test(s)) return { metric: "investedVsValue" };
    if (R.bench.test(s)) return { metric: "bench" };
    // "bad performance scheme" / "worst funds": judge against the benchmark, not the raw return.
    if (qualOf(s, opts) && (R.returns.test(s) || (BAD.test(s) && R.holdings.test(s) && !R.gain.test(s)))) return { metric: "bench" };
    if (R.gain.test(s)) return { metric: "gain" };
    if (R.returns.test(s)) return { metric: "returns" };
    if (R.category.test(s)) return { metric: "category" };
    if (R.mix.test(s)) return { metric: "mix" };
    if (R.allocation.test(s)) return { metric: "allocation" };
    if (R.holdings.test(s)) return { metric: R.yearly.test(s) ? "yearly" : (/\bportfolio\b|पोर्टफोलियो|પોર્ટફોલિયો/i.test(s) ? null : "holdings"), ...(R.yearly.test(s) ? { sub: "value" } : {}) };
    if (opts.book && R.clients.test(s)) return { metric: "clientsValue" };
    return { metric: null };
  }

  // ------------------------------------------------------------ chart types per metric
  // shape: share (parts of a total), items (separate values), signed (may be < 0), time (over time)
  const SHAPE = {
    allocation: "share", mix: "share", category: "share", holdings: "share", nj: "share", sip: "share", bookNJ: "share", sipBook: "share", clientsValue: "share",
    gain: "signed", returns: "items", bench: "items", cost: "items", score: "items", clientsScore: "items", alerts: "items", top: "items", investedVsValue: "items",
    goal: "progress", yearly: "time", projection: "time", index: "time",
  };
  const DEFAULT_TYPE = { allocation: "pie", mix: "pie", category: "donut", holdings: "hbar", nj: "donut", sip: "hbar", bookNJ: "donut", sipBook: "hbar", clientsValue: "hbar",
    gain: "hbar", returns: "hbar", bench: "hbar", cost: "hbar", score: "hbar", clientsScore: "hbar", alerts: "bar", top: "hbar", investedVsValue: "hbar",
    goal: "donut", yearly: "bar", projection: "line", index: "line" };
  // Pick the type to draw and, if it isn't the one asked for, why.
  function decideType(req, metric, data) {
    const shape = SHAPE[metric];
    let want = req.type, why = null, asked = req.type;
    if (req.unsupported) {
      asked = req.unsupported.name;
      want = req.unsupported.closest || req.type || null;
      why = "unsupported";
    }
    if (!want) want = metric === "yearly" ? (req.sub === "value" ? "line" : "bar") : DEFAULT_TYPE[metric] || "bar";
    const negative = (data || []).some(v => v < 0);
    let fit = want;
    if (shape === "time") {
      if (want === "pie" || want === "donut") { fit = metric === "yearly" && req.sub !== "value" ? "bar" : "line"; why = why || "time"; }
      if (want === "hbar") fit = "bar";
    } else if (shape === "share") {
      if (want === "line" || want === "area") { fit = DEFAULT_TYPE[metric] === "hbar" ? "hbar" : "pie"; why = why || "items"; }
      if ((want === "pie" || want === "donut") && negative) { fit = "hbar"; why = why || "negative"; }
    } else if (shape === "signed" || shape === "items") {
      if (want === "pie" || want === "donut") {
        if (shape === "signed" && negative) { fit = "hbar"; why = why || "negative"; }
        else if (shape === "items") { fit = "hbar"; why = why || "whole"; }
      }
      if (want === "line" || want === "area") { fit = "hbar"; why = why || "items"; }
    } else if (shape === "progress") {
      if (want === "line" || want === "area") { fit = "donut"; why = why || "items"; }
      if (want === "pie") fit = "donut";
    }
    if (fit === "bar" && shape !== "time" && metric !== "alerts") fit = "hbar"; // long names read better sideways (still a bar chart)
    return { type: fit, asked, why: why && (why === "unsupported" || fit !== want || req.unsupported) ? why : null, shown: fit };
  }

  // ------------------------------------------------------------ data
  // One shape for a scan analysis and an NJ client record.
  const cap1 = t => t.charAt(0).toUpperCase() + t.slice(1);
  function cagrOf(inv, val, yrs) { return inv > 0 && val > 0 && yrs >= 1 ? (Math.pow(val / inv, 1 / yrs) - 1) * 100 : inv > 0 ? (val / inv - 1) * 100 : 0; }
  function fromScan(a) {
    const perf = ((a.checks || []).find(c => c.key === "performance") || {}).data;
    const perfRows = Array.isArray(perf) ? perf : (perf && (perf.funds || perf.rows)) || [];
    const costData = ((a.checks || []).find(c => c.key === "cost") || {}).data;
    const costRows = Array.isArray(costData) ? costData : (costData && costData.rows) || [];
    const hs = (a.holdings || []).map(h => {
      const pr = perfRows.find(p => p.fund === h.name) || {};
      const cr = costRows.find(c => c.fund === h.name) || {};
      return { name: h.owner ? `${h.name} (${h.owner})` : h.name, value: +h.value || 0, invested: +h.invested || 0, years: h.years || null, category: h.category || "",
        kind: h.kind || "mf", equity: h.equity ?? 1, nj: !!h.nj, ter: cr.ter ?? null, fund3y: pr.cagr3 ?? null, bench3y: pr.benchmarkCagr3 ?? null, benchName: pr.benchmark || null, id: h.id };
    });
    const goalCheck = (a.checks || []).find(c => c.key === "goal");
    return {
      src: "scan", holdings: hs,
      mix: (a.mix || []).map(m => ({ label: m.label, value: m.value })),
      category: ((a.mfMix && a.mfMix.byCategory) || []).map(m => ({ label: m.label, value: m.value })),
      goal: goalCheck && goalCheck.data ? { name: (a.investor && a.investor.goal && a.investor.goal.name) || "", progress: goalCheck.data.progress } : null,
      score: a.score, checks: (a.checks || []).filter(c => c.max > 0).map(c => ({ label: c.title, kept: round(Math.max(0, c.max - (c.penalty || 0)), 1), max: c.max })),
      sipTotal: a.investor && a.investor.sip, perAsset: true,
    };
  }
  function fromNJ(c) {
    const s = c.summary || {};
    const hs = (c.holdings || []).map(h => ({
      name: h.name, value: +h.value || 0, invested: +h.invested || 0, years: h.years || null, category: h.category || h.product || "", kind: h.kind || "mf",
      equity: h.underlying ? h.underlying.equity : (h.assetClass === "Equity" ? 1 : 0), underlying: h.underlying || null, product: h.product || "",
      nj: h.source === "nj", ter: h.kind === "mf" && h.ter != null ? h.ter : null, fund3y: h.cagr3 ?? null, bench3y: h.benchmarkCagr3 ?? null, benchName: h.benchmark || null,
      sip: h.sip && h.sip.status === "active" ? +h.sip.amount || 0 : 0, sipStart: h.sip && h.sip.startedOn, id: h.id,
    }));
    const g = (c.xray && c.xray.goal) || null, pg = c.profile && c.profile.goal;
    const mix = {};
    hs.forEach(h => { const k = h.product || h.kind; mix[k] = (mix[k] || 0) + h.value; });
    const cat = {};
    hs.filter(h => h.kind === "mf").forEach(h => { cat[h.category] = (cat[h.category] || 0) + h.value; });
    return {
      src: "nj", holdings: hs, name: c.profile && c.profile.name,
      mix: Object.entries(mix).map(([label, value]) => ({ label, value })),
      category: Object.entries(cat).map(([label, value]) => ({ label, value })),
      under: s.underlying || null,
      goal: g && g.progress != null ? { name: (pg && pg.name) || "", progress: g.progress } : null,
      score: c.xray && c.xray.score, checks: null,
      njValue: s.njValue, outsideValue: s.outsideValue,
    };
  }
  function allocationOf(P) {
    if (P.under) {
      const out = ["equity", "debt", "gold", "cash"].map(k => ({ key: k, value: (P.under[k] && P.under[k].value) || 0 }));
      return out.filter(x => x.value > 0);
    }
    const acc = { equity: 0, debt: 0, gold: 0 };
    P.holdings.forEach(h => {
      if (h.kind === "gold" || /gold|silver/i.test(h.category)) acc.gold += h.value;
      else { const e = Math.max(0, Math.min(1, h.equity ?? 1)); acc.equity += h.value * e; acc.debt += h.value * (1 - e); }
    });
    return Object.entries(acc).map(([key, value]) => ({ key, value: Math.round(value) })).filter(x => x.value > 0);
  }
  const CLASS_COLOR = { equity: "var(--v2)", debt: "var(--v1)", gold: "var(--v3)", cash: "var(--v-muted)", hybrid: "var(--v4)" };
  const PALETTE = ["var(--v1)", "var(--v2)", "var(--v3)", "var(--v4)", "var(--v5)", "var(--v6)"];
  const cap = s => s.charAt(0).toUpperCase() + s.slice(1);

  // Year-by-year estimate for a set of holdings. Each holding's money goes in
  // as a lump sum when it was bought (years held) plus, for an active SIP, a
  // monthly amount since the SIP started. Growth between then and today is a
  // steady rate that lands exactly on today's value, or (when we have the
  // fund's AMFI NAV history) the fund's real ups and downs scaled to land there.
  function yearly(holdings, now, navs = {}) {
    const end = now.getTime();
    let assumed = 0, navUsed = 0;
    const plans = holdings.filter(h => h.invested > 0 && h.value > 0).map(h => {
      if (!h.years) assumed++;
      const yrs = Math.max(0.1, h.years || 3);
      const start = end - yrs * YEAR;
      const flows = [];
      let sipTotal = 0;
      if (h.sip > 0 && h.sipStart) {
        const s0 = Math.max(start, Date.parse(h.sipStart + "T00:00:00") || start);
        const months = Math.max(0, Math.floor((end - s0) / (YEAR / 12)));
        sipTotal = h.sip * months;
        if (sipTotal > h.invested) { const each = h.invested / Math.max(1, months); for (let i = 0; i < months; i++) flows.push([s0 + i * YEAR / 12, each]); sipTotal = h.invested; }
        else for (let i = 0; i < months; i++) flows.push([s0 + i * YEAR / 12, h.sip]);
      }
      if (h.invested - sipTotal > 0.5) flows.unshift([start, h.invested - sipTotal]);
      // growth index g(t)
      const series = navs[h.id] && navs[h.id].length > 5 ? navs[h.id] : null;
      let g;
      if (series) {
        navUsed++;
        const t0 = series[0].t, v0 = series[0].v, tN = series[series.length - 1].t, vN = series[series.length - 1].v;
        const r = Math.log(vN / v0) / Math.max((tN - t0) / YEAR, 0.25);
        const at = t => { if (t <= t0) return v0 * Math.exp(r * (t - t0) / YEAR); let lo = 0, hi = series.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (series[m].t <= t) lo = m; else hi = m - 1; } return series[lo].v; };
        g = at;
      } else {
        // steady rate r: sum c_i (1+r)^((end - t_i)/YEAR) = value
        const fv = r => flows.reduce((s, [t, c]) => s + c * Math.pow(1 + r, (end - t) / YEAR), 0);
        let lo = -0.95, hi = 5;
        for (let i = 0; i < 80; i++) { const mid = (lo + hi) / 2; if (fv(mid) > h.value) hi = mid; else lo = mid; }
        const r = (lo + hi) / 2;
        g = t => Math.pow(1 + r, (t - start) / YEAR);
      }
      const raw = t => flows.reduce((s, [ti, c]) => s + (ti <= t ? c * g(t) / g(ti) : 0), 0);
      const k = h.value / (raw(end) || 1);
      return { start, value: t => k * raw(t), invested: t => flows.reduce((s, [ti, c]) => s + (ti <= t ? c : 0), 0) };
    });
    if (!plans.length) return null;
    const firstYear = new Date(Math.min(...plans.map(p => p.start))).getFullYear();
    const thisYear = now.getFullYear();
    const rows = [];
    let pv = 0, pi = 0;
    for (let y = firstYear; y <= thisYear; y++) {
      const t = Math.min(new Date(y, 11, 31, 23, 59).getTime(), end);
      const v = plans.reduce((s, p) => s + p.value(t), 0), inv = plans.reduce((s, p) => s + p.invested(t), 0);
      rows.push({ year: y, value: Math.round(v), invested: Math.round(inv), put: Math.round(inv - pi), profit: Math.round(v - pv - (inv - pi)), partial: y === thisYear });
      pv = v; pi = inv;
    }
    return { rows, firstYear, thisYear, assumed, navUsed, funds: plans.length };
  }

  // ------------------------------------------------------------ answer
  // ctx: { lang, mode: "general"|"ewealth"|"partner", analysis, client, book:{clients, overview},
  //        fetchJSON(url, init) -> Promise<json>, growth(holdings) -> Promise<{indices, funds}>, now }
  async function answer(req, ctx = {}) {
    const lang = ctx.lang || "en", T = (k, v) => tx(lang, k, v), now = ctx.now || new Date();
    const out = { text: "", charts: [], notes: [], menu: [], action: null, metric: req.metric, req };
    const say = s => { out.text += (out.text ? "\n\n" : "") + s; };
    const P = ctx.analysis ? fromScan(ctx.analysis) : ctx.client ? fromNJ(ctx.client) : null;
    const book = !P && ctx.book && ctx.book.clients ? ctx.book : null;
    const menu = () => {
      const m = P ? ["m.allocation", "m.holdings", "m.yearly", "m.value", "m.gain", "m.cost", "m.goal"]
        : book ? ["m.clients", "m.scores", "m.bookNJ", "m.sipBook"] : [];
      if (ctx.mode !== "partner" || !P) m.push("m.top", "m.proj", "m.index");
      out.menu = m.slice(0, 7).map(k => T(k));
    };
    const typeName = t => (TX["type." + t] ? T("type." + t) : t);
    const explain = (d) => {
      if (!d.why) return;
      if (d.why === "unsupported") say(T("unsupportedType", { a: d.asked, g: typeName(d.type) }));
      else say(T("unfit." + d.why, { a: typeName(d.asked), g: typeName(d.type) }));
    };
    const src = P ? T(P.src === "nj" ? "src.nj" : "src.scan") : book ? T("src.nj") : "";

    let metric = req.metric;
    if (metric === "unknown") {
      say(T("unknownData", { x: req.thing })); menu(); say(T("canDraw")); return out;
    }
    // No metric named but a type was: a pie/donut is the asset mix, a line or
    // area the value over the years, bars the holdings.
    if (!metric && P && (req.type || (req.unsupported && req.unsupported.closest))) {
      const ty = req.type || req.unsupported.closest;
      metric = ty === "pie" || ty === "donut" ? "allocation" : ty === "line" || ty === "area" ? "yearly" : "holdings";
      if (metric === "yearly") req = { ...req, sub: "value" };
      out.metric = metric;
    }
    // Defaults when no metric was named.
    if (!metric) {
      if (P) {
        const a = await answer({ ...req, metric: "allocation", type: null, unsupported: null }, ctx);
        const b = await answer({ ...req, metric: "holdings", type: null, unsupported: null }, ctx);
        out.charts = [...a.charts, ...b.charts];
        if (req.unsupported) say(T("unsupportedType", { a: req.unsupported.name, g: [typeName("pie"), typeName("hbar")].join(" + ") }));
        say(T("herePlural"));
        out.notes = [...new Set([...a.notes, ...b.notes])];
        out.metric = "overview";
        return out;
      }
      if (book) {
        const a = await answer({ ...req, metric: "clientsValue", type: null, unsupported: null }, ctx);
        const b = await answer({ ...req, metric: "clientsScore", type: null, unsupported: null }, ctx);
        out.charts = [...a.charts, ...b.charts]; say(T("herePlural")); out.notes = a.notes; out.metric = "overview";
        return out;
      }
      if (ctx.mode === "partner") { say(T("bookOnly")); return out; }
      say(T("needScan")); out.action = "scan"; menu(); out.menu = out.menu.slice(-3); say(T("canDraw")); return out;
    }

    // ---- general charts (no portfolio needed)
    if (metric === "top") {
      const AI = root.XRayAI;
      const rq = (AI && AI.rankQuery && AI.rankQuery(req.q)) || { n: 10, period: 3, cat: null };
      if (!/\b(top|best)\s*\d/i.test(req.q) && !/\b\d{1,2}\s*(best|top|funds?|schemes?)\b/i.test(req.q)) rq.n = 10;
      let j = null;
      try { j = ctx.fetchJSON ? await ctx.fetchJSON(`api/funds/top?period=${rq.period}&n=${rq.n}${rq.cat ? "&category=" + encodeURIComponent(rq.cat) : ""}`) : null; } catch (_) { j = null; }
      if (j && j.state === "building") { say(T("warming", { x: j.done || 0, t: j.total || "?" })); out.failed = "warming"; return out; }
      if (!j || !Array.isArray(j.list) || !j.list.length) { say(T("liveDown")); out.failed = "live"; menu(); out.menu = out.menu.filter(x => x !== T("m.top") && x !== T("m.index")); if (out.menu.length) say(T("canDraw")); return out; }
      const d = decideType(req, "top", j.list.map(f => f.ret));
      explain(d);
      const title = T("topFunds", { n: j.list.length, c: rq.cat ? rq.cat + " " : "", p: j.period || rq.period });
      out.charts.push({ type: d.type, title, unit: "pct", labels: j.list.map(f => f.name), series: [{ name: T("Return"), values: j.list.map(f => f.ret) }], sub: j.list.map(f => f.category) });
      say(T("here", { t: title }));
      const date = j.asOf ? new Date(j.asOf + "T00:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "";
      out.notes.push(T("topNote", { t: j.total || j.list.length, d: date }));
      return out;
    }
    if (metric === "projection") {
      const p = req.proj || parseProjection(req.q);
      const amount = p.amount || 10000, years = Math.max(1, Math.min(40, p.years || 15)), rate = Math.max(0, Math.min(30, p.rate == null ? 12 : p.rate));
      const rows = [];
      const m = rate / 100 / 12;
      let v = p.mode === "lump" ? amount : 0, inv = p.mode === "lump" ? amount : 0;
      for (let y = 1; y <= years; y++) {
        for (let i = 0; i < 12; i++) { if (p.mode === "sip") { v += amount; inv += amount; } v *= 1 + m; }
        rows.push({ year: y, value: Math.round(v), invested: Math.round(inv) });
      }
      const d = decideType(req, "projection", []);
      explain(d);
      const title = T(p.mode === "lump" ? "projLump" : "projSip", { a: fmtINR(amount), y: years, r: rate });
      const yl = T("year");
      out.charts.push({ type: d.type, title, unit: "inr", labels: rows.map(r => `${yl} ${r.year}`), short: rows.map(r => String(r.year)),
        series: [{ name: T("Value"), values: rows.map(r => r.value) }, { name: T("Invested"), values: rows.map(r => r.invested), muted: true }] });
      say(T("here", { t: title }));
      const last = rows[rows.length - 1];
      say(T("read.proj", { i: "₹" + fmtINR(last.invested), v: "₹" + fmtINR(last.value) }));
      if (p.rate == null) out.notes.push(T("projAssumed", { x: T("a.rate"), v: "12%" }));
      if (!p.years) out.notes.push(T("projAssumed", { x: T("a.years"), v: "15 " + T("years") }));
      out.notes.push(T("projNote", { r: rate }));
      out.notes.push(T("src.calc"));
      return out;
    }
    if (metric === "index") {
      const want = [];
      const s = req.q;
      if (/mid ?cap/i.test(s)) want.push("midcap150");
      if (/small ?cap/i.test(s)) want.push("smallcap250");
      if (/next ?50/i.test(s)) want.push("next50");
      if (/nifty ?500/i.test(s)) want.push("nifty500");
      if (!want.length || /nifty ?50(?!0)|sensex|निफ्टी|નિફ્ટી/i.test(s)) want.unshift("nifty50");
      const names = { nifty50: "Nifty 50", midcap150: "Nifty Midcap 150", smallcap250: "Nifty Smallcap 250", next50: "Nifty Next 50", nifty500: "Nifty 500" };
      const yrm = /(\d{1,2})\s*(?:years?|yrs?|y\b|साल|વર્ષ)/i.exec(s) || (req.range && req.range.lastN ? [0, req.range.lastN] : null);
      const askedYears = yrm ? +yrm[1] : 5;
      const yrs = Math.max(1, Math.min(5, askedYears));
      let j = null;
      try { j = ctx.growth ? await ctx.growth([]) : null; } catch (_) { j = null; }
      const lines = want.map(k => j && j.indices && j.indices[k] ? { k, pts: (j.indices[k].points || []).map(([d, v]) => ({ t: Date.parse(d + "T00:00:00"), v: +v })).filter(p => p.v > 0) } : null).filter(x => x && x.pts.length > 5);
      if (!lines.length) { say(T("liveDown")); out.failed = "live"; menu(); out.menu = out.menu.filter(x => x !== T("m.top") && x !== T("m.index")); if (out.menu.length) say(T("canDraw")); return out; }
      const endT = Math.max(...lines.map(l => l.pts[l.pts.length - 1].t)), t0 = endT - yrs * YEAR;
      // monthly grid
      const grid = [];
      for (let t = t0; t <= endT + DAY; t += YEAR / 12) grid.push(Math.min(t, endT));
      const at = (pts, t) => { let r = null; for (const p of pts) { if (p.t <= t) r = p.v; else break; } return r; };
      const d = decideType(req, "index", []);
      explain(d);
      const series = lines.map((l, i) => {
        const base = at(l.pts, t0) || l.pts[0].v;
        return { name: names[l.k], values: grid.map(t => { const v = at(l.pts, t); return v == null ? null : round(v / base * 100, 1); }), color: PALETTE[(i + 1) % PALETTE.length] };
      });
      const fmtM = t => new Date(t).toLocaleDateString("en-IN", { month: "short", year: "2-digit" });
      const title = T("index", { x: lines.map(l => names[l.k]).join(", "), y: yrs + " " + T(yrs === 1 ? "year" : "years") });
      out.charts.push({ type: d.type === "bar" ? "line" : d.type, title, unit: "idx", labels: grid.map(fmtM), series });
      say(T("here", { t: title }));
      series.forEach(se => { const v = se.values[se.values.length - 1]; if (v != null) say(T("read.index", { x: se.name, v: round(v, 0) })); });
      if (/sensex|सेंसेक्स|સેન્સેક્સ/i.test(s)) out.notes.push(T("sensex"));
      if (askedYears > 5) out.notes.push(T("maxYears"));
      const date = j.asOf ? new Date(j.asOf + "T00:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "";
      out.notes.push(T("indexNote", { d: date }));
      return out;
    }

    // ---- partner book
    if (["clientsValue", "clientsScore", "bookNJ", "sipBook", "alerts"].includes(metric)) {
      if (!book) { if (ctx.mode === "partner") { say(T("clientOnly")); return out; } metric = metric === "bookNJ" ? "nj" : metric === "sipBook" ? "sip" : metric === "clientsScore" ? "score" : "holdings"; }
      else {
        const cs = book.clients.slice();
        let spec;
        if (metric === "clientsValue") {
          cs.sort((a, b) => b.totalValue - a.totalValue);
          spec = { title: T("clientsValue"), unit: "inr", labels: cs.map(c => c.name), series: [{ name: T("Value"), values: cs.map(c => c.totalValue) }] };
        } else if (metric === "clientsScore") {
          cs.sort((a, b) => a.score - b.score);
          spec = { title: T("clientsScore"), unit: "num", max: 100, labels: cs.map(c => c.name), series: [{ name: T("Score"), values: cs.map(c => c.score) }],
            colors: cs.map(c => c.score >= 80 ? "var(--v1)" : c.score >= 65 ? "var(--v3)" : "var(--c-bad)") };
        } else if (metric === "bookNJ") {
          const o = book.overview || {};
          const nj = o.aumWithNJ ?? cs.reduce((s, c) => s + (c.njValue || 0), 0), outv = o.outsideNJ ?? cs.reduce((s, c) => s + (c.outsideValue || 0), 0);
          spec = { title: T("bookNJ"), unit: "inr", labels: [T("With NJ"), T("Outside NJ")], series: [{ name: T("Value"), values: [nj, outv] }], colors: ["var(--v1)", "var(--v-muted)"] };
        } else if (metric === "sipBook") {
          const xs = cs.filter(c => c.sipMonthly > 0).sort((a, b) => b.sipMonthly - a.sipMonthly);
          if (!xs.length) { say(T("noActiveSip")); return out; }
          spec = { title: T("sipBook"), unit: "inr", labels: xs.map(c => c.name), series: [{ name: "SIP", values: xs.map(c => c.sipMonthly) }] };
        } else {
          const ALERT = { sip_stopped: "SIP stopped", risk_mismatch: "Risk mismatch", idle_cash: "Idle cash", outside_assets: "Money outside NJ", goal_at_risk: "Goal at risk", high_cost: "High cost", low_score: "Low score" };
          const n = {};
          cs.forEach(c => (c.alerts || []).forEach(a => { n[a] = (n[a] || 0) + 1; }));
          const ks = Object.keys(n).sort((a, b) => n[b] - n[a]);
          spec = { title: T("alerts"), unit: "num", labels: ks.map(k => ALERT[k] || k), series: [{ name: T("Clients"), values: ks.map(k => n[k]) }] };
        }
        const d = decideType(req, metric, spec.series[0].values);
        explain(d);
        out.charts.push(shareSpec({ ...spec, type: d.type }, lang, out.notes));
        say(T("here", { t: spec.title }));
        out.notes.push(src);
        return out;
      }
    }

    // ---- portfolio charts
    if (!P) {
      if (ctx.mode === "partner") { say(T("bookOnly")); return out; }
      if (ctx.mode === "ewealth") { say(T("noNJ")); out.failed = "nj"; return out; }
      say(T("needScan")); out.action = "scan"; return out;
    }
    const hs = P.holdings.filter(h => h.value > 0 || h.invested > 0);
    if (!hs.length) { say(T("noHoldings")); return out; }
    // Partner looking at a client: the chart is about the client, not "your" money.
    const first = ctx.mode === "partner" && P.name ? String(P.name).split(" ")[0] : null;
    const whose = first ? first + (lang === "hi" ? " के " : lang === "gu" ? "ના " : "'s ") : "";
    const keepN = (xs) => (req.topN ? xs.slice(0, req.topN) : xs);
    let spec = null, reading = null;
    const byValue = hs.slice().sort((a, b) => b.value - a.value);
    switch (metric) {
      case "allocation": {
        const al = allocationOf(P);
        spec = { title: T("allocation"), unit: "inr", labels: al.map(x => T(cap(x.key))), series: [{ name: T("Value"), values: al.map(x => x.value) }], colors: al.map(x => CLASS_COLOR[x.key]) };
        break;
      }
      case "mix": spec = { title: first ? T("mixOf", { n: first }) : T("mix"), unit: "inr", labels: P.mix.map(m => m.label), series: [{ name: T("Value"), values: P.mix.map(m => m.value) }] }; break;
      case "category": {
        const c = P.category.length ? P.category : P.mix;
        spec = { title: T("category"), unit: "inr", labels: c.map(m => m.label), series: [{ name: T("Value"), values: c.map(m => m.value) }] };
        break;
      }
      case "holdings": spec = { title: T("holdings"), unit: "inr", labels: byValue.map(h => h.name), series: [{ name: T("Value"), values: byValue.map(h => h.value) }], colors: P.src === "nj" ? byValue.map(h => (h.nj ? "var(--v1)" : "var(--v-muted)")) : null, legend: P.src === "nj" ? [[T("With NJ"), "var(--v1)"], [T("Outside NJ"), "var(--v-muted)"]] : null }; break;
      case "gain": {
        let xs = hs.slice().sort((a, b) => (b.value - b.invested) - (a.value - a.invested));
        if (req.qual === "bad") xs = xs.reverse().slice(0, req.topN || 3);
        else xs = keepN(xs);
        spec = { title: req.qual === "bad" ? cap1(T("gainBad", { w: whose })) : T("gain"), unit: "inr", labels: xs.map(h => h.name), series: [{ name: T("Profit"), values: xs.map(h => Math.round(h.value - h.invested)) }] };
        break;
      }
      case "returns": {
        let xs = hs.filter(h => h.invested > 0).map(h => ({ n: h.name, r: round(cagrOf(h.invested, h.value, h.years || 3), 1) })).sort((a, b) => b.r - a.r);
        if (req.qual === "bad") { xs = xs.reverse().slice(0, req.topN || Math.min(3, xs.length)); reading = T("read.lowest", { k: xs.length }); }
        else xs = keepN(xs);
        spec = { title: req.qual === "bad" ? cap1(T("returnsBad", { w: whose })) : first ? T("returnsOf", { n: first }) : T("returns"), unit: "pct", labels: xs.map(x => x.n), series: [{ name: T("Return"), values: xs.map(x => x.r) }] };
        break;
      }
      case "bench": {
        let xs = hs.filter(h => h.fund3y != null && h.bench3y != null);
        if (!xs.length) { out.notes.push(T("noBench")); return answer({ ...req, metric: "returns" }, ctx).then(r => { r.notes.unshift(T("noBench")); return r; }); }
        let filtered = false;
        if (req.qual) {
          const all = xs;
          xs = xs.filter(h => (req.qual === "bad" ? h.fund3y - h.bench3y <= -1.5 : h.fund3y - h.bench3y >= 1))
            .sort((a, b) => (req.qual === "bad" ? 1 : -1) * ((a.fund3y - a.bench3y) - (b.fund3y - b.bench3y)));
          const k = xs.length;
          xs = keepN(xs);
          if (!xs.length) { xs = all; if (req.qual === "bad") say(T("read.noneBad")); }
          else filtered = true;
          if (filtered && req.qual === "bad") {
            const w = xs[0];
            reading = T("read.benchBad", { k, n: all.length, l: w.name, v: fmtVal(w.fund3y, "pct"), b: fmtVal(w.bench3y, "pct"), g: round(w.bench3y - w.fund3y, 1) });
          }
        }
        const benchTitle = filtered ? cap1(T(req.qual === "bad" ? "benchBad" : "benchGood", { w: whose })) : T("bench");
        spec = { title: benchTitle, unit: "pct", labels: xs.map(h => h.name), series: [{ name: T("Fund"), values: xs.map(h => h.fund3y) }, { name: T("Benchmark") + (xs[0].benchName && xs.every(h => h.benchName === xs[0].benchName) ? ` · ${xs[0].benchName}` : ""), values: xs.map(h => h.bench3y), muted: true }] };
        break;
      }
      case "cost": {
        const xs = hs.filter(h => h.ter != null).sort((a, b) => b.ter - a.ter);
        if (!xs.length) { say(T("noCost")); menu(); say(T("canDraw")); return out; }
        spec = { title: T("cost"), unit: "pct", labels: xs.map(h => h.name), series: [{ name: "TER", values: xs.map(h => h.ter) }] };
        break;
      }
      case "investedVsValue": spec = { title: T("investedVsValue"), unit: "inr", labels: byValue.map(h => h.name), series: [{ name: T("Invested"), values: byValue.map(h => h.invested), muted: true }, { name: T("Current value"), values: byValue.map(h => h.value) }] }; break;
      case "goal": {
        if (!P.goal) { say(T("noGoal")); return out; }
        const p = Math.max(0, P.goal.progress);
        spec = { title: T("goal", { g: P.goal.name }), unit: "pct", labels: [T("Reached"), T("To go")], series: [{ name: "%", values: [Math.min(100, p), Math.max(0, 100 - p)] }], colors: ["var(--v1)", "var(--v-muted)"], center: Math.round(p) + "%" };
        reading = T("read.goal", { p: Math.round(p) });
        break;
      }
      case "sip": {
        if (P.src === "scan") { say(T("noSipData") + (P.sipTotal ? ` (SIP: ₹${fmtINR(P.sipTotal)}/month)` : "")); menu(); say(T("canDraw")); return out; }
        const xs = hs.filter(h => h.sip > 0).sort((a, b) => b.sip - a.sip);
        if (!xs.length) { say(T("noActiveSip")); return out; }
        spec = { title: T("sip"), unit: "inr", labels: xs.map(h => h.name), series: [{ name: "SIP", values: xs.map(h => h.sip) }] };
        break;
      }
      case "score": {
        if (!P.checks || !P.checks.length) { say(T("noScoreParts", { s: P.score })); menu(); say(T("canDraw")); return out; }
        spec = { title: T("score"), unit: "num", labels: P.checks.map(c => c.label), series: [{ name: T("Score"), values: P.checks.map(c => c.kept) }], maxes: P.checks.map(c => c.max),
          colors: P.checks.map(c => c.kept >= c.max ? "var(--v1)" : c.kept >= c.max * 0.6 ? "var(--v3)" : "var(--c-bad)") };
        reading = T("read.score", { s: P.score });
        break;
      }
      case "nj": {
        const nj = P.njValue ?? hs.filter(h => h.nj).reduce((s, h) => s + h.value, 0);
        const ov = P.outsideValue ?? hs.filter(h => !h.nj).reduce((s, h) => s + h.value, 0);
        spec = { title: T("nj"), unit: "inr", labels: [T("With NJ"), T("Outside NJ")], series: [{ name: T("Value"), values: [nj, ov] }], colors: ["var(--v1)", "var(--v-muted)"] };
        break;
      }
      case "yearly": {
        let navs = {};
        if (P.src === "scan" && ctx.growth) {
          try {
            const j = await Promise.race([ctx.growth(ctx.analysis.holdings), new Promise((_, rej) => setTimeout(() => rej(new Error("slow")), 9000))]);
            for (const [id, pts] of Object.entries((j && j.funds) || {})) navs[id] = pts.map(([d, v]) => ({ t: Date.parse(d + "T00:00:00"), v: +v })).filter(p => p.v > 0);
          } catch (_) { navs = {}; }
        }
        const Y = yearly(hs, now, navs);
        if (!Y) { say(T("noHoldings")); return out; }
        let rows = Y.rows;
        const rg = req.range;
        if (rg) {
          if (rg.to < Y.firstYear) out.notes.push(T("beforeStart", { r: rg.asked, y: Y.firstYear }));
          else {
            if (rg.from < Y.firstYear) out.notes.push(T("clampStart", { y: Y.firstYear }));
            if (rg.to > Y.thisYear) out.notes.push(T("clampEnd", { y: Y.thisYear }));
            rows = rows.filter(r => r.year >= Math.max(rg.from, Y.firstYear) && r.year <= Math.min(rg.to, Y.thisYear));
          }
        }
        const sub = req.sub || "value";
        const lab = rows.map(r => r.partial ? `${r.year}*` : String(r.year));
        const d = decideType({ ...req, sub }, "yearly", []);
        explain(d);
        if (sub === "profit") {
          spec = { type: d.type, title: T("yearlyProfit"), unit: "inr", labels: lab, series: [{ name: T("Profit"), values: rows.map(r => r.profit) }] };
          const best = rows.slice().sort((a, b) => b.profit - a.profit)[0], worst = rows.slice().sort((a, b) => a.profit - b.profit)[0];
          reading = T("read.best", { y: best.year, v: fmtVal(best.profit, "inr") }) + (rows.length > 1 && worst !== best ? " " + T("read.worst", { y: worst.year, v: fmtVal(worst.profit, "inr") }) : "");
        } else if (sub === "invested") {
          spec = { type: d.type, title: T("yearlyInvested"), unit: "inr", labels: lab, series: [{ name: T("Invested"), values: rows.map(r => r.put) }] };
        } else {
          spec = { type: d.type, title: T("yearlyValue"), unit: "inr", labels: lab, series: [{ name: T("Value"), values: rows.map(r => r.value) }, { name: T("Invested"), values: rows.map(r => r.invested), muted: true }] };
          if (rows.length > 1) reading = T("read.grow", { a: fmtVal(rows[0].value, "inr"), y0: rows[0].year, b: fmtVal(rows[rows.length - 1].value, "inr"), y1: rows[rows.length - 1].year });
        }
        out.charts.push(spec);
        say(T("here", { t: spec.title }));
        if (reading) say(reading);
        if (rows.some(r => r.partial)) out.notes.push(T("partYear", { y: rows[rows.length - 1].year + "*" }));
        out.notes.push(Y.navUsed ? T("estimateNav", { k: Y.navUsed, n: Y.funds }) : T("estimate"));
        if (Y.assumed) out.notes.push(T("assumedYears", { k: Y.assumed }));
        out.notes.push(src);
        out.estimate = true;
        return out;
      }
      default: say(T("noHoldings")); return out;
    }
    const d = decideType(req, metric, spec.series[0].values);
    explain(d);
    spec.type = d.type;
    spec.shape = SHAPE[metric];
    out.charts.push(shareSpec(spec, lang, out.notes));
    say(T("here", { t: spec.title }));
    say(reading || readOf(spec, lang));
    out.notes.push(src);
    return out;
  }

  // Pie/donut with many slices: keep the biggest 6, group the rest as Others.
  function shareSpec(spec, lang, notes) {
    if ((spec.type === "pie" || spec.type === "donut") && spec.labels.length > 7) {
      const idx = spec.labels.map((_, i) => i).sort((a, b) => spec.series[0].values[b] - spec.series[0].values[a]);
      const keep = idx.slice(0, 6), rest = idx.slice(6);
      const other = rest.reduce((s, i) => s + spec.series[0].values[i], 0);
      notes.push(tx(lang, "othersNote", { k: rest.length }));
      return { ...spec, labels: [...keep.map(i => spec.labels[i]), tx(lang, "Others")], series: [{ ...spec.series[0], values: [...keep.map(i => spec.series[0].values[i]), other] }],
        colors: spec.colors ? [...keep.map(i => spec.colors[i]), "var(--v-muted)"] : null };
    }
    return spec;
  }
  function readOf(spec, lang) {
    const v = spec.series[0].values;
    if (!v.length) return "";
    if (spec.series.length === 2 && spec.title === tx(lang, "investedVsValue")) {
      const i = spec.series[0].values.reduce((a, b) => a + b, 0), c = spec.series[1].values.reduce((a, b) => a + b, 0);
      return tx(lang, "read.total", { i: fmtVal(i, "inr"), v: fmtVal(c, "inr"), g: (c >= i ? "+" : "") + fmtVal(c - i, "inr") });
    }
    const total = v.reduce((a, b) => a + Math.max(0, b), 0);
    let hi = 0, lo = 0;
    v.forEach((x, i) => { if (x > v[hi]) hi = i; if (x < v[lo]) lo = i; });
    if (["pie", "donut"].includes(spec.type) || (spec.shape === "share" && v.every(x => x >= 0) && v.length > 1 && total))
      return tx(lang, "read.top", { l: spec.labels[hi], v: fmtVal(v[hi], spec.unit), p: total ? round(v[hi] / total * 100, 1) : 0 });
    if (v.length > 1) return tx(lang, "read.hiLo", { l: spec.labels[hi], v: fmtVal(v[hi], spec.unit), l2: spec.labels[lo], v2: fmtVal(v[lo], spec.unit) });
    return "";
  }

  // Text the chat keeps in its history, so a follow-up question to the model
  // knows what the chart showed (figures from our data, never the model's).
  // The chart's figures as text, for the AI model: the app draws the chart,
  // and the model writes the answer around it from these figures.
  function figures(a) {
    const parts = a.charts.map(c => {
      const rows = c.labels.slice(0, 16).map((l, i) => `${l}: ${c.series.map(s => fmtVal(s.values[i], c.unit)).join(" / ")}`);
      return `[Chart: ${c.title} (${c.series.map(s => s.name).join(" / ")}) — ${rows.join("; ")}]`;
    });
    if (a.notes.length) parts.push("Chart notes: " + [...new Set(a.notes)].join(" "));
    return parts.join("\n");
  }
  // The note added (out of sight) to the visitor's question when a chart is drawn.
  function modelNote(a) {
    return "\n\n(The app has drawn the chart I asked for right under your answer, from this data:\n" + figures(a)
      + "\nAnswer my question using these figures. Do not say you cannot draw charts, and do not repeat the whole table.)";
  }

  function historyText(a) {
    const parts = [a.text.replace(/\*\*/g, "")];
    a.charts.forEach(c => {
      const rows = c.labels.slice(0, 16).map((l, i) => `${l}: ${c.series.map(s => fmtVal(s.values[i], c.unit)).join(" / ")}`);
      parts.push(`[Chart: ${c.title} (${c.series.map(s => s.name).join(" / ")}) — ${rows.join("; ")}]`);
    });
    if (a.notes.length) parts.push(a.notes.join(" "));
    return parts.join("\n");
  }

  // ------------------------------------------------------------ drawing
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  function niceTicks(lo, hi, n = 4) {
    if (lo === hi) { hi = lo + 1; }
    const span = hi - lo, raw = span / n, mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const step = [1, 2, 2.5, 5, 10].map(m => m * mag).find(s => s >= raw) || 10 * mag;
    const a = Math.floor(lo / step) * step, out = [];
    for (let v = a; v <= hi + step * 0.001; v += step) out.push(Math.round(v * 1e6) / 1e6);
    if (out[out.length - 1] < hi) out.push(out[out.length - 1] + step);
    return out;
  }
  const axisFmt = (v, unit) => unit === "inr" ? (v === 0 ? "0" : (v < 0 ? "−" : "") + "₹" + fmtINR(Math.abs(v))) : unit === "pct" ? round(v, 1) + "%" : unit === "idx" ? String(round(v, 0)) : String(round(v, 1));
  const colorOf = (spec, si, i) => {
    const s = spec.series[si];
    if (spec.colors && spec.series.length === 1) return spec.colors[i] || PALETTE[i % PALETTE.length];
    if (s.color) return s.color;
    if (s.muted) return "var(--v-muted)";
    return spec.series.length === 1 && ["pie", "donut"].includes(spec.type) ? PALETTE[i % PALETTE.length] : PALETTE[si % PALETTE.length];
  };
  function trunc(s, n) { s = String(s); return s.length > n ? s.slice(0, Math.max(1, n - 1)) + "…" : s; }

  function svgBar(spec, W) {
    const H = 230, ml = 58, mr = 8, mt = 18, mb = 34;
    const all = spec.series.flatMap(s => s.values).filter(v => v != null);
    const ticks = niceTicks(Math.min(0, ...all), Math.max(0, ...all));
    const lo = ticks[0], hi = ticks[ticks.length - 1];
    const y = v => mt + (hi - v) / (hi - lo) * (H - mt - mb);
    const n = spec.labels.length, slot = (W - ml - mr) / n, ns = spec.series.length;
    const bw = Math.max(3, Math.min(42, slot * 0.7 / ns));
    let g = ticks.map(t => `<line class="cc-grid${t === 0 ? " zero" : ""}" x1="${ml}" x2="${W - mr}" y1="${y(t)}" y2="${y(t)}"/><text class="cc-ax" x="${ml - 6}" y="${y(t) + 4}" text-anchor="end">${esc(axisFmt(t, spec.unit))}</text>`).join("");
    const every = Math.max(1, Math.ceil(n / Math.floor((W - ml - mr) / 44)));
    spec.labels.forEach((l, i) => {
      const cx = ml + slot * i + slot / 2;
      spec.series.forEach((s, si) => {
        const v = s.values[i]; if (v == null) return;
        const x = cx - (bw * ns) / 2 + si * bw, y0 = y(0), y1 = y(v);
        const neg = v < 0;
        const fill = neg && spec.series.length === 1 && !spec.colors ? "var(--c-bad)" : colorOf(spec, si, i);
        g += `<rect class="cc-bar" x="${x + 1}" y="${Math.min(y0, y1)}" width="${Math.max(1, bw - 2)}" height="${Math.max(1, Math.abs(y1 - y0))}" rx="3" fill="${fill}"><title>${esc(l)} · ${esc(s.name)}: ${esc(fmtVal(v, spec.unit))}</title></rect>`;
        if (ns === 1 && n <= 12 && slot > 34) g += `<text class="cc-val" x="${cx}" y="${neg ? y1 + 13 : y1 - 5}" text-anchor="middle">${esc(fmtVal(v, spec.unit).replace(/\.\d+ (L|Cr)$/, m => m))}</text>`;
      });
      if (i % every === 0) g += `<text class="cc-ax" x="${cx}" y="${H - mb + 16}" text-anchor="middle">${esc(trunc((spec.short || spec.labels)[i], Math.max(4, Math.floor(slot * every / 7))))}</text>`;
    });
    return `<svg class="cc-svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(spec.title)}">${g}</svg>`;
  }
  function svgLine(spec, W, area) {
    const H = 230, ml = 58, mr = 10, mt = 14, mb = 34;
    const all = spec.series.flatMap(s => s.values).filter(v => v != null);
    let mn = Math.min(...all), mx = Math.max(...all);
    if (spec.unit === "inr" || area) mn = Math.min(0, mn);
    const ticks = niceTicks(mn, mx), lo = ticks[0], hi = ticks[ticks.length - 1];
    const n = spec.labels.length;
    const x = i => ml + (n === 1 ? (W - ml - mr) / 2 : i / (n - 1) * (W - ml - mr));
    const y = v => mt + (hi - v) / (hi - lo) * (H - mt - mb);
    let g = ticks.map(t => `<line class="cc-grid${t === 0 ? " zero" : ""}" x1="${ml}" x2="${W - mr}" y1="${y(t)}" y2="${y(t)}"/><text class="cc-ax" x="${ml - 6}" y="${y(t) + 4}" text-anchor="end">${esc(axisFmt(t, spec.unit))}</text>`).join("");
    const lab = spec.short || spec.labels;
    const maxL = Math.max(...lab.map(l => String(l).length));
    const every = Math.max(1, Math.ceil(n / Math.max(2, Math.floor((W - ml - mr) / (maxL * 7 + 14)))));
    for (let i = 0; i < n; i += every) g += `<text class="cc-ax" x="${x(i)}" y="${H - mb + 16}" text-anchor="middle">${esc(lab[i])}</text>`;
    spec.series.slice().reverse().forEach((s, ri) => {
      const si = spec.series.length - 1 - ri;
      const pts = s.values.map((v, i) => (v == null ? null : [x(i), y(v)])).filter(Boolean);
      if (!pts.length) return;
      const c = colorOf(spec, si, si);
      const d = pts.map((p, i) => (i ? "L" : "M") + p[0].toFixed(1) + " " + p[1].toFixed(1)).join("");
      if (area) g += `<path class="cc-area" d="${d}L${pts[pts.length - 1][0].toFixed(1)} ${y(Math.max(lo, 0))}L${pts[0][0].toFixed(1)} ${y(Math.max(lo, 0))}Z" fill="${c}"/>`;
      g += `<path class="cc-line${s.muted ? " muted" : ""}" d="${d}" stroke="${c}"/>`;
      if (n <= 16) s.values.forEach((v, i) => { if (v != null) g += `<circle class="cc-dot" cx="${x(i)}" cy="${y(v)}" r="3.2" fill="${c}"><title>${esc(spec.labels[i])} · ${esc(s.name)}: ${esc(fmtVal(v, spec.unit))}</title></circle>`; });
    });
    return `<svg class="cc-svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(spec.title)}">${g}</svg>`;
  }
  function svgPie(spec, donut) {
    const S = 180, r = 84, cx = S / 2, cy = S / 2, ri = donut ? 52 : 0;
    const v = spec.series[0].values.map(x => Math.max(0, x)), total = v.reduce((a, b) => a + b, 0) || 1;
    let a0 = -Math.PI / 2, g = "";
    v.forEach((x, i) => {
      if (x <= 0) return;
      const frac = x / total, a1 = a0 + frac * 2 * Math.PI, c = colorOf(spec, 0, i);
      const title = `<title>${esc(spec.labels[i])}: ${esc(fmtVal(spec.series[0].values[i], spec.unit))} (${round(frac * 100, 1)}%)</title>`;
      if (frac > 0.9999) {
        g += donut ? `<circle cx="${cx}" cy="${cy}" r="${(r + ri) / 2}" fill="none" stroke="${c}" stroke-width="${r - ri}">${title}</circle>` : `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${c}">${title}</circle>`;
      } else {
        const big = a1 - a0 > Math.PI ? 1 : 0, p = (a, rr) => `${(cx + rr * Math.cos(a)).toFixed(2)} ${(cy + rr * Math.sin(a)).toFixed(2)}`;
        const d = donut ? `M${p(a0, r)}A${r} ${r} 0 ${big} 1 ${p(a1, r)}L${p(a1, ri)}A${ri} ${ri} 0 ${big} 0 ${p(a0, ri)}Z` : `M${cx} ${cy}L${p(a0, r)}A${r} ${r} 0 ${big} 1 ${p(a1, r)}Z`;
        g += `<path class="cc-slice" d="${d}" fill="${c}">${title}</path>`;
      }
      a0 = a1;
    });
    if (donut) g += `<text class="cc-center" x="${cx}" y="${cy + 6}" text-anchor="middle">${esc(spec.center || (spec.unit === "inr" ? "₹" + fmtINR(total) : ""))}</text>`;
    return `<svg class="cc-svg cc-pie" viewBox="0 0 ${S} ${S}" width="${S}" height="${S}" role="img" aria-label="${esc(spec.title)}">${g}</svg>`;
  }
  function hbars(spec) {
    const all = spec.series.flatMap(s => s.values).filter(v => v != null);
    const max = spec.max || Math.max(1e-9, ...all.map(Math.abs));
    return `<div class="cc-hbars">${spec.labels.map((l, i) => `<div class="cc-hrow"><span class="cc-nm" title="${esc(l)}">${esc(l)}${spec.sub && spec.sub[i] ? `<small>${esc(spec.sub[i])}</small>` : ""}</span><span class="cc-tracks">${spec.series.map((s, si) => {
      const v = s.values[i]; if (v == null) return "";
      const m = spec.maxes ? spec.maxes[i] : max;
      const fill = v < 0 && !spec.colors ? "var(--c-bad)" : colorOf(spec, si, i);
      return `<span class="cc-track" title="${esc(s.name)}: ${esc(fmtVal(v, spec.unit))}"><i style="width:${Math.max(1.5, Math.min(100, Math.abs(v) / m * 100))}%;background:${fill}"></i><b class="${v < 0 ? "neg" : ""}">${esc(fmtVal(v, spec.unit))}${spec.maxes ? ` / ${spec.maxes[i]}` : ""}</b></span>`;
    }).join("")}</span></div>`).join("")}</div>`;
  }
  function legend(spec) {
    if (["pie", "donut"].includes(spec.type)) {
      const v = spec.series[0].values, total = v.reduce((a, b) => a + Math.max(0, b), 0) || 1;
      return `<ul class="cc-legend">${spec.labels.map((l, i) => `<li><i style="background:${colorOf(spec, 0, i)}"></i>${esc(l)} <b>${spec.center ? esc(round(v[i], 0) + "%") : esc(round(v[i] / total * 100, 1) + "%")}</b>${spec.unit === "inr" ? ` <small>${esc(fmtVal(v[i], spec.unit))}</small>` : ""}</li>`).join("")}</ul>`;
    }
    if (spec.legend) return `<ul class="cc-legend">${spec.legend.map(([l, c]) => `<li><i style="background:${c}"></i>${esc(l)}</li>`).join("")}</ul>`;
    if (spec.series.length > 1) return `<ul class="cc-legend">${spec.series.map((s, si) => `<li><i style="background:${colorOf(spec, si, si)}"></i>${esc(s.name)}</li>`).join("")}</ul>`;
    return "";
  }
  function table(spec, lang) {
    return `<details class="cc-data"><summary>${esc(tx(lang, "See the numbers"))}</summary><div class="md-table-wrap"><table class="md-table"><thead><tr><th></th>${spec.series.map(s => `<th>${esc(s.name)}</th>`).join("")}</tr></thead><tbody>${spec.labels.map((l, i) => `<tr><td>${esc(l)}</td>${spec.series.map(s => `<td class="num">${esc(fmtVal(s.values[i], spec.unit))}</td>`).join("")}</tr>`).join("")}</tbody></table></div></details>`;
  }
  function drawOne(fig, spec, lang) {
    const plot = fig.querySelector(".cc-plot");
    const W = Math.max(240, Math.min(760, Math.floor((plot.clientWidth || fig.clientWidth || 480))));
    plot.innerHTML = spec.type === "hbar" ? hbars(spec)
      : spec.type === "pie" || spec.type === "donut" ? svgPie(spec, spec.type === "donut")
      : spec.type === "line" || spec.type === "area" ? svgLine(spec, W, spec.type === "area")
      : svgBar(spec, W);
    plot.dataset.w = W;
  }
  // Draw an answer's charts into `host` (a chat bubble already in the page).
  function render(host, a, lang = "en") {
    const doc = host.ownerDocument;
    const wrap = doc.createElement("div");
    wrap.className = "cc-wrap";
    a.charts.forEach(spec => {
      const fig = doc.createElement("figure");
      fig.className = "cc-fig cc-" + spec.type;
      fig.dataset.type = spec.type;
      fig.innerHTML = `<figcaption>${esc(spec.title)}</figcaption><div class="cc-plot"></div>${legend(spec)}${table(spec, lang)}`;
      wrap.appendChild(fig);
    });
    if (a.notes && a.notes.length) {
      const n = doc.createElement("p"); n.className = "cc-note"; n.textContent = [...new Set(a.notes)].join(" "); wrap.appendChild(n);
    }
    host.appendChild(wrap);
    host.classList.add("has-chart");
    const figs = wrap.querySelectorAll(".cc-fig");
    a.charts.forEach((spec, i) => drawOne(figs[i], spec, lang));
    // Redraw SVG charts when the chat gets wider or narrower (sheet, phone rotation).
    if (root.ResizeObserver) figs.forEach((fig, i) => {
      if (!/bar|line|area/.test(a.charts[i].type) || a.charts[i].type === "hbar") return;
      new ResizeObserver(() => { const p = fig.querySelector(".cc-plot"); if (p.clientWidth && Math.abs(p.clientWidth - (+p.dataset.w || 0)) > 12) drawOne(fig, a.charts[i], lang); }).observe(fig);
    });
    return wrap;
  }

  const api = { detect, answer, rest, render, historyText, figures, modelNote, decideType, yearly, yearRange, parseProjection, chartType, tx, TX, fromScan, fromNJ };
  root.XRayCharts = api;
  if (typeof module !== "undefined") module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
