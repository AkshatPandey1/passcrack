"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { hand } from "../lib/handoff";
function sample(words: string[]) {
  const rand = new Uint32Array(1);
  const limit = Math.floor(2 ** 32 / words.length) * words.length;
  do {
    crypto.getRandomValues(rand);
  } while (rand[0] >= limit);
  return words[rand[0] % words.length];
}
export default function Generator() {
  const router = useRouter();
  const [n, setN] = useState(6),
    [sep, setSep] = useState(" "),
    // The phrase on screen and the word count it was made with, kept together
    // so the bits shown always describe the phrase shown.
    [shown, setShown] = useState({ phrase: "", words: 0 }),
    [loading, setLoading] = useState(false),
    [error, setError] = useState(false),
    [copied, setCopied] = useState("");
  // Each press or settings change gets a new number. A slow list load that
  // finishes after a newer one, or after the settings changed, is dropped.
  const request = useRef(0);
  const phrase = shown.phrase;
  const bits = (phrase ? shown.words : n) * Math.log2(7776);
  const clear = () => {
    request.current++;
    setShown({ phrase: "", words: 0 });
    setLoading(false);
  };
  async function generate() {
    const mine = ++request.current,
      words = n,
      join = sep;
    setLoading(true);
    try {
      const res = await fetch("/eff.txt");
      const list = (await res.text()).trim().split(/\r?\n/);
      if (!res.ok || list.length !== 7776 || new Set(list).size !== 7776)
        throw Error();
      if (mine !== request.current) return;
      setShown({ phrase: Array.from({ length: words }, () => sample(list)).join(join), words });
      setCopied("");
      setError(false);
    } catch {
      if (mine !== request.current) return;
      setShown({ phrase: "", words: 0 });
      setError(true);
    } finally {
      if (mine === request.current) setLoading(false);
    }
  }
  // data-keep tells Register not to reload while a phrase is shown or being made.
  return (
    <div data-keep={phrase || loading ? "" : undefined}>
      <p className="intro">
        I pick each word independently from the{" "}
        <a href="https://www.eff.org/deeplinks/2016/07/new-wordlists-random-passphrases">
          EFF list
        </a>
        , here in your browser. Nothing is sent or saved.
      </p>
      <div className="row">
        <label>
          Words{" "}
          <select
            value={n}
            onChange={(e) => {
              setN(+e.target.value);
              clear();
            }}
          >
            {[4, 5, 6, 7, 8].map((i) => (
              <option key={i}>{i}</option>
            ))}
          </select>
        </label>
        <label>
          Separator{" "}
          <select
            value={sep}
            onChange={(e) => {
              setSep(e.target.value);
              clear();
            }}
          >
            <option value=" ">Space</option>
            <option value="-">Hyphen</option>
            <option value=".">Full stop</option>
            <option value="_">Underscore</option>
          </select>
        </label>
        <button onClick={generate}>Generate</button>
      </div>
      <p className="note">
        {phrase ? shown.words : n} × log₂(7,776) = {bits.toFixed(1)} bits. About 12.9
        bits per word.
      </p>
      {error && <p>I couldn’t load the word list.</p>}
      {phrase && (
        <>
          <p className="lead">{phrase}</p>
          <button
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(phrase);
                setCopied("Copied");
              } catch {
                setCopied("Copy unavailable");
              }
            }}
          >
            {copied || "Copy"}
          </button>{" "}
          <button
            onClick={() => {
              hand(phrase);
              router.push("/");
            }}
          >
            Use in checker
          </button>
        </>
      )}
    </div>
  );
}
