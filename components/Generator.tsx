"use client";
import { useState } from "react";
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
    [phrase, setPhrase] = useState(""),
    [error, setError] = useState(false),
    [copied, setCopied] = useState("");
  async function generate() {
    try {
      const res = await fetch("/eff.txt");
      const words = (await res.text()).trim().split(/\r?\n/);
      if (!res.ok || words.length !== 7776 || new Set(words).size !== 7776)
        throw Error();
      setPhrase(Array.from({ length: n }, () => sample(words)).join(sep));
      setCopied("");
      setError(false);
    } catch {
      setPhrase("");
      setError(true);
    }
  }
  return (
    <>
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
              setPhrase("");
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
              setPhrase("");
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
        {n} × log₂(7,776) = {(n * Math.log2(7776)).toFixed(1)} bits. About 12.9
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
    </>
  );
}
