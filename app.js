// Cartera ficticia: descifra datos.json con la llave guardada SOLO en este móvil y lo enseña en llano.
// Todo el texto se pinta con textContent (nunca HTML de fuera): un titular raro no puede meter nada en la app.
"use strict";

const LLAVE = "cartera-llave";
let D = null;
let vista = "inicio";
let plazoSel = null;      // en «Inicio»: la cartera abierta (o ninguna)
let modoEmp = "empresas"; // en «Empresas»: lista de empresas o por sectores
let busca = "", cuantas = 50, masSel = null;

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
  if (caja.z === "gzip") {
    return JSON.parse(await new Response(new Blob([claro]).stream().pipeThrough(new DecompressionStream("gzip"))).text());
  }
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
  ponerHora();
  pintar();
}

function ponerHora() {
  document.getElementById("actualizado").textContent = `Dinero de mentira · actualizado el ${fecha(D.actualizado)} a las ${D.actualizado.slice(11, 16)}`;
}

// se refresca sola mientras está abierta (cada 2 minutos) y al volver a ella; solo repinta si hay datos nuevos
let ultimaCaja = null;
async function refrescar() {
  const llave = localStorage.getItem(LLAVE);
  if (!llave || document.hidden || !D || document.activeElement?.id === "buscar") return;
  try {
    const caja = await (await fetch("datos.json?t=" + Date.now(), { cache: "no-store" })).json();
    if (caja.datos === ultimaCaja) return;
    D = await descifrar(caja, llave);
    ultimaCaja = caja.datos;
    const abiertas = [...document.querySelectorAll("details[open] h3")].map((h) => h.textContent);
    const y = window.scrollY;
    ponerHora();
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
  vista = b.dataset.vista; plazoSel = null; masSel = null;
  document.querySelectorAll("nav button").forEach((x) => x.classList.toggle("activo", x === b));
  pintar(); window.scrollTo(0, 0);
}));

// ---------- cuentas: en qué está metido cada euro ----------
const TIPOS = { empresas: "Empresas", bonos: "Bonos de EE. UU.", materias: "Oro y materias primas", cripto: "Criptomonedas", efectivo: "Sin invertir" };
const porc = (x) => (x * 100).toLocaleString("es-ES", { maximumFractionDigits: x < 0.01 ? 2 : 1 }) + " %";

function todas() {
  return Object.entries(D.plazos).flatMap(([k, pl]) => pl.posiciones.tiene.map((f) => ({ ...f, plazo: k, cartera: pl.nombre })));
}

const valeTodo = () => Object.values(D.plazos).reduce((x, pl) => x + pl.valor, 0);

function porTipo() {
  const t = { empresas: 0, bonos: 0, materias: 0, cripto: 0, efectivo: 0 };
  for (const f of todas()) t[f.tipo === "empresa" || f.tipo === "fondo" ? "empresas" : f.tipo] += f.vale;
  for (const pl of Object.values(D.plazos)) t.efectivo += pl.posiciones.efectivo;
  return t;
}

// cada empresa UNA vez, sumando lo comprado directamente y lo que le toca dentro de cada fondo
function porEmpresa(fs) {
  const m = new Map();
  let sinNombre = 0;
  const pon = (simbolo, nombre, euros_, via) => {
    let e = m.get(simbolo);
    if (!e) m.set(simbolo, e = { simbolo, nombre, euros: 0, directa: 0, vias: new Map() });
    e.euros += euros_;
    if (via === null) e.directa += euros_;
    else e.vias.set(via, (e.vias.get(via) || 0) + euros_);
  };
  for (const f of fs) {
    if (f.tipo === "empresa") pon(f.simbolo, f.activo, f.vale, null);
    if (f.tipo !== "fondo") continue;
    const lista = D.fondos?.[f.clave]?.empresas || [];
    let suma = 0;
    for (const [s, n, w] of lista) { pon(s, n, f.vale * w, f.activo); suma += w; }
    sinNombre += f.vale * Math.max(0, 1 - suma);
  }
  return { lista: [...m.values()].sort((a, b) => b.euros - a.euros), sinNombre };
}

// ---------- vistas ----------
function pintar() {
  document.getElementById("vista").replaceChildren(...({ inicio, empresas, movimientos, noticias, mas })[vista]().filter(Boolean));
}

function ir(v) { document.querySelector(`nav [data-vista="${v}"]`).click(); }

const ganancia = (eur, p) => (eur === null || eur === undefined) ? "" :
  `${eur >= 0 ? "+" : "−"}${euros(Math.abs(eur))}` + (p === null || p === undefined ? "" : ` (${pct(p)})`);
const cuando = (m) => fecha(m.fecha) + (m.hora ? " a las " + m.hora : "");
const aportado = (pl) => pl.aportado || 10000;

