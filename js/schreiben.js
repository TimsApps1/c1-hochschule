// Schriftlicher Ausdruck: Erörterung/Stellungnahme (≥ 350 Wörter, 70 Min.), 1 von 2 Themen.
// KI-Bewertung nach den 4 telc-Kriterien (A/B/C/D = 12/8/4/0), markierte Fehler, verbesserte Version.
// Ohne KI: Musterlösung + Checkliste mit ehrlicher Selbsteinschätzung.
import { h, clear, md, esc, Timer, fmtTime, confirmBox, toast, modal } from "./ui.js";
import { thinking, mascot } from "./mascot.js";
import { load } from "./content.js";
import { store } from "./store.js";
import { db } from "./db.js";
import { ai, S, AiUnavailable, learnerContext } from "./ai.js";
import { KATEGORIEN } from "./content.js";
import { taskHelpButton } from "./aufgaben.js";
import { setExamMode } from "./ask.js";

const STUFE_PKT = { A: 12, B: 8, C: 4, D: 0 };
const KRIT = [
  ["aufgabengerechtheit", "Aufgabengerechtheit", "Inhalt vollständig, beide Zitate, eigener Standpunkt, roter Faden, Textsorte/Register, Einleitung–Hauptteil–Schluss"],
  ["korrektheit", "Korrektheit", "Grammatik, Rechtschreibung, Zeichensetzung"],
  ["repertoire", "Repertoire", "Wortschatz und Strukturen: breit, präzise, komplex, keine Umgangssprache"],
  ["kommunikative_gestaltung", "Kommunikative Gestaltung", "Absätze, Konnektoren, Verweise, Kohäsion und Kohärenz"],
];
const FEHLER_KAT = ["konnektoren", "praepositionen", "rektion", "nomen_verb", "passiv", "konjunktiv", "partizip", "relativsatz", "nominalisierung", "deklination", "pronomen", "wortstellung", "verbformen", "wortbildung", "wortschatz", "kollokation", "rechtschreibung", "register", "struktur", "inhalt"];

const BAUKASTEN_FUNKTIONEN = [
  ["einleiten", "Einleitung"], ["meinung", "Meinung"], ["argumentieren", "Argument"], ["gegenargument", "Gegenargument"],
  ["beispiel_geben", "Beispiel"], ["vergleichen", "Vergleich"], ["bewerten", "Bewerten"], ["strukturieren", "Überleitung"],
  ["zusammenfassen", "Zusammenfassen"], ["schluss", "Schluss"],
];

// Zeitplan im Prüfungsmodus (10 Min. planen · 50 Min. schreiben · 10 Min. korrigieren) – Hauptproblem der Lernerin war,
// in 70 Minuten nicht auf 350 Wörter zu kommen. Deshalb: Phasen-Hinweis + „Plan: jetzt ~X Wörter“ dauerhaft in der Kopfzeile.
const PHASEN = [
  [0, "① Planen: Gliederung + Stichworte (bis Min. 10)"],
  [10, "② Einleitung + beide Zitate in eigenen Worten"],
  [25, "③ Argument 1 mit Beispiel, dann Argument 2"],
  [45, "④ Gegenargument – dann zum Schluss"],
  [55, "⑤ JETZT den Schluss schreiben!"],
  [60, "⑥ Korrektur: Verben, Endungen, Großschreibung"],
];
const phaseAt = (min) => PHASEN.filter(([m]) => min >= m).length - 1;
const zielWoerter = (min) => (min <= 10 ? 0 : Math.min(360, Math.round(((min - 10) / 50) * 360)));

