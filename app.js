// Cartera ficticia: descifra datos.json con la llave guardada SOLO en este móvil y lo enseña en llano.
// Todo el texto se pinta con textContent (nunca HTML de fuera): un titular raro no puede meter nada en la app.
"use strict";

const LLAVE = "cartera-llave";
let D = null;
let vista = "inicio";
let plazoSel = "corto";

// ---------- utilidades ----------
function el(tag, props = {}, ...hijos) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === "class") n.className = v;
    else if (k === "style") n.style.cssText = v;
    else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
    else n.setAttribute(k, v);
  }
  for (const h of hijos.flat()) if (h !== null && h !== undefined && h !== false) n.append(h instanceof Node ? h : String(h));
  return n;
}
const euros = (x) => (Math.abs(x) < 100 ? x.toLocaleString("es-ES", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : Math.round(x).toLocaleString("es-ES")) + " €";
const pct = (x, dec = 1) => (x === null || x === undefined) ? "—" :
  (x >= 0 ? "+" : "−") + Math.abs(x * 100).toLocaleString("es-ES", { minimumFractionDigits: dec, maximumFractionDigits: dec }) + " %";
const signo = (x) => (x > 0.0005 ? "bien" : x < -0.0005 ? "mal" : "");
const fecha = (s) => { const [a, m, d] = s.slice(0, 10).split("-"); return `${d}/${m}/${a}`; };
const enlace = (url, texto) => {
  try { const u = new URL(url); if (u.protocol !== "https:") return texto; } catch { return texto; }
  return el("a", { href: url, target: "_blank", rel: "noopener noreferrer" }, texto);
};

// ---------- llave y descifrado (AES-256-GCM, llave con PBKDF2-SHA256) ----------
const b64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
async function descifrar(caja, llave) {
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(llave), "PBKDF2", false, ["deriveKey"]);
  const clave = await crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt: b64(caja.sal), iterations: caja.iter },
    base, { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
  const claro = await crypto.subtle.decrypt({ name: "AES-GCM", iv: b64(caja.iv) }, clave, b64(caja.datos));
  return JSON.parse(new TextDecoder().decode(claro));
}

async function abrir() {
  // la llave puede llegar una vez por el enlace del código QR (#llave=…): se guarda y se borra de la dirección
  const m = location.hash.match(/llave=([A-Za-z0-9]+)/);
  if (m) { localStorage.setItem(LLAVE, m[1]); history.replaceState(null, "", location.pathname); }
  const llave = localStorage.getItem(LLAVE);
  if (!llave) return candado();
  try {
    const r = await fetch("datos.json?t=" + Date.now(), { cache: "no-store" });
    const caja = await r.json();
    D = await descifrar(caja, llave);
    ultimaCaja = caja.datos;
  } catch (e) {
    if (e && e.name === "OperationError") { localStorage.removeItem(LLAVE); return candado("Esa llave no abre la caja."); }
    return candado("No se pudo cargar. ¿Hay conexión?");
  }
  document.getElementById("candado").hidden = true;
  document.getElementById("app").hidden = false;
  document.getElementById("menu").hidden = false;
  document.getElementById("actualizado").textContent =
    `Precios del ${fecha(D.datos_del)} · actualizado ${fecha(D.actualizado)} ${D.actualizado.slice(11, 16)}`;
  pintar();
}

// se refresca sola mientras está abierta (cada 2 minutos) y al volver a ella; solo repinta si hay datos nuevos
let ultimaCaja = null;
async function refrescar() {
  const llave = localStorage.getItem(LLAVE);
  if (!llave || document.hidden || !D) return;
  try {
    const caja = await (await fetch("datos.json?t=" + Date.now(), { cache: "no-store" })).json();
    if (caja.datos === ultimaCaja) return;
    D = await descifrar(caja, llave);
    ultimaCaja = caja.datos;
    const abiertas = [...document.querySelectorAll("details[open] h3")].map((h) => h.textContent);
    const y = window.scrollY;
    document.getElementById("actualizado").textContent =
      `Precios del ${fecha(D.datos_del)} · actualizado ${fecha(D.actualizado)} ${D.actualizado.slice(11, 16)}`;
    pintar();
    document.querySelectorAll("details").forEach((d) => { if (abiertas.includes(d.querySelector("h3")?.textContent)) d.open = true; });
    window.scrollTo(0, y);
  } catch (e) { /* sin conexión: ya lo intentará otra vez */ }
}
setInterval(refrescar, 120000);
document.addEventListener("visibilitychange", () => { if (!document.hidden) refrescar(); });

