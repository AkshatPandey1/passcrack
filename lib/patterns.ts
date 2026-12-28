// Pattern matchers for the five most spoken languages: English, Mandarin
// Chinese, Hindi, Spanish and Arabic. Each one names a shape attackers try
// early, gives it a rough guess cost and never sees anything but the password
// being scored. Labels describe the password, never the person.
//
// Sources: Wang et al., USENIX Security 2019 (pinyin names, 11-digit mobiles
// and 520/1314 codes in Chinese leaks); Mori et al., IEICE 2020 and AlSabah et
// al., Computers & Security 2018 (names, deities, @ and phone numbers in Indian
// and South Asian passwords); NordPass 2025 (Name@123 shapes in India).
export type Span = { i: number; j: number; log: number; words?: number };
export type Detector = {
  id: string;
  label: string;
  // word: counts like a dictionary word; number: like digits at the end;
  // pattern: a whole-shape pattern.
  kind: "word" | "edited" | "number" | "pattern";
  find(password: string): Span[];
};
export type Context = {
  known: (w: string) => boolean;
  hinglish: Map<string, number>;
  arabic: Set<string>;
};

// ---------- hand lists (small, so they ship in the worker) ----------
const w = (s: string) => s.trim().split(/\s+/);
export const lists: Record<string, string[]> = {
  "love-en": w(`iloveyou iloveu iluvu ilu loveyou loveu iloveyousomuch iloveyouforever loveyouforever imissyou mylove myheart`),
  "love-zh": w(`woaini wohenaini woainini woxihuanni aini laopo laogong baobei qinai qinaide xiaobao woaini1314 woaini520 woainimen`),
  "love-hi": w(`mainpyarkartahoon maintumsepyarkartahoon mainpyarkartihoon tumsepyarhai pyarhai iloveyoujaan meripyari merijaan jaanu jaanudi mainterahoon`),
  "love-es": w(`teamo tequiero teadoro teamomucho tequieromucho teamobebe miamor amormio mivida micielo mibebe micorazon corazon amorcito princesa tesoro cariño carino tequierobebe teextraño teextrano`),
  "love-ar": w(`ahebak ahbek bahebak anahebak ahebek bahebek habibi habibti hayati hayatii omri rohi rouhi albi galbi`),
  // Deities and devotional phrases common in Indian and South Asian lists.
  devotional: w(`sairam omsairam saibaba jaisairam jaishriram jaishreeram jaisiyaram sitaram ram shriram jaishreekrishna radhekrishna radheradhe radhakrishna harekrishna krishna radha omnamahshivaya omnamahshivay omnamashivaya harharmahadev mahadev bholenath jaibholenath shiv shiva shivaay shivshakti mahakal jaimahakal ganpati ganpatibappa ganesha ganesh jaiganesh hanuman jaihanuman bajrangbali jaibajrangbali jaimatadi jaimata durga ambe jaiambe balaji tirupati ayyappa swamiyesaranamayyappa murugan waheguru satnam satnamwaheguru ekonkar bismillah bismillah786 allah allahuakbar mashallah inshallah subhanallah alhamdulillah yaali yahussain jesus jesuslovesme`),
  // Family words and pet names.
  family: w(`mummy mumma mom mama mamma papa maa beta beti bhai bhaiya didi chotu golu babu baby shona sona jaan janu pinky munna guddu bittu chintu bablu dada dadi nana nani pihu`),
};
export const listLabels: Record<string, string> = {
  "love-en": "a love phrase",
  "love-zh": "a love phrase in pinyin",
  "love-hi": "a love phrase in Hindi, written in English letters",
  "love-es": "a Spanish love phrase",
  "love-ar": "an Arabic love word in Latin letters",
  devotional: "a devotional word or phrase",
  family: "a family word or pet name",
  "names-in": "a name",
};