/** Gerüst für 350 Wörter: feste Bausteine, die man auswendig kann (≈ 100 Wörter sind damit schon geschrieben). */
export const SCHREIB_GERUEST = [
  ["Einleitung", 50, "Thema nennen + warum es wichtig ist + ankündigen", ["In den letzten Jahren wird immer häufiger darüber diskutiert, ob …", "Dieses Thema betrifft viele Menschen, denn …", "Im Folgenden möchte ich mich mit zwei Aussagen dazu auseinandersetzen und meine eigene Meinung darlegen."]],
  ["Beide Zitate", 60, "Jedes Zitat in eigenen Worten wiedergeben", ["[Person 1] vertritt die Auffassung, dass …", "Im Gegensatz dazu ist [Person 2] der Meinung, dass …"]],
  ["Argument 1 + Beispiel", 70, "Deine Position, Grund, konkretes Beispiel (Schule, Beruf, Herkunftsland)", ["Meiner Ansicht nach spricht vor allem für …, dass …", "Ein gutes Beispiel dafür ist …", "Ich habe selbst erlebt, dass …"]],
  ["Argument 2", 70, "Zweiter Grund mit Beispiel", ["Hinzu kommt, dass …", "Darüber hinaus sollte man bedenken, dass …"]],
  ["Gegenargument", 60, "Gegenseite nennen und entkräften", ["Zwar wird häufig eingewendet, dass …, doch …", "Dem lässt sich entgegenhalten, dass …"]],
  ["Schluss", 40, "Meinung zusammenfassen + Ausblick", ["Zusammenfassend lässt sich sagen, dass …", "Meiner Meinung nach überwiegen daher …", "Es bleibt zu hoffen, dass …"]],
];
export function geruestKarte(open = false) {
  return h("details.tips", { open }, h("summary", "🧱 Gerüst für 350 Wörter (Wortziele je Absatz)"),
    SCHREIB_GERUEST.map(([titel, w, was, saetze]) => h("div.geruest-teil", h("strong", `${titel} · ~${w} Wörter`), h("div.small.muted", was), h("ul.small", saetze.map((x) => h("li", x))))),
    h("p.small.muted", "Zusammen ≈ 350 Wörter. Die Satzanfänge kannst du auswendig lernen – dann schreibst du in der Prüfung schneller."));
}

export function wordCount(t) {
  return (String(t).trim().match(/\S+/g) || []).length;
}

function taskBox(t) {
  return h("div.task-box",
    h("div.chip", t.textsorte || "Erörterung"),
    h("p", t.situation),
    t.zitate.map((z) => h("blockquote", "„" + z.text + "“", h("cite", z.person))),
    h("p", h("strong", t.anweisung)),
    h("p.muted.small", "Mindestens 350 Wörter · Einleitung – Hauptteil – Schluss"),
    h("div.help-row", taskHelpButton("sa", t.id)));
}

async function baukasten(onInsert) {
  const rw = await load("redewendungen");
  const rm = rw.filter((r) => r.typ === "redemittel" && r.pruefung !== "sprechen" && r.pruefung !== "vermeiden");
  const wrap = h("details.baukasten", h("summary", "🧰 Redemittel-Baukasten"));
  const tabs = h("div.chips");
  const list = h("div.rm-list");
  const show = (f) => {
    clear(list);
    [...tabs.children].forEach((c) => c.classList.toggle("on", c.dataset.f === f));
    for (const r of rm.filter((x) => x.funktion === f)) list.append(h("button.rm", { onclick: () => onInsert(r.ausdruck) }, r.ausdruck));
    if (!list.children.length) list.append(h("p.muted.small", "Noch keine Redemittel geladen."));
  };
  for (const [f, label] of BAUKASTEN_FUNKTIONEN) tabs.append(h("button.chip", { "data-f": f, onclick: () => show(f) }, label));
  wrap.append(tabs, list);
  show("einleiten");
  return wrap;
}

/**
 * Schreibaufgabe bearbeiten.
 * @param {object[]} tasks 1 Aufgabe (Übung) oder 2 (Prüfung: Auswahl)
 * @param {{mode:"pruefung"|"uebung", minutes?:number}} opts
 */