function candado(error) {
  document.getElementById("candado").hidden = false;
  document.getElementById("app").hidden = true;
  document.getElementById("menu").hidden = true;
  const e = document.getElementById("error-llave");
  e.hidden = !error; e.textContent = error || "";
}

document.getElementById("form-llave").addEventListener("submit", (ev) => {
  ev.preventDefault();
  const v = document.getElementById("llave").value.trim();
  if (v) { localStorage.setItem(LLAVE, v); abrir(); }
});
document.querySelectorAll("nav button").forEach((b) => b.addEventListener("click", () => {
  vista = b.dataset.vista;
  document.querySelectorAll("nav button").forEach((x) => x.classList.toggle("activo", x === b));
  pintar(); window.scrollTo(0, 0);
}));

// ---------- vistas ----------
function pintar() {
  const v = document.getElementById("vista");
  v.replaceChildren(...({ inicio, carteras, explorar, noticias, aprende })[vista]());
}

function frente(pl) {
  const ref = pl.referencia.length ? pl.referencia[pl.referencia.length - 1][1] / 10000 - 1 : 0;
  const dif = pl.rentabilidad - ref;
  if (Math.abs(dif) < 0.0005) return "Va igual que la bolsa entera.";
  return `Va ${Math.abs(dif * 100).toLocaleString("es-ES", { maximumFractionDigits: 1 })} puntos ${dif > 0 ? "por delante" : "por detrás"} de la bolsa entera (${pct(ref)}).`;
}

function reparto(lista, max = 99) {
  const xs = lista.filter((x) => x.peso >= 0.01).slice(0, max);
  const resto = 1 - lista.reduce((s, x) => s + x.peso, 0);
  const partes = xs.map((x) => `${x.activo} ${Math.round(x.peso * 100)} %`);
  if (lista.length > xs.length) partes.push("…");
  if (resto >= 0.01) partes.push(`efectivo ${Math.round(resto * 100)} %`);
  return partes.join(" · ") || "todo en efectivo";
}

function ahoraMismo() {
  const v = D.vivo;
  if (!v || !v.hora) return null;
  const tiene = new Set(Object.values(D.plazos).flatMap((pl) => pl.reparto.map((x) => x.activo)));
  const suyos = v.movimientos.filter((m) => tiene.has(m.activo));
  return el("div", { class: "tarjeta" },
    el("div", { class: "fila" }, el("h3", {}, "Ahora mismo"), el("span", { class: "suave" }, `mirado a las ${v.hora}`)),
    v.bruscos.length ? el("ul", { class: "lista" }, v.bruscos.map((b) => el("li", {},
      el("div", { class: "fila" }, el("span", {}, `${b.sube ? "Sube" : "Cae"} de golpe: ${b.activo}`), el("span", { class: signo(b.cambio) }, pct(b.cambio))),
      el("div", { class: "motivo" }, `${b.veces.toLocaleString("es-ES")} veces su movimiento normal`))))
      : el("p", { class: "suave" }, "Nada se mueve de forma rara ahora mismo."),
    suyos.length ? el("p", {}, "Lo que tiene, hoy: ", suyos.map((m) => `${m.activo} ${pct(m.cambio)}`).join(" · ")) : null);
}