const QUE_ES = {
  corto: "Mueve el dinero cada semana, siguiendo lo que más sube.",
  medio: "Lo revisa cada mes y aguanta más las cosas.",
  largo: "Casi no toca nada: lo revisa cada tres meses.",
  cripto: "Solo las 49 criptomonedas de tu lista: las mira cada día. Mete más o saca dinero según suban o bajen, y cuando caen guarda el dinero sin invertir.",
  cazadora: "Empresas sueltas pequeñas, medianas y recién llegadas a bolsa que están despegando. La que más puede subir y también la que más puede caer.",
};

function inicio() {
  if (plazoSel === "_criptos") return criptos();
  if (plazoSel) return cartera(plazoSel);
  const pls = Object.entries(D.plazos), vale = valeTodo(), metido = pls.reduce((x, [, pl]) => x + aportado(pl), 0);
  const t = porTipo(), { lista } = porEmpresa(todas());
  return [
    el("div", { class: "tarjeta" }, el("div", { class: "suave" }, "Tienes"), el("div", { class: "grande" }, euros(vale)),
      el("div", { class: signo(vale - metido) }, ganancia(vale - metido, vale / metido - 1)),
      el("div", { class: "suave" }, `Has puesto ${euros(metido)}`)),
    (D.caidas || []).length ? el("div", { class: "tarjeta aviso" }, el("h3", {}, "⚠ Hoy cae mucho"),
      el("ul", { class: "lista" }, D.caidas.slice(0, 4).map((c) => el("li", { class: "fila" }, el("span", {}, c.activo), el("span", { class: "mal" }, pct(c.caida)))))) : null,
    el("h2", {}, "En qué está tu dinero"),
    el("ul", { class: "lista tarjeta" }, Object.entries(t).filter(([, x]) => x > 0.5).map(([k, x]) => el("li", k === "empresas" ? { class: "toca", onclick: () => ir("empresas") }
      : k === "cripto" ? { class: "toca", onclick: () => { plazoSel = "_criptos"; pintar(); window.scrollTo(0, 0); } } : {},
      el("div", { class: "fila" }, el("span", {}, TIPOS[k], k === "empresas" || k === "cripto" ? el("span", { class: "flecha" }, "›") : null), el("span", {}, `${euros(x)} · ${porc(x / vale)}`)),
      el("div", { class: "barra" }, el("span", { style: `width:${100 * x / vale}%` }))))),
    el("h2", {}, "Las empresas donde más tienes"),
    el("ul", { class: "lista tarjeta" }, lista.slice(0, 10).map(filaEmpresa)),
    el("button", { class: "ancho", onclick: () => ir("empresas") }, `Ver las ${lista.length.toLocaleString("es-ES")} empresas`),
    el("h2", {}, "Tus carteras"),
    el("ul", { class: "lista tarjeta" }, pls.map(([k, pl]) => el("li", { class: "toca", onclick: () => { plazoSel = k; pintar(); window.scrollTo(0, 0); } },
      el("div", { class: "fila" }, el("span", {}, pl.nombre, el("span", { class: "flecha" }, "›")), el("span", {}, euros(pl.valor))),
      el("div", { class: "fila" }, el("span", { class: "motivo" }, QUE_ES[k]), el("span", { class: signo(pl.rentabilidad) }, pct(pl.rentabilidad)))))),
  ];
}

function filaEmpresa(e) {
  return el("li", {}, el("details", {}, el("summary", {},
    el("div", { class: "fila" },
      el("span", {}, e.nombre, e.simbolo !== e.nombre ? el("span", { class: "suave" }, ` ${e.simbolo}`) : null,
        e.directa ? el("span", { class: "etiqueta directa" }, "comprada suelta") : null),
      el("span", {}, euros(e.euros)))),
    el("div", { class: "dentro" },
      e.directa ? el("div", { class: "fila motivo" }, el("span", {}, "Comprada suelta"), el("span", {}, euros(e.directa))) : null,
      [...e.vias].sort((a, b) => b[1] - a[1]).map(([v, x]) => el("div", { class: "fila motivo" }, el("span", {}, `Dentro de ${v}`), el("span", {}, euros(x)))))));
}

