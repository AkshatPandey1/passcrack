import Generator from "../../components/Generator";
export const metadata = { title: "Make a passphrase | PassCrack" };
export default function Passphrase() {
  return (
    <>
      <h1>Make a passphrase</h1>
      <Generator />
      <p>
        <a href="/">Back to PassCrack</a>
      </p>
    </>
  );
}
