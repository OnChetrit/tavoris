// Keep notes on the device. Only confirmed entries go into the time sheet.
const WorkNotes = (() => {
  const pad = n => String(n).padStart(2, "0");
  const months = "ינואר פברואר מרץ אפריל מאי יוני יולי אוגוסט ספטמבר אוקטובר נובמבר דצמבר".split(" ");
  const namedDate = new RegExp(`(\\d{1,2})\\s+ב?(${months.join("|")})(?:\\s+(\\d{4})(?!\\d))?`, "u");
  const datePattern = /(?<![\d:])(?:(\d{4})-(\d{1,2})-(\d{1,2})|(\d{1,2})([/.])(?:\s*)(\d{1,2})(?:\5(\d{4}|\d{2}))?|היום|אתמול|שלשום)(?!\d)/u;

  function readDate(line, today) {
    const numeric = [...line.matchAll(new RegExp(datePattern, "gu"))];
    const match = line.match(namedDate) || numeric.find(m => m[1] || m[5] === "/") || numeric[0];
    if (!match) return { date: "", rest: line };
    let date;
    if (["היום", "אתמול", "שלשום"].includes(match[0])) {
      const d = new Date(today);
      d.setUTCDate(d.getUTCDate() - ["היום", "אתמול", "שלשום"].indexOf(match[0]));
      date = d.toISOString().slice(0, 10);
    } else {
      const named = months.includes(match[2]);
      const day = named ? match[1] : match[3] || match[4];
      const month = named ? months.indexOf(match[2]) + 1 : match[2] || match[6];
      const year = (named ? match[3] : match[1] || match[7]) || today.slice(0, 4);
      date = `${year.length === 2 ? "20" : ""}${year}-${pad(month)}-${pad(day)}`;
    }
    const before = line.slice(0, match.index).replace(/(^|\s)ב-?\s*$/, " ");
    return { date, rest: before + " " + line.slice(match.index + match[0].length) };
  }

  const numbers = "אפס אחת שתיים שלוש ארבע חמש שש שבע שמונה תשע עשר".split(" ");
  function normalize(line) {
    return line.replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, "")
      .replace(/[–—−־‑‒→]/g, "-")
      .replace(/(^|\s)([מבל])-?(?=\d|אחת|שתיים|שלוש|ארבע|חמש|שש|שבע|שמונה|תשע|עשר)/gu, "$1$2 ")
      .replace(/אחת עשרה/g, "11").replace(/שתים עשרה|שתיים עשרה/g, "12")
      .replace(/[א-ת]+/g, word => numbers.includes(word) ? numbers.indexOf(word) : word)
      .replace(/(\d+) (?:שעות|שעה) וחצי/g, "$1:30 שעות")
      .replace(/(\d+) (?:שעות|שעה) ורבע/g, "$1:15 שעות")
      .replace(/(\d+) (?:שעות|שעה) ו?-?\s*(\d{1,2}) דקות/g, (_, h, m) => `${h}:${pad(m)} שעות`)
      .replace(/(\d+)[,](?=\d)/g, "$1.")
      .replace(/סה[״"]כ|סך הכל|סך הכול/g, "סהכ")
      .replace(/(\d+) וחצי/g, "$1:30").replace(/(\d+) ורבע/g, "$1:15")
      .replace(/אחרי הצהריים|אחה[״"]צ|בצהרים/g, "בצהריים")
      .replace(/(\d)\s*:\s*(\d{2})/g, "$1:$2");
  }

  // Learn the role of each time from its context. S = start, E = end,
  // D = duration, X = unrelated quantity. Examples use the same token shapes as inference.
  const examples = [
    "S - E", "S E", "מ S עד E", "מ S ל E", "מ S עד ל E", "ב S עד E",
    "התחלה S סיום E", "כניסה S יציאה E", "התחלתי ב S וסיימתי ב E",
    "הגעתי ב S יצאתי ב E", "הגעתי S הלכתי E", "התחלתי S סיימתי E",
    "נכנסתי ב S ויצאתי ב E", "עבדתי מ S עד E", "עבדתי S - E",
    "S בבוקר עד E בערב", "משעה S עד השעה E", "בין S ל E",
    "עד E מ S", "סיום E התחלה S", "יציאה E כניסה S", "סיימתי ב E התחלתי ב S",
    "התחלה S", "כניסה S", "מ S", "סיום E", "יציאה E", "עד E",
    "D שעות", "עבדתי D שעות", "סהכ D", "D שעות עבודה", "D ש", "D hrs",
    "D", "D שעות באתר X", "עבדתי D", "D משרד", "משרד D", "שעות D", "סהכ D שעות",
    "הפסקה X דקות", "אתר X", "קומה X", "S - E אתר X", "S - E קומה X",
    "S - E סהכ X שעות", "אתר X מ S עד E", "S - E הפסקה X דקות"
  ];
  const features = (tokens, i) => {
    const shape = j => tokens[j]?.replace(/^(S|E|D|X|\d[\d:.]*)$/, "#") || "_";
    return [`prev=${shape(i-1)}`, `next=${shape(i+1)}`, `left=${shape(i-2)} ${shape(i-1)}`,
      `first=${!tokens.slice(0,i).some(t => /^(S|E|D|X|\d)/.test(t))}`];
  };

  // Multinomial naive Bayes with additive smoothing, trained once on load.
  const classes = ["S", "E", "D", "X"].map(role => {
    const counts = new Map();
    let total = 0;
    for (const sample of examples) {
      const tokens = sample.split(" ");
      tokens.forEach((token, i) => {
        if (token !== role) return;
        for (const key of features(tokens, i)) {
          counts.set(key, (counts.get(key) || 0) + 1);
          total++;
        }
      });
    }
    return { role, counts, total };
  });
  const vocabulary = new Set(classes.flatMap(c => [...c.counts.keys()]));
  function classify(tokens, index) {
    const keys = features(tokens, index).filter(key => vocabulary.has(key));
    const scores = classes.map(({ role, counts, total }) => ({
      role,
      score: keys.reduce((sum, key) =>
        sum + Math.log(((counts.get(key) || 0) + 0.25) / (total + vocabulary.size * 0.25)), Math.log(total))
    }));
    return scores.sort((a, b) => b.score - a.score)[0].role;
  }

  function clock(token, period) {
    const match = token.match(/^(\d{1,2})(?:[:.]?(\d{2}))?$/);
    if (!match) return "";
    let hour = Number(match[1]);
    const minute = Number(match[2] || 0);
    if (hour > 23 || minute > 59) return "";
    if (hour < 12 && ["בערב", "בצהריים"].includes(period)) hour += 12;
    return `${pad(hour)}:${pad(minute)}`;
  }

  const filler = new Set(("סהכ ש שע שעות hrs hours ביום יום ראשון שני שלישי רביעי חמישי שישי שבת א ב ג ד ה ו ז עבודה שעות דיווח תאריך " +
    "התחלתי הגעתי נכנסתי עבדתי יצאתי ויצאתי סיימתי וסיימתי הלכתי התחלה סיום כניסה יציאה ויציאה " +
    "מ ל עד משעה שעה בשעה השעה בין בבוקר בערב בצהריים בלילה מיקום במקום -").split(" "));

  // Decimal hours and H:MM both round-trip through the editor at minute precision.
  function duration(value) {
    const text = String(value).trim().replace(",", ".");
    const parts = text.match(/^(\d{1,2}):([0-5]\d)$/);
    if (parts) return Number(parts[1]) + Number(parts[2]) / 60;
    if (!/^\d{1,2}(?:\.\d{1,3})?$/.test(text)) return 0;
    return Math.round(Number(text) * 60) / 60;
  }

  function parseLine(source, today) {
    const { date, rest } = readDate(normalize(source), today);
    const tokens = rest.match(/\d+(?:[:.]\d+)?|[\p{L}]+|-/gu) || [];
    const row = { source, date, start: "", end: "", total: "", location: "" };
    const times = [];
    const place = [];
    tokens.forEach((token, i) => {
      if (!/^\d/.test(token)) {
        if (!filler.has(token)) place.push(token);
        return;
      }
      const role = classify(tokens, i);
      if (role === "X" && ["אתר", "באתר", "קומה"].includes(tokens[i-1])) {
        place.push(token);
      } else {
        times.push({ role, token, time: clock(token, tokens[i+1]) });
      }
    });
    // Never infer breaks. A repeated total is safe only when it matches the range.
    if (/הפסקה|הפסקת|חופש|מחלה|לא עבדתי|מינוס|דקות|בלילה/.test(rest)) return row;
    if (times.length === 3 && /סהכ/.test(rest)) {
      const [a, b, total] = times;
      const minutes = t => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
      if (a.time && b.time && minutes(b.time) - minutes(a.time) === Math.round(duration(total.token) * 60)) times.pop();
    }
    if (times.length > 2) return row;
    if (times.length === 2) {
      const [first, second] = times;
      const reversed = first.role === "E" && second.role === "S";
      row.start = reversed ? second.time : first.time;
      row.end = reversed ? first.time : second.time;
    } else if (times.length === 1) {
      const { token, role, time } = times[0];
      if (/התחלה|התחלתי|הגעתי|כניסה|יציאה|סיום|סיימתי|עד |(^|\s)[מב] |\d\s*-$/.test(rest)) {
        row[role === "E" ? "end" : "start"] = time;
      } else if (role === "D" || /שעות|סהכ|יום עבודה|^\s*[-:]?\s*\d{1,2}(?:[.:]\d+)?\s*$/.test(rest)) {
        row.total = token;
      }
    }
    row.location = place.join(" ").replace(/^ב(?=משרד|בית|אתר|חנות|תל אביב|ירושלים|חיפה)/, "");
    return row;
  }

  const lines = text => text.split(/[\n;\u2028\u2029]+|,\s*(?=\d{1,2}\/\d{1,2}\s)/).map(s => s.trim()).filter(Boolean);

  function parse(text, today) {
    return lines(text).map(source => source.length > 500 ? { source } : parseLine(source, today));
  }

  // Map model output to the exact source lines. All drafts still go through problem().
  function fromAI(sources, rows) {
    if (!Array.isArray(rows) || rows.length !== sources.length) throw new Error("Missing rows");
    return rows.map(({ line, date, start, end, totalMinutes, location, needsReview }, i) => {
      if (line !== i || ![date, start, end, location].every(s => typeof s === "string") ||
          typeof needsReview !== "boolean" || (totalMinutes !== null &&
            (!Number.isInteger(totalMinutes) || totalMinutes <= 0 || totalMinutes > 1440 || start || end))) {
        throw new Error("Invalid AI report");
      }
      const total = totalMinutes ? `${Math.floor(totalMinutes / 60)}:${pad(totalMinutes % 60)}` : "";
      return { source: sources[i], date, start, end, total, location, needsReview };
    });
  }

  function problem(row, today) {
    if (!/^[1-9]\d{3}-\d{2}-\d{2}$/.test(row.date) ||
        !Number.isFinite(Date.parse(row.date)) ||
        new Date(row.date).toISOString().slice(0, 10) !== row.date) return "יש להשלים תאריך תקין";
    if (row.date > today) return "התאריך בעתיד";
    if (row.total) {
      if (row.start || row.end) return "בחרו שעות כניסה ויציאה או סך שעות בלבד";
      const hours = duration(row.total);
      return hours > 0 && hours <= 24 ? "" : "יש להזין סך שעות חיובי עד 24, למשל 8.5";
    }
    if (![row.start, row.end].every(t => /^([01]\d|2[0-3]):[0-5]\d$/.test(t))) return "יש לבדוק את שעות ההתחלה והסיום";
    if (row.end <= row.start) return "שעת הסיום צריכה להיות אחרי ההתחלה באותו יום";
    return "";
  }

  return { lines, parse, fromAI, problem, duration };
})();
if (typeof module !== "undefined") module.exports = WorkNotes;