function empresas() {
  const fs = todas(), { lista, sinNombre } = porEmpresa(fs);
  const total = lista.reduce((x, e) => x + e.euros, 0) + sinNombre;
  const sueltas = fs.filter((f) => f.tipo === "empresa");
  const segs = el("div", { class: "segmentos" }, [["empresas", "Por empresa"], ["sectores", "Por sector"]].map(([k, n]) =>
    el("button", { class: modoEmp === k ? "activo" : "", onclick: () => { modoEmp = k; pintar(); } }, n)));
  const cabeza = el("div", { class: "tarjeta" }, el("div", { class: "suave" }, "Tienes en empresas"), el("div", { class: "cifra" }, euros(total)),
    el("p", { class: "suave" }, `${lista.length.toLocaleString("es-ES")} empresas: ${sueltas.length} compradas sueltas y el resto dentro de fondos. `,
      "Un fondo es un paquete de empresas; aquí ves cuánto de tu dinero le toca a cada una."));
  if (modoEmp === "sectores") return [segs, cabeza, ...sectores(fs)];
  const caja = el("div", {});
  const rellenar = () => {
    const q = busca.trim().toLowerCase();
    const xs = q ? lista.filter((e) => e.nombre.toLowerCase().includes(q) || e.simbolo.toLowerCase().includes(q)) : lista;
    caja.replaceChildren(
      xs.length ? el("ul", { class: "lista tarjeta" }, xs.slice(0, cuantas).map(filaEmpresa)) : el("p", { class: "suave" }, "No tienes ninguna empresa con ese nombre."),
      xs.length > cuantas ? el("button", { class: "ancho", onclick: () => { cuantas += 200; rellenar(); } }, `Ver más (quedan ${(xs.length - cuantas).toLocaleString("es-ES")})`) : "",
      !q && sinNombre > 0.5 ? el("p", { class: "suave" }, `Faltan ${euros(sinNombre)} sin nombre de empresa: el efectivo de los fondos y los pocos que no publican su lista entera.`) : "");
  };
  rellenar();
  const caza = busca;
  return [segs, cabeza,
    el("input", { id: "buscar", class: "buscar", type: "search", placeholder: "Buscar empresa (por ejemplo, Nvidia)", value: caza, autocomplete: "off",
      oninput: (ev) => { busca = ev.target.value; cuantas = 50; rellenar(); } }), caja];
}

function sectores(fs) {
  const g = new Map();
  for (const f of fs) {
    if (f.tipo !== "empresa" && f.tipo !== "fondo") continue;
    const k = f.tipo === "fondo" ? f.activo : (f.ficha?.sector || "Otras empresas") + " (sueltas)";
    if (!g.has(k)) g.set(k, []);
    g.get(k).push(f);
  }
  const grupos = [...g].map(([nombre, xs]) => ({ nombre, xs, vale: xs.reduce((x, f) => x + f.vale, 0), metido: xs.reduce((x, f) => x + f.metido, 0) }));
  return grupos.sort((a, b) => b.vale - a.vale).map((s) => {
    const caja = el("div", {}), fondo = s.xs[0].tipo === "fondo" ? D.fondos?.[s.xs[0].clave] : null;
    const det = el("details", { class: "tarjeta posicion" }, el("summary", {},
      el("div", { class: "fila" }, el("h3", {}, s.nombre), el("span", {}, euros(s.vale))),
      el("div", { class: "fila suave" }, el("span", {}, fondo ? `${fondo.empresas.length.toLocaleString("es-ES")} empresas` : `${s.xs.length} ${s.xs.length === 1 ? "empresa" : "empresas"}`),
        el("span", { class: signo(s.vale - s.metido) }, ganancia(s.vale - s.metido, s.metido ? s.vale / s.metido - 1 : null)))), caja);
    let n = 30;
    const abrir_ = () => {                                  // se rellena al abrir: la bolsa entera son más de 3.000 empresas
      const { lista, sinNombre } = porEmpresa(s.xs);
      caja.replaceChildren(
        fondo ? el("p", { class: "motivo" }, `Comprado con el fondo ${fondo.fondo}` + (fondo.fecha ? `. Lista de empresas del ${fecha(fondo.fecha)}` : "")
          + (fondo.fuente === "gestora" ? "." : `. Solo se publican sus ${fondo.fuente}.`)) : "",
        el("ul", { class: "lista" }, lista.slice(0, n).map((e) => el("li", { class: "fila" },
          el("span", {}, e.nombre, el("span", { class: "suave" }, ` ${e.simbolo}`)), el("span", {}, `${euros(e.euros)} · ${porc(e.euros / s.vale)}`)))),
        lista.length > n ? el("button", { class: "ancho", onclick: () => { n += 200; abrir_(); } }, `Ver más (quedan ${(lista.length - n).toLocaleString("es-ES")})`) : "",
        sinNombre > 0.5 ? el("p", { class: "motivo" }, `Resto del fondo, sin nombre: ${euros(sinNombre)}`) : "");
    };
    det.addEventListener("toggle", () => { if (det.open) abrir_(); });
    return det;
  });
}

