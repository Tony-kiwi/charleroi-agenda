// Relevé quotidien des événements de Charleroi → evenements.json
// Ne garde que des faits (titre, dates, lieu, prix, lien vers l'organisateur). Ni texte ni image des sites.
// node releve.mjs            relevé réel
// DEPOT + GITHUB_TOKEN       lisent aussi les ajouts faits par formulaire (tickets GitHub)
import fs from 'node:fs';
import {pathToFileURL} from 'node:url';

const UA = {'User-Agent': 'CityGuideBuilder/1.0'};
export const LIEUX = [
  // [motif, nom, lat, lon, fiche dans l'application]
  [/palais des beaux[- ]arts|\bpba\b|la hangar/i, 'Palais des Beaux-Arts', 50.413744, 4.442806, 'Q18350783'],
  [/\beden\b/i, 'Eden', 50.41086, 4.44141, 'Q31431808'],
  [/rockerill/i, 'Rockerill', 50.41325, 4.405, 'Q3437935'],
  [/vecteur/i, 'Le Vecteur', 50.406944, 4.443889, 'Q108888743'],
  [/th[ée]âtre de l.ancre|^l.ancre$/i, 'Théâtre de l’Ancre', 50.406603, 4.448925, ''],
  [/d[oô]me|spiroud[oô]me/i, 'Dôme de Charleroi', 50.42403, 4.445929, ''],
  [/mambourg|stade du pays/i, 'Stade du Mambourg', 50.414609, 4.453787, 'Q1147565'],
  [/mus[ée]e de la photo/i, 'Musée de la Photographie', 50.388056, 4.405833, 'Q1955717'],
  [/bps ?22/i, 'BPS22', 50.416403, 4.445864, 'Q2876625'],
  [/mus[ée]e du verre/i, 'Musée du Verre', 50.380637, 4.443418, 'Q891068'],
  [/bois du cazier|au cazier\b/i, 'Bois du Cazier', 50.380556, 4.442778, 'Q891068'],
  [/mus[ée]e des beaux[- ]arts/i, 'Musée des Beaux-Arts', 50.412222, 4.453083, 'Q115773939'],
  [/place verte/i, 'Place Verte', 50.407917, 4.442472, 'Q95946610'],
  [/quai ?10/i, 'Quai10', 50.406306, 4.441139, 'Q47285328'],
  [/saint-christophe/i, 'Église Saint-Christophe', 50.4119, 4.44532, 'Q3581178'],
  [/parc (reine )?astrid/i, 'Parc Reine Astrid', 50.4096, 4.44783, 'Q3363776'],
  [/grand palais|palais des expo|charleroi expo/i, 'Grand Palais', 50.413028, 4.439583, 'Q96209688'],
  [/place vauban|place charles[- ]ii/i, 'Place Vauban', 50.4116, 4.4446, 'Q3389756'],
  [/coliseum/i, 'Le Coliseum', 50.407569, 4.43964, 'Q37940242'],
  [/parking p2\b/i, 'Parking P2, rue de l’Ancre', 50.416262, 4.441467, ''],
  [/place de la digue/i, 'Place de la Digue', 50.4095, 4.43811, 'Q3390356'],
  [/marignan/i, 'Théâtre Marignan', 50.408762, 4.440386, 'o1129264025'],
  [/ruche verri[èe]re/i, 'Ruche verrière', 50.431278, 4.448111, 'Q24170561'],
  [/th[ée]âtre (de )?la ruche|la ruche th/i, 'Théâtre La Ruche', 50.400118, 4.447622, 'o1918229858'],
  [/[ée]curies|charleroi danse/i, 'Les Écuries', 50.411127, 4.452912, ''],
];
export const TYPES = ['concert', 'spectacle', 'cirque', 'expo', 'sport', 'fete', 'enfants', 'autre'];