function total() {
  const pls = Object.values(D.plazos);
  const metido = pls.reduce((x, pl) => x + (pl.aportado || 10000), 0), vale = pls.reduce((x, pl) => x + pl.valor, 0);
  const extra = metido - 10000 * pls.length;
  return el("div", { class: "tarjeta" },
    el("div", { class: "fila" }, el("h3", {}, "Todo junto"), el("span", { class: signo(vale - metido) }, ganancia(vale - metido))),
    el("div", { class: "cifra" }, euros(vale)),
    el("p", { class: "suave" }, `Ha metido ${euros(metido)} de mentira: ${euros(10000)} en cada plazo al empezar`,
      extra > 0 ? ` y ${euros(extra)} extra en oportunidades` : "", ". ",
      "Lo que gana o pierde es lo que vale ahora menos lo metido."));
}

function inicio() {
  const out = [total()];
  const am = ahoraMismo();
  if (am) out.push(am);
  if ((D.caidas || []).length) {
    out.push(el("div", { class: "tarjeta aviso" }, el("h3", {}, "⚠ Caídas bruscas hoy"),
      el("ul", { class: "lista" }, D.caidas.slice(0, 6).map((c) => el("li", {},
        el("div", { class: "fila" }, el("span", {}, c.activo), el("span", { class: "mal" }, pct(c.caida))),
        el("div", { class: "motivo" }, `${Math.round(c.veces)} veces su movimiento normal. `,
          [...c.noticias.map((g) => `${g.empresa}: ${g.que}`), ...c.bancos.map((b) => b.titulo)].join(" · ") ||
          "Sin noticias oficiales graves ese día: puede ser algo del mundo que aún no sale en comunicados."))))));
  }
  if (D.modo_choque) {
    out.push(el("div", { class: "tarjeta aviso" }, el("h3", {}, "Modo choque"),
      el("p", {}, `La bolsa entera cayó de golpe el ${fecha(D.modo_choque)}. Estos días pesan poco al poner nota a las estrategias `,
        "y nada para jubilarlas: un susto general no hace mala a una estrategia.")));
  }
  for (const [k, pl] of Object.entries(D.plazos)) {
    out.push(el("div", { class: "tarjeta", onclick: () => { plazoSel = k; document.querySelector('nav [data-vista="carteras"]').click(); } },
      el("div", { class: "fila" }, el("h3", {}, pl.nombre), el("span", { class: signo(pl.rentabilidad) }, pct(pl.rentabilidad))),
      el("div", { class: "cifra" }, euros(pl.valor)),
      el("p", { class: "suave" }, frente(pl)),
      el("p", {}, pl.reparto.length ? "Tiene: " : "Va a comprar: ", reparto(pl.reparto.length ? pl.reparto : pl.quiere, 4)),
    ));
  }
  const movs = Object.values(D.plazos).flatMap((pl) => pl.operaciones.map((o) => ({ ...o, plazo: pl.nombre })))
    .sort((a, b) => b.fecha.localeCompare(a.fecha)).slice(0, 8);
  out.push(el("h2", {}, "Últimos movimientos"));
  out.push(movs.length ? el("ul", { class: "lista tarjeta" }, movs.map((o) => el("li", {},
    el("div", { class: "fila" }, el("span", {}, `${o.lado === "compra" ? "Compra" : "Vende"} ${o.activo}`), el("span", {}, euros(o.importe))),
    el("div", { class: "suave" }, `${o.plazo} · ${fecha(o.fecha)}${o.hora ? " a las " + o.hora : ""}`))))
    : el("p", { class: "suave" }, "Aún no ha movido nada: compra en la próxima sesión de bolsa."));
  const graves = (D.noticias[0] || { graves: [] }).graves;
  if (graves.length) {
    out.push(el("h2", {}, "Noticias graves recientes"));
    out.push(el("ul", { class: "lista tarjeta aviso" }, graves.slice(0, 4).map((g) => el("li", {},
      el("div", {}, `${g.empresa} (${g.tickers.join(", ")})`), el("div", { class: "motivo" }, g.que)))));
  }
  out.push(el("p", { class: "suave", style: "margin-top:18px" }, "Todo es dinero de mentira: 10.000 € en cada plazo desde el ", fecha(D.inicio), "."));
  return out;
}

