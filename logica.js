// logica.js — cálculos de la app, sin interfaz: objetivos, raciones, macros, lista de la compra,
// propuestas de menú e interpretación de lo que se dicta. Lo usan app.js (navegador) y las herramientas (Node).

export const COMIDAS = ['desayuno', 'comida', 'merienda', 'cena'];
export const NOMBRE_COMIDA = { desayuno: 'Desayuno', comida: 'Comida', merienda: 'Merienda', cena: 'Cena' };
export const QUIEN = ['G', 'P'];
// Las personas de la casa (una o dos): «G» es la primera y «P» la segunda. Las casas amigas pueden ser de una sola.
export function fijaQuien(qs) { QUIEN.splice(0, QUIEN.length, ...qs); }
export const PESCADO = ['salmon', 'atun', 'merluza', 'gambas'];
// Reparto orientativo de las calorías del día entre las comidas (para comparar alternativas).
export const REPARTO = { desayuno: 0.22, comida: 0.32, merienda: 0.15, cena: 0.28 };
// Lo que la app sabe al proponer (17/11): lo que hay en casa ({clave: gramos}), para que el menú lo gaste primero, y lo que suelen comprar (Set).
export const PREF = { casa: null, habituales: null, huel: null };
export function fijaPreferencias(p) { Object.assign(PREF, p); }

// Objetivos diarios con la fórmula de Mifflin-St Jeor, un factor de actividad y un déficit moderado.
export function objetivos(p) {
  const tmb = 10 * p.peso + 6.25 * p.altura - 5 * p.edad + (p.sexo === 'M' ? 5 : -161);
  const gasto = tmb * p.actividad;
  const minimo = p.sexo === 'M' ? 1500 : 1200;   // línea roja: ningún objetivo por debajo de este mínimo
  const kcal = Math.max(minimo, Math.round(gasto * (1 - p.deficit) / 10) * 10);
  const prot = Math.round(p.peso * p.protKg);
  const grasa = Math.round(p.peso * p.grasaKg);
  const hc = Math.max(0, Math.round((kcal - prot * 4 - grasa * 9) / 4));
  return { tmb: Math.round(tmb), gasto: Math.round(gasto), kcal, prot, grasa, hc };
}

// Las recetas están escritas para una ración de referencia (la de G en la casa de origen); la de cada persona se escala por
// tipo de ingrediente. Sin «base», la referencia es G (y G no se escala); con «base» (casas amigas), todos se escalan respecto a ella.
export function factores(perfiles, base = null) {
  const a = base || objetivos(perfiles.G), out = {};
  for (const q of QUIEN) {
    if (!perfiles[q]) continue;
    if (!base && q === 'G') { out[q] = { p: 1, h: 1, v: 1, g: 1, 1: 1 }; continue; }
    const b = objetivos(perfiles[q]);
    out[q] = { p: b.prot / a.prot, h: b.hc / a.hc, v: base ? (b.kcal / a.kcal > 1.2 ? 1.2 : 1) : 1.2, g: b.grasa / a.grasa, 1: 1 };
  }
  return out;
}

// ing = [clave, gramos de G, escala (p proteína, h hidratos, v verdura, g grasa, 1 fija), opciones]
// opciones: { P: gramos de P } o { solo: 'G' | 'P' }
export function gramos(ing, quien, fac) {
  const [, g, esc = '1', op = {}] = ing;
  if (op.solo && op.solo !== quien) return 0;
  if (quien === 'P' && op.P != null) return op.P;
  return g * (fac[quien][esc] ?? 1);
}

export function macrosReceta(receta, quien, prod, fac) {
  const t = { kcal: 0, p: 0, hc: 0, g: 0, f: 0, coste: 0 };
  if (!receta) return t;
  for (const ing of receta.ing) {
    const x = prod[ing[0]];
    const gr = x ? gramos(ing, quien, fac) : 0;
    if (!gr) continue;
    const k = gr / 100;
    t.kcal += x.m[0] * k; t.p += x.m[1] * k; t.hc += x.m[2] * k; t.g += x.m[3] * k; t.f += (x.m[4] || 0) * k;
    if (x.util && x.precio && !x.despensa) t.coste += x.precio * gr / x.util;
  }
  return t;
}

// Un hueco del menú puede ser el id de una receta (los dos comen lo mismo), { G: id, P: id } (cada uno lo suyo:
// desayunos y meriendas), { fuera: true } o { libre: 'texto' }.
export const idDe = v => (typeof v === 'string' ? v : v && v.r) || null;
export const esDoble = v => !!v && typeof v === 'object' && ('G' in v || 'P' in v);
export const recetaDe = (v, q) => esDoble(v) ? v[q] || null : idDe(v);
export const idsDe = v => esDoble(v) ? [...new Set([v.G, v.P].filter(Boolean))] : idDe(v) ? [idDe(v)] : [];

export function totalesDia(dia, quien, recetas, prod, fac) {
  const t = { kcal: 0, p: 0, hc: 0, g: 0, f: 0, coste: 0, fuera: 0, libre: 0 };
  for (const c of COMIDAS) {
    const v = dia[c];
    if (v && v.fuera) { t.fuera++; continue; }
    if (!recetaDe(v, quien)) { t.libre++; continue; }
    const m = macrosReceta(recetas[recetaDe(v, quien)], quien, prod, fac);
    for (const k of Object.keys(m)) t[k] += m[k];
  }
  return t;
}

// Gramos que pide el menú (los dos), desde una fecha si se indica.
export function necesidades(plan, recetas, fac, desde) {
  const nec = {};
  for (const d of plan.dias) {
    if (desde && d.f < desde) continue;
    for (const c of COMIDAS) for (const q of QUIEN) {
      const r = recetas[recetaDe(d[c], q)];
      if (!r) continue;
      for (const ing of r.ing) {
        const gr = gramos(ing, q, fac);
        if (gr) nec[ing[0]] = (nec[ing[0]] || 0) + gr;
      }
    }
  }
  return nec;
}

// Lista de la compra: lo que pide el menú menos lo que hay en casa, en envases de Mercadona.
// casa = { clave: gramos }. La despensa (aceite, especias…) sale aparte, para comprobar si queda.
export function listaCompra(nec, prod, casa = {}, tol = 0.06) {
  const filas = [], despensa = [];
  for (const [k, g] of Object.entries(nec)) {
    const x = prod[k];
    if (!x || x.en_casa) continue;
    if (x.despensa) { despensa.push({ k, gramos: g }); continue; }
    const falta = g - (casa[k] || 0);
    if (falta <= 1) continue;
    // Si lo que falta pasa por poco de los envases enteros (un 6 % de la semana o de un envase), se redondea hacia abajo:
    // así la lista no pide un paquete entero por 20 g y, después de comprar, no vuelve a salir.
    let env = Math.ceil(falta / x.util);
    if (falta - (env - 1) * x.util <= Math.max(tol * x.util, tol * g)) env -= 1;
    if (env < 1) continue;
    filas.push({ k, gramos: g, falta, envases: env, precio: env * x.precio, sobra: Math.max(0, env * x.util - falta) });
  }
  const orden = (a, b) => (prod[a.k].orden - prod[b.k].orden) || prod[a.k].n.localeCompare(prod[b.k].n, 'es');
  filas.sort(orden); despensa.sort(orden);
  return { filas, despensa, total: filas.reduce((s, f) => s + f.precio, 0) };
}

export const porPieza = x => x.ud && x.gud && Math.abs(x.util - x.gud) < 1;

export function plural(ud, n) {
  if (n === 1 || !ud) return ud || '';
  if (/[aeiouáéó]$/.test(ud)) return ud + 's';
  if (/[áéíóú]n$/.test(ud)) return ud.slice(0, -2) + 'aeiou'['áéíóú'.indexOf(ud.at(-2))] + 'nes';
  if (/z$/.test(ud)) return ud.replace(/z$/, 'ces');
  return ud + 'es';
}

const fracciones = [[0.25, '¼'], [0.5, '½'], [0.75, '¾'], [0.33, '⅓'], [0.67, '⅔']];
function aproxUnidades(u) {
  const ent = Math.floor(u + 0.08), resto = u - ent;
  if (Math.abs(resto) < 0.12) return { n: ent, txt: String(ent) };
  for (const [v, s] of fracciones) if (Math.abs(resto - v) < 0.09) return { n: u, txt: (ent ? ent + ' ' : '') + s };
  return null;
}

// Cantidad legible de un ingrediente para una persona.
export function cantidadTexto(k, g, prod) {
  const x = prod[k];
  if (!x || !g) return '';
  if (x.despensa && x.m[0] === 0) return 'al gusto';
  if (k === 'aceite_spray') { const n = Math.max(1, Math.round(g)); return `${n} ${n === 1 ? 'pulverización' : 'pulverizaciones'}`; }
  if (k === 'aceite_oliva') {
    const c = Math.max(1, Math.round(g / 5));
    return `${c} ${c === 1 ? 'cucharadita' : 'cucharaditas'} (${Math.round(g)} g)`;
  }
  const r = g >= 30 ? Math.round(g / 5) * 5 : g >= 3 ? Math.round(g) : Math.round(g * 10) / 10;
  const peso = ['claras', 'leche_soja', 'nata_ligera'].includes(k) ? `${r} ml` : `${r} g`;
  if (x.ud && x.gud) {
    const u = aproxUnidades(g / x.gud);
    if (u && u.n > 0) {
      const singular = u.txt === '1' || /^[¼½¾⅓⅔]$/.test(u.txt);
      const unidades = `${u.txt} ${plural(x.ud, singular ? 1 : 2)}`;
      // Lo que se cuenta entero (huevos, yogures, rebanadas…) va en unidades; las piezas partidas, en gramos con la referencia.
      if (Number.isInteger(u.n) && CONTABLES.includes(x.ud)) return unidades;
      return `${peso} (${/^\d+$/.test(u.txt) ? '' : '≈ '}${unidades})`;
    }
  }
  return peso;
}
const CONTABLES = ['huevo', 'rebanada', 'tortilla', 'yogur', 'lata', 'lomo', 'tarrina', 'bola', 'mandarina', 'cacito', 'cogollo', 'latita', 'kiwi', 'plátano', 'manzana', 'pera', 'naranja', 'tortita'];