// ——— outils ———
const ENT = {amp: '&', lt: '<', gt: '>', quot: '"', apos: '’', nbsp: ' ', rsquo: '’', lsquo: '‘', laquo: '«', raquo: '»', ndash: '–', mdash: '—', hellip: '…', eacute: 'é', egrave: 'è', agrave: 'à', Agrave: 'À', Eacute: 'É', ccedil: 'ç', ecirc: 'ê', ocirc: 'ô', euro: '€', shy: ''};
export const texte = h => String(h ?? '').replace(/<[^>]+>/g, ' ').replace(/&#(x?)([\da-f]+);/gi, (_, x, n) => String.fromCodePoint(parseInt(n, x ? 16 : 10))).replace(/&(\w+);/g, (m, n) => ENT[n] ?? m).replace(/[\u00ad\u2060\u200b]/g, '').replace(/[\s\u00a0\u202f]+/g, ' ').trim();
const propre = h => h.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<svg[\s\S]*?<\/svg>|<!--[\s\S]*?-->/g, '').replace(/\s+/g, ' ');
const MOIS = ['jan', 'fev', 'mar', 'avr', 'mai', 'juin', 'juil', 'aou', 'sep', 'oct', 'nov', 'dec'];
const JOURS = ['dim', 'lun', 'mar', 'mer', 'jeu', 'ven', 'sam'];
const plat = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const p2 = n => String(n).padStart(2, '0');
const mois = s => { const q = plat(s).replace(/^fev|^feb/, 'fev'); return MOIS.findIndex(m => q.startsWith(m)); };
const jourSem = j => new Date(j + 'T12:00:00Z').getUTCDay();
export const auj = () => new Intl.DateTimeFormat('sv-SE', {timeZone: 'Europe/Brussels'}).format(new Date());
export const plus = (j, n) => new Date(Date.parse(j + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
// « vendredi 8 janvier 2027 » ou « ven 8 janvier » (année déduite, puis contrôlée avec le jour de la semaine)
export function lireDate(s, ref = auj()) {
  const m = plat(texte(s)).match(/(?:(\w+)\.?\s+)?(\d{1,2})(?:er)?\s+([a-z]+)\.?(?:\s+(\d{4}))?/); if (!m) return null;
  const mo = mois(m[3]); if (mo < 0) return null;
  const y0 = +ref.slice(0, 4), ans = m[4] ? [+m[4]] : [y0, y0 + 1, y0 - 1], js = m[1] ? JOURS.findIndex(j => m[1].startsWith(j) || j.startsWith(m[1])) : -1;
  for (const y of ans) { const d = `${y}-${p2(mo + 1)}-${p2(m[2])}`; if (isNaN(Date.parse(d))) continue; if (js >= 0 && jourSem(d) !== js) continue; if (!m[4] && d < plus(ref, -45)) continue; return d; }
  return null;
}
export const lireHeure = s => { const m = texte(s).match(/\b([01]?\d|2[0-3])\s*[:hH.]\s*([0-5]\d)?\b/); return m ? `${p2(m[1])}:${m[2] || '00'}` : null; };
const ou = s => { const l = LIEUX.find(x => x[0].test(s)); return l ? {lieu: l[1], lat: l[2], lon: l[3], ...(l[4] ? {lid: l[4]} : {})} : {}; };
export function genre(s) {
  const t = plat(s);
  if (/cirque|circassien/.test(t)) return 'cirque';
  if (/basket|football|\bmatch\b|tournoi|jogging|marathon|course a pied|competition|course du|\bmiles\b|cyclis|\bvs\b/.test(t)) return 'sport';
  if (/\bexpo|vernissage/.test(t)) return 'expo';
  if (/\bmarches?\b|folklor|festivite|cavalcade|ducasse|napoleonien|brocante|foire|carnaval|village de noel|patinoire|fetes? de|kermesse|cortege|madeleine|quartier d.ete/.test(t)) return 'fete';
  if (/jeune public|enfant|atelier|jouets|ludique/.test(t)) return 'enfants';
  if (/concert|musique|musical|symphon|\bdj\b|rock|jazz|dub|lyrique|opera|classique|chanson|orgue|rhapsody/.test(t)) return 'concert';
  if (/theatre|danse|ballet|humour|spectacle|cabaret|performance|impro|slam|\bconte|magie|festival/.test(t)) return 'spectacle';
  return 'autre';
}
const chercher = async (u, json) => {
  const lire = () => fetch(u, {headers: UA, signal: AbortSignal.timeout(30000)});
  // une seule nouvelle tentative, et seulement si la connexion a été coupée ; un refus du site est respecté
  const r = await lire().catch(async () => { await attendre(12000); return lire(); }).catch(e => { throw Error(`${e.cause?.code || e.name} ${new URL(u).hostname}`); });
  if (!r.ok) throw Error(`${r.status} ${u}`);
  return json ? r.json() : r.text();
};
const attendre = ms => new Promise(f => setTimeout(f, ms));

const PARC = [50.408081, 4.446468]; // Quai10 côté Parc, rue de Montigny
// Charleroi et les communes voisines
const AUTOUR = /charleroi|jumet|gosselies|gilly|marchienne|marcinelle|monceau|montignies|couillet|ransart|roux|dampremy|lodelinsart|goutroux|mont-sur-marchienne|chatelet|chatelineau|bouffioulx|fleurus|aiseau|gerpinnes|acoz|ham-sur-heure|thuin|courcelles|souvret|trazegnies|farciennes|fontaine-l|montigny|pont-a-celles|liberchies|bons villers/;
// ——— lecture de chaque site (fonctions pures : du HTML vers des événements) ———
export const LIRE = {
  pba(h) {
    const o = []; h = propre(h);
    for (const s of h.split(/(?=<div[^>]*data-section="[a-z]{3}-\d{4}")/).slice(1)) {
      const an = s.match(/data-section="[a-z]{3}-(\d{4})"/)[1];
      for (const c of s.split(/<div\s[^>]*class="agenda-card agenda-grid/).slice(1)) {
        const du = lireDate((c.match(/agenda-card__date[^>]*>([\s\S]*?)<\/div>/) || [])[1] + ' ' + an), nom = texte((c.match(/agenda-card__content__title[^>]*>([\s\S]*?)<\/h2>/) || [])[1]), url = (c.match(/agenda-card__link"\s+href="([^"]+)"/) || [])[1];
        if (!du || !nom) continue;
        const cat = texte((c.match(/agenda-card__tags__categories[^>]*>([\s\S]*?)<\/div>/) || [])[1]);
        const rangs = [...c.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].map(r => [...r[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map(x => texte(x[1]))).filter(r => r.length);
        const cel = (rangs[0] || []).slice(1), tarif = cel.find(x => /€|gratuit/i.test(x)) || '', salle = cel.find(x => x && x !== tarif && !/^dès |\bans$/i.test(x)) || '', ext = ou(salle), hors = /hors les murs/i.test(cat) && !ext.lieu;
        o.push({nom, du, h: lireHeure(rangs[0]?.[0] || ''), ...(ext.lieu ? ext : hors ? {lieu: salle || 'Hors les murs, voir le site'} : ou('pba')), ...(salle && !ext.lieu && !hors ? {salle} : {}), prix: tarif, url, type: genre(cat + ' ' + nom), complet: /ticket[^>]*is-disabled[\s\S]{0,300}Complet/.test(c)});
      }
    }
    return o;
  },
  eden(h) {
    return propre(h).split(/<article\s/).slice(1).map(c => {
      const t = c.match(/event-card__title[^>]*>\s*<a href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/); if (!t) return null;
      const tags = [...c.matchAll(/class="tag">([^<]*)/g)].map(x => texte(x[1])).join(' '), hors = /hors les murs/i.test(tags), nom = texte(t[2]);
      const l = hors ? ou(nom) : ou('eden');
      return {nom, du: lireDate((c.match(/event-card__date"[^>]*>([\s\S]*?)<\/span>/) || [])[1] || ''), h: lireHeure((c.match(/event-card__time"[^>]*>([\s\S]*?)<\/span>/) || [])[1] || ''), ...(l.lieu ? l : {lieu: 'Hors les murs, voir le site'}), url: t[1], type: genre(tags + ' ' + nom)};
    }).filter(e => e?.du);
  },
  vecteur(h) {
    return propre(h).split(/<div class="event-card/).slice(1).map(c => {
      const t = c.match(/<h2>\s*<a href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/); if (!t) return null;
      const cat = texte((c.match(/class="category">([\s\S]*?)<\/div>/) || [])[1]), nom = texte(t[2]), hors = /hors les murs/i.test(cat);
      return {nom, du: lireDate((c.match(/class="date">([\s\S]*?)<\/span>/) || [])[1] || ''), h: lireHeure((c.match(/class="heure">([\s\S]*?)<\/span>/) || [])[1] || ''), ...(hors ? {lieu: 'Hors les murs, voir le site'} : ou('vecteur')), url: t[1], type: genre(cat + ' ' + nom)};
    }).filter(e => e?.du);
  },
  ancre(h) {
    return propre(h).split(/<li class="showCard \|/).slice(1).map(c => {
      const t = c.match(/showCard__title[^>]*>\s*<a href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/), d = [...c.matchAll(/<time datetime="(\d{4}-\d\d-\d\d)"/g)].map(x => x[1]); if (!t || !d.length) return null;
      const cat = [...c.matchAll(/showCard__typePill[^>]*>([^<]*)/g)].map(x => texte(x[1])).join(' ');
      return {nom: texte(t[2]), du: d[0], au: d.at(-1), ...ou('l’ancre'), url: t[1], type: genre(cat + ' spectacle')};
    }).filter(Boolean);
  },
  rockerill(h) {
    const o = [];
    for (const m of h.matchAll(/<script[^>]+ld\+json[^>]*>([\s\S]*?)<\/script>/g)) {
      let j; try { j = JSON.parse(m[1]); } catch { continue; }
      for (const x of j.itemListElement || []) {
        const e = x.item; if (e?.['@type'] !== 'Event' || /Cancelled|Postponed/.test(e.eventStatus || '')) continue;
        const f = [].concat(e.offers || [])[0];
        o.push({nom: texte(e.name), du: e.startDate.slice(0, 10), au: (e.endDate || e.startDate).slice(0, 10), h: lireHeure(e.startDate.slice(11)), ...ou('rockerill'), prix: f?.price != null ? (+f.price ? `${f.price} €` : 'Gratuit') : '', url: e.url, type: 'concert', complet: /SoldOut/.test(f?.availability || '')});
      }
    }
    return o;
  },
  dome(h) {
    const t = texte(propre(h)), J = '(?:lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)', re = new RegExp(`(${J} \\d{1,2}(?:er)? [a-zéûôA-Z]+ \\d{4}) (.+?)(?= ${J} \\d{1,2}(?:er)? [a-zéûôA-Z]+ \\d{4} | bottom of page|$)`, 'gi');
    return [...t.matchAll(re)].map(m => {
      const nom = m[2].split(/ (?:Tickets?|Complet|Sold ?out|Plus d.infos|Info)(?= |$)/i)[0].trim(), sport = / vs /i.test(nom);
      return {nom, du: lireDate(m[1]), ...ou('dôme'), url: 'https://www.dome.be/agenda', type: sport ? 'sport' : genre(nom) === 'autre' ? 'spectacle' : genre(nom), complet: /^ ?(Complet|Sold ?out)/i.test(m[2].slice(nom.length))};
    }).filter(e => e.du && e.nom.length > 1 && e.nom.length < 140);
  },
  sporting(j) {
    // seulement l'équipe première, à domicile ; 00:00 à 02:00 veut dire « heure pas encore fixée »
    return j.filter(x => x.acf?.match_home === 'home' && /^\d{4}-\d\d-\d\d$/.test(x.acf.match_date) && /Pays de Charleroi|Mambourg/i.test(x.acf.stade_match || '') && !/Charleroi II\b|U\d\d|fémin/i.test(texte(x.title.rendered))).map(x => {
      const h = lireHeure(x.acf.match_time || ''), fixe = h && h > '09:00';
      return {nom: texte(x.title.rendered), du: x.acf.match_date, h: fixe ? h : null, ...ou('mambourg'), url: x.link, type: 'sport', ...(fixe ? {} : {note: 'Heure et jour encore à confirmer par la ligue.'})};
    });
  },
  quai10(h) {
    return propre(h).split(/<li class="eventCard/).slice(1).map(c => {
      c = c.split('</article>')[0];
      const t = c.match(/eventCard__link[^>]*?href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/), d = [...c.matchAll(/<time datetime="(\d{4}-\d\d-\d\d)/g)].map(x => x[1]); if (!t || !d.length) return null;
      const nom = texte(t[2]), parc = /Côté Parc/.test(c);
      return {nom: /cin[ée]/i.test(nom) ? nom : 'Cinéma : ' + nom, du: d[0], au: d.at(-1), ...(parc ? {lieu: 'Quai10, côté Parc', lat: PARC[0], lon: PARC[1]} : ou('quai10')), url: t[1], type: /tout-petits|bébé|enfant|famil/i.test(nom) ? 'enfants' : genre(nom)};
    }).filter(Boolean);
  },
  bps22(h) {
    return propre(h).split(/(?=<a href="[^"]+" class="card card--exhibitions")/).slice(1).map(c => {
      const d = [...c.matchAll(/<time datetime="(\d{4}-\d\d-\d\d)/g)].map(x => x[1]).slice(0, 2), a = texte((c.match(/<h2[^>]*>([\s\S]*?)<\/h2>/) || [])[1]), b = texte((c.match(/<\/h2>\s*<p[^>]*>([\s\S]*?)<\/p>/) || [])[1]);
      return a && d.length ? {nom: 'Exposition : ' + a + (b ? ' — ' + b : ''), du: d[0], au: d.at(-1), ...ou('bps22'), url: c.match(/href="([^"]+)"/)[1], type: 'expo'} : null;
    }).filter(Boolean);
  },
  photo(h) {
    return propre(h).split(/<article class="(?:NewsSummary|itemCard)/).slice(1).map(c => {
      const d = [...c.matchAll(/(\d\d)\.(\d\d)\.(\d\d)\b/g)].slice(0, 2).map(x => `20${x[3]}-${x[2]}-${x[1]}`), t = c.match(/<h[35]>([\s\S]*?)<\/h[35]>/), u = c.match(/https:\/\/www\.museephoto\.be\/news\/[^"']+/);
      return t && d.length === 2 ? {nom: 'Exposition : ' + texte(t[1]), du: d[0], au: d[1], ...ou('musée de la photo'), url: u?.[0], type: 'expo'} : null;
    }).filter(Boolean);
  },
  marignan(h) {
    return propre(h).split('<div class="etn-event-item">').slice(1).map(c => {
      const t = c.match(/etn-event-title"><a href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/), d = [...((c.match(/etn-event-date">([\s\S]*?)<\/div>/) || [])[1] || '').matchAll(/(\d\d)\/(\d\d)\/(\d{4})/g)].map(x => `${x[3]}-${x[2]}-${x[1]}`); if (!t || !d.length) return null;
      const nom = texte(t[2]), m = MOIS.findIndex((x, i) => new RegExp('\\b' + ['janvier', 'fevrier', 'mars', 'avril', 'mai', 'juin', 'juillet', 'aout', 'septembre', 'octobre', 'novembre', 'decembre'][i] + '\\b').test(plat(nom)));
      // doublons de travail du site, et titres dont le mois contredit la date
      if (/copy$|notre saison/i.test(nom) || m >= 0 && m + 1 !== +d[0].slice(5, 7)) return null;
      const g = genre(texte((c.match(/etn-event-category">([\s\S]*?)<\/div>/) || [])[1]) + ' ' + nom);
      return {nom, du: d[0], au: d.at(-1), ...ou('marignan'), url: t[1], type: ['concert', 'enfants'].includes(g) ? g : 'spectacle'};
    }).filter(Boolean);
  },
  musees(h) {
    return propre(h).split(/<article\s/).slice(1).map(c => {
      const t = c.match(/entry-title"[^>]*><a href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/), r = texte((c.match(/entry-summary[^>]*>([\s\S]*?)<\/div>/) || [])[1]), d = r.match(/^\D{0,12}(\d\d)\/(\d\d)\/(\d{4})/); if (!t || !d) return null;
      const l = ou(r.slice(0, 160)), cat = texte((c.match(/category-links[^>]*>([\s\S]*?)<\/span>/) || [])[1]);
      return {nom: texte(t[2]), du: `${d[3]}-${d[2]}-${d[1]}`, h: lireHeure(r.slice(d[0].length, 60)), ...(l.lieu ? l : {lieu: 'Musées de la Ville'}), url: t[1], type: genre(cat + ' ' + texte(t[2]))};
    }).filter(Boolean);
  },
  cazier(h) {
    return propre(h).split(/<li class="col-md-4 col-sm-6 grid-item/).slice(1).map(c => {
      const t = c.match(/<h3><a href="([^"]+event_date=(\d{4}-\d\d-\d\d))"[^>]*>([\s\S]*?)<\/a>/), q = texte((c.match(/grid-item-meta alt">([\s\S]*?)<p>/) || [])[1]), m = q.match(/(\d{1,2}):(\d\d) (am|pm)/); if (!t) return null;
      // les activités permanentes y sont inscrites chaque jour : ce ne sont pas des événements
      if (/all day/i.test(q) || !m || /12:00 am - 12:00 am/.test(q)) return null;
      const nom = texte(t[3]), j = nom.match(/le (\d\d)\/(\d\d)/); if (j && t[2].slice(5) !== `${j[2]}-${j[1]}`) return null;
      return {nom: nom.replace(/^(SPECTACLE|CINEMINE) – /, ''), du: t[2], h: `${p2(+m[1] % 12 + (m[3] === 'pm' ? 12 : 0))}:${m[2]}`, ...ou('bois du cazier'), url: t[1], type: genre(nom)};
    }).filter(Boolean);
  },
  danse(h) {
    return propre(h).split('<div class="views-row">').slice(1).filter(c => c.includes('/fr/ville/charleroi')).flatMap(c => {
      const t = c.match(/<div class="event">\s*<a href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/), cat = texte((c.match(/field-discipline[^>]*>([\s\S]*?)<\/a>/) || [])[1]); if (!t || /cours|formation/i.test(cat)) return [];
      const qui = texte((t[2].match(/class="artist">([\s\S]*?)<\/div>/) || [])[1]), quoi = texte((t[2].match(/class="show">([\s\S]*?)<\/div>/) || [])[1]), l = ou(texte((c.match(/field-lieu[^>]*>([^<]*)/) || [])[1]));
      return [...c.matchAll(/datetime="(\d{4}-\d\d-\d\d)T(\d\d:\d\d)/g)].map(d => ({nom: quoi + (qui ? ' — ' + qui : ''), du: d[1], h: d[2], ...(l.lieu ? l : ou('charleroi danse')), url: 'https://charleroi-danse.be' + t[1], type: 'spectacle'}));
    }).filter(e => e.nom);
  },
  tourisme(h) {
    return propre(h).split(/<li class="[^"]*evenement">/).slice(1).map(c => {
      const f = r => texte((c.match(r) || [])[1]), q = f(/class="date">([^<]*)/), com = f(/locality">([^<]*)/), tt = f(/<h2>([\s\S]*?)<\/h2>/); if (!tt || !AUTOUR.test(plat(com))) return null;
      const b = tt.split(' | '), nom = b.length > 1 && plat(b[1]) !== plat(com) ? b[1] : b[0], expo = genre(tt) === 'expo', url = (c.match(/--link" href="([^"]*)/) || [])[1];
      const D = [...q.matchAll(/(\d{1,2})(?:er)?(?: (?!au\b)([a-zéû]+))?(?: (\d{4}))?/g)].map(x => [x[1], x[2], x[3]]), fin = D.at(-1), p = {nom: (expo && !/expo/i.test(nom) ? 'Exposition : ' : '') + nom, url, type: genre(tt)}, l = ou(tt);
      if (/^(le|du) /i.test(q) && fin?.[2]) { // jours connus
        const deb = [D[0][0], D[0][1] || fin[1], D[0][2] || fin[2]], j = x => `${x[2]}-${p2(mois(x[1]) + 1)}-${p2(x[0])}`;
        return {...p, du: j(deb), au: j(fin), ...(l.lieu ? l : {lieu: com})};
      }
      const m = q.match(/^([a-zéû]+) (\d{4})$/i); if (!m || mois(m[1]) < 0) return null; // seul le mois est annoncé
      const n = mois(m[1]) + 1, dernier = new Date(Date.UTC(+m[2], n, 0)).getUTCDate();
      return {...p, nom: `${p.nom} (${m[1]}, jour à confirmer)`, du: `${m[2]}-${p2(n)}-01`, au: `${m[2]}-${p2(n)}-${dernier}`, lieu: l.lieu || com, note: 'Seul le mois est annoncé : le jour exact n’est pas encore connu.'};
    }).filter(Boolean);
  },
  ville(h) {
    const o = [];
    for (const m of propre(h).matchAll(/<a[^>]+href="(https:\/\/www\.charleroi\.be\/agenda\/[^"\/]+)"[^>]*>((?:(?!<\/a>)[\s\S])*?<h3[\s\S]*?)<\/a>/g)) {
      const d = [...m[2].matchAll(/Date de (?:début|fin) : (\d\d)\.(\d\d)\.(\d{4})/g)].map(x => `${x[3]}-${x[2]}-${x[1]}`); if (!d.length) continue;
      const nom = texte((m[2].match(/<h3[^>]*>([\s\S]*?)<\/h3>/) || [])[1]), tags = [...m[2].matchAll(/<li[^>]*>([^<]*)<\/li>/g)].map(x => texte(x[1])).filter(Boolean);
      const l = ou(nom), g = genre(nom);
      o.push({nom: nom.replace(/^\[(expo(sition)?)\]\s*/i, 'Exposition : '), du: d[0], au: d.at(-1), ...(l.lieu ? l : {lieu: tags[0] || 'Charleroi'}), url: m[1], type: g === 'autre' ? genre(tags.join(' ')) : g});
    }
    return o;
  },
};
// bloc pratique d'une fiche de la Ville : dates, heures, commune, lieu, adresse, rubrique
export function ficheVille(h, e = {}) {
  const n = (propre(h).split('<h1')[1] || '').split('</nav>')[0].split('Ajouter au calendrier')[0], S = n.replace(/<[^>]+>/g, '¦').split('¦').map(texte).filter(x => x && x !== '→' && x !== '>').slice(1);
  const r = {}, i = S.findIndex(x => /\b60[0-6]\d\b/.test(x)), hs = S.find(x => /^(de|à|dès|le)?\s*\d{1,2}\s*h/i.test(x)); if (hs) r.h = lireHeure(hs);
  const utile = S.filter(x => !/^\d\d\.\d\d/.test(x) && x !== hs), l = ou(utile.filter(x => x.length < 90 && !/ouverture|commenc|nocturne/i.test(x)).join(' ¦ '));
  if (l.lieu) Object.assign(r, l);
  else if (i >= 0) { r.adresse = S[i]; r.lieu = S[i - 1] && S[i - 1].length < 70 && !/^\d|^De /.test(S[i - 1]) ? S[i - 1] : S[i]; }
  // « Carnaval 2027 — Mardi 09 février » : le jour du titre l'emporte sur la période d'affichage
  const j = lireDate((e.nom || '').match(/(lun|mar|mer|jeu|ven|sam|dim)\w* \d{1,2} [a-zéû]+/i)?.[0] || '', e.du); if (j && e.au && j > e.du && j <= e.au) { r.du = j; r.au = j; }
  return r;
}
export const NOMS = {quai10: 'Quai10', bps22: 'BPS22', photo: 'Musée de la Photographie', marignan: 'Théâtre Marignan', musees: 'Musées de la Ville', cazier: 'Bois du Cazier', danse: 'Charleroi danse', tourisme: 'VISITWallonia', ville: 'Ville de Charleroi', pba: 'Palais des Beaux-Arts', eden: 'Eden', rockerill: 'Rockerill', vecteur: 'Le Vecteur', ancre: 'Théâtre de l’Ancre', dome: 'Dôme de Charleroi', sporting: 'Sporting de Charleroi', ajouts: 'Ajouts'};

// ——— visites des sites ———
const SOURCES = {
  pba: async () => LIRE.pba(await chercher('https://www.pba.be/agenda/')),
  rockerill: async () => LIRE.rockerill(await chercher('https://www.rockerill.com/')),
  vecteur: async () => LIRE.vecteur(await chercher('https://www.vecteur.be/agenda/')),
  dome: async () => LIRE.dome(await chercher('https://www.dome.be/agenda')),
  sporting: async () => LIRE.sporting(await chercher('https://www.sporting-charleroi.be/wp-json/wp/v2/calendrier?per_page=60&_fields=link,title,acf', true)),
  quai10: async () => LIRE.quai10(await chercher('https://www.quai10.be/cinema/agenda')),
  bps22: async () => LIRE.bps22(await chercher('https://www.bps22.be/fr/expositions')),
  photo: async () => { const a = LIRE.photo(await chercher('https://www.museephoto.be/fr/expositions/ExposTemporaires-fr.html')); await attendre(800); return [...a, ...LIRE.photo(await chercher('https://www.museephoto.be/fr/expositions/ExposFutures-fr.html').catch(() => ''))]; },
  marignan: async () => LIRE.marignan(await chercher('https://www.theatremarignan.be/spectacles/')),
  musees: async () => LIRE.musees(await chercher('https://charleroi-museum.be/category/agenda-fr/')),
  cazier: async () => LIRE.cazier(await chercher('https://www.leboisducazier.be/evenements/')),
  danse: async () => LIRE.danse(await chercher('https://charleroi-danse.be/fr/agenda')),
  tourisme: async () => { // dix secondes entre deux pages, comme demandé
    const o = [];
    for (let k = 0; k < 9; k++) { if (k) await attendre(10500); const l = LIRE.tourisme(await chercher('https://visitwallonia.be/fr-be/3/ou-aller/villes-wallonnes/charleroi/grands-evenements' + (k ? '?page=' + k : '')).catch(e => { if (!k) throw e; return ''; })), brut = l.length; o.push(...l); if (!brut) break; }
    return o;
  },
  ancre: async () => { const a = +auj().slice(0, 4), s = +auj().slice(5, 7) >= 7 ? a : a - 1; return LIRE.ancre(await chercher(`https://www.ancre.be/saisons/${s}-${s + 1}`)); },
  eden: async () => { // le site demande dix secondes entre deux pages
    const o = [], [a, m] = auj().split('-').map(Number);
    for (let i = 0; i < 4; i++) { if (i) await attendre(10500); const d = new Date(Date.UTC(a, m - 1 + i, 1)); o.push(...LIRE.eden(await chercher(`https://eden-charleroi.be/programme/${d.getUTCFullYear()}/${p2(d.getUTCMonth() + 1)}/`).catch(e => { if (!i) throw e; return ''; }))); }
    return o;
  },
  ville: async () => {
    const o = [], vus = new Set();
    for (let k = 1; k < 7; k++) { const l = LIRE.ville(await chercher('https://www.charleroi.be/agenda' + (k > 1 ? '/page/' + k : '')).catch(e => { if (k < 2) throw e; return ''; })).filter(e => !vus.has(e.url)); if (!l.length) break; l.forEach(e => vus.add(e.url)); o.push(...l); await attendre(800); }
    // la fiche précise l'heure et l'adresse
    for (const e of o.slice(0, 40)) { Object.assign(e, ficheVille(await chercher(e.url).catch(() => ''), e)); await attendre(500); }
    return o;
  },
};

// ——— ajouts par formulaire GitHub : seuls ceux du propriétaire et de ses collaborateurs comptent ———
export function lireTicket(x, ref = auj()) {
  if (x.pull_request || !['OWNER', 'MEMBER', 'COLLABORATOR'].includes(x.author_association)) return null;
  const c = {}; for (const m of (x.body || '').matchAll(/### ([^\n]+)\n+([\s\S]*?)(?=\n### |$)/g)) c[plat(m[1]).trim()] = m[2].trim().replace(/^_No response_$/, '');
  const v = k => c[Object.keys(c).find(q => q.startsWith(k))] || '';
  const jour = s => { const a = s.match(/(\d{4})-(\d\d)-(\d\d)/), b = s.match(/(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4})/); return a ? a[0] : b ? `${b[3]}-${p2(b[2])}-${p2(b[1])}` : lireDate(s, ref); };
  const du = jour(v('premier jour')), nom = texte(v('nom')); if (!du || !nom) return null;
  const lieu = texte(v('lieu')), g = v('position').match(/(5\d\.\d+)\s*[,; ]\s*(4\.\d+)/), l = ou(lieu), url = v('lien').match(/https?:\/\/\S+/)?.[0] || '';
  return {nom, du, au: jour(v('dernier jour')) || du, h: lireHeure(v('heure')), ...l, ...(l.lat ? {} : {adresse: lieu}), lieu: lieu || l.lieu || 'Charleroi', ...(g ? {lat: +g[1], lon: +g[2]} : {}), prix: texte(v('prix')), url, type: TYPES.find(t => plat(v('type')).startsWith(t.slice(0, 4))) || genre(nom)};
}
async function ajouts() {
  if (!process.env.DEPOT) return [];
  const r = await fetch(`https://api.github.com/repos/${process.env.DEPOT}/issues?state=open&labels=evenement&per_page=100`, {headers: {...UA, Accept: 'application/vnd.github+json', ...(process.env.GITHUB_TOKEN ? {Authorization: `Bearer ${process.env.GITHUB_TOKEN}`} : {})}});
  if (!r.ok) throw Error('tickets ' + r.status);
  return (await r.json()).map(x => lireTicket(x)).filter(Boolean);
}

// ——— mise en commun ———
const code = s => { let h = 5381; for (const c of s) h = (h * 33 ^ c.codePointAt(0)) >>> 0; return h.toString(36); };
const mots = s => new Set(plat(s).replace(/[^a-z0-9 ]/g, ' ').split(' ').filter(m => m.length > 3));
// adresses inconnues : situées une fois par OpenStreetMap (Nominatim), puis gardées dans evenements.json
async function situer(l, geo) {
  for (const e of l) if (e.lat == null && e.adresse) {
    if (!(e.adresse in geo)) {
      await attendre(1200);
      try { const r = await chercher('https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=be&viewbox=4.33,50.50,4.55,50.33&bounded=1&q=' + encodeURIComponent(e.adresse.replace(/^.*?—\s*/, '').replace(/^.*?, (?=Pl\.|Place|Rue|Bou|Av)/, '')), true); geo[e.adresse] = r[0] ? [+(+r[0].lat).toFixed(6), +(+r[0].lon).toFixed(6)] : null; } catch { continue; }
    }
    if (geo[e.adresse]) [e.lat, e.lon] = geo[e.adresse];
  }
}
const pareil = (a, b) => { const x = mots(a), y = mots(b), n = [...x].filter(m => y.has(m)).length; return n / Math.max(1, Math.min(x.size, y.size)) >= .6; };
export function rassembler(brut, ref = auj()) {
  const o = [];
  for (const [src, l] of Object.entries(brut)) for (const e of l) {
    const au = e.au && e.au >= e.du ? e.au : e.du; if (au < ref || e.du > plus(ref, 400)) continue;
    const x = {id: code(src + e.nom + e.du + (e.h || '')), nom: e.nom.slice(0, 140), du: e.du, ...(au !== e.du ? {au} : {}), ...(e.h ? {h: e.h} : {}), lieu: e.lieu, ...(e.salle ? {salle: e.salle} : {}), ...(e.lat ? {lat: e.lat, lon: e.lon} : {}), ...(e.lid ? {lid: e.lid} : {}), type: e.type, ...(e.prix ? {prix: e.prix.slice(0, 40)} : {}), ...(/^https?:/.test(e.url || '') ? {url: e.url} : {}), ...(e.complet ? {complet: 1} : {}), ...(e.note ? {note: e.note} : {}), src};
    // ces deux sources reprennent des événements des salles : on les réunit même si le lieu est écrit autrement
    const reprise = ['tourisme', 'cazier'].includes(src) && o.find(y => y.du === x.du && (pareil(y.nom, x.nom) || /carnaval/i.test(y.nom) && /carnaval/i.test(x.nom)));
    if (reprise) { if (src === 'cazier') Object.assign(reprise, {lieu: x.lieu, lat: x.lat, lon: x.lon, lid: x.lid}); for (const k in x) if (k !== 'au') reprise[k] ??= x[k]; continue; }
    // même spectacle annoncé par deux salles, à une heure près au plus
    const mn = h => +h.slice(0, 2) * 60 + +h.slice(3), deux = o.find(y => y.src !== src && y.du === x.du && !y.au && !x.au && y.h && x.h && Math.abs(mn(y.h) - mn(x.h)) <= 60 && (y.lieu === x.lieu || y.lat == null || x.lat == null) && pareil(y.nom, x.nom));
    if (deux) { if (deux.lat == null && x.lat != null) Object.assign(deux, {lieu: x.lieu, lat: x.lat, lon: x.lon, lid: x.lid}); if (deux.h !== x.h) deux.note ??= `L’heure diffère selon les sites (${[deux.h, x.h].sort().join(' ou ')}) : à vérifier.`; for (const k in x) deux[k] ??= x[k]; continue; }
    const d = o.find(y => y.id === x.id || y.du === x.du && (y.au || y.du) === (x.au || x.du) && y.lieu === x.lieu && (!y.h || !x.h || y.h === x.h) && pareil(y.nom, x.nom));
    if (d) { for (const k in x) d[k] ??= x[k]; continue; }
    o.push(x);
  }
  return o.sort((a, b) => a.du.localeCompare(b.du) || (a.h || '99').localeCompare(b.h || '99') || a.nom.localeCompare(b.nom));
}
// une source en panne ou soudain vide garde ses événements précédents
export function secours(avant, src, neufs, erreur) {
  const vieux = (avant?.ev || []).filter(e => e.src === src), s = avant?.sources?.[src];
  if (!erreur && (neufs.length || src === 'ajouts')) return {l: neufs, etat: {ok: true, le: auj(), n: neufs.length}};
  return {l: vieux, etat: {ok: false, le: s?.le || null, n: vieux.length, pb: String(erreur || 'aucun événement lu').slice(0, 120)}};
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const sortie = process.argv[2] || 'evenements.json';
  let avant = null; try { avant = JSON.parse(fs.readFileSync(sortie)); } catch { /* premier relevé */ }
  const brut = {}, sources = {};
  // les ajouts d'abord : en cas de doublon, votre version gagne
  await Promise.all(Object.entries({ajouts, ...SOURCES}).map(async ([k, f]) => {
    let l = [], er = null; try { l = await f(); } catch (e) { er = e.message; }
    const r = secours(avant, k, l, er); brut[k] = r.l; sources[k] = r.etat;
  }));
  const geo = avant?.geo || {}; for (const k in brut) await situer(brut[k], geo);
  const ev = rassembler(Object.fromEntries(['ajouts', 'pba', 'eden', 'rockerill', 'vecteur', 'ancre', 'dome', 'sporting', 'quai10', 'bps22', 'photo', 'marignan', 'musees', 'danse', 'ville', 'cazier', 'tourisme'].map(k => [k, brut[k]])));
  fs.writeFileSync(sortie, JSON.stringify({maj: new Date().toISOString(), sources, ev, geo}, null, 1));
  for (const [k, s] of Object.entries(sources)) console.log(s.ok ? 'ok   ' : 'PANNE', NOMS[k], s.n, s.pb || '');
  console.log(ev.length, 'événements à venir ou en cours,', ev.filter(e => e.lat).length, 'sur la carte');
  if (Object.entries(sources).filter(([k, s]) => k !== 'ajouts' && !s.ok).length > 9) process.exit(1);
}
