import { gpus, argon } from "../../lib/rates";
export const metadata = { title: "How it works | PassCrack" };
export default function Guide() {
  return (
    <>
      <h1>How it works</h1>
      <p className="intro">
        I don&rsquo;t have your password database. I can tell you what looks predictable. I can&rsquo;t tell you when someone
        will get in.
      </p>
      <h2>What leaves the page?</h2>
      <p>
        The pattern check runs in a worker in your browser while you type. Nothing is sent while you type. When you press
        Check it, Web Crypto computes the SHA-1 of what you typed and I send the first five hex characters to{" "}
        <a href="https://haveibeenpwned.com/API/v3#PwnedPasswords">Have I Been Pwned</a>. One request per press. The rest
        stays here.
      </p>
      <p>
        Lots of hashes share that prefix. That&rsquo;s k-anonymity. I ask for padding so the response size gives less away,
        discard entries with a zero count and compare the suffixes here. The service sees your IP address and the prefix.
      </p>
      <p>
        After your first keystroke the worker also fetches word lists from this site, about 1 MB compressed, once. They come
        from the same address as the page, the service worker keeps them for offline use, and the request carries nothing you
        typed. The password never goes into the address bar, the page title, browser history or storage. Going back or
        reloading clears it.
      </p>
      <p>
        Offline use starts once the first visit has finished saving the page and word lists, which usually takes a few
        seconds. Until then, or if saving fails, it needs a connection, and the browser tries again on the next visit.
        When you&rsquo;re online, pages always load the latest version.
      </p>
      <h2>What it recognises</h2>
      <p>
        <a href="https://www.usenix.org/conference/usenixsecurity16/technical-sessions/presentation/wheeler">zxcvbn</a> splits
        the password into words, names, dates, repeats, sequences and keyboard walks. I then sort those pieces by kind and
        price what is left honestly: random-looking parts cost what a mask attack or a letter model would pay, not a flat
        figure per character. A phrase made only of EFF list words gets the generator&rsquo;s own figure, 7,776 choices per
        word.
      </p>
      <p>
        Word lists cover about twenty languages. I added pattern checks for the five most spoken languages: English, Mandarin
        Chinese, Hindi, Spanish and Arabic. They cover mobile number shapes for India and China, endings like @123 and
        two-digit years, number codes like 520 and 1314, Hindi written in English letters with spelling variations folded
        together, Arabic written with digits for letters (3 for ain, 7 for ha), love phrases, devotional words and family
        words. Chinese names in pinyin are only named, never used to lower the estimate, because many English words also
        split into pinyin syllables.
      </p>
      <p>
        Coverage is limited for languages without lists. I found no public password lists I could use for Bengali, Urdu,
        Tamil, Swahili and many other languages, and almost none for Africa. Words in those languages may get too much credit.
      </p>
      <h2>Which result wins?</h2>
      <p>
        I check common passwords first, then word edits, word plus digits, phrases and the remaining pattern estimate. A breach
        match wins even if the entry looks random. A clean lookup proves very little.{" "}
        <a href="https://www.usenix.org/conference/usenixsecurity15/technical-sessions/presentation/ur">Ur and colleagues</a>{" "}
        found that guessing methods disagree, so my order is a heuristic. I haven&rsquo;t run hashcat against your password.
      </p>
      <p>
        Below 10¹⁰ guesses, or with a familiar edit, it&rsquo;s weak. Below 10¹⁴ it&rsquo;s predictable. Above that, and with
        no word, pattern or leak found, I call it strong. Strong means my checks found nothing to use, and it is an estimate,
        not a guarantee.
      </p>
      <p>
        The times depend on the hash and hardware you pick. A fast hash like NTLM or MD5 on a big rig gets through billions of
        guesses a second, so a password rated strong can still fall in seconds or hours if the site stored it that way. Very long times
        are shown as rough numbers, like &ldquo;about 4 million years&rdquo;, and are only as good as the estimate behind
        them.
      </p>
      <h2>How I get the times</h2>
      <p>
        At the login page I assume 10 guesses a second on a site that never locks the account, the rate zxcvbn uses for that
        case. NIST SP 800-63B-4 tells sites to allow no more than 100 wrong tries, so most real sites are far slower.
      </p>
      <p>
        For a stolen password list I divide the guess estimate by a measured hashcat rate. The GPU rates come from public
        benchmark runs:{" "}
        {gpus.map((g, i) => (
          <span key={g.name}>
            {i ? ", " : ""}
            <a href={g.source}>{g.name.replace(/^one /, "")}</a>
          </span>
        ))}
        . I divide the bcrypt cost 5 rate by 32 to estimate cost 10, and assume a fast hash has no salt and one target.
      </p>
      <p>
        Argon2id has no single rate. hashcat added it in <a href={argon.release}>v7.0.0</a> in August 2025, and how fast it
        goes depends on the memory, passes and lanes the site picked. The figure I use is from{" "}
        <a href={argon.source}>the pull request that added it</a>: {argon.gpu}, about 1,667 guesses a second at {argon.params}.
      </p>
      <h2>What the policy check covers</h2>
      <p>
        <a href="https://pages.nist.gov/800-63-4/sp800-63b.html#passwordver">NIST SP 800-63B-4, section 3.1.1.2</a> sets a
        minimum of 15 characters alone or 8 with a second factor, and says sites must check passwords against a blocklist. My
        two list checks are proxies. I can&rsquo;t certify a site from here.
      </p>
      <h2>Data and credits</h2>
      <ul className="advice">
        <li>
          Word lists in 21 languages from <a href="https://github.com/zxcvbn-ts/zxcvbn">zxcvbn-ts</a> (code MIT, data ODC-BY),
          trimmed to the most common words and first names.
        </li>
        <li>
          Common password lists by region from <a href="https://github.com/danielmiessler/SecLists">SecLists</a> (MIT).
        </li>
        <li>
          Hindi words in English letters, built from the{" "}
          <a href="https://github.com/google-research-datasets/dakshina">Dakshina dataset</a> (Google Research, CC BY-SA 4.0)
          and <a href="https://huggingface.co/datasets/ai4bharat/Aksharantar">Aksharantar</a> (AI4Bharat). That list ships as
          its own file under CC BY-SA 4.0.
        </li>
        <li>
          Indian first names from <a href="https://www.wikidata.org/">Wikidata</a> (CC0).
        </li>
        <li>
          Pinyin syllables from <a href="https://github.com/pepebecker/pinyin-split">pinyin-split</a> (ISC).
        </li>
        <li>
          Passphrase words from the{" "}
          <a href="https://www.eff.org/files/2016/07/18/eff_large_wordlist.txt">EFF large wordlist</a>.
        </li>
        <li>
          Breach data from <a href="https://haveibeenpwned.com/Passwords">Have I Been Pwned</a>.
        </li>
      </ul>
      <p>
        <a href="/">Back to PassCrack</a>
      </p>
    </>
  );
}