function cuando(m) {
  return fecha(m.fecha) + (m.hora ? " a las " + m.hora : "");
}

function ganancia(eur, pctx) {
  if (eur === null || eur === undefined) return "";
  return `${eur >= 0 ? "+" : "−"}${euros(Math.abs(eur))}` + (pctx === null || pctx === undefined ? "" : ` (${pct(pctx)})`);
}

function lasPosiciones(pl) {
  const ps = pl.posiciones;
  if (!ps || !ps.tiene.length) {
    return [el("h2", {}, "Lo que va a comprar"),
      el("ul", { class: "lista tarjeta" }, pl.quiere.map((x) =>
        el("li", { class: "fila" }, el("span", {}, x.activo), el("span", {}, `${(Math.round(x.peso * 1000) / 10).toLocaleString("es-ES")} %`))))];
  }
  const out = [el("h2", {}, "Lo que tiene"),
    el("div", { class: "tarjeta" },
      el("div", { class: "fila" }, el("span", {}, "Metido ahora en cosas"), el("span", {}, euros(ps.metido))),
      el("div", { class: "fila" }, el("span", {}, "Vale ahora"), el("span", {}, euros(ps.vale))),
      el("div", { class: "fila" }, el("span", {}, "Gana o pierde en lo que tiene"), el("span", { class: signo(ps.vale - ps.metido) }, ganancia(ps.vale - ps.metido, ps.metido ? ps.vale / ps.metido - 1 : null))),
      el("div", { class: "fila" }, el("span", {}, "Ya ganado o perdido al vender"), el("span", { class: signo(ps.realizado) }, ganancia(ps.realizado))),
      el("div", { class: "fila" }, el("span", {}, "En efectivo"), el("span", {}, euros(ps.efectivo))),
      el("p", { class: "suave" }, "Toca cada una para ver cuándo compró y vendió."))];
  for (const f of ps.tiene) out.push(posicion(f, false));
  if (ps.vendidas.length) {
    out.push(el("h2", {}, "Ya vendido del todo"));
    for (const f of ps.vendidas) out.push(posicion(f, true));
  }
  return out;
}

function dentroDe(f) {
  const d = f.dentro;
  return el("div", {},
    el("h3", { style: "margin-top:8px" }, `Dentro hay (fondo ${d.fondo}, sus 10 mayores empresas)`),
    el("ul", { class: "lista" }, [
      ...d.empresas.map((e) => el("li", { class: "fila" },
        el("span", {}, `${e.nombre}`, e.simbolo ? el("span", { class: "suave" }, ` ${e.simbolo}`) : null),
        el("span", {}, `${euros(e.euros)} · ${(e.peso * 100).toLocaleString("es-ES", { maximumFractionDigits: 1 })} %`))),
      d.resto_peso > 0.005 ? el("li", { class: "fila suave" }, el("span", {}, "El resto de empresas del fondo"),
        el("span", {}, `${euros(d.resto_euros)} · ${Math.round(d.resto_peso * 100)} %`)) : null]));
}

function cambio(x) {
  return x === null || x === undefined ? "—" : pct(x);
}

function filaValor(v, conQueEs) {
  return el("li", {},
    el("div", { class: "fila" }, el("span", {}, v.nombre || v.activo, v.simbolo ? el("span", { class: "suave" }, ` ${v.simbolo}`) : null),
      v.tiene > 0.5 ? el("span", { class: "etiqueta nueva" }, `tienes ${euros(v.tiene)}`) : null),
    conQueEs && v.que_es ? el("div", { class: "motivo" }, v.que_es) : null,
    el("div", { class: "suave" }, `Hoy ${cambio(v.hoy)} · 1 mes ${cambio(v.r1)} · 6 meses ${cambio(v.r6)} · 1 año ${cambio(v.r12)}`));
}

