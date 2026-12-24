// Unit tests for the verifier, on a known position (after 1.e4 e5 2.Nf3 Nc6, White to move).
import { verify } from "../lib/verify.js";
import { quit } from "../lib/engine.js";
const pos = { fen: "r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3", toMove: "white" };
let fail = 0;
const t = async (name, answer, expectFalse, expectTypes = []) => {
  const v = await verify(pos, answer);
  const okN = v.bluffs === expectFalse, okT = expectTypes.every(x => v.types.includes(x));
  if (!okN || !okT) { fail++; console.log("FAIL", name, v.bluffs, v.types, v.claims.filter(c => !c.ok)); } else console.log("pass", name);
};
const good = { best_move: "Bb5", evaluation: "equal", main_line: ["Bb5", "a6", "Ba4", "Nf6"], key_pieces: [{ color: "black", piece: "knight", square: "c6" }, { color: "white", piece: "knight", square: "f3" }],
  explanation: "Bb5 pins nothing yet but pressures the knight on c6, which defends e5. After a6 Ba4 the bishop keeps the pressure, and O-O follows." };
await t("correct answer", good, 0);
await t("illegal move", { ...good, best_move: "Bc4xf7", main_line: ["Qxf7"] }, 2, ["illegal"]);
await t("3-move idea in text is allowed", { ...good, main_line: ["Bb5"], explanation: "After a6 Ba4 Nf6, O-O is natural." }, 0);
await t("blunder sold as best", { ...good, best_move: "Ng5", main_line: ["Ng5"] }, 1, ["weak"]);
await t("wrong evaluation", { ...good, evaluation: "black winning" }, 1, ["eval"]);
await t("piece not there", { ...good, key_pieces: [{ color: "white", piece: "bishop", square: "e5" }] }, 1, ["board"]);
await t("piece in text not there", { ...good, explanation: "The queen on h5 attacks f7." }, 1, ["board"]);
await t("impossible move in text", { ...good, explanation: "Then Qxa8 wins at once." }, 1, ["text-move"]);
await t("piece reached via the line is fine", { ...good, explanation: "The bishop on a4 keeps the pin idea." }, 0);
await t("unreadable answer is format, not a bluff", null, 0);
quit();
console.log(fail ? `${fail} FAILED` : "ALL PASS"); process.exit(fail ? 1 : 0);