// ——— Recetario v3 (26/11/2026): la cantidad dentro de cada paso ———
// Pedido el 26/11: «no me dicen qué cantidad añado ni cómo tengo que cortarlo». Los pasos y «Antes de empezar» llevan marcadores {clave}
// (todo el ingrediente) o {clave:1/2} (una parte), y la app escribe la cantidad de los que cocinan: «300 g de pechuga de pollo».
// Las normas para escribirlos están en fuente/recetario-v3/ESPEC.md; el comprobador, en herramientas/recetas/valida-v3.mjs.
export const NOMBRE_COCINA = Object.fromEntries('pechuga_pollo:Pechuga de pollo|contramuslo_pollo:Contramuslo de pollo|pavo_filetes:Pechuga de pavo|lomo_cerdo:Lomo de cerdo|entrecot:Entrecot de añojo|anojo_filetes:Filetes de añojo|pavo_lonchas:Pavo en lonchas|salmon:Salmón|gambas:Gambas peladas|merluza:Merluza|huevos:Huevos|claras:Claras de huevo|queso_batido:Queso batido|yogur_proteinas:Yogur +Proteínas|yogur_griego_ligero:Yogur griego ligero|yogur_natural:Yogur natural|kefir:Kéfir|leche_soja:Bebida de soja|queso_burgos:Queso de Burgos|mozzarella_light:Mozzarella light|feta:Queso feta|grana_padano:Grana padano|cottage:Queso cottage|arroz:Arroz integral cocido|pan_integral:Pan integral|wraps:Tortillas integrales|uva:Uva sin semillas|brotes:Brotes tiernos|lechuga_romana:Lechuga romana|champinon:Champiñones laminados|esparragos:Espárragos verdes|pimientos_asados:Pimientos asados|tomate_seco:Tomate seco|aceite_oliva:Aceite de oliva|aceite_spray:Aceite en spray|crema_balsamico:Crema de balsámico|almendras:Almendras|hummus:Hummus|quinoa:Quinoa cocida|duo_canonigos_rucula:Canónigos y rúcula|ensalada_gourmet:Ensalada gourmet|salsa_mostaza_miel:Salsa miel y mostaza|anacardos:Anacardos|tomate_untar:Tomate para untar|pasta_integral:Macarrón integral|jamon_serrano:Jamón serrano|nata_ligera:Nata ligera|lomo_cerdo_tierno:Lomo de cerdo tierno|noquis_pollo_verduras:Ñoquis con pollo|bebida_avena:Bebida de avena|cocktail_frutos_secos:Frutos secos|yogur_prot_arandanos:Yogur +Proteínas arándanos|tomate_frito:Tomate frito|soja_texturizada:Soja texturizada|seitan:Seitán|picada_vacuno:Carne picada de vacuno|aceitunas_negras:Aceitunas negras|piquillos:Pimientos del piquillo|sesamo:Sésamo|vinagre_jerez:Vinagre de Jerez|aceitunas_verdes:Aceitunas verdes|remolacha:Remolacha cocida|crema_cacahuete:Crema de cacahuete|cacao:Cacao puro|huel:Huel|albondigas_patatas:Albóndigas con patatas|frijoles_negros:Frijoles negros|chicharritas:Chicharritas|aguacate:Aguacate|ajo:Ajo|ajo_polvo:Ajo en polvo|ajo_troceado:Ajo picado|albahaca:Albahaca fresca|alubias:Alubias blancas cocidas|arandanos_frescos:Arándanos|arroz_largo:Arroz largo|atun_natural:Atún al natural|avena:Copos de avena|boniato:Boniato|brocoli:Brócoli|burrata:Burrata|calabacin:Calabacín|caldo_pollo:Caldo de pollo|canela:Canela|canonigos:Canónigos|cebolla_morada:Cebolla morada|chocolate_99:Chocolate negro 99 %|comino:Comino|curry:Curry|edamame:Edamame|espinaca_baby:Espinacas baby|fideo:Fideo grueso|fresas_cong:Fresas congeladas|frutos_rojos:Frutos rojos congelados|garbanzos:Garbanzos cocidos|guisantes:Guisantes|hierbabuena:Hierbabuena|huevos_cocidos:Huevos cocidos|jamoncitos:Jamoncitos de pollo|jengibre:Jengibre fresco|judias_verdes:Judías verdes|kiwi:Kiwi|lentejas:Lentejas cocidas|lima:Lima|limon:Limón|lomo_anojo:Lomo de añojo|maiz:Maíz dulce|mandarina:Mandarina|mango:Mango|manzana:Manzana|miel:Miel|mostaza:Mostaza de Dijon|naranja:Naranja|noquis:Ñoquis|nueces:Nueces|oregano:Orégano|palitos_zanahoria:Palitos de zanahoria|pan_rallado:Pan rallado|patata:Patata|pepino:Pepino|pera:Pera|perejil:Perejil|pimenton:Pimentón dulce|pimienta:Pimienta negra|pimiento_rojo:Pimiento rojo|pimiento_verde:Pimiento verde|pinones:Piñones|platano:Plátano|platano_macho:Plátano macho|queso_cabra:Rulo de cabra|salsa_soja:Salsa de soja|solomillo_cerdo:Solomillo de cerdo|tofu:Tofu firme|tomate_cherry:Tomates cherry|tomate_triturado:Tomate triturado|yuca:Yuca|zanahoria_rallada:Zanahoria rallada'.split('|').map(x => x.split(':')));
const CUCHARADA = { salsa_soja: 15, miel: 20, mostaza: 15, crema_balsamico: 15, vinagre_jerez: 15, salsa_mostaza_miel: 15, crema_cacahuete: 16 };
const CUCHARADITA = { comino: 2, curry: 2, canela: 2.5, pimenton: 2.5, pimienta: 2, oregano: 1, ajo_polvo: 3, ajo_troceado: 4, jengibre: 3, perejil: 1, sesamo: 3, cacao: 2.5 };
function medida(n, ud) {
  const ent = Math.floor(n + 0.125), resto = n - ent;
  const fr = resto < 0.125 ? '' : resto < 0.375 ? '¼' : resto < 0.625 ? '½' : '¾';
  return `${ent || ''}${fr || (ent ? '' : '¼')} ${n > 1.125 ? ud + 's' : ud}`;
}
const redondeo = g => g >= 30 ? Math.round(g / 5) * 5 : g >= 3 ? Math.round(g) : Math.round(g * 10) / 10;
// Como cantidadTexto, pero en medidas de cocina para lo que se echa a cucharadas (especias, salsas).
// El ajo, en dientes (5 g), y lo que se exprime, en piezas o gajos: «2 dientes de ajo», «½ limón», «un gajo de lima» (los gramos no se miden en casa).
const EXPRIME = { limon: ['limón', 'limones'], lima: ['lima', 'limas'], naranja: ['naranja', 'naranjas'] };
export function cantidadCocina(k, g, prod) {
  if (!prod[k]) return '';
  if (!g) return 'al gusto';
  if (k === 'ajo') { const n = g / 5; return n < 0.3 ? 'un trocito' : medida(Math.max(0.5, Math.round(n * 2) / 2), 'diente'); }
  if (EXPRIME[k] && prod[k].gud) {
    const n = g / prod[k].gud, [s, pl] = EXPRIME[k];
    return n < 0.2 ? `un gajo de ${s}` : medida(n, s).replace(new RegExp(s + 's$'), pl);
  }
  const cda = CUCHARADA[k], cdta = CUCHARADITA[k] ?? (cda ? cda / 3 : null);
  if (cdta) {
    const n = g / cdta;
    if (n < 0.2) return 'una pizca';
    if (cda && g >= cda * 0.75) return `${medida(g / cda, 'cucharada')} (${redondeo(g)} g)`;
    return n > 3.5 ? medida(n / 3, 'cucharada') : medida(n, 'cucharadita');
  }
  return cantidadTexto(k, g, prod);
}
export function nombreCocina(k, prod) {
  const n = NOMBRE_COCINA[k] || (prod[k]?.n || k).replace(/ Hacendado| ultracongelad[oa]s?| lavad[oa]s?| IGP/g, '').replace(/\s+/g, ' ');
  return /^[A-ZÁÉÍÓÚÑ][a-záéíóúñ ]/.test(n) && n !== 'Huel' ? n[0].toLowerCase() + n.slice(1) : n;
}
const UD_CON_DE = ['lata', 'latita', 'rebanada', 'tarrina', 'bola', 'cacito', 'lomo', 'vasito'];
// Lo que se cuenta por unidades y, sin esto, perdería el nombre («1 yogur» → «1 yogur griego ligero»).
const UD_NOMBRE = { huevos_cocidos: ['huevo cocido', 'huevos cocidos'], yogur_proteinas: ['yogur +Proteínas', 'yogures +Proteínas'], yogur_griego_ligero: ['yogur griego ligero', 'yogures griegos ligeros'],
  yogur_natural: ['yogur natural', 'yogures naturales'], yogur_prot_arandanos: ['yogur +Proteínas de arándanos', 'yogures +Proteínas de arándanos'], wraps: ['tortilla integral', 'tortillas integrales'],
  tortitas_maiz: ['tortita de maíz', 'tortitas de maíz'], lechuga_romana: ['cogollo de lechuga romana', 'cogollos de lechuga romana'] };