// ---------- tus criptos: las que tienes y las 49 de la lista ----------
function criptos() {
  const X = D.explorar?.criptos || [], ficha = new Map(X.map((c) => [c.clave, c])), m = new Map();
  for (const f of todas().filter((x) => x.tipo === "cripto")) {
    const c = m.get(f.clave) || { nombre: f.activo, es: f.es, grafica: f.grafica, prob: f.prob, vale: 0, metido: 0, donde: [] };
    c.vale += f.vale; c.metido += f.metido; c.donde.push([f.cartera, f.vale]);
    m.set(f.clave, c);
  }
  const xs = [...m.values()].sort((a, b) => b.vale - a.vale), vale = xs.reduce((x, c) => x + c.vale, 0), metido = xs.reduce((x, c) => x + c.metido, 0);
  const grupos = new Map();
  for (const c of ficha.values()) { if (!grupos.has(c.grupo)) grupos.set(c.grupo, []); grupos.get(c.grupo).push(c); }
  return [el("button", { class: "volver", onclick: () => { plazoSel = null; pintar(); window.scrollTo(0, 0); } }, "‹ Volver"),
    el("div", { class: "tarjeta" }, el("div", { class: "suave" }, "Tienes en criptomonedas"), el("div", { class: "grande" }, euros(vale)),
      el("div", { class: signo(vale - metido) }, ganancia(vale - metido, metido ? vale / metido - 1 : null))),
    el("h2", {}, `Las que tienes (${xs.length})`),
    ...xs.map((c) => el("details", { class: "tarjeta posicion" }, el("summary", {},
      el("div", { class: "fila" }, el("h3", {}, c.nombre), el("span", {}, euros(c.vale))),
      el("div", { class: "fila suave" }, el("span", {}, `Puso ${euros(c.metido)}`), el("span", { class: signo(c.vale - c.metido) }, ganancia(c.vale - c.metido, c.metido ? c.vale / c.metido - 1 : null)))),
      c.es ? el("p", { class: "motivo" }, c.es) : null,
      c.grafica ? el("p", { class: "motivo" }, `Su gráfica: ${c.grafica}`) : null,
      probable(c.prob),
      c.donde.map(([d, x]) => el("div", { class: "fila motivo" }, el("span", {}, `En ${d}`), el("span", {}, euros(x)))))),
    el("h2", {}, `Tu lista (${X.length})`), el("p", { class: "suave" }, "Solo invierte en estas. Toca un grupo para ver qué hace cada una."),
    ...[...grupos].map(([g, cs]) => el("details", { class: "tarjeta posicion" }, el("summary", {},
      el("div", { class: "fila" }, el("h3", {}, g), el("span", { class: "suave" }, `${cs.length}`))),
      el("ul", { class: "lista" }, cs.map((c) => filaValor(c, true)))))];
}

// ---------- una cartera por dentro ----------
function cartera(k) {
  const pl = D.plazos[k], ps = pl.posiciones, out = [
    el("button", { class: "volver", onclick: () => { plazoSel = null; pintar(); window.scrollTo(0, 0); } }, "‹ Volver"),
    el("div", { class: "tarjeta" }, el("h3", {}, pl.nombre), el("div", { class: "grande" }, euros(pl.valor)),
      el("div", { class: signo(pl.rentabilidad) }, ganancia(pl.valor - aportado(pl), pl.rentabilidad)),
      el("p", { class: "suave" }, QUE_ES[k]), el("p", { class: "suave" }, frente(pl, k === "cripto" ? "bitcoin" : "la bolsa entera")),
      aportado(pl) > 10000 ? el("p", { class: "suave" }, `Has puesto ${euros(aportado(pl))}: los 10.000 € del principio y ${euros(aportado(pl) - 10000)} extra. El porcentaje es lo que han rendido los del principio.`) : null),
    el("h2", {}, `Lo que tiene (${ps.tiene.length})`)];
  if (!ps.tiene.length) {
    out.push(el("p", { class: "suave" }, k === "cazadora" ? "Aún nada: compra cuando abra la bolsa con el estudio de ese día hecho." : "Aún nada: compra en la próxima sesión de bolsa."));
    if (pl.quiere.length) out.push(el("h2", {}, "Lo que va a comprar"), el("ul", { class: "lista tarjeta" }, pl.quiere.map((x) =>
      el("li", { class: "fila" }, el("span", {}, x.activo), el("span", {}, porc(x.peso))))));
  }
  out.push(...ps.tiene.map((f) => posicion(f, false)));
  out.push(el("div", { class: "tarjeta fila" }, el("span", {}, "Sin invertir"), el("span", {}, euros(ps.efectivo))));
  if (ps.vendidas.length) out.push(el("h2", {}, "Ya vendido del todo"), ...ps.vendidas.map((f) => posicion(f, true)));
  out.push(el("details", { class: "tarjeta posicion" }, el("summary", {}, el("h3", {}, "Cómo decide (para curiosos)")), ...comoDecide(pl)));
  return out;
}

