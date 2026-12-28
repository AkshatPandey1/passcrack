// What to do, per result. Each line names the official source it rests on.
// International sources only; no country is detected or assumed.
export const sources = {
  "NCSC, three random words": "https://www.ncsc.gov.uk/collection/top-tips-for-staying-secure-online/three-random-words",
  "NCSC, password managers": "https://www.ncsc.gov.uk/collection/top-tips-for-staying-secure-online/password-managers",
  "CISA, strong passwords": "https://www.cisa.gov/secure-our-world/use-strong-passwords",
  "CISA, two-step login": "https://www.cisa.gov/secure-our-world/turn-mfa",
  "NIST SP 800-63B-4": "https://pages.nist.gov/800-63-4/sp800-63b.html#passwordver",
  "EFF, strong passwords": "https://ssd.eff.org/module/creating-strong-passwords",
  "FIDO Alliance, passkeys": "https://fidoalliance.org/passkeys/",
};
export type Source = keyof typeof sources;
export type Tip = [string, Source[]];
export type Advice = "breached" | "common" | "wordNumber" | "swaps" | "pattern" | "phrase" | "strong";

export const advice: Record<Advice, Tip[]> = {
  breached: [
    ["Stop using this password everywhere. It is on the lists attackers try first.", ["NIST SP 800-63B-4"]],
    ["Change it on your email first, because email can reset every other account.", ["NCSC, password managers"]],
    ["Turn on two-step login, so a leaked password alone can't get in.", ["CISA, two-step login"]],
  ],
  common: [
    ["Pick a new one. Sites are told to block common passwords like this.", ["NIST SP 800-63B-4"]],
    ["Use three or more random words that have nothing to do with you.", ["NCSC, three random words", "CISA, strong passwords"]],
    ["Turn on two-step login wherever a site offers it.", ["CISA, two-step login"]],
  ],
  wordNumber: [
    ["Use three or more random words that have nothing to do with you.", ["NCSC, three random words", "CISA, strong passwords"]],
    ["Guessing tools try every word in their lists with years and numbers on the end, so this shape is one of the first they try.", []],
    ["Turn on two-step login wherever a site offers it.", ["CISA, two-step login"]],
  ],
  swaps: [
    ["Use three or more random words instead.", ["NCSC, three random words", "CISA, strong passwords"]],
    ["Length helps far more than symbols. Sites shouldn't force symbols on you.", ["NIST SP 800-63B-4"]],
    ["Swapping letters for symbols doesn't help. Attackers try those swaps automatically.", ["NCSC, three random words"]],
  ],
  pattern: [
    ["Use three or more random words, or let a password manager make one.", ["NCSC, three random words", "NCSC, password managers"]],
    ["Short patterns and number shapes are tried early. Length helps far more than symbols.", ["NIST SP 800-63B-4"]],
    ["Turn on two-step login wherever a site offers it.", ["CISA, two-step login"]],
  ],
  phrase: [
    ["Good choice if the words are random, not a phrase or lyric you know.", ["NCSC, three random words", "EFF, strong passwords"]],
    ["Use a different one for each important account.", ["CISA, strong passwords", "EFF, strong passwords"]],
    ["For your password manager or main email, use six random words.", ["EFF, strong passwords"]],
  ],
  strong: [
    ["Keep it for one account only and save it in a password manager.", ["CISA, strong passwords", "NCSC, password managers"]],
    ["Still turn on two-step login. A strong password doesn't stop a fake login page.", ["NCSC, password managers", "CISA, two-step login"]],
  ],
};
export const passkeys: Tip = [
  "A passkey lets you sign in with the fingerprint, face or PIN you use to unlock your phone. There is no password to type, forget or hand to a fake website. Use one wherever a site offers it.",
  ["FIDO Alliance, passkeys", "NCSC, password managers"],
];
export const reused: Tip = [
  "If you used this password anywhere else, change it on every site where you used it, starting with email and banking. Give each one its own new password and turn on two-step login.",
  ["CISA, strong passwords", "NCSC, password managers"],
];
export const twoStep: Tip = [
  "Any two-step login is better than none. A code from an app is better than a text message.",
  ["EFF, strong passwords", "CISA, two-step login"],
];