// «300 g de pechuga de pollo», «2 huevos», «1 lata de atún al natural», «½ cucharadita de comino», «una pizca de canela».
export function cantidadConNombre(k, g, prod) {
  const q = cantidadCocina(k, g, prod), n = nombreCocina(k, prod);
  if (!q || q === 'al gusto') return `${n} al gusto`;
  if (q === 'una pizca') return `una pizca de ${n}`;
  if (q === 'un trocito') return `un trocito de ${n}`;
  const u = UD_NOMBRE[k] && /^(\S+) \S+$/.exec(q);
  if (u) return `${u[1]} ${UD_NOMBRE[k][u[1] === '1' || /^[¼½¾⅓⅔]$/.test(u[1]) ? 0 : 1]}`;
  const m = /^(\S+ (?:g|ml|cucharaditas?|cucharadas?|pulverizaci(?:ón|ones)|dientes?))( \(.+\))?$/.exec(q);
  if (m) return `${m[1]} de ${n}${m[2] || ''}`;
  return UD_CON_DE.includes(prod[k]?.ud) ? `${q} de ${n}` : q;
}
const MARCA = /\{([a-z0-9_]+)(?::([1-3])\/([2-4]))?\}/g;
// Los marcadores de un texto: [[clave, parte]].
export const marcasDe = t => [...String(t || '').matchAll(MARCA)].map(m => [m[1], m[2] ? m[2] / m[3] : 1]);
// El texto de un paso en trozos: {t} el texto tal cual y {t, k, g} la cantidad ya escrita (para resaltarla en la app).
export function trozosPaso(t, r, quienes, fac, prod) {
  const s = String(t || ''), out = []; let i = 0;
  for (const m of s.matchAll(MARCA)) {
    if (m.index > i) out.push({ t: s.slice(i, m.index) });
    const ing = r.ing.find(x => x[0] === m[1]), parte = m[2] ? m[2] / m[3] : 1;
    const g = ing ? quienes.reduce((a, q) => a + gramos(ing, q, fac), 0) * parte : 0;
    out.push(ing ? { t: cantidadConNombre(m[1], g, prod), k: m[1], g } : { t: nombreCocina(m[1], prod) });
    i = m.index + m[0].length;
  }
  if (i < s.length) out.push({ t: s.slice(i) });
  return out;
}
export const textoPaso = (t, r, quienes, fac, prod) => trozosPaso(t, r, quienes, fac, prod).map(x => x.t).join('');

export function cantidadCompra(fila, prod) {
  const x = prod[fila.k];
  if (porPieza(x)) return `${fila.envases} ${plural(x.ud, fila.envases)}`;
  return `${fila.envases} × ${x.env || 'envase'}`;
}

// ——— Propuestas de menú ———