function frente(pl, quien) {
  const ref = pl.referencia.length ? pl.referencia[pl.referencia.length - 1][1] / 10000 - 1 : 0, dif = pl.rentabilidad - ref;
  if (Math.abs(dif) < 0.0005) return `Va igual que ${quien}.`;
  return `Va ${Math.abs(dif * 100).toLocaleString("es-ES", { maximumFractionDigits: 1 })} puntos ${dif > 0 ? "mejor" : "peor"} que ${quien} (${pct(ref)}).`;
}

const resto = (x) => `${100 - Math.round(x * 100)} %`;      // lo que falta hasta 100, para que siempre sumen 100
const deCien = (x) => x < 0.01 ? "menos del 1 %" : `${Math.round(x * 100)} %`;
// probabilidad de ganar y de perder, en una frase por plazo
function probable(q) {
  if (!q) return null;
  const linea = (k, t) => q[k] ? el("div", { class: "motivo" }, `${t}: sube ${deCien(q[k].sube)}, baja ${resto(q[k].sube)}. `,
    `Subir más de un 5 %: ${deCien(q[k].mas5)}. Caer más de un 5 %: ${deCien(q[k].menos5)}.`) : null;
  return el("div", {}, el("div", { class: "motivo" }, "Probabilidad de"), linea("1 día", "· Próximo día"), linea("1 semana", "· Una semana"), linea("1 mes", "· Un mes"), linea("1 año", "· Un año"));
}

function probabilidades() {
  const P = D.probabilidad || {}, t = P.total, vale = valeTodo();
  const tramo = (k, n) => el("li", {}, el("div", { class: "fila" }, el("span", {}, n), el("span", {}, `gana ${deCien(t[k].sube)} · pierde ${resto(t[k].sube)}`)),
    el("div", { class: "motivo" }, `8 de cada 10 veces acabará entre ${ganancia(t[k].de * vale)} y ${ganancia(t[k].a * vale)}.`));
  return [t ? el("h2", {}, "Todo tu dinero junto") : null,
    t ? el("ul", { class: "lista tarjeta" }, tramo("1 día", "Próximo día"), tramo("1 semana", "Una semana"), tramo("1 mes", "Un mes")) : null,
    el("h2", {}, "Lo que más probabilidad tiene de subir"),
    el("p", { class: "suave" }, "Ordenado por la probabilidad de ganar en un mes. Cuanto más tiempo se aguanta la bolsa, más probable es ganar. Más probable no quiere decir que gane más dinero."),
    ...(P.mejores || []).map((m) => el("details", { class: "tarjeta posicion" }, el("summary", {},
      el("div", { class: "fila" }, el("h3", {}, m.activo), el("span", {}, deCien(m.prob["1 mes"].sube))),
      el("div", { class: "suave" }, `A un año: ${deCien(m.prob["1 año"].sube)}` + (m.tiene >= 1 ? ` · tienes ${euros(m.tiene)}` : ""))), probable(m.prob))),
    el("h2", {}, "¿Se cumple?"), examenProb()];
}

function examenProb() {
  const E = D.probabilidad?.examen || {}, nombres = { bolsa: "Bolsa, sectores y países", criptos: "Criptomonedas" };
  return el("div", { class: "tarjeta" }, el("p", {}, "Comprueba si se cumple lo que habría dicho en los dos últimos años."),
    ...Object.entries(E).flatMap(([g, x]) => [el("h3", { style: "margin-top:10px" }, nombres[g] || g),
      ...Object.entries(x).map(([k, v]) => el("p", { class: "motivo" }, `A ${k}: dijo que subiría el ${deCien(v.sube[0])} de las veces y subió el ${deCien(v.sube[1])}. `,
        `Más de +5 %: dijo ${deCien(v.mas5[0])}, pasó ${deCien(v.mas5[1])}. Más de −5 %: dijo ${deCien(v.menos5[0])}, pasó ${deCien(v.menos5[1])}.`))]),
    el("p", { class: "suave" }, "Cuánto se puede mover algo se calcula bastante bien. Si sube o baja se sabe poco, y menos a corto plazo: por eso sale cerca del 50 %."));
}