export function schreibenTask(el, tasks, opts = {}) {
  return new Promise(async (resolve) => {
    const mode = opts.mode || "uebung";
    let task = tasks.length === 1 ? tasks[0] : null;
    clear(el);
    if (!task) {
      el.append(h("div.ex-head", h("button.icon-btn", { onclick: () => resolve({ aborted: true }) }, "✕"), h("strong", "Schriftlicher Ausdruck – Thema wählen")),
        h("p.muted", "Wie in der Prüfung: Wähle eines der beiden Themen. Nimm dir 2–3 Minuten für die Entscheidung."));
      tasks.forEach((t, i) => el.append(h("div.card", taskBox(t), h("button.btn.primary.wide", { onclick: () => { task = t; start(); } }, `Thema ${i + 1} wählen`))));
    } else start();

    async function start() {
      clear(el);
      setExamMode(mode === "pruefung");
      const draftKey = "draft." + task.id;
      const ta = h("textarea.writing", { placeholder: "Schreibe hier deinen Text … (Absätze mit Leerzeile)", spellcheck: false, autocorrect: "off", autocapitalize: "sentences" });
      ta.value = (await db.kvGet(draftKey, "")) || "";
      const timeKey = "draftTime." + task.id;
      const exam = mode === "pruefung";
      const wc = h("span.wc");
      const timerEl = h("span.timer");
      const wcHead = h("span.wc.small");
      const phaseEl = h("div.small.pace-hint", exam ? PHASEN[0][1] : "Übungsmodus");
      let lastPhase = 0, lastSave = 0;
      const pace = (elapsed) => {
        if (!exam) return;
        const min = elapsed / 60, n = wordCount(ta.value), ziel = zielWoerter(min);
        wcHead.textContent = ziel ? ` · ${n} W. (Plan ~${ziel})` : ` · ${n} W.`;
        wcHead.classList.toggle("ok", !ziel || n >= ziel - 30);
        const p = phaseAt(min);
        if (p !== lastPhase) { lastPhase = p; phaseEl.textContent = PHASEN[p][1]; toast(PHASEN[p][1]); navigator.vibrate?.(200); }
        phaseEl.classList.toggle("urgent", p === 4);
        if (Date.now() - lastSave > 10000) { lastSave = Date.now(); db.kvSet(timeKey, Math.round(elapsed)); }
      };
      const updateWc = () => {
        const n = wordCount(ta.value);
        wc.textContent = `${n} Wörter`;
        wc.classList.toggle("ok", n >= 350);
        if (timer) pace(timer.elapsed);
      };
      let timer = null;
      let saveT = null;
      ta.addEventListener("input", () => { updateWc(); clearTimeout(saveT); saveT = setTimeout(() => db.kvSet(draftKey, ta.value), 600); });
      updateWc();
      timer = exam
        ? new Timer({ seconds: (opts.minutes || 70) * 60, mode: "down", onTick: (v, t) => { timerEl.textContent = "⏱ " + fmtTime(v); timerEl.classList.toggle("warn", v < 600); pace(t.elapsed); }, onEnd: async () => {
          ta.readOnly = true; ta.blur(); db.kvSet(timeKey, (opts.minutes || 70) * 60);
          navigator.vibrate?.([200, 100, 200]);
          await modal("⏰ Die 70 Minuten sind um", `In der Prüfung wird jetzt eingesammelt. Dein Text hat **${wordCount(ta.value)} Wörter** – gib ihn jetzt ab.`, [{ label: "Abgeben", primary: true, value: true }]);
          submit(true);
        } })
        : new Timer({ mode: "up", onTick: (v) => (timerEl.textContent = "⏱ " + fmtTime(v)) });
      // bereits geschriebene Zeit übernehmen (Pause, App geschlossen) – die Uhr beginnt nicht wieder bei 70:00
      if (exam) { const done = Number(await db.kvGet(timeKey, 0)) || 0; if (done > 0 && ta.value.trim()) { timer.elapsed = done; toast(`Weiter mit deinem Entwurf – noch ${fmtTime(Math.max(0, (opts.minutes || 70) * 60 - done))} Min.`); } }
      timer.start();
      const insert = (txt) => {
        const s = ta.selectionStart ?? ta.value.length;
        const before = ta.value.slice(0, s);
        const sep = before && !/\s$/.test(before) ? " " : "";
        ta.value = before + sep + txt + " " + ta.value.slice(ta.selectionEnd ?? s);
        ta.focus();
        ta.selectionStart = ta.selectionEnd = s + sep.length + txt.length + 1;
        ta.dispatchEvent(new Event("input"));
      };
      const close = h("button.icon-btn", { onclick: async () => { if (await confirmBox("Pause?", exam ? "Dein Entwurf und die schon verbrauchte Zeit bleiben gespeichert." : "Dein Entwurf bleibt gespeichert.", "Verlassen", "Weiterschreiben")) { timer.stop(); if (exam) await db.kvSet(timeKey, Math.round(timer.elapsed)); resolve({ aborted: true }); } } }, "✕");
      el.append(h("div.ex-head", close, h("div", h("strong", "Schreiben", wcHead), phaseEl), timerEl),
        h("details.task-details" + (mode === "pruefung" ? "" : ""), { open: true }, h("summary", "Aufgabe"), taskBox(task)));
      if (mode !== "pruefung") {
        el.append(h("details.tips", h("summary", "💡 Ideen & Gliederung"),
          h("div.two", h("div", h("strong", "Pro"), h("ul", (task.ideen_pro || []).map((x) => h("li", x)))), h("div", h("strong", "Contra"), h("ul", (task.ideen_contra || []).map((x) => h("li", x))))),
          h("strong", "Mögliche Gliederung"), h("ol", (task.gliederung || []).map((x) => h("li", x))),
          h("p.small.muted", "Zeitplan Prüfung: 10 Min. planen · 50 Min. schreiben · 10 Min. Korrektur lesen.")));
        el.append(await baukasten(insert));
      }
      // Gerüst auch im Prüfungsmodus der Übung – nur nicht in der Generalprobe
      if (!opts.generalprobe) el.append(geruestKarte(false));
      el.append(ta, h("div.ex-foot", wc, h("button.btn.primary", { onclick: () => submit() }, "Abgeben")));

      async function submit(zeitUm = false) {
        if (exam && ta.readOnly) zeitUm = true; // Zeit ist um – nicht mehr nach „Weiterschreiben“ fragen
        const text = ta.value.trim();
        const n = wordCount(text);
        if (n < 30 && !zeitUm) return toast("Bitte erst einen Text schreiben.");
        if (n < 30) { timer.stop(); await db.kvDel(timeKey); return resolve({ aborted: true }); }
        if (n < 350 && !zeitUm && !(await confirmBox("Abgeben?", `Dein Text hat ${n} Wörter. In der Prüfung sind mindestens 350 verlangt.`, "Trotzdem abgeben", "Weiterschreiben"))) return;
        timer.stop();
        const sec = Math.round(timer.elapsed);
        const rec = await store.saveText({ typ: "schreiben", aufgabeId: task.id, text, woerter: n, sec, mode });
        // Entwurf erst nach der Bewertung löschen – geht dabei etwas schief, ist der Text nicht verloren
        const res = await evaluate(el, task, rec);
        await db.kvDel(draftKey); await db.kvDel(timeKey);
        resolve(res);
      }
    }
  });
}