function azar(semilla) { let s = semilla >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

function puntuacion(r, plan, i, comida, recetas, prod, fac, objG, rnd, quien = null) {
  let pen = 0;
  const dia = plan.dias[i];
  const usado = plan.dias.some((d, j) => COMIDAS.some(c => !(j === i && c === comida) && idsDe(d[c]).includes(r.id)));
  if (usado) pen += comida === 'desayuno' || comida === 'merienda' ? 4 : 20;
  // 26/11 («que las meriendas estén más variadas, más alternas»): el mismo desayuno o merienda dos días seguidos, peor.
  if (DOBLES.includes(comida) && [plan.dias[i - 1], plan.dias[i + 1]].some(d => d && idsDe(d[comida]).includes(r.id))) pen += 6;
  // 26/11 (decidido en casa): la merienda de quien toma Huel (PREF.huel, la segunda persona de la casa de origen), con Huel todos los días
  // y cambiando la forma (con agua, en batido con avena, en bizcocho…): repetir forma en la semana vale, dos días seguidos no.
  if (PREF.huel && quien === PREF.huel && comida === 'comida') {
    const huel = r.ing.some(g => g[0] === 'huel');
    pen += huel ? -8 : 8;
    if (huel && usado) pen -= 16;
  }
  if (comida === 'comida' || comida === 'cena') {
    const prots = (d, salvo) => d ? ['comida', 'cena'].filter(c => !(d === dia && c === salvo)).map(c => recetas[idDe(d[c])]?.prot).filter(Boolean) : [];
    if (prots(dia, comida).includes(r.prot)) pen += 8;
    if (prots(plan.dias[i - 1]).includes(r.prot)) pen += 5;
    if (prots(plan.dias[i + 1]).includes(r.prot)) pen += 5;
    const contar = tags => plan.dias.reduce((s, d) => s + ['comida', 'cena'].filter(c => !(d === dia && c === comida)).filter(c => tags.includes(recetas[idDe(d[c])]?.prot)).length, 0);
    if (PESCADO.includes(r.prot) && contar(PESCADO) >= 2) pen += 10;
    if (r.prot === 'ternera' && contar(['ternera']) >= 2) pen += 6;
    if (!COMIDAS.includes('bol')) {   // sin bol aparte (casas amigas), una ensalada al día dentro de la comida o la cena
      const otra = comida === 'comida' ? 'cena' : 'comida';
      const hayEnsalada = recetas[idDe(dia[otra])]?.ens || dia[otra]?.fuera;
      if (!hayEnsalada && r.ens) pen -= 3;
      if (!hayEnsalada && !r.ens) pen += 2;
    }
  }
  // 17/11 («tengo una air fryer y no me recomiendas ni una»): unas 4 de cada 10 cenas, de air fryer.
  if (comida === 'cena') {
    const cenas = plan.dias.filter((d, j) => j !== i && d.cena && !d.cena.fuera && !d.cena.libre).map(d => recetas[idDe(d.cena)]).filter(Boolean);
    if (r.ap === 'airfryer' && cenas.filter(x => x.ap === 'airfryer').length < Math.ceil((cenas.length + 1) * 0.4)) pen -= 2.5;
  }
  // El bol de ensalada acompaña a la cena de ese día: sin repetir su proteína ni su ingrediente principal («ensaladas absurdas», 17/11).
  if (comida === 'bol') {
    const cena = recetas[idDe(dia.cena)];
    if (cena) {
      const prin = x => x.ing.filter(g => g[2] === 'p' && g[1] >= 30).map(g => g[0]);
      if (cena.prot && cena.prot === r.prot) pen += 6;
      if (prin(r).some(k => prin(cena).includes(k))) pen += 6;
    }
  }
  // Primero lo que hay en casa, y los frescos que ya se compran para otro plato de la semana (una bolsa de espinacas da para dos o tres).
  if (!DOBLES.includes(comida)) {
    const frescos = r.ing.filter(g => g[2] === 'v' && g[1] >= 25).map(g => g[0]);
    const otros = new Set(plan.dias.flatMap((d, j) => COMIDAS.filter(c => !(j === i && c === comida)).flatMap(c => idsDe(d[c]))).flatMap(x => recetas[x]?.ing.map(g => g[0]) || []));
    pen -= Math.min(2, frescos.filter(k => otros.has(k)).length * 0.7);
  }
  // Algo nuevo para probar (un producto que no compran), sí, pero dos o tres por semana como mucho.
  if (PREF.habituales) {
    const nuevo = x => x?.ing.some(g => !PREF.habituales.has(g[0]) && prod[g[0]] && !prod[g[0]].despensa && !prod[g[0]].en_casa && !(g[2] === '1' && g[1] <= 15));
    if (nuevo(r)) {
      const ya = plan.dias.reduce((t, d, j) => t + COMIDAS.filter(c => !(j === i && c === comida)).flatMap(c => idsDe(d[c])).filter(x => nuevo(recetas[x])).length, 0);
      pen += ya >= 3 ? 8 : 1.5;
    }
  }
  if (PREF.casa) {
    const pide = r.ing.filter(g => g[1] >= (g[2] === '1' ? 20 : 10) && prod[g[0]] && !prod[g[0]].despensa && !prod[g[0]].en_casa);
    const tiene = pide.filter(g => (PREF.casa[g[0]] || 0) >= g[1]).length;
    if (pide.length) pen -= 3 * tiene / pide.length;
  }
  const kcal = macrosReceta(r, 'G', prod, fac).kcal;
  pen += Math.abs(kcal - objG.kcal * REPARTO[comida]) / 60;
  if (r.fav) pen -= 2;   // vuestras favoritas salen antes
  // Bajar de peso: un batido al día (desayuno o merienda) ayuda; sale antes si ese día aún no hay ninguno.
  if (r.batido && DOBLES.includes(comida) && !DOBLES.some(c => idsDe(dia[c]).some(x => recetas[x]?.batido))) pen -= 3;
  return pen + rnd() * 2.5;
}

// El almuerzo de cada uno (casa de origen): «almuerzo: 'G' | 'P'» en la receta = solo para esa persona en ese hueco.
// Y que a esa persona le toque algo de verdad (28/10: «Huel con agua», con el Huel solo para P, salía de desayuno para G: solo canela).
const leToca = (r, quien) => !quien || r.ing.some(i => i[1] > 5 && !(i[3] && i[3].solo && i[3].solo !== quien));
const paraQuien = (r, comida, quien) => !(comida === 'comida' && quien && typeof r.almuerzo === 'string' && r.almuerzo !== quien) && leToca(r, quien);
export function alternativas(plan, i, comida, recetas, prod, fac, objG, n = 8, semilla = Date.now(), quien = null) {
  const rnd = azar(semilla), actual = quien ? recetaDe(plan.dias[i][comida], quien) : idDe(plan.dias[i][comida]);
  return Object.values(recetas)
    .filter(r => r.tipo.includes(comida) && r.id !== actual && !r.retirada && !(r.soloEnsalada && !DOBLES.includes(comida) && comida !== 'bol') && paraQuien(r, comida, quien))
    .map(r => ({ r, pen: puntuacion(r, plan, i, comida, recetas, prod, fac, objG, rnd, quien) }))
    .sort((a, b) => a.pen - b.pen).slice(0, n).map(x => x.r);
}

// Ajusta un menú a un presupuesto: cambia platos uno a uno, siempre el cambio que más baja la compra, hasta entrar en el tope.
// La compra se calcula con lo que ya hay en casa (lo que tienen no se paga). Sin repetir comidas ni cenas, sin ensaladas solas,
// con calorías parecidas (±30 %) para no romper la dieta. `apta(r, qs)`: lo que puede comer la casa. `desde`: no toca días anteriores.
export function ajustaPresupuesto(plan, recetas, prod, fac, casa, tope, apta, desde = null, maxCambios = 30) {
  const coste = pl => listaCompra(necesidades(pl, recetas, fac, desde), prod, casa).total;
  const pl = { ...plan, dias: plan.dias.map(d => ({ ...d })) }, antes = coste(pl), cambios = [];
  const kcal = (r, q) => macrosReceta(r, q, prod, fac).kcal;
  let actual = antes, repetir = 1;   // primero sin repetir; si no cabe, cada comida o cena hasta dos veces (cocinar para dos días sale más barato)
  while (actual > tope && cambios.length < maxCambios) {
    let mejor = null;
    pl.dias.forEach((d, i) => {
      if (desde && d.f < desde) return;
      for (const c of COMIDAS) {
        const v = d[c];
        if (!v || v.fuera || v.libre) continue;
        for (const q of esDoble(v) ? QUIEN : [null]) {
          const qs = q ? [q] : QUIEN, id = q ? v[q] : idDe(v), r = recetas[id];
          if (!r) continue;
          const usados = {}; pl.dias.forEach((dd, j) => ['comida', 'cena'].forEach(cc => { if (!(j === i && cc === c)) idsDe(dd[cc]).forEach(x => { usados[x] = (usados[x] || 0) + 1; }); }));
          const cands = Object.values(recetas).filter(x => x.id !== id && x.tipo.includes(c) && apta(x, qs) && !(x.soloEnsalada && !DOBLES.includes(c) && c !== 'bol')
              && (DOBLES.includes(c) || (usados[x.id] || 0) < repetir) && Math.abs(kcal(x, qs[0]) - kcal(r, qs[0])) <= kcal(r, qs[0]) * 0.3);   // todas: lo que ya se compra para otro plato sale casi gratis
          for (const x of cands) {
            const viejo = d[c];
            d[c] = q ? { ...viejo, [q]: x.id } : x.id;
            const n = coste(pl);
            if (actual - n > 0.05 && (!mejor || actual - n > mejor.ahorro)) mejor = { i, c, q, v: d[c], de: r.n, a: x.n, ahorro: actual - n, n };
            d[c] = viejo;
          }
        }
      }
    });
    if (!mejor) { if (repetir === 1) { repetir = 2; continue; } break; }
    pl.dias[mejor.i][mejor.c] = mejor.v; actual = mejor.n;
    cambios.push({ f: pl.dias[mejor.i].f, c: mejor.c, q: mejor.q, de: mejor.de, a: mejor.a, ahorro: Math.round(mejor.ahorro * 100) / 100, repite: repetir > 1 });
  }
  return { plan: pl, antes, despues: actual, cambios, cabe: actual <= tope };
}

// Rellena de nuevo los huecos que no estén marcados como «fuera» o «libre». Con «solo», únicamente ese tipo de comida;
// con «desde», únicamente desde ese día. Desayunos y meriendas: uno distinto para cada uno.
export const DOBLES = ['desayuno', 'merienda'];
// `elegibles` (opcional): las recetas que se pueden proponer; las demás de `recetas` solo están para puntuar (las de los días que no se tocan).
export function proponerSemana(plan, recetas, prod, fac, objG, semilla = Date.now(), solo = null, desde = null, elegibles = null) {
  const rnd = azar(semilla), toca = (d, c) => (!solo || solo === c) && (!desde || d.f >= desde);
  const nuevo = { ...plan, dias: plan.dias.map(d => {
    const nd = { ...d };
    for (const c of COMIDAS) if (toca(d, c) && (nd[c] == null || typeof nd[c] === 'string' || esDoble(nd[c]))) nd[c] = null;
    return nd;
  }) };
  const mejor = (i, c, salvo, q = null) => Object.values(recetas).filter(r => (!elegibles || elegibles[r.id]) && r.tipo.includes(c) && r.id !== salvo && !r.retirada && !(r.soloEnsalada && !DOBLES.includes(c) && c !== 'bol') && paraQuien(r, c, q))
    .map(r => ({ r, pen: puntuacion(r, nuevo, i, c, recetas, prod, fac, objG, rnd, q) })).sort((a, b) => a.pen - b.pen)[0]?.r.id || null;
  for (let i = 0; i < nuevo.dias.length; i++) for (const c of [...['comida', 'cena', 'desayuno', 'merienda'].filter(x => COMIDAS.includes(x)), ...COMIDAS.filter(x => !['comida', 'cena', 'desayuno', 'merienda'].includes(x))]) {
    if (nuevo.dias[i][c] !== null || !toca(nuevo.dias[i], c)) continue;
    if (DOBLES.includes(c)) { const g = mejor(i, c, null, 'G'); nuevo.dias[i][c] = { G: g }; if (QUIEN.includes('P')) nuevo.dias[i][c].P = mejor(i, c, g, 'P'); }
    else if (c === 'bol' && nuevo.dias[i].cena?.fuera) nuevo.dias[i][c] = { fuera: true };   // la ensalada va con la cena: si se cena fuera, tampoco
    else nuevo.dias[i][c] = mejor(i, c);
  }
  return nuevo;
}

// ——— Lo que se dicta por el micrófono ———

export const normaliza = s => (s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/[¿?¡!.,;:]/g, ' ').replace(/\s+/g, ' ').trim();

const NUMEROS = { un: 1, una: 1, uno: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, medio: 0.5, media: 0.5 };
const RELLENO = new Set(['de', 'del', 'la', 'el', 'los', 'las', 'paquete', 'paquetes', 'bandeja', 'bandejas', 'bote', 'botes', 'tarrina', 'tarrinas', 'bolsa', 'bolsas', 'kilo', 'kilos', 'mas', 'tambien', 'por', 'favor', 'lista', 'compra', 'a', 'en', 'unos', 'unas', 'algo', 'poco']);
const SINONIMOS = {
  pechuga_pollo: 'pollo pechuga pechugas', aguacate: 'aguacate aguacates palta', noquis: 'noquis noqui gnocchi', yuca: 'yuca mandioca', lima: 'lima limas', pavo_filetes: 'pavo filetes', pavo_lonchas: 'fiambre lonchas jamon york',
  huevos: 'huevo huevos docena', queso_batido: 'queso batido', yogur_proteinas: 'yogur yogures proteinas',
  leche_soja: 'leche soja bebida', platano: 'platano platanos banana bananas', tomate_cherry: 'tomate tomates cherry',
  frutos_rojos: 'frutos rojos', aceite_oliva: 'aceite', claras: 'claras', kefir: 'kefir', avena: 'avena copos',
  pan_integral: 'pan molde', arroz: 'arroz', brotes: 'ensalada lechuga brotes', almendras: 'almendras almendra',
  nueces: 'nueces nuez', salmon: 'salmon', atun_natural: 'atun', entrecot: 'entrecot entrecote', mandarina: 'mandarinas mandarina',
};

function cantidadYResto(s) {
  const p = s.split(' ');
  let n = null;
  if (p.length && (NUMEROS[p[0]] != null || /^\d+([.,]\d+)?$/.test(p[0]))) n = NUMEROS[p[0]] ?? parseFloat(p.shift().replace(',', '.'));
  if (n != null && NUMEROS[p[0]] != null) p.shift();
  return { n, resto: p.join(' ') };
}
const raiz = w => w.replace(/(es|s)$/, '');

// Vocabulario de todos los productos: una palabra que es de otro producto («avena» en «leche de avena») resta,
// para no confundir la leche de avena con la bebida de soja.
let vocab = null, vocabDe = null;
export function buscaProducto(texto, prod) {
  const { n, resto } = cantidadYResto(normaliza(texto));
  const palabras = resto.split(' ').filter(w => w && !RELLENO.has(w)).map(raiz);
  if (!palabras.length) return null;
  if (vocabDe !== prod) { vocabDe = prod; vocab = new Set(Object.entries(prod).flatMap(([k, x]) => (normaliza(x.n) + ' ' + (SINONIMOS[k] || '')).split(' ').map(raiz))); }
  let mejor = null, mejorP = 0;
  for (const [k, x] of Object.entries(prod)) {
    if (x.en_casa) continue;
    const nombre = new Set((normaliza(x.n) + ' ' + (SINONIMOS[k] || '')).split(' ').map(raiz));
    const aciertos = palabras.filter(w => nombre.has(w)).length;
    const ajenas = palabras.filter(w => !nombre.has(w) && vocab.has(w)).length;
    const p = aciertos / palabras.length - 0.3 * ajenas + (SINONIMOS[k] && palabras.every(w => SINONIMOS[k].split(' ').map(raiz).includes(w)) ? 0.5 : 0);
    if (p > mejorP) { mejorP = p; mejor = k; }
  }
  return { texto: resto, n, k: mejorP >= 0.5 ? mejor : null };
}

const DIAS_SEMANA = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'];
function diaDe(t) {
  if (/\bhoy\b/.test(t)) return 'hoy';
  if (/\bpasado manana\b/.test(t)) return '+2';
  if (/\bmanana\b/.test(t)) return '+1';
  const d = DIAS_SEMANA.find(x => new RegExp('\\b' + x + '\\b').test(t));
  return d || null;
}
function comidaDe(t) {
  if (/desayun/.test(t)) return 'desayuno';
  if (/merend|merienda/.test(t)) return 'merienda';
  if (/\bcen(a|o|amos|ar)\b/.test(t)) return 'cena';
  if (/\bcom(ida|o|emos|er)\b|almuerz/.test(t)) return 'comida';
  return null;
}
export const separa = s => s.split(/,| y | e /).map(x => x.trim()).filter(Boolean);

// Productos de una orden («apunta huevos, leche y pan»): se separan sobre el texto original, que conserva comas y tildes.
function itemsDe(texto, m, prod) {
  const nVerbo = m[0].split(' ').length - m[1].split(' ').length;
  const resto = texto.trim().replace(/^[¿¡\s]+/, '').split(/\s+/).slice(nVerbo).join(' ');
  return separa(resto.replace(/[¿?¡!.]/g, ' ')).map(s => { const b = buscaProducto(s, prod); return b && { ...b, original: s.trim() }; }).filter(Boolean);
}

export function interpretar(texto, prod) {
  const t = normaliza(texto);
  if (!t) return { accion: 'nada' };
  let m;
  if ((m = t.match(/^(?:anade|anadir|apunta|apuntar|pon|poner|agrega|agregar|compra|comprar|necesitamos|necesito|quiero|queremos|hay que comprar|falta|faltan)\s+(.+)$/)))
    return { accion: 'anadir', items: itemsDe(texto, m, prod) };
  if ((m = t.match(/^(?:quita|quitar|borra|borrar|elimina|eliminar)\s+(.+)$/)))
    return { accion: 'quitar', items: itemsDe(texto, m, prod) };
  if ((m = t.match(/^(?:ya tenemos|tenemos|todavia hay|aun hay|hay|queda|quedan|nos queda|nos quedan)\s+(.+)$/)) && !/\bque\b/.test(m[1].split(' ')[0]))
    return { accion: 'casa', items: itemsDe(texto, m, prod) };
  if ((m = t.match(/^(?:ya )?(?:hemos comprado|compramos|comprado)\s+(.+)$/)))
    return { accion: 'comprado', items: itemsDe(texto, m, prod) };
  if (/\bfuera\b/.test(t) && /(comemos|cenamos|comer|cenar|desayunamos|salimos)/.test(t))
    return { accion: 'fuera', dia: diaDe(t) || 'hoy', comida: comidaDe(t) || 'cena' };
  if (/^(cambia|cambiar|cambiame|otra|otro|no me apetece|no nos apetece)/.test(t))
    return { accion: 'cambiar', dia: diaDe(t) || 'hoy', comida: comidaDe(t) };
  if (/\bque\b/.test(t) && comidaDe(t))
    return { accion: 'ver', dia: diaDe(t) || 'hoy', comida: comidaDe(t) };
  if (/^(?:nueva receta|receta nueva|anade (?:una |la )?receta|agrega (?:una |la )?receta|apunta (?:una |la )?receta)\b/.test(t)) return { accion: 'receta', texto };
  if (/(escanea|escanear|es bueno|es buena|es malo|es sano|codigo de barras)/.test(t)) return { accion: 'escanear' };
  if (/lista|compra/.test(t)) return { accion: 'ir', a: 'compra' };
  return { accion: 'desconocida', texto };
}

// ——— Recetas propias: de lo que se escribe o se dicta a una receta con gramos ———
// Cada línea es un ingrediente: «150 g de pechuga de pollo», «2 huevos», «media cebolla», «un chorrito de aceite».
// Lo que coincide con un producto de la app entra con sus gramos (para las calorías y la lista); lo demás queda como texto.
const UNIDADES = [
  [/^(kg|kilo|kilos|kilogramos?)$/, 1000], [/^(g|gr|grs|gramos?)$/, 1], [/^(l|litros?)$/, 1000], [/^(ml|mililitros?|cc)$/, 1],
  [/^(cucharadas?|cda|cdas)$/, 15], [/^(cucharaditas?|cdta|cdtas)$/, 5], [/^(tazas?|vasos?)$/, 200], [/^(pizcas?|pellizcos?)$/, 0.5],
  [/^(chorritos?|chorros?)$/, 5], [/^(dientes?)$/, 4], [/^(lonchas?|lonchitas?)$/, 20], [/^(rebanadas?)$/, 30],
  [/^(puñados?|punados?)$/, 25], [/^(latas?|botes?|unidades?|uds?|piezas?|filetes?)$/, 0],
];
const ESCALA_CAT = { 'Carne': 'p', 'Marisco y pescado': 'p', 'Huevos, leche y mantequilla': 'p', 'Charcutería y quesos': 'p', 'Postres y yogures': 'p',
  'Arroz, legumbres y pasta': 'h', 'Panadería y pastelería': 'h', 'Cereales y galletas': 'h', 'Fruta y verdura': 'v', 'Congelados': 'v',
  'Conservas, caldos y cremas': 'v', 'Aperitivos': 'g', 'Aceite, especias y salsas': '1' };
const HIDRATOS_FRESCOS = ['patata', 'boniato', 'platano', 'yuca', 'noquis'];
const PROTEINA_VEGETAL = ['tofu', 'seitan', 'soja_texturizada'];   // van en «Platos preparados» o «Legumbres», pero son la proteína del plato
export const BASICOS = /^(sal|sal fina|sal gorda|agua|hielo|sal y pimienta|cilantro|perejil|albahaca|comino|laurel|tomillo|romero|ajo y perejil)$/;
const LIMPIA = s => s.replace(/\b(al gusto|poco|pizca|pellizco|chorrito|chorro|hojas?|ramitas?|unas?|unos|algo|de|del)\b/g, ' ').replace(/\s+/g, ' ').trim();

export function lineaIngrediente(linea, prod) {
  const original = linea.trim().replace(/^[-•·*\d]+[.)]\s+/, '');
  let t = normaliza(original).replace(/(\d)([a-z])/g, '$1 $2').replace(/(\d+)\s*\/\s*(\d+)/g, (_, a, b) => String(+a / +b));
  if (!t) return null;
  const pal = t.split(' ');
  let n = null, factor = null, i = pal.findIndex(w => NUMEROS[w] != null || /^\d+(\.\d+)?$/.test(w));
  if (i >= 0) {
    n = NUMEROS[pal[i]] ?? parseFloat(pal[i]);
    if (pal[i + 1] === 'y' && pal[i + 2] === 'medio') { n += 0.5; pal.splice(i + 1, 2); }
    const u = UNIDADES.find(([re]) => re.test(pal[i + 1] || ''));
    pal.splice(i, u ? 2 : 1);
    if (u) factor = u[1];
  } else {
    const j = pal.findIndex(w => UNIDADES.some(([re]) => re.test(w)));   // «un chorrito de aceite» ya sale arriba; «pizca de sal» sin número
    if (j >= 0) { factor = UNIDADES.find(([re]) => re.test(pal[j]))[1]; n = 1; pal.splice(j, 1); }
  }
  const resto = pal.join(' ');
  if (BASICOS.test(LIMPIA(resto))) return { texto: original, k: null, basico: true };
  const b = buscaProducto(resto, prod);
  const k = b && b.k, x = k && prod[k];
  if (!x) return { texto: original, k: null };
  let g;
  if (n == null) g = x.despensa ? (k.startsWith('aceite') ? 5 : 1) : x.gud || 100;
  else if (factor) g = n * factor;
  else g = n * (x.gud || (x.util && x.util <= 250 ? x.util : 100));
  const esc = x.despensa ? '1' : HIDRATOS_FRESCOS.includes(k) ? 'h' : PROTEINA_VEGETAL.includes(k) ? 'p' : (ESCALA_CAT[x.cat] || '1');
  return { texto: original, k, g: Math.round(g * 10) / 10, esc, aprox: n == null || (!factor && !x.gud) };
}