function deQueVa(f) {
  const x = f.ficha;
  if (f.tipo === "empresa" && x) {
    return [x.sector, x.pais === "United States" ? "EE. UU." : x.pais, x.cap ? `vale ${Math.round(x.cap / 1e6).toLocaleString("es-ES")} millones de dólares` : null,
      x.ventas !== null && x.ventas !== undefined ? `sus ventas ${x.ventas >= 0 ? "crecen" : "bajan"} un ${porc(Math.abs(x.ventas))} en un año` : null].filter(Boolean).join(" · ");
  }
  if (f.tipo === "fondo" && D.fondos?.[f.clave]) return `Un paquete de ${D.fondos[f.clave].empresas.length.toLocaleString("es-ES")} empresas (fondo ${D.fondos[f.clave].fondo}). Míralas en «Empresas», por sector.`;
  return f.es || "";
}

function posicion(f, vendida) {
  const dq = deQueVa(f);
  return el("details", { class: "tarjeta posicion" }, el("summary", {},
    el("div", { class: "fila" }, el("h3", {}, f.activo, f.simbolo ? el("span", { class: "suave" }, ` ${f.simbolo.replace(/-USD$/, "")}`) : null), el("span", {}, vendida ? ganancia(f.realizado) : euros(f.vale))),
    vendida ? null : el("div", { class: "fila suave" }, el("span", {}, `Puso ${euros(f.metido)}`), el("span", { class: signo(f.gana) }, ganancia(f.gana, f.gana_pct)))),
    dq ? el("p", { class: "motivo" }, dq) : null,
    f.grafica && !vendida ? el("p", { class: "motivo" }, `Su gráfica: ${f.grafica}`) : null,
    vendida ? null : probable(f.prob),
    f.realizado && !vendida ? el("p", { class: "motivo" }, `Al vender partes: ${ganancia(f.realizado)}`) : null,
    el("ul", { class: "lista" }, f.movimientos.map((m) => el("li", { class: "fila" },
      el("span", {}, `${m.lado === "compra" ? "Compró" : "Vendió"} · ${cuando(m)}`, m.extra ? el("span", { class: "etiqueta nueva" }, "extra") : null), el("span", {}, euros(m.importe))))));
}

function comoDecide(pl) {
  return [
    pl.ensayo.anual !== null ? el("p", { class: "suave" }, `En el ensayo desde 2013: ${pct(pl.ensayo.anual)} al año (${pl.nombre === "Criptomonedas" ? "bitcoin" : "la bolsa"} ${pct(pl.ensayo.referencia_anual)}), peor caída ${pct(pl.ensayo.peor_caida, 0)}.`) : null,
    el("h3", {}, "En qué estrategias confía"),
    el("ul", { class: "lista" }, pl.estrategias.slice(0, 10).map((e) => el("li", {},
      el("div", { class: "fila" }, el("span", {}, e.nombre), el("span", {}, `${Math.round(e.confianza * 100)} %`)), el("div", { class: "motivo" }, e.idea)))),
    el("h3", { style: "margin-top:12px" }, "¿Acertó?"), acerte(pl.acerte),
    (pl.aportes || []).length ? el("h3", {}, "Dinero extra") : null,
    (pl.aportes || []).length ? el("ul", { class: "lista" }, pl.aportes.map((x) => el("li", {},
      el("div", { class: "fila" }, el("span", {}, cuando(x)), el("span", {}, euros(x.euros))), el("div", { class: "motivo" }, `En ${x.en}`)))) : null,
  ].filter(Boolean);
}

// ---------- compras y ventas, por días ----------
function movimientos() {
  const ops = Object.values(D.plazos).flatMap((pl) => pl.operaciones.map((o) => ({ ...o, cartera: pl.nombre })))
    .sort((a, b) => (b.fecha + (b.hora || "")).localeCompare(a.fecha + (a.hora || "")));
  if (!ops.length) return [el("p", { class: "suave" }, "Aún no ha comprado ni vendido nada.")];
  const out = [el("p", { class: "suave" }, "Lo último que ha comprado y vendido. Toca para ver por qué.")];
  let dia = null, ul = null;
  for (const o of ops) {
    if (o.fecha !== dia) { dia = o.fecha; ul = el("ul", { class: "lista tarjeta" }); out.push(el("h2", {}, fecha(dia)), ul); }
    ul.append(el("li", {}, el("details", {}, el("summary", {},
      el("div", { class: "fila" }, el("span", {}, el("span", { class: o.lado === "compra" ? "bien" : "mal" }, o.lado === "compra" ? "Compra " : "Vende "), o.activo), el("span", {}, euros(o.importe))),
      el("div", { class: "suave" }, o.cartera + (o.hora ? ` · ${o.hora}` : ""))),
      o.momento ? el("div", {}, o.momento) : null, el("div", { class: "motivo" }, o.motivo), despues(o))));
  }
  return out;
}