const SYSTEM_SCHREIBEN = () => `Du bist eine erfahrene, lizenzierte telc-Bewerterin für „telc Deutsch C1 Hochschule“ und gleichzeitig eine warmherzige Lehrerin.
Bewerte den Prüfungstext (Erörterung/Stellungnahme, mind. 350 Wörter) streng nach den vier telc-Kriterien. Stufen: A = C1 in jeder Hinsicht erreicht (12 P.), B = vorwiegend erreicht (8 P.), C = vorwiegend nicht erreicht (4 P.), D = überhaupt nicht erreicht (0 P.).
1 Aufgabengerechtheit: inhaltliche Vorgaben voll abgedeckt (beide Aussagen/Zitate aufgegriffen, eigener Standpunkt argumentativ dargelegt, Beispiele), roter Faden, kritische Auseinandersetzung, Textsorte/Adressat/Situation passend, Einleitung–Hauptteil–Schluss, ausführlich genug.
2 Korrektheit: Morphologie, Syntax, Orthographie, Zeichensetzung; A = (fast) fehlerfrei, Fehler höchstens in komplexen Strukturen; C = mehrere Fehler auch in einfachen Strukturen. Durchgängige Groß- oder Kleinschreibung kostet eine Stufe.
3 Repertoire: breiter, präziser, komplexer Wortschatz und Strukturen; Wiederholungen, Umgangssprache, Unpräzision führen zu Abzug.
4 Kommunikative Gestaltung: Gliederung auch auf Absatzebene, Kohäsion und Kohärenz (Konnektoren, Pronominaladverbien, Verweise, Substitution).
Thema verfehlt → alles D.
Bewerte ehrlich – lieber eine Stufe zu streng als zu gut; die Lernerin will die echte Prüfung bestehen.
${learnerContext()} Schreibe ALLE Rückmeldungen auf Deutsch, einfach und klar (B2-Erklärsprache), freundlich und konkret.
Fehlerliste: die wichtigsten 8–20 Fehler; "zitat" muss EXAKT (zeichengenau) im Text vorkommen und kurz sein (2–8 Wörter); "korrektur" ist die korrigierte Stelle; "kategorie" aus der Liste; "erklaerung" ein kurzer Satz.
"verbesserte_version": der vollständige Text auf sicherem C1-Niveau überarbeitet, Inhalt und Aufbau der Lernerin beibehalten.`;