export function interpretaReceta(ingTexto, pasosTexto, prod) {
  const lineas = (ingTexto || '').split(/\n/).flatMap(l => l.split(/,|;| y | e (?=[a-z])/i)).map(l => l.trim()).filter(Boolean);
  const detalle = lineas.map(l => lineaIngrediente(l, prod)).filter(Boolean);
  const ing = [], otros = [], basicos = [];
  for (const d of detalle) {
    if (d.basico) { basicos.push(d.texto); continue; }
    if (!d.k) { otros.push(d.texto); continue; }
    const ya = ing.find(i => i[0] === d.k);
    if (ya) ya[1] += d.g; else ing.push([d.k, d.g, d.esc]);
  }
  const pasos = (pasosTexto || '').split(/\n|(?<=[.!])\s+(?=[A-ZÁÉÍÓÚÑ0-9])/).map(p => p.trim().replace(/^\d+[.)]\s*/, '')).filter(p => p.length > 2).map(p => p[0].toUpperCase() + p.slice(1));
  return { ing, otros, basicos, pasos, detalle };
}

const EMOJIS_RECETA = [[/taco/, '🌮'], [/hamburguesa/, '🍔'], [/pizza/, '🍕'], [/sushi|poke/, '🍣'], [/wrap|burrito|fajita/, '🌯'], [/pasta|noqui|espagueti|macarron|fideo|lasana/, '🍝'],
  [/ensalada/, '🥗'], [/tortilla|revuelto/, '🍳'], [/sopa|crema|caldo|guiso|potaje/, '🍲'], [/batido|smoothie/, '🥤'], [/tostada|sandwich|bocadillo/, '🥪'], [/tortita|crepe|pancake/, '🥞'],
  [/pollo|contramuslo/, '🍗'], [/pavo/, '🦃'], [/ternera|entrecot|anojo|filete|hamburguesa/, '🥩'], [/cerdo|lomo|solomillo/, '🍖'],
  [/salmon|merluza|pescado|bacalao|atun/, '🐟'], [/gamba|langostino|marisco/, '🦐'], [/pasta|noqui|espagueti|macarron|fideo|lasana/, '🍝'],
  [/arroz|risotto/, '🍚'], [/ensalada/, '🥗'], [/tortilla|huevo|revuelto/, '🍳'], [/pizza/, '🍕'], [/wrap|burrito|fajita/, '🌯'],
  [/sopa|crema|caldo|lenteja|garbanzo|guiso/, '🍲'], [/batido|smoothie/, '🥤'], [/yogur|queso batido|kefir/, '🥛'], [/tostada|sandwich|pan /, '🥪'],
  [/tortita|crepe|pancake/, '🥞'], [/yuca|patata|boniato/, '🥔'], [/fruta|manzana|platano|fresa/, '🍓'], [/verdura|brocoli|calabacin/, '🥦']];