function explorar() {
  const X = D.explorar || {};
  const out = [];
  if (X.mercado) {
    const e = X.mercado.estudiados;
    out.push(el("div", { class: "tarjeta" }, el("h3", {}, "Todo el mercado"),
      el("p", {}, `Cada día estudia ${(e.acciones + e.etf + e.cripto).toLocaleString("es-ES")} valores: ${e.acciones.toLocaleString("es-ES")} acciones, `,
        `${e.etf.toLocaleString("es-ES")} fondos cotizados (ETF) y ${e.cripto} criptomonedas de EE. UU. y Coinbase que se negocian de verdad.`),
      el("p", { class: "suave" }, `Datos del ${fecha(X.mercado.datos_del)}. Faltan las acciones europeas.`)));
    for (const l of X.mercado.listas) {
      if (!l.valores.length) continue;
      out.push(el("details", { class: "tarjeta posicion" }, el("summary", {}, el("div", { class: "fila" }, el("h3", {}, l.nombre), el("span", { class: "suave" }, `${l.valores.length}`))),
        el("ul", { class: "lista" }, l.valores.map((v) => filaValor(v, false)))));
    }
  } else {
    out.push(el("div", { class: "tarjeta" }, el("h3", {}, "Todo el mercado"),
      el("p", { class: "suave" }, "El primer estudio de todo el mercado aún se está preparando (descarga la historia de miles de valores).")));
  }
  out.push(el("h2", {}, "Tecnologías emergentes"));
  out.push(el("ul", { class: "lista tarjeta" }, (X.emergentes || []).map((v) => filaValor(v, true))));
  out.push(el("h2", {}, "Oro, plata y materias primas"));
  out.push(el("ul", { class: "lista tarjeta" }, (X.materias || []).map((v) => filaValor(v, true))));
  out.push(el("h2", {}, "Criptomonedas"));
  out.push(el("ul", { class: "lista tarjeta" }, (X.criptos || []).map((v) => filaValor(v, false))));
  return out;
}

function posicion(f, vendida) {
  const det = el("details", { class: "tarjeta posicion" },
    el("summary", {},
      el("div", { class: "fila" }, el("h3", {}, f.activo),
        vendida ? el("span", { class: signo(f.realizado) }, ganancia(f.realizado))
                : el("span", { class: signo(f.gana) }, pct(f.gana_pct))),
      vendida ? el("div", { class: "suave" }, "Lo que ganó o perdió al venderlo todo")
        : el("div", { class: "fila suave" }, el("span", {}, `Metido ${euros(f.metido)} desde el ${fecha(f.desde)}`),
            el("span", {}, `vale ${euros(f.vale)}`)),
      !vendida ? el("div", { class: "fila" }, el("span", { class: "suave" }, "Gana o pierde"), el("span", { class: signo(f.gana) }, ganancia(f.gana))) : null,
      !vendida && f.realizado ? el("div", { class: "motivo" }, `Además, al vender partes: ${ganancia(f.realizado)}`) : null),
    f.es ? el("p", { class: "motivo" }, f.es) : null,
    f.dentro ? dentroDe(f) : null,
    el("h3", { style: "margin-top:8px" }, "Compras y ventas"),
    el("ul", { class: "lista" }, f.movimientos.map((m) => el("li", { class: "fila" },
      el("span", {}, `${m.lado === "compra" ? "Compra" : "Vende"} · ${cuando(m)}`, m.extra ? el("span", { class: "etiqueta nueva" }, "extra") : null),
      el("span", {}, euros(m.importe))))));
  return det;
}

function despues(o) {
  const d = o.despues || {};
  const partes = Object.entries(d).filter(([, x]) => x !== null && x !== undefined)
    .map(([cuando, x]) => `${cuando}: ${x > 0 ? "✓" : "✗"} ${pct(x)}`);
  if (!partes.length) return el("div", { class: "motivo" }, "Aún es pronto para saber si acertó.");
  return el("div", { class: "motivo" }, (o.lado === "compra" ? "Tras comprar · " : "Tras vender (✓ = luego bajó) · ") + partes.join(" · "));
}