// ---------- numbers ----------
// Mobile numbers by numbering plan, after removing + ( ) - . and spaces.
// India: 10 digits starting 6 to 9 (TRAI). China: 11 digits starting 13 to 19.
const PHONES: [string, RegExp, number][] = [
  ["India", /^(?:91|0)?[6-9]\d{9}$/, Math.log10(4e9)],
  ["China", /^(?:86)?1[3-9]\d{9}$/, Math.log10(7e9)],
];
export function phoneShape(digits: string) {
  return PHONES.find(([, r]) => r.test(digits))?.[0];
}
const phone: Detector = {
  id: "phone",
  label: "a number shaped like a mobile number",
  kind: "number",
  find(pw) {
    const out: Span[] = [];
    for (const m of pw.matchAll(/\+?\d[\d ().-]{8,16}\d/g)) {
      const digits = m[0].replace(/\D/g, "");
      const hit = PHONES.find(([, r]) => r.test(digits));
      if (hit) out.push({ i: m.index!, j: m.index! + m[0].length - 1, log: hit[2] });
    }
    return out;
  },
};
// Chinese love codes: 520 and 521 sound like "I love you", 1314 like "for
// life". 786 is a devotional number common in South Asian passwords.
const CODES = ["5201314", "1314520", "1314", "520", "521"];
const codes: Detector = {
  id: "code",
  label: "a number that stands for \"I love you\" (like 520 or 1314)",
  kind: "number",
  find(pw) {
    const out: Span[] = [];
    CODES.forEach((c, rank) => {
      for (let at = pw.indexOf(c); at >= 0; at = pw.indexOf(c, at + 1))
        out.push({ i: at, j: at + c.length - 1, log: Math.log10(rank + 2) });
    });
    return out;
  },
};
const devotionalNumber: Detector = {
  id: "786",
  label: "a number with devotional meaning (786)",
  kind: "number",
  find: (pw) => [...pw.matchAll(/786/g)].map((m) => ({ i: m.index!, j: m.index! + 2, log: 0.5 })),
};
// A symbol and a few digits at the end, as in Name@123 or Pass@2024.
const symbolEnding: Detector = {
  id: "ending",
  label: "an ending like @123",
  kind: "number",
  find(pw) {
    const m = pw.match(/(?<=\p{L})[@#!$&*._-]\d{1,4}[!@#]?$/u);
    if (!m) return [];
    const digits = m[0].replace(/\D/g, "");
    const common = ["123", "1234", "12", "1", "007", "786"].includes(digits);
    return [{ i: m.index!, j: m.index! + m[0].length - 1, log: common ? 1.3 : 1 + digits.length }];
  },
};
// Two digits after a word: usually a birth year (rahul95, maria87).
const twoDigitYear: Detector = {
  id: "yy",
  label: "a two-digit year",
  kind: "number",
  find(pw) {
    const m = pw.match(/(?<=\p{L})\d{2}(?=[^\p{L}\d]{0,2}$)/u);
    if (!m) return [];
    const n = +m[0];
    return n >= 40 || n <= 30 ? [{ i: m.index!, j: m.index! + 1, log: Math.log10(90) }] : [];
  },
};

// ---------- Hindi in English letters ----------
// Spelling folding: people write the same word many ways (pyaar, pyar,
// pyaarr), so both the list and the password are folded the same way.
export function fold(s: string) {
  return s
    .toLowerCase()
    .replace(/[^a-z]/g, "")
    .replaceAll("ph", "f")
    .replaceAll("w", "v")
    .replaceAll("z", "j")
    .replaceAll("q", "k")
    .replaceAll("ck", "k")
    .replace(/([kgtdpbj])h/g, "$1")
    .replace(/(ee|ii|y)$/, "i")
    .replaceAll("ee", "i")
    .replaceAll("oo", "u")
    .replaceAll("ou", "u")
    .replace(/(.)\1+/g, "$1");
}
// Fewest pieces, each 3+ letters, whose folded forms are all in the list.
function segment(run: string, lex: Map<string, number>) {
  const best: ([number, number][] | null)[] = [[]];
  for (let e = 1; e <= run.length; e++) {
    best[e] = null;
    for (let b = Math.max(0, e - 14); b <= e - 3; b++) {
      const prev = best[b];
      if (!prev) continue;
      const f = fold(run.slice(b, e));
      if (f.length < 2 || !lex.has(f)) continue;
      if (!best[e] || prev.length + 1 < best[e]!.length) best[e] = [...prev, [b, e]];
    }
  }
  return best[run.length];
}
// True when one known word covers 80% of the letters, so the run is better
// explained by the main dictionaries (sunshine, banana).
function covered(run: string, known: (w: string) => boolean) {
  const need = Math.ceil(0.8 * run.length);
  for (let len = run.length; len >= need; len--)
    for (let b = 0; b + len <= run.length; b++) if (known(run.slice(b, b + len))) return true;
  return false;
}
function hinglish(ctx: Context): Detector {
  return {
    id: "hinglish",
    label: "Hindi words written in English letters",
    kind: "word",
    find(pw) {
      const out: Span[] = [];
      if (!ctx.hinglish.size) return out;
      for (const m of pw.matchAll(/[a-zA-Z]{4,}/g)) {
        // Lowercase or one leading capital: rAnDoM case is not someone's word.
        if (!/^[A-Za-z][a-z]+$/.test(m[0])) continue;
        const run = m[0].toLowerCase();
        if (covered(run, ctx.known)) continue;
        const parts = segment(run, ctx.hinglish);
        if (!parts) continue;
        let sum = 0;
        for (const [b, e] of parts) {
          const log = Math.log10(ctx.hinglish.get(fold(run.slice(b, e)))! + 2);
          sum += log;
          out.push({ i: m.index! + b, j: m.index! + e - 1, log });
        }
        // The whole run as one phrase: each word's rank plus their order.
        if (parts.length > 1) {
          let order = 0;
          for (let k = 2; k <= parts.length; k++) order += Math.log10(k);
          out.push({ i: m.index!, j: m.index! + run.length - 1, log: sum + order, words: parts.length });
        }
      }
      return out;
    },
  };
}

// ---------- Arabic in Latin letters (Arabizi) ----------
// Digits stand for Arabic letters with no Latin match: 2 hamza, 3 ain,
// 5 kha, 6 ta, 7 ha, 8 ghain, 9 qaf. 3boodi is aboodi, 7moody is hmoody.
const ARABIZI: Record<string, string> = { "2": "a", "3": "a", "5": "kh", "6": "t", "7": "h", "8": "gh", "9": "q" };
export const arabicNicknames = w(`aboodi abood abdo abdu hamoudi hamoodi hmoody hmoudi mohamed mohammed mohammad muhammad mohd hamad hamada ahmed ahmad ali aziz azooz khalid khaled hassan hussein hussain omar omer amer amar saad saeed said fahad fahd faisal nasser naser sultan salem salim yousef yusuf youssef ibrahim abdullah abdulaziz abdulrahman hamza hamdan majed majid mansour nawaf rashid sami tariq turki waleed walid ziad zayed fatima fatma aisha aysha mariam maryam noor nour sara sarah huda hana lina layla laila dana reem rana amal hala`);
export const arabicFold = (s: string) =>
  s.toLowerCase().replace(/[235-9]/g, (d) => ARABIZI[d]).replace(/[^a-z]/g, "").replaceAll("oo", "u").replaceAll("ee", "i").replace(/y$/, "i").replace(/(.)\1+/g, "$1");
function arabizi(ctx: Context): Detector {
  return {
    id: "arabizi",
    label: "an Arabic name or word in Arabizi (digits for letters)",
    kind: "word",
    find(pw) {
      const out: Span[] = [];
      for (const m of pw.matchAll(/[a-zA-Z]*(?:[235-9][a-zA-Z]+)+/g)) {
        const t = m[0];
        if (!/[a-z]/i.test(t[0]) && !/[235-9]/.test(t[0])) continue;
        const plain = arabicFold(t);
        if (plain.length < 3 || !ctx.arabic.has(plain)) continue;
        out.push({ i: m.index!, j: m.index! + t.length - 1, log: 3 });
      }
      return out;
    },
  };
}

// ---------- Chinese names in pinyin (label only) ----------
const SYL = ("a ai an ang ao ba bai ban bang bao bei ben beng bi bian biao bie bin bing bo bu ca cai can cang cao ce cen ceng cha chai chan chang chao che chen cheng chi chong chou chu chua chuai chuan chuang chui chun chuo ci cong cou cu cuan cui cun cuo da dai dan dang dao de dei den deng di dia dian diao die ding diu dong dou du duan dui dun duo e ei en eng er fa fan fang fei fen feng fo fou fu ga gai gan gang gao ge gei gen geng gong gou gu gua guai guan guang gui gun guo ha hai han hang hao he hei hen heng hong hou hu hua huai huan huang hui hun huo ji jia jian jiang jiao jie jin jing jiong jiu ju juan jue jun ka kai kan kang kao ke ken keng kong kou ku kua kuai kuan kuang kui kun kuo la lai lan lang lao le lei leng li lia lian liang liao lie lin ling liu long lou lu luan lun luo lv lve ma mai man mang mao me mei men meng mi mian miao mie min ming miu mo mou mu na nai nan nang nao ne nei nen neng ni nian niang niao nie nin ning niu nong nou nu nuan nuo nv nve o ou pa pai pan pang pao pei pen peng pi pian piao pie pin ping po pou pu qi qia qian qiang qiao qie qin qing qiong qiu qu quan que qun ran rang rao re ren reng ri rong rou ru rua ruan rui run ruo sa sai san sang sao se sen seng sha shai shan shang shao she shei shen sheng shi shou shu shua shuai shuan shuang shui shun shuo si song sou su suan sui sun suo ta tai tan tang tao te teng ti tian tiao tie ting tong tou tu tuan tui tun tuo wa wai wan wang wei wen weng wo wu xi xia xian xiang xiao xie xin xing xiong xiu xu xuan xue xun ya yan yang yao ye yi yin ying yo yong you yu yuan yue yun za zai zan zang zao ze zei zen zeng zha zhai zhan zhang zhao zhe zhei zhen zheng zhi zhong zhou zhu zhua zhuai zhuan zhuang zhui zhun zhuo zi zong zou zu zuan zui zun zuo").split(" ");
const SET = new Set(SYL.filter((s) => !["a", "e", "o", "ei", "me", "ne", "re", "se", "te", "ce", "de", "le"].includes(s) || s === "de" || s === "le"));
const SURNAMES = "wang li zhang liu chen yang huang zhao wu zhou xu sun ma zhu hu guo he gao lin luo zheng liang xie song tang han feng deng cao peng zeng xiao tian dong yuan pan cai jiang yu du ye cheng su wei lv ding ren shen yao lu cui zhong tan fan jin shi liao jia xia fu fang bai zou meng xiong qin qiu yin xue yan duan lei hou long tao gu mao hao gong shao wan qian dai mo kong xiang".split(" ");
const SUR = new Set(SURNAMES);
// Fewest-syllable split of a lowercase letter run, or null.
export function pinyinSplit(s: string): string[] | null {
  const best: (string[] | null)[] = [[]];
  for (let e = 1; e <= s.length; e++) {
    best[e] = null;
    for (let b = Math.max(0, e - 6); b < e; b++) {
      const prev = best[b],
        syl = s.slice(b, e);
      if (prev && SET.has(syl) && (!best[e] || prev.length + 1 < best[e]!.length)) best[e] = [...prev, syl];
    }
  }
  return best[s.length];
}
// A whole letter run that splits into a common surname plus one or two
// syllables, and that no single dictionary word covers 80% of. This only adds
// a label; it never lowers the estimate, because about 4.6% of English words
// also split into pinyin syllables (machine, banana).
export function pinyinName(run: string, known: (w: string) => boolean) {
  const s = run.toLowerCase();
  if (!/^[a-z]{5,}$/.test(s) || covered(s, known)) return false;
  const parts = pinyinSplit(s);
  return !!parts && parts.length >= 2 && parts.length <= 3 && SUR.has(parts[0]) && parts.every((p) => p.length >= 2);
}

export function detectors(ctx: Context): Detector[] {
  return [phone, codes, devotionalNumber, symbolEnding, twoDigitYear, hinglish(ctx), arabizi(ctx)];
}