export async function evaluate(el, task, rec) {
  let lock = null;
  try { lock = await navigator.wakeLock?.request("screen"); } catch { /* egal */ }
  try { return await evaluateInner(el, task, rec); } finally { try { lock?.release(); } catch { /* egal */ } }
}
async function evaluateInner(el, task, rec) {
  clear(el);
  el.append(thinking(h("p", "Dein Text wird bewertet …"), h("p.muted.small", "Das dauert meist 30–90 Sekunden. Bitte die App offen lassen und den Bildschirm nicht sperren.")));
  let fb = null, err = null;
  const av = await ai.available();
  if (av.ok) {
    try {
      const { data, usd } = await ai.call({
        system: SYSTEM_SCHREIBEN(),
        messages: [{ role: "user", content: `AUFGABE\nSituation: ${task.situation}\nZitat 1: „${task.zitate[0].text}“ (${task.zitate[0].person})\nZitat 2: „${task.zitate[1].text}“ (${task.zitate[1].person})\nArbeitsanweisung: ${task.anweisung}\n\nTEXT DER LERNERIN (${rec.woerter} Wörter):\n"""\n${rec.text}\n"""` }],
        schema: S.obj({
          kriterien: S.obj(Object.fromEntries(KRIT.map(([k]) => [k, S.obj({ stufe: S.enm("A", "B", "C", "D"), begruendung: S.str })]))),
          staerken: S.arr(S.str),
          verbesserungen: S.arr(S.str),
          fehler: S.arr(S.obj({ zitat: S.str, korrektur: S.str, kategorie: S.enm(...FEHLER_KAT), erklaerung: S.str })),
          verbesserte_version: S.str,
        }),
        maxTokens: 20000,
      });
      fb = { ...data, quelle: "ki", usd };
    } catch (e) {
      err = e instanceof AiUnavailable ? e.message : "KI-Bewertung fehlgeschlagen.";
    }
  } else err = av.msg;

  if (fb) {
    fb.punkte = KRIT.reduce((s, [k]) => s + (STUFE_PKT[fb.kriterien[k]?.stufe] ?? 0), 0);
    rec.feedback = fb;
    await store.saveText(rec);
    for (const f of fb.fehler) {
      await store.addError({ modul: "schreiben", kategorie: f.kategorie, itemRef: `${rec.id}#${f.zitat}`, frage: `Korrigiere die Stelle aus deinem Text:\n„${f.zitat}“`, richtig: f.korrektur, gegeben: f.zitat, erklaerung: f.erklaerung, typ: "input" });
    }
    const xp = 40;
    await store.addAttempt({ modul: "schreiben", teil: "sa", itemId: task.id, score: fb.punkte, max: 48, sec: rec.sec, xp, meta: { mode: rec.mode, ki: true, textId: rec.id } });
    return showFeedback(el, task, rec, fb, xp);
  }
  // Fehlgeschlagen, obwohl KI eingerichtet ist → zuerst erneut versuchen lassen (dein Text ist gespeichert)
  if (av.ok) {
    clear(el);
    const again = await new Promise((r) => el.append(h("div.result", mascot("think", 110), h("h2", "Die Bewertung hat nicht geklappt"),
      h("p", err || "Die KI hat nicht geantwortet."), h("p.small.muted", "Dein Text ist gespeichert. Prüfe das Internet und versuche es noch einmal."),
      h("button.btn.primary.wide", { onclick: () => r(true) }, "🔄 Erneut versuchen"),
      h("button.btn.ghost.wide", { onclick: () => r(false) }, "Selbst bewerten"))));
    if (again) return evaluateInner(el, task, rec);
  }
  // Ohne KI: Musterlösung + Checkliste
  return selfAssess(el, task, rec, err);
}

export function highlight(text, fehler) {
  let html = esc(text);
  const used = new Set();
  for (const [i, f] of (fehler || []).entries()) {
    const z = esc(f.zitat);
    if (!z || used.has(z)) continue;
    const pos = html.indexOf(z);
    if (pos < 0) continue;
    used.add(z);
    html = html.slice(0, pos) + `<mark data-i="${i}">${z}</mark>` + html.slice(pos + z.length);
  }
  return html.replace(/\n/g, "<br>");
}

export function showFeedback(el, task, rec, fb, xp) {
  return new Promise((resolve) => {
    clear(el);
    const pts = fb.punkte;
    const tip = h("div.mark-tip.hidden");
    const textBox = h("div.marked-text", { html: highlight(rec.text, fb.fehler) });
    textBox.addEventListener("click", (e) => {
      const m = e.target.closest("mark");
      if (!m) return;
      const f = fb.fehler[+m.dataset.i];
      clear(tip).classList.remove("hidden");
      tip.append(h("strong", "„" + f.zitat + "“ → „" + f.korrektur + "“"), h("div.small", (KATEGORIEN[f.kategorie] || f.kategorie) + ": " + f.erklaerung));
    });
    el.append(
      h("div.ex-head", h("span"), h("strong", "Bewertung"), h("span")),
      h("div.score-big", h("div", `${pts} / 48`), h("div.muted.small", `≈ ${Math.round((pts / 48) * 100)} % · Orientierung: 60 % ≈ 29 P.`), xp ? h("div.xp-pill", `+${xp} XP`) : null),
      h("div.krit", KRIT.map(([k, name]) => {
        const c = fb.kriterien[k];
        return h("div.krit-row", h("span.stufe.s" + c.stufe, c.stufe), h("div", h("strong", name + ` (${STUFE_PKT[c.stufe]} P.)`), h("div.small", c.begruendung)));
      })),
      fb.staerken?.length ? h("div.card.ok", h("strong", "👍 Das gelingt dir schon"), h("ul", fb.staerken.map((s) => h("li", s)))) : null,
      fb.verbesserungen?.length ? h("div.card", h("strong", "🎯 Daran arbeiten"), h("ul", fb.verbesserungen.map((s) => h("li", s)))) : null,
      h("h3", `Dein Text – ${fb.fehler.length} markierte Fehler (antippen)`), tip, textBox,
      h("details", h("summary", "✨ Verbesserte Version"), h("div.model-text", { html: md(fb.verbesserte_version) })),
      task.musterloesung ? h("details", h("summary", "📄 Musterlösung"), h("div.model-text", { html: md(task.musterloesung) })) : null,
      fb.usd != null ? h("p.muted.small", `Kosten dieser Bewertung: ca. ${fb.usd.toFixed(3)} $ · Die Fehler stehen jetzt im Fehlerprotokoll.`) : null,
      h("button.btn.primary.wide", { onclick: () => resolve({ score: pts, max: 48, xp }) }, "Weiter"));
  });
}