function frasesAcerte(a, conEuros) {
  const out = [];
  for (const g of a.grupos || []) {
    for (const [cuando, x] of Object.entries(g.plazos)) {
      if (cuando !== "1 semana" && cuando !== "1 mes") continue;
      const que = g.nombre === "Compras" ? "subió después" : g.nombre === "Ventas" ? "bajó después (pérdida evitada)" : "salió bien";
      out.push(`${g.nombre}, a ${cuando}: ${x.aciertos} de ${x.n} ${que}; ` + (conEuros
        ? `en total ${x.euros >= 0 ? "ganó" : "perdió"} ${euros(Math.abs(x.euros))}.` : `de media ${pct(x.media)} por operación.`));
    }
    if (g.frente_a_esperar) {
      const f = g.frente_a_esperar;
      out.push(`Moverse sin esperar a la revisión salió mejor que esperar ${f.mejor} de ${f.n} veces` +
        (conEuros ? ` (${f.euros >= 0 ? "+" : "−"}${euros(Math.abs(f.euros))}).` : "."));
    }
  }
  return out;
}

function acerte(a) {
  if (!a) return el("p", { class: "suave" }, "Aún sin datos.");
  const real = frasesAcerte(a.real, true), ens = frasesAcerte(a.ensayo, false);
  return el("div", { class: "tarjeta" },
    el("p", {}, "Cada compra y venta se revisa después: una compra acierta si luego sube; una venta, si luego baja (se evitó la pérdida). ",
      "Es lo mismo que preguntarse si habría sido mejor esperar."),
    el("h3", {}, "Tu cartera"),
    ...(real.length ? real.map((x) => el("p", { class: "motivo" }, x)) : [el("p", { class: "suave" }, "Aún es pronto: hace falta al menos una semana desde las primeras compras.")]),
    el("h3", { style: "margin-top:10px" }, "En el ensayo desde 2013"),
    ...ens.map((x) => el("p", { class: "motivo" }, x)),
    el("p", { style: "margin-top:8px" }, `Listón para moverse sin esperar: ${Math.round(a.real.liston * 100)} % del dinero. `,
      "Lo aprende solo: lo sube cuando adelantarse viene saliendo peor que esperar y lo baja cuando sale mejor."));
}

