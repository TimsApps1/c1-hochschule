// „👫 Mündliche Probe mit Partner“ – kompletter mündlicher Durchlauf mit einem echten Menschen (Endspurt 8.–10.12.).
// Ablauf wie in der Prüfung: Thema wählen → 20 Min. Vorbereitung → 1A Präsentation (3–4 Min.) → 1B Zusammenfassung + Anschlussfrage
// → Teil 2 Diskussion (6 Min.) → kurze Rückmeldung des Partners (erst loben, dann genau EIN Punkt).
// Die App gibt nur Ablauf, Aufgaben und Uhr vor – bewertet wird nicht (ohneWertung), damit die Prognose nicht verfälscht wird.
import { h, clear, confirmBox, Timer, fmtTime, toast, confetti } from "./ui.js";
import { store } from "./store.js";
import { mascot } from "./mascot.js";
import { stopAll } from "./tts.js";
import { redemittelList } from "./sprechen.js";

const CHECKS = [
  ["durchgehalten", "Präsentation mindestens 3 Minuten durchgehalten"],
  ["gliederung", "Einleitung mit Gliederung und ein Schluss waren erkennbar"],
  ["beispiel", "Eigene Meinung mit einem konkreten Beispiel (Präsentation oder Diskussion)"],
  ["frage", "Anschlussfrage verstanden und beantwortet"],
  ["zusammengefasst", "Den Vortrag des Partners zusammengefasst und eine Frage gestellt"],
  ["reagiert", "In der Diskussion auf den Partner reagiert (zugestimmt, widersprochen oder nachgefragt)"],
];

/** @returns {Promise<{xp:number, score?:number, max?:number, aborted?:boolean, fallback?:boolean}>} */
const NOTFALL = [
  "Das ist eine gute Frage, lassen Sie mich kurz überlegen.",
  "Wie soll ich sagen … / Mir fällt das Wort gerade nicht ein, ich meine eine Art …",
  "Mit anderen Worten: …",
  "Damit komme ich zum nächsten Punkt: …",
  "Könnten Sie die Frage bitte noch einmal wiederholen?",
  "Zum Schluss möchte ich sagen, dass … Vielen Dank für Ihre Aufmerksamkeit.",
];
const notfallKarte = (extra = []) => h("details.tips", h("summary", "🆘 Notfall-Sätze (wenn du hängst)"), h("ul.small", [...new Set([...NOTFALL, ...extra])].map((x) => h("li", x))));