function selfAssess(el, task, rec, reason) {
  return new Promise((resolve) => {
    clear(el);
    const checks = (task.checkliste || []).map((c) => h("label.check", h("input", { type: "checkbox" }), h("span", c)));
    const sel = {};
    const kritRows = KRIT.map(([k, name, desc]) => h("div.krit-row", h("div", h("strong", name), h("div.small.muted", desc)),
      h("div.letters", ["A", "B", "C", "D"].map((s) => h("button.letter", { onclick: (e) => { sel[k] = s; [...e.target.parentNode.children].forEach((b) => b.classList.toggle("sel", b === e.target)); } }, s)))));
    el.append(
      h("div.ex-head", h("span"), h("strong", "Selbstkontrolle"), h("span")),
      reason ? h("p.callout", reason) : null,
      h("p", { html: md("Vergleiche deinen Text mit der Musterlösung und gehe die Checkliste durch. Schätze dich dann **ehrlich** ein – lieber etwas strenger.") }),
      h("details", h("summary", "Dein Text"), h("div.model-text", { html: md(rec.text) })),
      h("details", h("summary", "📄 Musterlösung"), h("div.model-text", { html: md(task.musterloesung || "") })),
      h("h3", "Checkliste"), h("div.checks", checks),
      h("h3", "Einschätzung nach telc-Kriterien"), h("p.small.muted", "A = sicher C1 · B = meistens · C = eher nicht · D = gar nicht"), kritRows,
      h("button.btn.primary.wide", { onclick: async () => {
        if (Object.keys(sel).length < 4) return toast("Bitte alle 4 Kriterien einschätzen.");
        const pts = KRIT.reduce((s, [k]) => s + STUFE_PKT[sel[k]], 0);
        rec.feedback = { quelle: "selbst", stufen: sel, punkte: pts, checkliste: checks.map((c) => c.querySelector("input").checked) };
        await store.saveText(rec);
        const xp = 30;
        await store.addAttempt({ modul: "schreiben", teil: "sa", itemId: task.id, score: pts, max: 48, sec: rec.sec, xp, meta: { mode: rec.mode, selbst: true, textId: rec.id } });
        resolve({ score: pts, max: 48, xp });
      } }, "Speichern"));
  });
}

export async function writingTasks() {
  return load("schreiben");
}

// ---------------- Kurz-Schreibübungen (10–15 Min.) ----------------
// Trainieren gezielt die Bausteine eines Prüfungstextes: Einleitung, Zitate wiedergeben, Argument, Gegenargument, Schluss, Umformen.
export const MINI_TYPEN = {
  einleitung: "Einleitung schreiben",
  zitate: "Die zwei Aussagen wiedergeben",
  argument: "Ein Argument ausführen",
  gegenargument: "Gegenargument entkräften",
  schluss: "Schluss schreiben",
  umformen: "Einfach → C1 umformen",
};

export async function pickMini(art) {
  const all = await load("schreiben_mini");
  const list = (Array.isArray(all) ? all : []).filter((x) => !art || x.typ === art);
  if (!list.length) return null;
  const last = (id) => Math.max(0, ...store.attempts.filter((a) => a.itemId === id).map((a) => a.t));
  return [...list].sort((a, b) => last(a.id) - last(b.id) || Math.random() - 0.5)[0];
}