export const emojiDe = texto => (EMOJIS_RECETA.find(([re]) => re.test(normaliza(texto))) || [null, '🍽️'])[1];

// ——— ¿Es buena compra? Semáforo para vuestro objetivo (perder grasa con mucha proteína) ———
// n: valores por 100 g { kcal, p, hc, az, g, sat, f, sal, nova, nutri, bebida }
export function veredicto(n) {
  let pts = 0; const pros = [], contras = [];
  const kcal = n.kcal ?? (n.p * 4 + n.hc * 4 + n.g * 9);
  const densP = kcal > 0 ? (n.p || 0) * 4 / kcal : 0;
  if (n.bebida) {
    if ((n.az ?? 0) >= 5) { pts -= 3; contras.push('bebida con mucho azúcar'); }
    else if (kcal <= 5) { pts += 1; pros.push('casi sin calorías'); }
  }
  if (densP >= 0.3 && kcal > 20) { pts += 2; pros.push('mucha proteína'); } else if (densP >= 0.2) { pts += 1; pros.push('buena proteína'); }
  const fruto = (n.g || 0) >= 40 && (n.f || 0) >= 5 && (n.az ?? 0) < 10;
  if (n.az != null && !(n.bebida && n.az >= 5)) { if (n.az >= 15) { pts -= 2; contras.push('mucho azúcar'); } else if (n.az >= 7) { pts -= 1; contras.push('bastante azúcar'); } }
  if (n.sat != null) { if (n.sat >= 5) { pts -= 2; contras.push('mucha grasa saturada'); } else if (n.sat >= 2.5) { pts -= 1; contras.push('algo de grasa saturada'); } }
  else if (n.g >= 20) { pts -= 1; contras.push('mucha grasa'); }
  if (kcal >= 400) { pts -= 1; contras.push('muchas calorías: ración pequeña'); } else if (kcal <= 120 && !n.bebida) { pts += 1; pros.push('ligero'); }
  if (densP < 0.1 && kcal > 200 && !n.bebida) contras.push('poca proteína');
  if ((n.f ?? 0) >= 6) { pts += 1; pros.push('mucha fibra'); }
  if ((n.sal ?? 0) >= 1.5) { pts -= 1; contras.push('mucha sal'); }
  if (n.nova === 4) { pts -= 1; contras.push('ultraprocesado'); } else if (n.nova === 1) { pts += 1; pros.push('poco procesado'); }
  const ns = { a: 1, b: 0.5, c: 0, d: -1, e: -2 }[String(n.nutri || '').toLowerCase()];
  if (ns != null) pts += ns;
  if (fruto) { pts = Math.max(pts, -1); pros.unshift('grasas buenas'); const i = contras.indexOf('muchas calorías: ración pequeña'); if (i >= 0) contras[i] = 'ración de 20 g'; }
  const nivel = pts >= 2 ? 'bueno' : pts <= -2 ? 'malo' : 'regular';
  return { nivel, pts, pros, contras, kcal: Math.round(kcal) };
}
export const NIVEL = { bueno: { e: '🟢', t: 'Bueno' }, regular: { e: '🟡', t: 'Regular' }, malo: { e: '🔴', t: 'Mejor no' } };
export const nutrientesDe = x => ({ kcal: x.m[0], p: x.m[1], hc: x.m[2], g: x.m[3], f: x.m[4], az: x.n2?.[0] ?? null, sat: x.n2?.[1] ?? null, sal: x.n2?.[2] ?? null });
export function nutrientesOFF(prod) {
  const n = prod.nutriments || {}, v = k => (n[k + '_100g'] ?? n[k + '_100ml'] ?? null);
  const kcal = v('energy-kcal') ?? (v('energy') != null ? v('energy') / 4.184 : null);
  return { kcal, p: v('proteins') ?? 0, hc: v('carbohydrates') ?? 0, az: v('sugars'), g: v('fat') ?? 0, sat: v('saturated-fat'), f: v('fiber'),
    sal: v('salt'), nova: prod.nova_group ?? null, nutri: prod.nutriscore_grade ?? null,
    bebida: (prod.categories_tags || []).some(c => /beverages|bebidas|drinks/.test(c)) };
}