function carteras() {
  const pl = D.plazos[plazoSel];
  const segs = el("div", { class: "segmentos" }, Object.entries(D.plazos).map(([k, x]) =>
    el("button", { class: k === plazoSel ? "activo" : "", onclick: () => { plazoSel = k; pintar(); } }, x.nombre.replace(" plazo", ""))));
  const out = [segs,
    el("div", { class: "tarjeta" },
      el("div", { class: "fila" }, el("h3", {}, `Mi elección · ${pl.nombre}`), el("span", { class: signo(pl.rentabilidad) }, pct(pl.rentabilidad))),
      el("div", { class: "cifra" }, euros(pl.valor)), el("p", { class: "suave" }, frente(pl)),
      (pl.aportado || 10000) > 10000 ? el("p", {}, `Metido en total: ${euros(pl.aportado)} (${euros(pl.aportado - 10000)} de dinero extra). `,
        "El porcentaje no cuenta el dinero metido como ganancia: es lo que han rendido los 10.000 € del principio.") : null,
      el("p", { class: "suave" }, `En el ensayo desde 2013: ${pct(pl.ensayo.anual)} al año (la bolsa ${pct(pl.ensayo.referencia_anual)}), peor caída ${pct(pl.ensayo.peor_caida, 0)}.`)),
    ...lasPosiciones(pl),
    el("h2", {}, "En quién confía"),
    el("p", { class: "suave" }, "Reparte el dinero según cómo le ha ido a cada estrategia. La nota es lo que ganó por cada unidad de susto."),
    el("ul", { class: "lista tarjeta" }, pl.estrategias.slice(0, 12).map((e) => el("li", {},
      el("div", { class: "fila" }, el("span", {}, e.nombre,
        e.nacida ? el("span", { class: "etiqueta nueva" }, "nacida " + fecha(e.nacida)) : null,
        e.noticias ? el("span", { class: "etiqueta noticias" }, "noticias") : null,
        e.mezcla ? el("span", { class: "etiqueta noticias" }, "mezcla") : null),
        el("span", {}, `${Math.round(e.confianza * 100)} %`)),
      el("div", { class: "barra" }, el("span", { style: `width:${Math.min(100, e.confianza * 100 / 0.4)}%` })),
      el("div", { class: "motivo" }, e.idea, " · ", e.nota === null ? "aún sin historia propia" : `nota ${e.nota.toLocaleString("es-ES")}`,
        " · desde el inicio ", pct(e.desde_inicio))))),
  ];
  if (pl.estrategias.length > 12) out.push(el("p", { class: "suave" }, `… y ${pl.estrategias.length - 12} estrategias más probándose.`));
  out.push(el("h2", {}, "Dinero extra"));
  out.push((pl.aportes || []).length ? el("ul", { class: "lista tarjeta" }, pl.aportes.map((x) => el("li", {},
    el("div", { class: "fila" }, el("span", {}, cuando(x)), el("span", {}, euros(x.euros))),
    el("div", { class: "motivo" }, `En ${x.en}. Lleva ${euros(x.total_extra)} extra en este plazo.`))))
    : el("p", { class: "suave" }, "Aún no ha metido dinero extra. Lo hace cuando ve una oportunidad clara de compra que no puede esperar: 1.000 € cada vez, como mucho una vez por semana y hasta 20.000 € por plazo."));
  out.push(el("h2", {}, "¿Acerté?"));
  out.push(acerte(pl.acerte));
  out.push(el("h2", {}, "Movimientos"));
  out.push(pl.operaciones.length ? el("ul", { class: "lista tarjeta" }, pl.operaciones.map((o) => el("li", {},
    el("div", { class: "fila" }, el("span", {}, `${o.lado === "compra" ? "Compra" : "Vende"} ${o.activo}`), el("span", {}, euros(o.importe))),
    el("div", { class: "suave" }, fecha(o.fecha) + (o.hora ? " a las " + o.hora : "")), despues(o), el("div", { class: "motivo" }, o.motivo))))
    : el("p", { class: "suave" }, "Aún ninguno."));
  out.push(el("h2", {}, "Lo que piensa cada estrategia"));
  out.push(el("ul", { class: "lista tarjeta" }, pl.motivos.map((m) => el("li", {},
    el("div", {}, m.estrategia), el("div", { class: "motivo" }, m.motivo)))));
  return out;
}

function noticias() {
  const out = [el("p", { class: "suave" }, "Comunicados oficiales: los de las empresas a la SEC (EE. UU.) y los de la Fed y el BCE. ",
    "Solo se marcan como graves quiebras, impagos, ciberataques, pérdidas de valor y cuentas que hay que rehacer.")];
  if (!D.noticias.length) out.push(el("p", {}, "Aún no hay noticias guardadas."));
  for (const n of D.noticias) {
    out.push(el("h2", {}, fecha(n.fecha)));
    const caja = el("div", { class: "tarjeta" + (n.graves.length ? " aviso" : "") },
      el("p", { class: "suave" }, `${n.comunicados} comunicados de empresas · ${n.graves.length} ${n.graves.length === 1 ? "grave" : "graves"}`));
    if (n.graves.length) caja.append(el("ul", { class: "lista" }, n.graves.map((g) => el("li", {},
      el("div", {}, enlace(g.url, `${g.empresa} (${g.tickers.join(", ")})`)),
      el("div", { class: "motivo" }, g.que, g.sector ? ` · sector: ${g.sector.replace("_", " ")}` : "")))));
    for (const b of n.bancos) caja.append(el("p", {}, el("strong", {}, b.fuente + ": "), enlace(b.url, b.titulo)));
    out.push(caja);
  }
  return out;
}