export function miniSchreiben(el, item) {
  return new Promise(async (resolve) => {
    clear(el);
    const tasks = [...(await load("schreiben"))];
    const task = item.ref ? tasks.find((t) => t.id === item.ref) : null;
    const [minW, maxW] = item.woerter || [50, 100];
    const draftKey = "draft." + item.id;
    const ta = h("textarea.writing.short", { placeholder: "Schreibe hier … (Absätze mit Leerzeile)", spellcheck: false, autocorrect: "off" });
    ta.value = (await db.kvGet(draftKey, "")) || "";
    const wc = h("span.wc");
    const timerEl = h("span.timer");
    const upd = () => { const n = wordCount(ta.value); wc.textContent = `${n} Wörter (Ziel ${minW}–${maxW})`; wc.classList.toggle("ok", n >= minW); };
    let saveT = null;
    ta.addEventListener("input", () => { upd(); clearTimeout(saveT); saveT = setTimeout(() => db.kvSet(draftKey, ta.value), 600); });
    upd();
    const timer = new Timer({ seconds: (item.minuten || 12) * 60, mode: "down", onTick: (v) => { timerEl.textContent = "⏱ " + fmtTime(v); timerEl.classList.toggle("warn", v < 60); }, onEnd: () => toast("Zeit ist um – schreib den Satz zu Ende und gib ab.") });
    timer.start();
    const insert = (txt) => {
      const s = ta.selectionStart ?? ta.value.length;
      const before = ta.value.slice(0, s);
      const sep = before && !/\s$/.test(before) ? " " : "";
      ta.value = before + sep + txt + " " + ta.value.slice(ta.selectionEnd ?? s);
      ta.focus();
      ta.dispatchEvent(new Event("input"));
    };
    el.append(
      h("div.ex-head", h("button.icon-btn", { onclick: async () => { if (await confirmBox("Pause?", "Dein Entwurf bleibt gespeichert.", "Verlassen", "Weiterschreiben")) { timer.stop(); resolve({ aborted: true }); } } }, "✕"),
        h("div", h("strong", "Kurz-Schreiben"), h("div.muted.small", MINI_TYPEN[item.typ] || item.titel)), timerEl),
      h("div.task-box", h("div.chip", MINI_TYPEN[item.typ] || item.typ), h("h3", item.titel), h("p", { html: md(item.aufgabe) }),
        item.material ? h("div.material", item.material.split("\n").map((l) => h("p", l))) : null),
      task ? h("details.task-details", h("summary", "Die ganze Prüfungsaufgabe anzeigen"), h("p", task.situation), task.zitate.map((z) => h("blockquote", "„" + z.text + "“", h("cite", z.person))), h("p", h("strong", task.anweisung))) : null,
      item.tipps?.length ? h("details.tips", h("summary", "💡 Tipps"), h("ul", item.tipps.map((t) => h("li", { html: md(t) })))) : null,
      item.redemittel?.length ? h("div.baukasten", h("div.small.muted", "Redemittel (antippen zum Einfügen):"), h("div.rm-list", item.redemittel.map((r) => h("button.rm", { onclick: () => insert(r.replace(/\s*…\s*$/, "")) }, r)))) : null,
      ta,
      h("div.ex-foot", wc, h("button.btn.primary", { onclick: () => submit() }, "Abgeben")));

    async function submit() {
      const text = ta.value.trim();
      const n = wordCount(text);
      if (n < 15) return toast("Bitte erst ein paar Sätze schreiben.");
      timer.stop();
      const sec = Math.round(timer.elapsed);
      await db.kvDel(draftKey);
      const av = await ai.available();
      if (av.ok) {
        clear(el).append(thinking(h("p", "Tarsi liest deinen Text …")));
        try {
          const { data: r, usd } = await ai.call({
            system: `Du bist eine erfahrene telc-Bewerterin (C1 Hochschule) und freundliche Lehrerin. ${learnerContext()} Die Lernerin übt einen BAUSTEIN eines Prüfungstextes (Erörterung/Stellungnahme). Bewerte nur diesen Baustein: Erfüllt er die Aufgabe? Ist er korrekt, präzise, auf C1-Niveau, gut verknüpft? Rückmeldungen auf Deutsch, einfach (B1/B2), konkret, freundlich. "fehler": die wichtigsten 3–10 Fehler; "zitat" muss EXAKT im Text vorkommen (2–8 Wörter). "verbesserte_version": derselbe Baustein auf sicherem C1-Niveau, Inhalt der Lernerin beibehalten.`,
            messages: [{ role: "user", content: `ÜBUNG: ${MINI_TYPEN[item.typ]} – ${item.titel}\nAUFGABE: ${item.aufgabe}\n${item.material ? "MATERIAL:\n" + item.material + "\n" : ""}${task ? `PRÜFUNGSAUFGABE: ${task.situation} Zitat 1: „${task.zitate[0].text}“ (${task.zitate[0].person}). Zitat 2: „${task.zitate[1].text}“ (${task.zitate[1].person}). ${task.anweisung}\n` : ""}WORTZIEL: ${minW}–${maxW}\n\nTEXT DER LERNERIN (${n} Wörter):\n"""\n${text}\n"""` }],
            schema: S.obj({ urteil: S.enm("gut", "teilweise", "noch_nicht"), staerken: S.arr(S.str), verbesserungen: S.arr(S.str), fehler: S.arr(S.obj({ zitat: S.str, korrektur: S.str, kategorie: S.enm(...FEHLER_KAT), erklaerung: S.str })), verbesserte_version: S.str }),
            maxTokens: 8000,
          });
          for (const f of r.fehler) await store.addError({ modul: "schreiben", kategorie: f.kategorie, itemRef: `${item.id}#${f.zitat}`, frage: `Korrigiere die Stelle aus deinem Text:\n„${f.zitat}“`, richtig: f.korrektur, gegeben: f.zitat, erklaerung: f.erklaerung, typ: "input" });
          const score = { gut: 2, teilweise: 1, noch_nicht: 0 }[r.urteil];
          await store.addAttempt({ modul: "schreiben", teil: "mini", itemId: item.id, score, max: 2, sec, xp: 15, meta: { mini: item.typ, ohneWertung: true, ki: true } });
          await store.saveText({ typ: "schreiben_mini", aufgabeId: item.id, text, woerter: n, sec, feedback: { quelle: "ki", ...r } });
          const tip = h("div.mark-tip.hidden");
          const tb = h("div.marked-text", { html: highlight(text, r.fehler) });
          tb.addEventListener("click", (e) => { const m = e.target.closest("mark"); if (!m) return; const f = r.fehler[+m.dataset.i]; clear(tip).classList.remove("hidden"); tip.append(h("strong", "„" + f.zitat + "“ → „" + f.korrektur + "“"), h("div.small", (KATEGORIEN[f.kategorie] || f.kategorie) + ": " + f.erklaerung)); });
          clear(el).append(
            h("div.ex-head", h("span"), h("strong", "Feedback"), h("span")),
            h("div.feedback" + (r.urteil === "gut" ? ".ok" : ".no"), h("div.fb-head", mascot(r.urteil === "gut" ? "cheer" : r.urteil === "teilweise" ? "happy" : "think", 54), h("div.fb-title", { gut: "Stark! Dieser Baustein sitzt.", teilweise: "Gute Basis – mit ein paar Verbesserungen wird es C1.", noch_nicht: "Hier lohnt sich noch Übung – schau dir die Tipps an." }[r.urteil])), h("div.xp-pill", "+15 XP")),
            r.staerken?.length ? h("div.card.ok", h("strong", "👍 Gelungen"), h("ul", r.staerken.map((x) => h("li", x)))) : null,
            r.verbesserungen?.length ? h("div.card", h("strong", "🎯 Besser machen"), h("ul", r.verbesserungen.map((x) => h("li", x)))) : null,
            h("h3", `Dein Text – ${r.fehler.length} markierte Stellen (antippen)`), tip, tb,
            h("details", { open: true }, h("summary", "✨ Verbesserte Version"), h("div.model-text", { html: md(r.verbesserte_version) })),
            h("details", h("summary", "📄 Musterlösung"), h("div.model-text", { html: md(item.muster || "") })),
            usd != null ? h("p.small.muted", `Kosten: ca. ${usd.toFixed(3)} $`) : null,
            h("button.btn.primary.wide", { onclick: () => resolve({ score, max: 2, xp: 15 }) }, "Weiter"));
          return;
        } catch (e) {
          toast(e instanceof AiUnavailable ? e.message : "KI-Feedback nicht möglich");
        }
      }
      // Ohne KI: Muster + Checkliste
      clear(el);
      const checks = (item.checkliste || []).map((c) => h("label.check", h("input", { type: "checkbox" }), h("span", c)));
      el.append(h("div.ex-head", h("span"), h("strong", "Selbstkontrolle"), h("span")),
        av.ok ? null : h("p.callout", av.msg),
        h("details", { open: true }, h("summary", "Dein Text"), h("div.model-text", { html: md(text) })),
        h("details", { open: true }, h("summary", "📄 Musterlösung"), h("div.model-text", { html: md(item.muster || "") })),
        h("h3", "Checkliste"), h("div.checks", checks),
        h("button.btn.primary.wide", { onclick: async () => {
          const k = checks.filter((c) => c.querySelector("input").checked).length;
          const score = k >= checks.length - 1 ? 2 : k >= checks.length / 2 ? 1 : 0;
          await store.addAttempt({ modul: "schreiben", teil: "mini", itemId: item.id, score, max: 2, sec, xp: 12, meta: { mini: item.typ, ohneWertung: true, selbst: true } });
          await store.saveText({ typ: "schreiben_mini", aufgabeId: item.id, text, woerter: n, sec, feedback: { quelle: "selbst", punkte: score } });
          resolve({ score, max: 2, xp: 12 });
        } }, "Speichern"));
    }
  });
}