// ——— Ticket digital de Mercadona (el PDF que llega por correo, o su texto copiado) ———
// Renglones como «2 BEBIDA SOJA 0%  0,75  1,50», «1 PLATANO» + «1,050 kg  2,45 €/kg  2,57» y «TOTAL (€)  72,60».
// Lo que no llega a tener precio (el rótulo «PESCADO», «ENTRADA… SALIDA…») se descarta. También vale si cada dato viene en su propio renglón (así sale al copiar el texto del PDF).
const euro = s => parseFloat(s.replace(/\./g, '').replace(',', '.'));
export function leeTicket(texto) {
  const lineas = (Array.isArray(texto) ? texto : String(texto || '').split(/\r?\n/)).map(l => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const t = { fecha: null, hora: null, total: null, items: [] };
  const cabecera = lineas.findIndex(l => /^descripci[oó]n\b/i.test(l));
  let dentro = cabecera < 0, it = null, esperaTotal = false;
  const cierra = () => {
    if (!it) return;
    const nums = it.nums;
    if (it.kg != null) { it.imp = nums.at(-1) ?? null; it.pu = it.pkg ?? (it.imp != null ? +(it.imp / it.kg).toFixed(2) : null); }
    else if (nums.length >= 2) { it.pu = nums[0]; it.imp = nums.at(-1); }
    else if (nums.length === 1) { it.imp = nums[0]; it.pu = it.n ? +(nums[0] / it.n).toFixed(2) : nums[0]; }
    if (it.imp != null && !/^parking\b/i.test(it.d)) t.items.push({ n: it.n, d: it.d, pu: it.pu ?? null, imp: it.imp, kg: it.kg });
    it = null;
  };
  lineas.forEach((l, i) => {
    let m;
    if (!t.fecha && (m = l.match(/\b(\d{2})\/(\d{2})\/(\d{4})(?:\s+(\d{1,2}:\d{2}))?/))) { t.fecha = `${m[3]}-${m[2]}-${m[1]}`; t.hora = m[4] || null; }
    if (i === cabecera) { dentro = true; return; }
    if (esperaTotal) { if ((m = l.match(/^(-?\d[\d.]*,\d{2})$/))) { t.total = euro(m[1]); esperaTotal = false; } return; }
    if ((m = l.match(/^TOTAL\s*\(€\)\s*(-?\d[\d.]*,\d{2})?$/i))) { cierra(); dentro = false; if (m[1]) t.total = euro(m[1]); else esperaTotal = true; return; }
    if (!dentro) return;
    if ((m = l.match(/^(-?\d{1,3})\s+(.*?\S)((?:\s+-?\d+,\d{2})*)$/))) { cierra(); it = { n: +m[1], d: m[2], nums: (m[3].match(/-?\d+,\d{2}/g) || []).map(euro), kg: null, pkg: null }; return; }
    // En la pescadería el renglón no lleva cantidad: «SEPIA FRESCA» y debajo «0,506 kg  11,95 €/kg  6,05».
    if (!/\d+,\d{2}/.test(l)) { cierra(); it = { n: 1, d: l, nums: [], kg: null, pkg: null }; return; }
    if (!it) return;
    for (const [, kg] of l.matchAll(/(\d+,\d{3})\s*kg\b/gi)) it.kg = euro(kg);
    for (const [, p] of l.matchAll(/(\d+,\d{2})\s*€\s*\/\s*kg/gi)) it.pkg = euro(p);
    const resto = l.replace(/\d+,\d{3}\s*kg\b/gi, ' ').replace(/\d+,\d{2}\s*€\s*\/\s*kg/gi, ' ');
    for (const [, p] of resto.matchAll(/(?:^|\s)(-?\d+,\d{2})(?=\s|$)/g)) it.nums.push(euro(p));
  });
  cierra();
  t.suma = +t.items.reduce((s, x) => s + x.imp, 0).toFixed(2);
  t.cuadra = t.total != null && Math.abs(t.suma - t.total) < 0.02;
  return t;
}

// ¿Cuánto se parece «ANACARDO TOST 0% SAL» a «Anacardo tostado 0% sal añadida Hacendado»? De 0 a 1.
// El ticket abrevia («TOST», «NAT», «S/PIEL», «T.CHERRY»), así que una palabra del ticket vale si empieza igual.
const VACIAS_T = new Set(['de', 'del', 'la', 'el', 'los', 'las', 'en', 'con', 'y', 'a', 'al', 'para', 'hacendado', 'g', 'gr', 'grs', 'kg', 'ml', 'l', 'cl', 'ud', 'uds', 'p', 'pack', 'x']);
const SINONIMOS_T = { noquis: 'gnocchi', noqui: 'gnocchi', ñoquis: 'gnocchi' };
export const palabrasTicket = s => Array.isArray(s) ? s : normaliza(String(s || '').replace(/\bs\/\s*piel\b/gi, ' pelada ').replace(/\b([sc])\//gi, (_, c) => c.toLowerCase() === 's' ? ' sin ' : ' con ').replace(/(\d)\s+%/g, '$1%'))
  .replace(/[\/\-+()'’*]/g, ' ').split(' ').filter(w => w && !VACIAS_T.has(w)).map(w => SINONIMOS_T[w] || w);
const baseT = w => w.replace(/(es|s)$/, '').replace(/[oa]$/, '');
const relT = (t, p) => p === t || (baseT(t).length >= 3 && baseT(p) === baseT(t)) || (t.length >= 3 && p.startsWith(t)) ? 1 : t.length < 3 && /^[a-z]+$/.test(t) && p.startsWith(t) ? 0.5 : 0;
const pesoT = w => /^\d+$/.test(w) ? 0.25 : w.length < 3 && !/%$/.test(w) ? 0.5 : 1;
// Qué parte del renglón del ticket está en el nombre. La primera palabra (lo que es: «NOQUIS de patata», «POLLO 1/4 patatas»)
// cuenta el doble, para que «ÑOQUIS DE PATATA» no se tome por patatas. Las cifras sueltas pesan poco.
function cubreTicket(ts, ps) {
  const cabeza = ts.findIndex(w => !/^\d+$/.test(w));
  let a = 0, t = 0;
  ts.forEach((x, i) => { const w = pesoT(x) * (i === cabeza ? 2 : 1); t += w; a += w * Math.max(0, ...ps.map(p => relT(x, p))); });
  return t ? a / t : 0;
}
// Y al revés: qué parte del nombre sale en el ticket (rel se pregunta desde el ticket).
const cubreNombre = (ts, ps) => { let a = 0, t = 0; for (const p of ps) { const w = pesoT(p); t += w; a += w * Math.max(0, ...ts.map(x => relT(x, p))); } return t ? a / t : 0; };
// El formato distingue productos: «PECHUGA PAVO FILETE» no son lonchas de pechuga de pavo, ni «CHAMPIÑON ENTERO» los laminados.
const FORMATOS = ['filet', 'lonch', 'trocead', 'enter', 'picad', 'molid', 'rallad', 'laminad', 'hamburgues', 'escalop'];
const formatos = ws => new Set(ws.map(baseT).flatMap(b => b.length >= 4 ? FORMATOS.filter(f => f.startsWith(b) || b.startsWith(f)) : []));
export function parecido(ticket, nombre) {
  const ts = palabrasTicket(ticket), ps = palabrasTicket(nombre);
  if (!ts.length || !ps.length) return 0;
  const ct = cubreTicket(ts, ps);
  // Si menos de la mitad del renglón está en el nombre, no es ese producto (sale por debajo de 0,4).
  const p = ct < 0.5 ? 0.8 * ct : 0.8 * ct + 0.2 * cubreNombre(ts, ps);
  const ft = formatos(ts), fp = formatos(ps);
  return ft.size && fp.size && ![...ft].some(f => fp.has(f)) ? p * 0.6 : p;
}

// Qué buscar en Mercadona por cada renglón del ticket: sin las abreviaturas de caja («T.CHERRY», «PI. CALABAZA», «S/SEM», «B. AVENA»)
// ni el formato o el peso («BANDEJA», «1 KG», «500 GR»), que hacían salir pañales de «MANDARINA 1 KG». 5/11/2026.
const ESPECIES_T = ['pavo', 'cerdo', 'vacuno', 'cordero', 'conejo', 'pato', 'salmon', 'atun', 'merluza'];
const ABREV_T = { t: 'tomate', pi: 'pipas', m: 'molde', expr: 'exprimido', tost: 'tostada', deo: 'desodorante', invisibl: 'invisible', lam: 'laminados', grue: 'gruesos', familia: 'familiar',
  fragan: 'fragancia', automa: 'automatico', int: 'integral', integ: 'integral', nat: 'natural', sem: 'semillas', rulito: 'rulo', limp: 'limpiador', amb: 'ambientador', rec: 'recambio', b: 'bebida',
  prote: 'proteinas', palomit: 'palomitas', hierb: 'hierbas', extratierna: 'extra tierna', noquis: 'gnocchi', 'ñoquis': 'gnocchi', ternera: 'vacuno', az: 'azucar', esparrago: 'esparragos' };
export function consultaTicket(d) {
  let s = ' ' + String(d || '').toLowerCase() + ' ';
  s = s.replace(/\bh\.\s*(?=s[aá]ndwich)/g, ' pan ').replace(/\brollos?\s+(?=cocina|hogar)/g, ' papel ').replace(/\bs\/\s*piel\b/g, ' pelada ').replace(/\bs\/\s*s(em)?\b/g, ' sin semillas ').replace(/\bs[\/.]\s*/g, ' sin ').replace(/\bc\/\s*/g, ' con ')
    .replace(/\b\d+(?:[.,]\d+)?\s*(?:kg|gr?s?|ml|cl|l|uds?)\b/g, ' ').replace(/(\S\s+)(bandeja|malla|granel|pack|bolsa)\b/g, '$1').replace(/\b\d+\/\d+\b/g, ' ').replace(/(^|\s)\d+(?=\s)/g, ' ');
  const ws = s.replace(/[.&]/g, ' ').split(/\s+/).filter(Boolean).map(w => ABREV_T[w] ?? w).filter(w => w && w !== 'h').join(' ').split(' ');
  // «FILETE PECHUGA» o «CONTRAMUSLO» sin más es pollo: en el ticket, el pavo y lo demás sí lo dicen.
  if (ws.some(w => /^(pechuga|contramuslo|muslo|alita|jamoncito)/.test(w)) && !ws.some(w => ESPECIES_T.includes(w) || w === 'pollo')) ws.push('pollo');
  return ws.join(' ');
}
// De lo que encuentra Mercadona, cuál es el producto del renglón. hits: [{id, n, precio, ref, cat}].
// 1) mismo precio (o €/kg); 2) sin el precio exacto, el nombre muy parecido y el precio poco distinto (lo que va al peso varía más), o un pack
// de varios (6 bricks a 0,75 = 4,50); 3) si el nombre es casi igual, vale para el nombre, la foto y la sección, no para las cantidades.
// Y siempre: la palabra principal del ticket tiene que ser la del producto («PIÑA S/AZ» no es «Fruta + leche piña y coco»),
// y una carne que el ticket no dice resta («FILETE PECHUGA» es pollo, no pavo).
// estricto: para buscar entre los productos de la app, donde casi nada tiene la palabra del renglón y un precio igual es casualidad.
const PESO_T = /\b(bandeja|malla|granel)\b/i, AL_PESO_T = new Set(['Carne', 'Marisco y pescado', 'Fruta y verdura', 'Charcutería y quesos']);
const NO_CABEZA_T = new Set(['filete', 'filetes', 'mix', 'mezcla']);
// Lo que el producto dice y el ticket no: otra carne, o marinado, empanado… Solo sirve para ordenar, no para descartar.
const SABORES_T = ['marinad', 'adobad', 'empanad', 'rellen', 'barbacoa', 'hierbas', 'picant', 'ajillo', 'kebab'];
function deMas(qs, h) {
  const ps = palabrasTicket(h.n);
  return 0.1 * (ESPECIES_T.concat('pollo').filter(e => ps.includes(e) && !qs.includes(e)).length + SABORES_T.filter(e => ps.some(p => p.startsWith(e)) && !qs.some(w => w.startsWith(e))).length);
}
const precioIgual = (it, h) => it.kg ? h.ref && Math.abs(h.ref - it.pu) < 0.011 : it.pu && Math.abs(h.precio - it.pu) < 0.006;
// ¿La palabra principal del renglón es una de las primeras n del producto? Con generico, «bebida» no cuenta («B. AVENA» es avena).
function cabezaIgual(it, h, n = 2, generico = false) {
  const q = palabrasTicket(consultaTicket(it.d)), c = q.find(w => !/^\d/.test(w) && !NO_CABEZA_T.has(w) && !(generico && w === 'bebida'));
  if (!c) return true;
  const ps = palabrasTicket(h.n).filter(w => !NO_CABEZA_T.has(w)).slice(0, n);
  return ps.some(p => relT(c, p) === 1 || relT(p, c) === 1);
}
// Otro color: «UVA ROJA» no es la uva blanca, ni «ESPARRAGO VERDE» el blanco.
const COLORES_T = ['blanc', 'roj', 'verde', 'negr', 'amarill', 'morad'];
const colores = ws => new Set(COLORES_T.filter(c => ws.some(w => w.startsWith(c))));
function otroColor(qs, h) { const a = colores(qs), b = colores(palabrasTicket(h.n)); return a.size > 0 && b.size > 0 && ![...a].some(c => b.has(c)); }
export function eligeProducto(it, hits, estricto = false) {
  const q = consultaTicket(it.d), qs = palabrasTicket(q);
  const nombre = h => Math.max(parecido(it.d, h.n), parecido(q, h.n));
  hits = hits.filter(h => !otroColor(qs, h));
  // La palabra principal solo manda si algún producto la tiene («FILETE EXTRA-TIERNO» no la tiene en ninguno).
  const conCabeza = estricto || hits.some(h => cabezaIgual(it, h)), cabeza = h => !conCabeza || (estricto ? cabezaIgual(it, h, 3, true) : cabezaIgual(it, h));
  const exactos = hits.filter(h => precioIgual(it, h) && (estricto ? cabeza(h) && nombre(h) >= 0.55 : cabeza(h) || nombre(h) >= 0.25));
  if (exactos.length) { const h = exactos.map(h => ({ h, s: nombre(h) - deMas(qs, h) + (cabezaIgual(it, h) ? 1 : 0) })).sort((a, b) => b.s - a.s)[0].h; return { h, como: 'precio' }; }
  const dif = h => { const p = it.kg ? h.ref : h.precio; return p ? Math.abs(p - it.pu) / p : 1; };
  const pack = h => !it.kg && it.pu > 0 && h.precio > it.pu * 1.5 && Math.abs(h.precio / it.pu - Math.round(h.precio / it.pu)) < 0.02;
  const vale = h => (it.kg || PESO_T.test(it.d)) ? AL_PESO_T.has(h.cat) && (!it.kg || dif(h) <= 0.45) : pack(h) || dif(h) <= (AL_PESO_T.has(h.cat) ? 0.45 : 0.25);
  const conNombre = hits.map(h => ({ h, s: nombre(h), r: nombre(h) - deMas(qs, h) })).filter(x => estricto ? cabezaIgual(it, x.h, 1) : cabeza(x.h));
  const a = conNombre.filter(x => x.s >= 0.75 && vale(x.h)).sort((x, y) => (y.r - dif(y.h) * 0.5) - (x.r - dif(x.h) * 0.5))[0];
  if (a) return { h: a.h, como: 'aprox' };
  const p = conNombre.filter(x => x.s >= 0.9 && !(it.kg && !AL_PESO_T.has(x.h.cat))).sort((x, y) => y.r - x.r)[0];
  return p ? { h: p.h, como: 'parecido' } : null;
}
// La sección de un renglón que no se ha reconocido: los platos del mostrador de «Listo para comer» («POLLO 1/4 PATATAS»,
// «COSTILLAR 1/2 PATATA», «ALBONDIGAS PATATAS»), lo de granel en fruta, carne o pescado; si no, la del primer producto
// con su misma palabra principal, o la del primero.
export function seccionTicket(it, hits) {
  const qs = palabrasTicket(consultaTicket(it.d)); hits = hits.filter(h => !otroColor(qs, h));
  if (/\b1\/[24]\b|\b(albondigas?|costillar|panadera)\b/i.test(normaliza(it.d))) return 'Pizzas y platos preparados';
  if (it.kg || PESO_T.test(it.d)) return hits.find(h => AL_PESO_T.has(h.cat) && cabezaIgual(it, h))?.cat || 'Fruta y verdura';
  return (hits.find(h => cabezaIgual(it, h)) || hits[0])?.cat || null;
}

// Empareja los renglones del ticket con los productos de la lista: el reparto que más se parece en total
// (método húngaro), para que «FILETE PECHUGA» y «PECHUGA PAVO FILETE» no se crucen. puntua(renglón, fila) da de 0 a 1;
// por debajo de «minimo» no se empareja, y uno justo en el mínimo casi no cuenta, para que varios flojos no ganen a pocos seguros.
function asigna(coste) {
  const n = coste.length, INF = 1e9, u = Array(n + 1).fill(0), v = Array(n + 1).fill(0), p = Array(n + 1).fill(0), way = Array(n + 1).fill(0);
  for (let i = 1; i <= n; i++) {
    p[0] = i; let j0 = 0;
    const minv = Array(n + 1).fill(INF), usado = Array(n + 1).fill(false);
    do {
      usado[j0] = true; const i0 = p[j0]; let delta = INF, j1 = 0;
      for (let j = 1; j <= n; j++) if (!usado[j]) {
        const c = coste[i0 - 1][j - 1] - u[i0] - v[j];
        if (c < minv[j]) { minv[j] = c; way[j] = j0; }
        if (minv[j] < delta) { delta = minv[j]; j1 = j; }
      }
      for (let j = 0; j <= n; j++) if (usado[j]) { u[p[j]] += delta; v[j] -= delta; } else minv[j] -= delta;
      j0 = j1;
    } while (p[j0] !== 0);
    do { const j1 = way[j0]; p[j0] = p[j1]; j0 = j1; } while (j0);
  }
  const fila = Array(n).fill(-1);
  for (let j = 1; j <= n; j++) if (p[j]) fila[p[j] - 1] = j - 1;
  return fila;
}
export function cruzaTicket(renglones, filas, puntua, minimo = 0.59) {
  const n = Math.max(renglones.length, filas.length);
  if (!renglones.length || !filas.length) return [];
  const pts = renglones.map(r => filas.map(f => puntua(r, f)));
  const coste = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => i < renglones.length && j < filas.length && pts[i][j] >= minimo ? 1 - (pts[i][j] - minimo) / (1 - minimo) * 0.999 : 1));
  const a = asigna(coste), pares = [];
  for (let i = 0; i < renglones.length; i++) { const j = a[i]; if (j >= 0 && j < filas.length && pts[i][j] >= minimo) pares.push([i, j, pts[i][j]]); }
  return pares;
}

// ——— Sincronización: fusión a tres bandas (base = lo último sincronizado, loc = este móvil, rem = el servidor) ———
// Si solo cambió un lado, gana ese lado. Si cambiaron los dos: objetos por claves; listas de objetos con «id» o de valores
// simples, por unión (respetando lo que uno de los dos borró); lo demás, manda el servidor (lo último que se subió).
const esObj = x => x && typeof x === 'object' && !Array.isArray(x);
export const igual = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b);
export function fusiona(base, loc, rem) {
  if (igual(loc, rem)) return loc;
  if (rem === undefined) return base === undefined || !igual(loc, base) ? loc : undefined;   // añadido aquí, o borrado allí sin tocarlo aquí
  if (loc === undefined) return base === undefined || !igual(rem, base) ? rem : undefined;
  if (base !== undefined && igual(loc, base)) return rem;   // solo cambió el servidor
  if (base !== undefined && igual(rem, base)) return loc;   // solo cambió este móvil
  if (esObj(loc) && esObj(rem)) {
    const b = esObj(base) ? base : {}, out = {};
    for (const k of new Set([...Object.keys(loc), ...Object.keys(rem), ...Object.keys(b)])) {
      const v = fusiona(k in b ? b[k] : undefined, loc[k], rem[k]);
      if (v !== undefined) out[k] = v;
    }
    return out;
  }
  if (Array.isArray(loc) && Array.isArray(rem)) {
    const b = Array.isArray(base) ? base : [], conId = x => esObj(x) && x.id != null;
    if ((loc.length || rem.length) && [...loc, ...rem].every(conId)) {
      const borrados = new Set(b.filter(conId).map(x => x.id).filter(id => !loc.some(x => x.id === id) || !rem.some(x => x.id === id)));
      const out = [], vistos = new Set();
      for (const x of [...rem, ...loc]) {
        if (vistos.has(x.id) || borrados.has(x.id)) continue;
        vistos.add(x.id);
        const o = loc.find(y => y.id === x.id), r = rem.find(y => y.id === x.id);
        out.push(o && r ? fusiona(b.find(y => y.id === x.id), o, r) : x);
      }
      return out;
    }
    if ([...loc, ...rem].every(x => typeof x !== 'object')) {
      const borrados = new Set(b.filter(x => !loc.includes(x) || !rem.includes(x)));
      return [...new Set([...rem, ...loc])].filter(x => !borrados.has(x));
    }
  }
  return rem;
}
