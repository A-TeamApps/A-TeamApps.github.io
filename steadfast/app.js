"use strict";
(() => {
  const P = window.PREVIEW;
  const C = window.FC && window.FC.CHLOR;
  if (!P || !C) return;

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = s => String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

  function mdInline(t) {
    return esc(t)
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
      .replace(/\*([^*]+)\*/g, "<em>$1</em>");
  }

  function renderRich(text) {
    if (!text) return "";
    const lines = String(text).split("\n");
    let out = "", inUl = false, inOl = false;
    const close = () => {
      if (inUl) { out += "</ul>"; inUl = false; }
      if (inOl) { out += "</ol>"; inOl = false; }
    };
    for (const raw of lines) {
      const s = raw.trim();
      if (!s) { close(); continue; }
      if (s.startsWith("! ")) { close(); out += `<div class="warn-box">${mdInline(s.slice(2))}</div>`; continue; }
      const om = s.match(/^(\d+)\.\s+(.*)$/);
      if (om) {
        if (inUl) { out += "</ul>"; inUl = false; }
        if (!inOl) { out += "<ol>"; inOl = true; }
        out += `<li>${mdInline(om[2])}</li>`;
        continue;
      }
      if (s.startsWith("- ")) {
        if (inOl) { out += "</ol>"; inOl = false; }
        if (!inUl) { out += "<ul>"; inUl = true; }
        out += `<li>${mdInline(s.slice(2))}</li>`;
        continue;
      }
      close();
      out += `<p>${mdInline(s)}</p>`;
    }
    close();
    return out;
  }

  // ---------- Speech synthesis (offline browser TTS) ----------
  let speaking = false;
  function stopSpeech() {
    if ("speechSynthesis" in window) {
      try { window.speechSynthesis.cancel(); } catch {}
    }
    speaking = false;
    const b = $("#tts-btn");
    if (b) { b.textContent = "🔊 Read steps aloud"; b.setAttribute("aria-pressed", "false"); }
  }

  function toggleSpeech(card) {
    if (!("speechSynthesis" in window)) return;
    if (speaking) { stopSpeech(); return; }
    stopSpeech();
    const text = card.t + ". " + card.steps.map((st, i) => `Step ${i + 1}. ${st}`).join(" ");
    const u = new SpeechSynthesisUtterance(text);
    u.rate = 0.96;
    u.onend = u.onerror = () => stopSpeech();
    speaking = true;
    const b = $("#tts-btn");
    if (b) { b.textContent = "⏹ Stop reading"; b.setAttribute("aria-pressed", "true"); }
    try { window.speechSynthesis.speak(u); } catch { stopSpeech(); }
  }

  // ---------- Tab switching ----------
  function showTab(name) {
    stopSpeech();
    $$(".pv-tab").forEach(b => {
      const on = b.dataset.tab === name;
      b.classList.toggle("on", on);
      b.setAttribute("aria-selected", on ? "true" : "false");
    });
    $$(".pv-panel").forEach(p => {
      p.hidden = p.dataset.panel !== name;
    });
  }

  $$(".pv-tab").forEach(b => b.addEventListener("click", () => showTab(b.dataset.tab)));

  // ---------- TAB 1: Emergency Quick Cards ----------
  let activeSos = P.sos[0].id;
  function renderSos() {
    const grid = $("#sos-grid");
    grid.innerHTML = P.sos.map(q =>
      `<button type="button" class="sos-chip${q.id === activeSos ? " on" : ""}" data-sos="${esc(q.id)}"><span class="em" aria-hidden="true">${q.e}</span><span>${esc(q.t)}</span></button>`
    ).join("");
    $$(".sos-chip", grid).forEach(b => b.addEventListener("click", () => {
      stopSpeech();
      activeSos = b.dataset.sos;
      renderSos();
    }));

    const card = P.sos.find(q => q.id === activeSos) || P.sos[0];
    const hasTts = "speechSynthesis" in window;
    const poisonBlock = card.calls === "poison"
      ? `<div class="poison-grid">${P.poison.map(([r, label, num]) =>
          `<div class="poison-item"><strong>${esc(r)}:</strong> ${esc(num)}<br><small>${esc(label)}</small></div>`
        ).join("")}</div>`
      : "";
    const srcHtml = (card.src || []).map(k => {
      const s = P.sources[k];
      return s ? `<a href="${esc(s[5])}" target="_blank" rel="noopener">${esc(s[0])}</a>` : "";
    }).filter(Boolean).join(" · ");

    $("#sos-view").innerHTML = `
      <div class="sos-head">
        <div>
          <div class="sos-kicker">EMERGENCY CARD · HIGH-CONTRAST MODE</div>
          <h3><span aria-hidden="true">${card.e}</span> ${esc(card.t)}</h3>
        </div>
        ${hasTts ? `<button type="button" id="tts-btn" class="btn-tts" aria-pressed="false">🔊 Read steps aloud</button>` : ""}
      </div>
      <div class="sos-banner">${esc(P.warn.sos)}</div>
      ${poisonBlock}
      <ol class="sos-steps">${card.steps.map(st => `<li>${mdInline(st)}</li>`).join("")}</ol>
      ${srcHtml ? `<div class="sos-src">Sources: ${srcHtml}</div>` : ""}
    `;
    const tts = $("#tts-btn");
    if (tts) tts.addEventListener("click", () => toggleSpeech(card));
  }

  // ---------- TAB 2: Exact Chlorine Water Calculator ----------
  function renderWater() {
    const sel = $("#w-strength");
    if (!sel.options.length) {
      for (const [id, info] of Object.entries(C.liquid)) {
        const opt = document.createElement("option");
        opt.value = id;
        opt.textContent = info.name;
        if (id === "p5") opt.selected = true;
        sel.appendChild(opt);
      }
    }
    const id = sel.value;
    const rawVol = parseFloat($("#w-vol").value);
    const unit = $("#w-unit").value;
    const hard = $("#w-cloudy").checked;
    const out = $("#w-result");

    if (!Number.isFinite(rawVol) || rawVol <= 0) {
      out.innerHTML = `<div class="calc-empty">Enter a water volume above 0.</div>`;
      return;
    }
    const litres = unit === "gal" ? rawVol * C.gal : rawVol;
    if (litres > C.MAX) {
      out.innerHTML = `<div class="warn-box">This tool answers up to <strong>10,000 litres (2,640 US gallons)</strong>. For larger tanks or municipal supplies, follow your local health authority or water utility procedure.</div>`;
      return;
    }
    const d = C.dose(id, litres, hard);
    if (!d) {
      const minL = C.liquid[id].min;
      out.innerHTML = `<div class="warn-box">Too small to measure accurately with <strong>${esc(C.liquid[id].name)}</strong> (minimum ${minL > 1 ? "4 litres / 1 US gallon" : "1 litre / 1 quart"}). Treat a larger batch or boil the water for 1 full minute (3 minutes above 2,000 m / 6,500 ft).</div>`;
      return;
    }
    const wait = litres >= C.BIG ? C.WAIT.big : (hard ? C.WAIT.hard : C.WAIT.clear);
    const note = C.cdcNote(id, litres);
    const showDrops = d.drops <= 200 && litres <= 20;
    const strongHtml = C.liquid[id].strong
      ? `<div class="strong-box"><strong>Strong chlorine (${esc(C.liquid[id].name)}) safety:</strong><ul>${C.STRONG.map(x => `<li>${mdInline(x)}</li>`).join("")}</ul></div>`
      : "";

    out.innerHTML = `
      <div class="calc-card">
        <div class="calc-kicker">DISINFECTION DOSE · ${esc(C.liquid[id].name)} · ${hard ? "CLOUDY / COLD (2×)" : "CLEAR WATER"}</div>
        <div class="calc-num">${showDrops ? `${d.drops} drop${d.drops === 1 ? "" : "s"}` : `${d.ml} mL`}</div>
        <div class="calc-sub">${showDrops ? `(${d.ml} mL · 20 drops = 1 mL)` : `(${d.drops.toLocaleString()} drops equivalent)`} for <strong>${rawVol} ${unit === "gal" ? (rawVol === 1 ? "US gallon" : "US gallons") : (rawVol === 1 ? "litre" : "litres")}</strong>${unit === "gal" ? ` (${litres.toFixed(1)} L)` : ""}</div>
        <div class="calc-wait">Stir well and let stand <strong>${esc(wait)}</strong>. Water should have a slight chlorine smell; if not, repeat the dose and wait another 15 minutes.</div>
        ${note ? `<p class="calc-note">${esc(note)}</p>` : ""}
        <div class="calc-check">Use plain unscented liquid sodium hypochlorite only (no splashless, color-safe, scented, or gel bleach). Always filter cloudy water through a clean cloth or settle first.</div>
      </div>
      ${strongHtml}
    `;
  }

  ["#w-strength", "#w-vol", "#w-unit", "#w-cloudy"].forEach(s => {
    $(s).addEventListener("input", renderWater);
    $(s).addEventListener("change", renderWater);
  });
  $$(".w-preset").forEach(b => b.addEventListener("click", () => {
    $("#w-vol").value = b.dataset.v;
    $("#w-unit").value = b.dataset.u;
    renderWater();
  }));

  // ---------- TAB 3: Built-in Offline SVG Diagrams ----------
  let activeDg = P.diagrams[0].id;
  function renderDiagrams() {
    const list = $("#dg-list");
    list.innerHTML = P.diagrams.map(d =>
      `<button type="button" class="dg-chip${d.id === activeDg ? " on" : ""}" data-dg="${esc(d.id)}"><small>${esc(d.cat)}</small><span>${esc(d.label)}</span></button>`
    ).join("");
    $$(".dg-chip", list).forEach(b => b.addEventListener("click", () => {
      activeDg = b.dataset.dg;
      renderDiagrams();
    }));
    const item = P.diagrams.find(d => d.id === activeDg) || P.diagrams[0];
    $("#dg-stage").innerHTML = item.html;
  }

  // ---------- TAB 4: Sample Guide Sections + Official Sources ----------
  let activeSample = 0;
  function renderSamples() {
    const nav = $("#sg-nav");
    nav.innerHTML = P.samples.map((sg, idx) =>
      `<button type="button" class="dg-chip${idx === activeSample ? " on" : ""}" data-sg="${idx}"><small>${esc(sg.guide)} · ${esc(sg.level)}</small><span>${esc(sg.title)}</span></button>`
    ).join("");
    $$(".dg-chip", nav).forEach(b => b.addEventListener("click", () => {
      activeSample = Number(b.dataset.sg);
      renderSamples();
    }));

    const sg = P.samples[activeSample] || P.samples[0];
    const srcs = (sg.src || []).map(k => {
      const s = P.sources[k];
      if (!s) return "";
      return `<li><a href="${esc(s[5])}" target="_blank" rel="noopener"><strong>${esc(s[0])}</strong></a> (${esc(s[1])}) — ${esc(s[3])}</li>`;
    }).filter(Boolean).join("");

    $("#sg-view").innerHTML = `
      <div class="sg-head">
        <div class="sos-kicker">${esc(sg.guide)} · ${esc(sg.level)}</div>
        <h3>${esc(sg.title)}</h3>
      </div>
      ${sg.warn ? `<div class="warn-box"><strong>Warning:</strong> ${mdInline(sg.warn)}</div>` : ""}
      <div class="sg-part"><h4>When to use</h4><p>${mdInline(sg.when)}</p></div>
      <div class="sg-part"><h4>What you need</h4>${renderRich(sg.need)}</div>
      <div class="sg-part"><h4>Steps</h4>${renderRich(sg.steps)}</div>
      ${(sg.pics || []).map(h => `<div class="sg-dg">${h}</div>`).join("")}
      <div class="sg-part"><h4>Common mistakes</h4>${renderRich(sg.mistakes)}</div>
      <div class="sg-part"><h4>Limits</h4>${renderRich(sg.limits)}</div>
      <div class="sg-part"><h4>Cited official sources</h4><ul class="sg-srcs">${srcs}</ul></div>
    `;
  }

  renderSos();
  renderWater();
  renderDiagrams();
  renderSamples();
})();