// ---------- más ----------
function mas() {
  const S = { probables: ["Probabilidad de ganar y de perder", "De todo tu dinero y de cada cosa, y si luego se cumple", probabilidades],
    explorar: ["Lo que está vigilando", "Empresas, fondos, criptos y metales que estudia cada día", explorar],
    aprende: ["Cómo aprende", "Las reglas, el ensayo desde 2013 y la llave de este móvil", aprende] };
  if (masSel) return [el("button", { class: "volver", onclick: () => { masSel = null; pintar(); window.scrollTo(0, 0); } }, "‹ Volver"), ...S[masSel][2]()];
  return [el("ul", { class: "lista tarjeta" }, Object.entries(S).map(([k, [t, d]]) =>
    el("li", { class: "toca", onclick: () => { masSel = k; pintar(); window.scrollTo(0, 0); } }, el("div", {}, t, el("span", { class: "flecha" }, "›")), el("div", { class: "motivo" }, d))))];
}

function cambio(x) {
  return x === null || x === undefined ? "—" : pct(x);
}

function filaValor(v, conQueEs) {
  return el("li", {},
    el("div", { class: "fila" }, el("span", {}, v.nombre || v.activo, v.simbolo ? el("span", { class: "suave" }, ` ${v.simbolo}`) : null),
      v.tiene > 0.5 ? el("span", { class: "etiqueta nueva" }, `tienes ${euros(v.tiene)}`) : null),
    conQueEs && v.que_es ? el("div", { class: "motivo" }, v.que_es) : null,
    v.prob ? el("div", { class: "motivo" }, "Probabilidad de subir: " + [["1 día", "un día"], ["1 mes", "un mes"], ["1 año", "un año"]].filter(([k]) => v.prob[k])
      .map(([k, t]) => `${t} ${deCien(v.prob[k].sube)}`).join(" · ")) : null,
    v.grafica ? el("div", { class: "motivo" }, `Su gráfica: ${v.grafica}`) : null,
    el("div", { class: "suave" }, `Hoy ${cambio(v.hoy)} · 1 mes ${cambio(v.r1)} · 6 meses ${cambio(v.r6)} · 1 año ${cambio(v.r12)}`));
}

function explorar() {
  const X = D.explorar || {};
  const out = [];
  if (X.mercado) {
    const e = X.mercado.estudiados;
    out.push(el("div", { class: "tarjeta" }, el("h3", {}, "Todo el mercado"),
      el("p", {}, `Cada día estudia ${(e.acciones + e.etf + e.cripto).toLocaleString("es-ES")} valores: ${e.acciones.toLocaleString("es-ES")} acciones, `,
        `${e.etf.toLocaleString("es-ES")} fondos cotizados (ETF) y las ${e.cripto} criptomonedas de tu lista.`),
      el("p", { class: "suave" }, `Datos del ${fecha(X.mercado.datos_del)}. Las acciones son las que cotizan en EE. UU. (también muchas extranjeras); de otros países se compra su bolsa entera con un fondo.`)));
    for (const l of X.mercado.listas) {
      if (!l.valores.length) continue;
      out.push(el("details", { class: "tarjeta posicion" }, el("summary", {}, el("div", { class: "fila" }, el("h3", {}, l.nombre), el("span", { class: "suave" }, `${l.valores.length}`))),
        el("ul", { class: "lista" }, l.valores.map((v) => filaValor(v, false)))));
    }
  } else {
    out.push(el("div", { class: "tarjeta" }, el("h3", {}, "Todo el mercado"),
      el("p", { class: "suave" }, "El primer estudio de todo el mercado aún se está preparando (descarga la historia de miles de valores).")));
  }
  out.push(el("h2", {}, "Bolsas del mundo"));
  out.push(el("ul", { class: "lista tarjeta" }, (X.paises || []).map((v) => filaValor(v, false))));
  out.push(el("h2", {}, "Tecnologías emergentes"));
  out.push(el("ul", { class: "lista tarjeta" }, (X.emergentes || []).map((v) => filaValor(v, true))));
  out.push(el("h2", {}, "Oro, plata y materias primas"));
  out.push(el("ul", { class: "lista tarjeta" }, (X.materias || []).map((v) => filaValor(v, true))));
  out.push(el("h2", {}, "Criptomonedas"));
  out.push(el("ul", { class: "lista tarjeta" }, (X.criptos || []).map((v) => filaValor(v, true))));
  return out;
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
    ens.length ? el("h3", { style: "margin-top:10px" }, "En el ensayo desde 2013") : null,
    ...ens.map((x) => el("p", { class: "motivo" }, x)),
    el("p", { style: "margin-top:8px" }, `Listón para moverse sin esperar: ${Math.round(a.real.liston * 100)} % del dinero. `,
      "Lo aprende solo: lo sube cuando adelantarse viene saliendo peor que esperar y lo baja cuando sale mejor."));
}