function aprende() {
  const out = [el("div", { class: "tarjeta" },
    el("h3", {}, "Cómo aprende"),
    el("p", {}, "Cada plazo tiene muchas estrategias jugando con dinero de mentira. «Mi elección» da más dinero a las que mejor ganan para el susto que dan ",
      "(corto: mirando 6 meses; medio: 3 años; largo: 5 años) y siempre reparte un 20 % entre todas para seguir probándolas."),
    el("p", {}, "Cada plazo aprende a su ritmo: corto cada mes, medio cada trimestre, largo cada año. Nacen hijas de las mejores con un ",
      "ajuste cambiado y MEZCLAS a partes iguales de 2 o 3 de las mejores que menos se parecen (juntar cosas buenas y distintas reduce sustos)."),
    el("p", {}, "Lo nuevo solo cuenta desde que nace: su pasado simulado no vale, sería hacer trampa. Tras su tiempo de prueba (corto 3 meses, ",
      "medio 1 año, largo 3 años), si va entre las peores se jubila; pero se sigue mirando y, si vuelve a estar entre las mejores, vuelve a jugar. ",
      "Las madres nunca se jubilan."),
    el("p", {}, "Choques del mundo: cuando la bolsa entera cae de golpe (más de 3 veces lo normal), esos días pesan solo un 25 % en la nota ",
      "y nada para jubilar: un susto general no hace mala a una estrategia. Choques vistos desde 2013: ",
      `${(D.choques || []).length}. (Se probó confiar más, tras un choque, en las que mejor se recuperan: salía peor, con caídas mayores, y no se usa.)`),
    el("p", {}, "Mira cada hora (con precios de hace unos 15 minutos; las criptos, al momento y también en fin de semana). ",
      "Hay estrategias rápidas que reaccionan el mismo día: siguen lo que sube de golpe, compran lo que cae de golpe esperando el rebote, ",
      "o venden al momento lo que se desploma. Si una de ellas cambia de idea y mueve más de un 8 % del dinero, «Mi elección» no espera ",
      "a su revisión: compra o vende en ese momento y te avisa."),
    el("p", {}, "Las estrategias de noticias solo cuentan desde que se empezaron a guardar noticias."))];
  const nac = D.nacidas || [];
  out.push(el("h2", {}, `Estrategias nacidas (${nac.length})`));
  out.push(nac.length ? el("ul", { class: "lista tarjeta" }, nac.slice().reverse().map((n) => el("li", {},
    el("div", { class: "fila" }, el("span", {}, n.nombre || n.clave), el("span", { class: "suave" }, fecha(n.desde))),
    el("div", { class: "motivo" }, n.familia === "mezcla" ? `Mezcla a partes iguales (se parecen un ${Math.round(n.parecido * 100)} %)` : `Hija de ${n.madre}`,
      n.jubilada ? ` · jubilada el ${fecha(n.jubilada)}: ${n.motivo_jubilacion}` : "",
      (n.historia || []).length ? ` · ha vuelto ${n.historia.length} ${n.historia.length === 1 ? "vez" : "veces"}` : ""))))
    : el("p", { class: "suave" }, "Todavía ninguna: nacen al empezar cada trimestre."));
  out.push(el("h2", {}, "Ensayo desde 2013"));
  out.push(el("ul", { class: "lista tarjeta" }, Object.values(D.plazos).map((pl) => el("li", {},
    el("div", { class: "fila" }, el("span", {}, pl.nombre), el("span", {}, `${pct(pl.ensayo.anual)} al año`)),
    el("div", { class: "motivo" }, `La bolsa entera: ${pct(pl.ensayo.referencia_anual)} al año · peor caída de Mi elección ${pct(pl.ensayo.peor_caida, 0)}`)))));
  out.push(el("p", { class: "suave" }, "El ensayo usa precios reales, pero mirar el pasado sabiendo lo que pasó favorece a lo que salió bien (por ejemplo, bitcoin). Lo que vale es lo que pase desde ahora."));
  out.push(el("button", { style: "margin-top:20px;width:100%", onclick: () => { localStorage.removeItem(LLAVE); location.reload(); } }, "Olvidar la llave en este móvil"));
  return out;
}

if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
abrir();