export function partnerProbe(el, { blatt, disk, geruest = {}, schablonen = {} }) {
  return new Promise((resolve) => {
    let lock = null, timer = null, thema = null, themaIdx = 0;
    // Wievielte Probe? 1. mit offenem Spickzettel, danach eingeklappt (in der Prüfung gibt es keinen)
    const nrProbe = store.attempts.filter((a) => a.meta?.partner).length + 1;
    const sec = { prep: 0, praes: 0, b1: 0, tausch: 0, disk: 0 };
    const t0 = Date.now();
    const wake = async () => { try { lock = await navigator.wakeLock?.request("screen"); } catch { /* egal */ } };
    const end = (r) => { timer?.stop(); stopAll(); try { lock?.release(); } catch { /* egal */ } resolve(r); };
    const head = (title) => h("div.ex-head", h("button.icon-btn", { onclick: async () => { if (await confirmBox("Probe abbrechen?", "Der Schritt bleibt offen – du kannst ihn später machen.")) end({ aborted: true }); } }, "✕"), h("strong", title), h("span"));

    /** Uhr mit Balken: mode "up" (Ziel-Spanne [min,max] in s) oder "down" (Countdown). */
    function clock({ seconds, mode, target, onEnd }) {
      const span = mode === "down" ? seconds : target[1] * 1.25;
      const pct = (s) => Math.min(100, (s / span) * 100);
      const fill = h("div.sbar-fill");
      const bar = h("div.sbar", fill, ...(target ? target.map((t) => h("div.sbar-mark", { style: { left: pct(t) + "%" } })) : []));
      const big = h("div.timer.pp-clock", mode === "down" ? fmtTime(seconds) : "0:00");
      const note = h("p.small.muted.center", "");
      timer?.stop();
      timer = new Timer({ seconds, mode, onEnd });
      timer.onTick = (v, t) => {
        big.textContent = fmtTime(v);
        fill.style.width = (mode === "down" ? pct(t.elapsed) : pct(v)) + "%";
        if (mode === "up" && target) {
          bar.classList.toggle("ok", v >= target[0] && v <= target[1]);
          bar.classList.toggle("over", v > target[1]);
          note.textContent = v < target[0] ? `Ziel: ${fmtTime(target[0])}–${fmtTime(target[1])} Min.` : v <= target[1] ? "✓ Gute Länge – zum Schluss kommen, wenn du fertig bist." : "Jetzt bitte zum Schluss kommen.";
        }
        if (mode === "down") big.classList.toggle("warn", v < 60);
      };
      timer.start();
      return { node: h("div.pp-clockbox", big, bar, note), elapsed: () => Math.round(timer.elapsed) };
    }

    // 0 – Einführung
    function intro() {
      clear(el).append(head("Mündliche Probe mit Partner"),
        mascot("happy", 100),
        h("p", "Heute übst du die mündliche Prüfung einmal komplett – mit einem echten Menschen statt mit der App. Das dauert ca. 50 Minuten."),
        h("ol.small", h("li", "Thema wählen und 20 Minuten vorbereiten (Notizen auf Papier)"), h("li", "Teil 1A: Präsentation, 3–4 Minuten"), h("li", "Teil 1B: Partner fasst zusammen und stellt eine Frage – du antwortest. Dann Rollentausch: Partner spricht 2 Min., du fasst zusammen und fragst"), h("li", "Teil 2: Diskussion zu einem Zitat, ca. 6 Minuten"), h("li", "Kurze Rückmeldung")),
        h("div.task-box.aufgabe", h("strong", "👤 Für den Partner – bitte lesen:"),
          h("ul.small",
            h("li", "Du bist Prüfungspartner, nicht Lehrer: nicht unterbrechen, nicht korrigieren, nicht helfen."),
            h("li", "Während sie sich vorbereitet: einen kurzen Vortrag (ca. 2 Min.) zum anderen Thema vorbereiten – für den Rollentausch."),
            h("li", "Bei der Präsentation 2–3 Stichworte notieren – du fasst danach kurz zusammen und stellst eine Frage."),
            h("li", "In der Diskussion ruhig widersprechen und nachfragen, aber höchstens die Hälfte der Zeit selbst reden."),
            h("li", "Am Ende: erst ehrlich loben, dann genau EINEN Punkt zum Verbessern nennen. Nicht mehr!"))),
        h("button.btn.primary.wide", { onclick: () => { wake(); waehlen(); } }, "Los – mein Partner ist da"),
        h("button.btn.ghost.wide", { onclick: () => end({ fallback: true }) }, "Heute kein Partner da → stattdessen „Heute sprechen“"));
    }

    // 1 – Thema wählen
    function waehlen() {
      clear(el).append(head("Teil 1A – Thema wählen"),
        h("p.muted", "Wie in der Prüfung: Wähle eines der beiden Themen. Tipp: das, zu dem dir ein eigenes Beispiel einfällt (Beruf, Herkunftsland, Alltag)."),
        ...blatt.themen.map((t, i) => h("div.card", h("h3", t.titel), h("p", t.aufgabe), h("ul", t.leitpunkte.map((l) => h("li", l))),
          h("button.btn.primary.wide", { onclick: () => { thema = t; themaIdx = i; vorbereitung(); } }, `Thema ${i + 1} wählen`))));
    }

    // 2 – Vorbereitung 20 Min.
    function vorbereitung() {
      const c = clock({ seconds: 20 * 60, mode: "down", onEnd: () => toast("Vorbereitungszeit vorbei!") });
      clear(el).append(head("Vorbereitung (20 Min.)"), c.node,
        h("div.card", h("h3", thema.titel), h("ul", thema.leitpunkte.map((l) => h("li", l)))),
        h("details.tips", { open: true }, h("summary", "⏱️ So nutzt du die 20 Minuten"),
          h("ol.small",
            h("li", "2 Min.: Einstieg überlegen (Frage, eigenes Erlebnis oder Zahl) und die Gliederung aufschreiben."),
            h("li", "12 Min.: Zu jedem Leitpunkt 2–3 Stichworte und EIN Beispiel – keine ganzen Sätze."),
            h("li", "2 Min.: Schluss notieren: deine Meinung in einem Satz + „Vielen Dank für Ihre Aufmerksamkeit.“"),
            h("li", "4 Min.: Einmal leise durchsprechen."))),
        spickzettel(),
        h("p.small.muted", "Der Partner bereitet in der Zeit einen kurzen Vortrag (ca. 2 Min.) zum anderen Thema vor – für den Rollentausch in 1B."),
        h("button.btn.primary.wide", { onclick: () => { sec.prep = c.elapsed(); praesentation(); } }, "Fertig vorbereitet – Präsentation starten"));
    }

    function spickzettel() {
      const g = geruest[`${blatt.id}-${themaIdx}`];
      const teile = g ? g.abschnitte.map((a) => [a.titel + (a.ziel_s ? ` (~${a.ziel_s} s)` : ""), (a.satzanfaenge || []).slice(0, 2)])
        : [["Einleitung + Gliederung (~20 s)", ["Ich möchte heute über … sprechen.", "Zuerst …, dann …, zum Schluss …"]], ...thema.leitpunkte.map((l) => [l + " (~40 s)", ["Ein Beispiel dafür ist …"]]), ["Schluss (~20 s)", ["Zusammenfassend …", "Vielen Dank für Ihre Aufmerksamkeit."]]];
      return h("details.tips", { open: nrProbe === 1 }, h("summary", nrProbe === 1 ? "🧱 Gerüst als Spickzettel (heute erlaubt)" : "🧱 Gerüst (nur zur Not – in der Prüfung gibt es keins)"),
        h("ol.small", teile.map(([t, saetze]) => h("li", h("strong", t), saetze.length ? h("div.muted", saetze.join(" · ")) : null))));
    }

    // 3 – Präsentation 1A
    function praesentation() {
      const c = clock({ seconds: 0, mode: "up", target: [180, 240] });
      clear(el).append(head("Teil 1A – Präsentation"), c.node,
        h("p.callout", "Sprich zum Partner, nicht zum Zettel. Wenn dir ein Wort fehlt: „Wie soll ich sagen …“ – und einfach weiter."),
        h("div.card", h("h3", thema.titel), h("ol.small", h("li", "Einleitung + Gliederung"), ...thema.leitpunkte.map((l) => h("li", l)), h("li", "Schluss + Dank"))),
        h("p.small.muted", "👤 Partner: zuhören und 2–3 Stichworte notieren."),
        notfallKarte(),
        h("button.btn.primary.wide", { onclick: () => { sec.praes = c.elapsed(); teil1b(); } }, "Fertig – weiter zu 1B"));
    }

    // 4 – 1B Zusammenfassung + Anschlussfrage
    function teil1b() {
      const c = clock({ seconds: 0, mode: "up", target: [60, 150] });
      clear(el).append(head("Teil 1B – Zusammenfassen & Nachfragen"), c.node,
        h("div.task-box", h("strong", "👤 Partner:"), h("p.small", "Fasse in 2–3 Sätzen zusammen und stelle EINE Anschlussfrage:"),
          h("p.small", h("em", "„Sie haben über … gesprochen. Besonders interessant fand ich, dass …“")),
          h("p.small", h("em", "„Mich würde noch interessieren, … / Wie sehen Sie …?“"))),
        h("div.task-box.aufgabe", h("strong", "🙋 Du:"), h("p.small", "Antworte in 30–90 Sekunden: Danke für die Frage → direkte Antwort → Begründung oder Beispiel → kurzer Rückbezug auf deinen Vortrag.")),
        h("button.btn.primary.wide", { onclick: () => { sec.b1 = c.elapsed(); tausch(); } }, "Weiter: Rollentausch"));
    }

    // 4b – 1B Rollentausch: In der Prüfung fasst sie auch den Vortrag des Partners zusammen und fragt nach (wird bewertet!)
    function tausch() {
      const anderes = blatt.themen[themaIdx === 0 ? 1 : 0] || thema;
      const c = clock({ seconds: 0, mode: "up", target: [150, 300] });
      clear(el).append(head("Teil 1B – Rollentausch"), c.node,
        h("p.callout", "In der Prüfung hält auch dein Partner eine Präsentation – und DU fasst zusammen und stellst eine Frage. Das wird bewertet!"),
        h("div.task-box", h("strong", "👤 Partner: ca. 2 Minuten frei sprechen zu"), h("p", h("strong", anderes.titel)), h("ul.small", anderes.leitpunkte.map((l) => h("li", l)))),
        h("div.task-box.aufgabe", h("strong", "🙋 Du: zuhören, 2–3 Stichworte notieren, dann"),
          h("ol.small", (schablonen.zusammenfassen_1b || ["Thema nennen: „Sie haben über … gesprochen.“", "Zwei Hauptpunkte: „Sie haben vor allem betont, dass …“", "Anschlussfrage: „Dazu hätte ich noch eine Frage: …“"]).map((x) => h("li", x)))),
        h("button.btn.primary.wide", { onclick: () => { sec.tausch = c.elapsed(); diskussion(); } }, "Weiter zu Teil 2"),
        h("button.btn.ghost.wide", { onclick: () => { sec.tausch = 0; diskussion(); } }, "Heute überspringen"));
    }

    // 5 – Teil 2 Diskussion 6 Min.
    async function diskussion() {
      const rm = await redemittelList(["meinung", "zustimmen", "widersprechen", "nachfragen", "kompromiss", "zeit_gewinnen"]);
      const c = clock({ seconds: 6 * 60, mode: "down", onEnd: () => toast("6 Minuten sind um – zum Ende kommen!") });
      clear(el).append(head("Teil 2 – Diskussion (6 Min.)"), c.node,
        h("div.card", h("h3", disk.titel), h("p", h("strong", disk.zitat)), disk.person ? h("p.small.muted", "– " + disk.person) : null, h("ul.small", (disk.leitpunkte || []).map((l) => h("li", l)))),
        h("div.task-box.aufgabe", h("strong", "🙋 Du beginnst:"), h("p.small", "„Ich verstehe das Zitat so, dass …“ → deine Position → Grund + Beispiel → Frage an den Partner: „Wie sehen Sie das?“")),
        h("p.small.muted", "👤 Partner: antworte kurz, widersprich ab und zu, frag nach. Lass ihr mindestens die Hälfte der Zeit."),
        notfallKarte(schablonen.zeit_gewinnen || []),
        h("details.tips", h("summary", "💬 Redemittel (antippen = vorlesen)"), rm),
        h("button.btn.primary.wide", { onclick: () => { sec.disk = c.elapsed(); rueckmeldung(); } }, "Fertig – Rückmeldung"));
    }

    // 6 – Rückmeldung (füllt der Partner aus)
    function rueckmeldung() {
      timer?.stop(); stopAll();
      const boxes = CHECKS.map(([k, label]) => { const cb = h("input", { type: "checkbox" }); return { k, cb, row: h("label.check", cb, h("span", label)) }; });
      const lob = h("textarea", { rows: 2, placeholder: "Das war richtig gut: …" });
      const punkt = h("textarea", { rows: 2, placeholder: "Nächstes Mal: …" });
      clear(el).append(head("Rückmeldung"),
        h("p", "👤 Partner: Bitte kurz ehrlich abhaken."),
        h("div.checks", boxes.map((b) => b.row)),
        h("p.small", h("strong", "Ein Lob")), lob,
        h("p.small", h("strong", "Genau EIN Punkt für das nächste Mal")), punkt,
        h("button.btn.primary.wide", { onclick: () => speichern(boxes, lob.value.trim(), punkt.value.trim()) }, "Speichern"));
    }

    async function speichern(boxes, lob, punkt) {
      const ok = boxes.filter((b) => b.cb.checked).map((b) => b.k);
      const xp = 40;
      await store.addAttempt({ modul: "sprechen", teil: "partner", itemId: blatt.id, score: ok.length, max: CHECKS.length, sec: Math.round((Date.now() - t0) / 1000), xp,
        meta: { ohneWertung: true, partner: true, thema: thema.titel, disk: disk.id, ok, lob, punkt, sek: sec } });
      confetti();
      clear(el).append(h("div.result", mascot("cheer", 130, "bounce"), h("h2", "Mündliche Probe geschafft!"), h("div.xp-pill", `+${xp} XP`),
        h("p", `Präsentation: ${fmtTime(sec.praes)} Min. · Diskussion: ${fmtTime(sec.disk)} Min.`),
        h("p", `${ok.length} von ${CHECKS.length} Punkten abgehakt.`),
        lob ? h("p.callout", "👍 " + lob) : null,
        punkt ? h("p.callout", "🎯 Nächstes Mal: " + punkt) : null,
        h("p.small.muted", sec.praes >= 180 ? "Du hast die ganze Präsentation durchgehalten – genau das zählt jetzt am meisten." : "Nächstes Ziel: die Präsentation 3 Minuten durchhalten – auch wenn nicht alles perfekt ist."),
        h("button.btn.primary.wide", { onclick: () => end({ xp, score: ok.length, max: CHECKS.length }) }, "Weiter")));
    }

    intro();
  });
}