let verNot = "mundo";
// lo que nombra la noticia y, en cripto, las que toca por lo que hacen (con el porqué)
function aQueToca(n, tiene) {
  const con = (c, a) => (tiene.get(c) || 0) >= 1 ? `${a} (tienes ${euros(tiene.get(c))})` : a;
  const linea = (t, x) => x ? el("div", { class: "motivo" }, t + x) : null;
  if (n.zona !== "Cripto") return [linea("Puede afectar a: ", n.toca.slice(0, 4).map(([a, x]) => `${a} (tienes ${euros(x)})`).join(" · "))];
  const por = new Map();
  for (const [c, a, p] of n.rel || []) { if (!por.has(p)) por.set(p, []); por.get(p).push([c, a]); }
  return [linea("Puede afectar a: ", n.claves.map((c, k) => con(c, n.activos[k])).join(" · ")),
    ...[...por].map(([p, xs]) => linea(n.claves.length ? "También a: " : "Puede afectar a: ",
      xs.sort((x, y) => (tiene.get(y[0]) || 0) - (tiene.get(x[0]) || 0)).map(([c, a]) => con(c, a)).join(" · ") + `. Porque ${p}.`))];
}

function noticias() {
  const tiene = new Map();
  for (const f of todas()) tiene.set(f.clave, (tiene.get(f.clave) || 0) + f.vale);
  const segs = el("div", { class: "segmentos" }, [["mundo", "Mundo"], ["cripto", "Cripto"], ["oficiales", "Oficiales"]].map(([k, n]) =>
    el("button", { class: verNot === k ? "activo" : "", onclick: () => { verNot = k; pintar(); } }, n)));
  if (verNot === "oficiales") return [segs, ...oficiales()];
  const xs = (D.mundo || []).filter((n) => (n.zona === "Cripto") === (verNot === "cripto"))
    .map((n) => ({ ...n, toca: n.claves.map((c, k) => [n.activos[k], tiene.get(c) || 0]).filter(([, x]) => x >= 1).sort((a, b) => b[1] - a[1]) }));
  const out = [segs, el("p", { class: "suave" }, verNot === "cripto" ? "Noticias del mundo cripto, lo más nuevo primero."
    : "Noticias de China, Rusia, Europa, Asia, EE. UU. y materias primas que tocan algo que tienes."),
    el("p", { class: "suave" }, "La app dice a qué pueden afectar, no si subirá o bajará. Las marcadas «importante» son guerras, sanciones, aranceles, hackeos y similares.")];
  let dia = null, ul = null;
  for (const n of xs.filter((x) => verNot === "cripto" || x.toca.length)) {
    const d = new Date(n.publicada), f = d.toLocaleDateString("es-ES", { day: "2-digit", month: "2-digit", year: "numeric" });
    if (f !== dia) { dia = f; ul = el("ul", { class: "lista tarjeta" }); out.push(el("h2", {}, f), ul); }
    ul.append(el("li", {}, el("div", {}, enlace(n.url, n.titulo), n.grave ? el("span", { class: "etiqueta nueva" }, "importante") : null),
      el("div", { class: "suave" }, `${n.medio} · ${d.toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" })}${n.idioma === "en" ? " · en inglés" : ""}`),
      ...aQueToca(n, tiene)));
  }
  if (!ul) out.push(el("p", {}, "Aún no hay noticias guardadas."));
  return out;
}

function oficiales() {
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
    el("p", {}, "La Cazadora compra empresas sueltas pequeñas, medianas y recién llegadas a bolsa. No tiene ensayo desde 2013: en los datos ",
      "no están las que quebraron y el resultado saldría demasiado bonito."),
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
  out.push(el("ul", { class: "lista tarjeta" }, Object.values(D.plazos).filter((pl) => pl.ensayo.anual !== null).map((pl) => el("li", {},
    el("div", { class: "fila" }, el("span", {}, pl.nombre), el("span", {}, `${pct(pl.ensayo.anual)} al año`)),
    el("div", { class: "motivo" }, `${pl.nombre === "Criptomonedas" ? "Solo bitcoin" : "La bolsa entera"}: ${pct(pl.ensayo.referencia_anual)} al año · peor caída de Mi elección ${pct(pl.ensayo.peor_caida, 0)}`)))));
  out.push(el("p", { class: "suave" }, "El ensayo usa precios reales, pero mirar el pasado sabiendo lo que pasó favorece a lo que salió bien (por ejemplo, bitcoin). Lo que vale es lo que pase desde ahora."));
  out.push(el("button", { style: "margin-top:20px;width:100%", onclick: () => { localStorage.removeItem(LLAVE); location.reload(); } }, "Olvidar la llave en este móvil"));
  return out;
}

if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
abrir();
