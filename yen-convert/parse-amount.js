/**
 * Turn a short selection like "330,000원" or "$12.50" into an amount
 * and an ISO currency code. The browser extension shows this in the
 * right-click menu and converts it to yen.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  root.parseAmount = api.parseAmount;
  root.toYen = api.toYen;
  root.DOLLAR_ALTERNATES = api.DOLLAR_ALTERNATES;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  // Longer names come first so "호주 달러" wins over "달러".
  const ALIASES = [
    ["미국 달러", "usd", "미국 달러"],
    ["호주 달러", "aud", "호주 달러"],
    ["캐나다 달러", "cad", "캐나다 달러"],
    ["홍콩 달러", "hkd", "홍콩 달러"],
    ["홍콩달러", "hkd", "홍콩 달러"],
    ["싱가포르 달러", "sgd", "싱가포르 달러"],
    ["싱가포르달러", "sgd", "싱가포르 달러"],
    ["뉴질랜드 달러", "nzd", "뉴질랜드 달러"],
    ["대만 달러", "twd", "대만 달러"],
    ["대만달러", "twd", "대만 달러"],
    ["베트남 동", "vnd", "베트남 동"],
    ["인도 루피", "inr", "인도 루피"],
    ["스위스 프랑", "chf", "스위스 프랑"],
    ["일본 엔", "jpy", "엔"],
    ["영국 파운드", "gbp", "파운드"],
    ["us$", "usd", "미국 달러"],
    ["hk$", "hkd", "홍콩 달러"],
    ["nt$", "twd", "대만 달러"],
    ["au$", "aud", "호주 달러"],
    ["nz$", "nzd", "뉴질랜드 달러"],
    ["a$", "aud", "호주 달러"],
    ["c$", "cad", "캐나다 달러"],
    ["s$", "sgd", "싱가포르 달러"],
    ["r$", "brl", "브라질 레알"],
    ["dollars", "usd", "미국 달러"],
    ["dollar", "usd", "미국 달러"],
    ["euros", "eur", "유로"],
    ["euro", "eur", "유로"],
    ["yuan", "cny", "위안"],
    ["pounds", "gbp", "파운드"],
    ["pound", "gbp", "파운드"],
    ["won", "krw", "원"],
    ["yen", "jpy", "엔"],
    ["엔화", "jpy", "엔"],
    ["위안화", "cny", "위안"],
    ["런민비", "cny", "위안"],
    ["유로화", "eur", "유로"],
    ["파운드화", "gbp", "파운드"],
    ["원화", "krw", "원"],
    ["달러", "usd", "미국 달러"],
    ["유로", "eur", "유로"],
    ["위안", "cny", "위안"],
    ["파운드", "gbp", "파운드"],
    ["바트", "thb", "바트"],
    ["루피", "inr", "루피"],
    ["링깃", "myr", "링깃"],
    ["루블", "rub", "루블"],
    ["리라", "try", "리라"],
    ["페소", "mxn", "페소"],
    ["엔", "jpy", "엔"],
    ["원", "krw", "원"],
    ["불", "usd", "미국 달러"],
    ["円", "jpy", "엔"],
    ["元", "cny", "위안"],
    ["圆", "cny", "위안"],
    ["₩", "krw", "원"],
    ["€", "eur", "유로"],
    ["£", "gbp", "파운드"],
    ["¥", "jpy", "엔"],
    ["₹", "inr", "루피"],
    ["฿", "thb", "바트"],
    ["₫", "vnd", "베트남 동"],
    ["₽", "rub", "루블"],
    ["₺", "try", "리라"],
    ["₱", "php", "필리핀 페소"],
    ["₪", "ils", "세켈"],
    ["$", "usd", "미국 달러"],
  ];

  const ISO = [
    "aed", "ars", "aud", "bdt", "bgn", "bhd", "brl", "cad", "chf", "clp", "cny",
    "cop", "czk", "dkk", "egp", "eur", "gbp", "hkd", "huf", "idr", "ils", "inr",
    "jpy", "krw", "kwd", "kzt", "mxn", "myr", "nok", "nzd", "pen", "php", "pln",
    "qar", "ron", "rub", "sar", "sek", "sgd", "thb", "try", "twd", "uah", "usd",
    "vnd", "zar",
  ];
  for (const code of ISO) {
    ALIASES.push([code, code, code.toUpperCase()]);
  }
  ALIASES.sort((a, b) => b[0].length - a[0].length);

  const DOLLAR_ALTERNATES = [
    { code: "aud", label: "호주 달러" },
    { code: "cad", label: "캐나다 달러" },
    { code: "hkd", label: "홍콩 달러" },
    { code: "sgd", label: "싱가포르 달러" },
    { code: "twd", label: "대만 달러" },
    { code: "nzd", label: "뉴질랜드 달러" },
  ];

  function normalize(text) {
    return text.normalize("NFKC").replace(/\s+/g, " ").trim();
  }

  function boundaryOk(text, index, length) {
    const needle = text.slice(index, index + length);
    const before = text[index - 1] || "";
    const after = text[index + length] || "";
    if (/[가-힣]/.test(needle)) {
      if (/[가-힣]/.test(after)) return false;
      if (/[가-힣]/.test(before) && before !== "만" && before !== "억") return false;
    }
    if (/[a-z]/i.test(needle) && (/[a-z]/i.test(before) || /[a-z]/i.test(after))) {
      return false;
    }
    if (needle === "$" && /[a-z]/i.test(before)) return false;
    return true;
  }

  function findCurrency(lower) {
    const hits = [];
    for (const [needle, code, label] of ALIASES) {
      let from = 0;
      while (from < lower.length) {
        const index = lower.indexOf(needle, from);
        if (index < 0) break;
        if (boundaryOk(lower, index, needle.length)) {
          hits.push({ index, length: needle.length, code, label, needle });
        }
        from = index + 1;
      }
    }
    hits.sort((a, b) => b.length - a.length || a.index - b.index);
    const kept = [];
    for (const hit of hits) {
      const overlaps = kept.some(
        (other) => hit.index < other.index + other.length && other.index < hit.index + hit.length,
      );
      if (!overlaps) kept.push(hit);
    }
    if (kept.length === 0) return null;
    kept.sort((a, b) => a.index - b.index);
    const codes = new Set(kept.map((hit) => hit.code));
    if (codes.size > 1) return null;
    return kept[0];
  }

  function parseNumberToken(token) {
    if (!/^\d[\d.,]*$/.test(token)) return null;
    const lastComma = token.lastIndexOf(",");
    const lastDot = token.lastIndexOf(".");
    let normalized;
    if (lastComma >= 0 && lastDot >= 0) {
      normalized =
        lastComma > lastDot
          ? token.replace(/\./g, "").replace(",", ".")
          : token.replace(/,/g, "");
    } else if (lastComma >= 0) {
      const parts = token.split(",");
      if (parts.slice(1).every((part) => part.length === 3)) normalized = parts.join("");
      else if (parts.length === 2 && parts[1].length > 0 && parts[1].length <= 2) {
        normalized = `${parts[0].replace(/\./g, "")}.${parts[1]}`;
      } else return null;
    } else if (lastDot >= 0) {
      const parts = token.split(".");
      if (parts.length > 2 && parts.slice(1).every((part) => part.length === 3)) {
        normalized = parts.join("");
      } else if (parts.length === 2) normalized = token;
      else return null;
    } else normalized = token;
    const value = Number(normalized);
    if (!Number.isFinite(value) || value < 0) return null;
    return value;
  }

  function hasOtherDigit(text, start, end) {
    const rest = `${text.slice(0, start)} ${text.slice(end)}`;
    return /\d/.test(rest);
  }

  function findAmount(text) {
    const compound =
      /(\d[\d.,]*)\s*억(?:\s*(\d[\d.,]*)\s*만)?|(\d[\d.,]*)\s*만/;
    const compoundHit = compound.exec(text);
    if (compoundHit) {
      const start = compoundHit.index;
      const end = start + compoundHit[0].length;
      if (hasOtherDigit(text, start, end)) return null;
      if (compoundHit[1] !== undefined) {
        const eok = parseNumberToken(compoundHit[1]);
        const man = compoundHit[2] ? parseNumberToken(compoundHit[2]) : 0;
        if (eok === null || man === null) return null;
        return { amount: eok * 100000000 + man * 10000, start, end };
      }
      const man = parseNumberToken(compoundHit[3]);
      if (man === null) return null;
      return { amount: man * 10000, start, end };
    }
    const matches = [...text.matchAll(/\d[\d.,]*/g)];
    if (matches.length !== 1) return null;
    const token = matches[0][0];
    const amount = parseNumberToken(token);
    if (amount === null) return null;
    return {
      amount,
      start: matches[0].index,
      end: matches[0].index + token.length,
    };
  }

  function parseAmount(raw) {
    if (typeof raw !== "string") return null;
    const text = normalize(raw);
    if (!text || text.length > 80) return null;
    const lower = text.toLowerCase();
    const currency = findCurrency(lower);
    if (!currency) return null;
    const stripped =
      text.slice(0, currency.index) +
      " ".repeat(currency.length) +
      text.slice(currency.index + currency.length);
    const amount = findAmount(stripped);
    if (!amount || amount.amount <= 0) return null;
    const bareDollar = currency.needle === "$";
    return {
      amount: amount.amount,
      code: currency.code,
      label: currency.label,
      ambiguousDollar: bareDollar,
    };
  }

  function toYen(amount, code, perYen) {
    if (code === "jpy") return amount;
    const per = perYen?.[code];
    if (typeof per !== "number" || per <= 0) return null;
    return amount / per;
  }

  return { parseAmount, toYen, DOLLAR_ALTERNATES };
});
